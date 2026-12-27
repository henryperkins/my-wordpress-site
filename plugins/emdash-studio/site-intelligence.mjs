import { hasPermission } from "@emdash-cms/auth";
import { z } from "zod";
import { discoverTools } from "./assistant-mcp.mjs";
import { AbilityError } from "./registry.mjs";
import {
	buildCheck,
	entryFingerprint,
	extractFields,
	makeEntry,
	normalizeLinks,
	normalizePassages,
	parsePhrase,
} from "./site-intelligence-core.mjs";
import { buildLinkCheck, normalizePath } from "./site-intelligence-links.mjs";
import { buildConsistencyCheck, normalizeReference, publicReference } from "./site-intelligence-consistency.mjs";
import { classifySiteQuestion, SITE_QUESTION_LIMITS } from "./site-questions.mjs";

const MAX_LIST_PAGES = 3;
const PAGE_LIMIT = 100;
const MAX_REVALIDATE = 300;
const DEFAULT_TIMEOUT = 15_000;
const MAX_TOOL_TEXT = 1_000_000;
const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value) => (typeof value === "string" ? value.trim() : "");

const authCodes = new Set([
	401,
	"UNAUTHORIZED",
	403,
	"FORBIDDEN",
	"INSUFFICIENT_SCOPE",
	"INSUFFICIENT_PERMISSIONS",
]);

function accessLost(status = 401) {
	return new AbilityError("Access changed. Reconnect to check again.", status);
}

function accessStatus(code) {
	if (code === 403 || code === "FORBIDDEN" || code === "INSUFFICIENT_SCOPE" || code === "INSUFFICIENT_PERMISSIONS")
		return 403;
	return 401;
}

class ReadInterrupted extends Error {}

function isAccessError(error) {
	return authCodes.has(error?.status) || authCodes.has(error?.code);
}

export function resolveSiteScope(adapter) {
	const raw = adapter?.scope ?? {};
	const titleField = text(raw.titleField) || "title";
	const summaryField =
		raw.summaryField === null ? null : text(raw.summaryField) || "summary";
	const keywordsField =
		raw.keywordsField === null ? null : text(raw.keywordsField) || "keywords";
	const fields = [
		{
			key: "title",
			slug: titleField,
			label: text(raw.titleLabel) || "Title",
			detailLabel: text(raw.titleLabel) || "Title",
		},
	];
	if (summaryField) {
		fields.push({
			key: "summary",
			slug: summaryField,
			label: text(raw.summaryLabel) || "Summary",
			detailLabel: text(raw.summaryLabel) || "Summary",
		});
	}
	if (keywordsField) {
		fields.push({
			key: "keywords",
			slug: keywordsField,
			label: text(raw.keywordsLabel) || "Keywords",
			detailLabel: text(raw.keywordsDetailLabel) || "Search keywords",
		});
	}
	return {
		collection: text(raw.collection) || "pages",
		locale: text(raw.locale) || "en",
		fields,
		description: text(raw.description) || "block pages",
		noun: text(raw.noun) || "pages",
		excludes: text(raw.excludes),
		compareWith:
			text(raw.compareWith) ||
			fields.map((field) => field.detailLabel.toLowerCase()).join(", "),
		exampleCount: Number.isSafeInteger(raw.exampleCount) && raw.exampleCount >= 0 ? raw.exampleCount : null,
	};
}

function publicScope(scope) {
	return {
		collection: scope.collection,
		locale: scope.locale,
		fields: scope.fields,
		description: scope.description,
		noun: scope.noun,
		excludes: scope.excludes,
		compareWith: scope.compareWith,
	};
}

function resolveLinkScope(adapter) {
	const raw = adapter?.links;
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
	const collections = [];
	for (const item of Array.isArray(raw.collections) ? raw.collections : []) {
		if (!isRecord(item)) continue;
		const collection = text(item.collection);
		if (!collection || collection.length > 128 || collections.some((entry) => entry.collection === collection))
			continue;
		const reader =
			typeof item.readEntry === "function"
				? item.readEntry
				: typeof adapter.readEntry === "function"
					? adapter.readEntry
					: null;
		if (!reader) continue;
		collections.push({
			collection,
			noun: text(item.noun) || "entries",
			label: text(item.label) || collection,
			readEntry: reader,
			paths: typeof item.paths === "function" ? item.paths : null,
		});
	}
	if (!collections.length) return null;
	const example =
		typeof raw.example === "function"
			? raw.example
			: typeof adapter.example === "function"
				? adapter.example
				: null;
	return {
		description: text(raw.description) || collections.map((entry) => entry.noun).join(" and "),
		noun: text(raw.noun) || "entries",
		excludes: text(raw.excludes),
		exampleLabel: text(raw.exampleLabel),
		collections,
		example,
	};
}

function publicLinkScope(linkScope, baseScope) {
	return {
		description: linkScope.description,
		noun: linkScope.noun,
		excludes: linkScope.excludes,
		locale: baseScope.locale,
		collections: linkScope.collections.map(({ collection, noun, label }) => ({ collection, noun, label })),
	};
}

function reviewCollections(adapter, baseScope, linkScope) {
	if (linkScope) return linkScope.collections;
	return [
		{
			collection: baseScope.collection,
			noun: baseScope.noun || "entries",
			label: baseScope.noun || baseScope.collection,
			readEntry: adapter?.readEntry,
			paths: null,
		},
	];
}

function pathInfo(config, meta) {
	let raw;
	try {
		raw = config.paths ? config.paths(meta) : "/" + (meta.slug ?? "");
	} catch {
		raw = null;
	}
	const fallback = normalizePath("/" + (meta.slug ?? "")) ?? "/";
	if (typeof raw === "string") return { path: normalizePath(raw) ?? fallback, aliases: [] };
	if (isRecord(raw)) {
		const path = normalizePath(raw.path) ?? fallback;
		const aliases = Array.isArray(raw.aliases)
			? raw.aliases.map(normalizePath).filter(Boolean).slice(0, 20)
			: [];
		return { path, aliases };
	}
	return { path: fallback, aliases: [] };
}

async function accessKey(user) {
	if (!user?.id) return null;
	const identity = new TextEncoder().encode(JSON.stringify([user.id, user.role]));
	const hash = await crypto.subtle.digest("SHA-256", identity);
	return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function readResult(result) {
	if (!isRecord(result)) {
		return {
			passages: [],
			links: [],
			skipped: true,
			skippedDetails: ["Some text could not be read."],
		};
	}
	if (result.excluded === true) return { excluded: true };
	const normalized = normalizePassages(result.passages);
	const normalizedLinks = normalizeLinks(result.links);
	const details = Array.isArray(result.skippedDetails)
		? result.skippedDetails.filter((item) => typeof item === "string" && item.trim())
		: [];
	const skipped = result.skipped === true || normalized.skipped || normalizedLinks.skipped;
	if (skipped && !details.length) details.push("Some text was skipped.");
	return {
		passages: normalized.passages,
		links: normalizedLinks.links,
		skipped,
		skippedDetails: details,
	};
}

function prepareExampleEntryWith(
	raw,
	{ reader, scope, collection = null, path = null, aliases = [] },
) {
	if (!isRecord(raw) || typeof raw.id !== "string" || !raw.id.trim() || raw.id.length > 256)
		throw new AbilityError("The Site intelligence example is invalid.", 502);
	if (raw.id.trim() !== raw.id) throw new AbilityError("The Site intelligence example is invalid.", 502);
	if (raw.fields !== undefined && !isRecord(raw.fields))
		throw new AbilityError("The Site intelligence example is invalid.", 502);
	if (raw.slug !== undefined && raw.slug !== null && typeof raw.slug !== "string")
		throw new AbilityError("The Site intelligence example is invalid.", 502);
	if (raw.label !== undefined && typeof raw.label !== "string")
		throw new AbilityError("The Site intelligence example is invalid.", 502);
	if (raw.version !== undefined && typeof raw.version !== "string")
		throw new AbilityError("The Site intelligence example is invalid.", 502);
	const slug = raw.slug ?? null;
	const fields = raw.fields ?? {};
	let result;
	try {
		result = reader(fields, { id: raw.id, slug, ...(collection ? { collection } : {}) });
	} catch {
		throw new AbilityError("The Site intelligence example is invalid.", 502);
	}
	const read = readResult(result);
	if (read.excluded) return null;
	return makeEntry({
		id: raw.id,
		slug,
		label: raw.label,
		version: raw.version ?? null,
		fields: extractFields(fields, scope.fields),
		passages: read.passages,
		links: read.links,
		collection,
		path,
		aliases,
		incomplete: read.skipped,
		skippedDetails: read.skippedDetails,
	});
}

function prepareExampleEntry(raw, adapter, scope) {
	return prepareExampleEntryWith(raw, { reader: adapter.readEntry, scope });
}

function toolErrorCode(result) {
	if (!result?.isError) return null;
	return result._meta?.code ?? /^\[([A-Z_]+)\]/.exec(result.content?.[0]?.text)?.[1] ?? null;
}

function parseToolJson(result) {
	const content = result?.content;
	if (!Array.isArray(content) || content.length !== 1) throw new ReadInterrupted();
	const block = content[0];
	if (!block || block.type !== "text" || typeof block.text !== "string" || block.text.length > MAX_TOOL_TEXT)
		throw new ReadInterrupted();
	try {
		return JSON.parse(block.text);
	} catch {
		throw new ReadInterrupted();
	}
}

function withTimeout(promise, ms) {
	let timer;
	const timeout = new Promise((_, reject) => {
		timer = setTimeout(() => reject(new ReadInterrupted()), ms);
	});
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function callTool(client, request, timeoutMs) {
	let result;
	try {
		result = await withTimeout(client.callTool(request), timeoutMs);
	} catch (error) {
		if (isAccessError(error)) throw accessLost(accessStatus(error.status ?? error.code));
		if (error instanceof ReadInterrupted || error instanceof AbilityError) throw error;
		throw new ReadInterrupted();
	}
	if (result?.isError) {
		const code = toolErrorCode(result);
		if (authCodes.has(code)) throw accessLost(accessStatus(code));
		throw new ReadInterrupted();
	}
	return result;
}

const descriptionSchema = z.string().min(1).max(8000);
const annotationSchema = z
	.object({
		readOnlyHint: z.literal(true),
		destructiveHint: z.literal(false).optional(),
	})
	.passthrough();

const contentListContract = z
	.object({
		name: z.literal("content_list"),
		description: descriptionSchema,
		annotations: annotationSchema,
		inputSchema: z
			.object({
				type: z.literal("object"),
				properties: z
					.object({
						collection: z.object({ type: z.literal("string") }).passthrough(),
						status: z
							.object({
								type: z.literal("string"),
								enum: z.array(z.string()).optional(),
							})
							.passthrough()
							.optional(),
						limit: z.object({ type: z.enum(["integer", "number"]) }).passthrough().optional(),
						cursor: z.object({ type: z.literal("string") }).passthrough().optional(),
						locale: z.object({ type: z.literal("string") }).passthrough().optional(),
						orderBy: z.object({ type: z.literal("string") }).passthrough().optional(),
						order: z.object({ type: z.literal("string") }).passthrough().optional(),
						markdown: z.object({ type: z.literal("boolean") }).passthrough().optional(),
					})
					.passthrough(),
				required: z
					.array(z.string())
					.refine((items) => items.length === 1 && items[0] === "collection"),
			})
			.passthrough(),
	})
	.passthrough()
	.refine(
		(tool) => !tool.inputSchema.properties.status?.enum || tool.inputSchema.properties.status.enum.includes("published"),
	);

const contentGetContract = z
	.object({
		name: z.literal("content_get"),
		description: descriptionSchema,
		annotations: annotationSchema,
		inputSchema: z
			.object({
				type: z.literal("object"),
				properties: z
					.object({
						collection: z.object({ type: z.literal("string") }).passthrough(),
						id: z.object({ type: z.literal("string") }).passthrough(),
						locale: z.object({ type: z.literal("string") }).passthrough().optional(),
						markdown: z.object({ type: z.literal("boolean") }).passthrough().optional(),
					})
					.passthrough(),
				required: z
					.array(z.string())
					.refine(
						(items) =>
							items.length === 2 && items.includes("collection") && items.includes("id"),
					),
			})
			.passthrough(),
	})
	.passthrough();

async function discoverContentTools(client) {
	let inventory;
	try {
		inventory = await discoverTools(client);
	} catch (error) {
		if (error instanceof AbilityError) throw error;
		if (isAccessError(error)) throw accessLost(accessStatus(error.status ?? error.code));
		throw new AbilityError("EmDash didn’t offer compatible read-only content tools.", 502);
	}
	const lists = inventory.filter((tool) => tool?.name === "content_list");
	const gets = inventory.filter((tool) => tool?.name === "content_get");
	const list = contentListContract.safeParse(lists[0]);
	const get = contentGetContract.safeParse(gets[0]);
	if (lists.length !== 1 || gets.length !== 1 || !list.success || !get.success)
		throw new AbilityError("EmDash didn’t offer compatible read-only content tools.", 502);
	return { list: list.data, get: get.data };
}

async function openContentSession(adapter, userId, site) {
	if (!adapter?.connect)
		throw new AbilityError(
			"Published content isn’t connected. Ask the site owner to enable access and grant your account.",
			503,
		);
	let session;
	try {
		session = await withTimeout(adapter.connect(userId, { site }), adapter.liveTimeoutMs ?? DEFAULT_TIMEOUT);
	} catch (error) {
		if (isAccessError(error)) throw accessLost(accessStatus(error.status ?? error.code));
		if (error instanceof AbilityError) throw error;
		if (error instanceof ReadInterrupted)
			throw new AbilityError("Couldn’t connect to published content. Try again.", 504);
		throw new AbilityError("Couldn’t connect to published content. Try again.", 502);
	}
	if (!session || session.userId !== userId) {
		if (!session)
			throw new AbilityError(
				"Published content isn’t connected. Ask the site owner to enable access and grant your account.",
				503,
			);
		throw accessLost(401);
	}
	if (!session.client || typeof session.client.listTools !== "function" || typeof session.client.callTool !== "function") {
		try {
			await session.client?.close?.();
		} catch {
			/* Ignore cleanup errors. */
		}
		throw new AbilityError("Couldn’t connect to published content. Try again.", 502);
	}
	return session;
}

async function closeSession(session) {
	try {
		await session?.client?.close?.();
	} catch {
		/* Closing cannot change a completed read. */
	}
}

function listedItems(payload) {
	if (!isRecord(payload) || !Array.isArray(payload.items) || payload.items.length > PAGE_LIMIT)
		throw new AbilityError("EmDash returned an invalid content list.", 502);
	const items = [];
	for (const item of payload.items) {
		if (!isRecord(item) || typeof item.id !== "string" || !item.id || item.id.length > 256)
			throw new AbilityError("EmDash returned an invalid content list.", 502);
		items.push({
			id: item.id,
			slug: typeof item.slug === "string" ? item.slug : null,
		});
	}
	let nextCursor = payload.nextCursor;
	if (nextCursor === null) nextCursor = undefined;
	if (nextCursor !== undefined && (typeof nextCursor !== "string" || !nextCursor || nextCursor.length > 2048))
		throw new AbilityError("EmDash returned an invalid content list.", 502);
	let total = null;
	if (payload.total !== undefined && payload.total !== null) {
		if (!Number.isSafeInteger(payload.total) || payload.total < 0)
			throw new AbilityError("EmDash returned an invalid content list.", 502);
		total = payload.total;
	}
	return { items, nextCursor, total };
}

async function listPublished(client, tool, scope, timeoutMs) {
	const items = [];
	const seenIds = new Set();
	const seenCursors = new Set();
	let cursor;
	let listComplete = false;
	let interrupted = false;
	let truncated = false;
	let total = null;
	let totalChanged = false;
	let duplicates = 0;
	for (let page = 0; page < MAX_LIST_PAGES; page++) {
		const args = { collection: scope.collection, status: "published", limit: PAGE_LIMIT };
		if (tool.inputSchema.properties.locale) args.locale = scope.locale;
		if (cursor) args.cursor = cursor;
		let payload;
		try {
			const result = await callTool(client, { name: tool.name, arguments: args }, timeoutMs);
			payload = listedItems(parseToolJson(result));
		} catch (error) {
			if (error instanceof AbilityError) throw error;
			if (error instanceof ReadInterrupted) {
				interrupted = true;
				break;
			}
			throw error;
		}
		if (payload.total !== null) {
			if (total !== null && payload.total !== total) totalChanged = true;
			total = payload.total;
		}
		for (const item of payload.items) {
			if (seenIds.has(item.id)) {
				duplicates++;
				continue;
			}
			seenIds.add(item.id);
			items.push(item);
		}
		if (payload.nextCursor === undefined) {
			listComplete = true;
			break;
		}
		if (seenCursors.has(payload.nextCursor)) {
			truncated = true;
			break;
		}
		seenCursors.add(payload.nextCursor);
		cursor = payload.nextCursor;
		if (page === MAX_LIST_PAGES - 1) truncated = true;
	}
	if (totalChanged || (total !== null && items.length !== total)) {
		listComplete = false;
		truncated = true;
	}
	return { items, listComplete, interrupted, truncated, total, duplicates };
}

function publishedItem(item, listed, scope, now) {
	if (!isRecord(item)) return { ambiguous: true };
	if (typeof item.id !== "string" || item.id !== listed.id) return { ambiguous: true };
	if (item.status !== "published") return { ambiguous: true };
	const locale = text(item.locale);
	if (!locale || locale.toLowerCase() !== scope.locale.toLowerCase()) return { ambiguous: true };
	if (item.publishedAt !== undefined && item.publishedAt !== null) {
		if (typeof item.publishedAt !== "string") return { ambiguous: true };
		const publishedAt = Date.parse(item.publishedAt);
		if (!Number.isFinite(publishedAt) || publishedAt > now) return { ambiguous: true };
	}
	const slug = text(item.slug);
	if (!slug) return { ambiguous: true };
	if (listed.slug && listed.slug.trim() !== slug) return { ambiguous: true };
	const hasDraft = typeof item.draftRevisionId === "string" && item.draftRevisionId.length > 0;
	const liveData = isRecord(item.liveData) ? item.liveData : null;
	// EmDash 1.8 overlays a pending draft on a single-item read. Only the
	// separately exposed liveData (or unoverlaid data with no draft) is published.
	if (hasDraft && !liveData) return { ambiguous: true };
	const data = liveData ?? (isRecord(item.data) ? item.data : null);
	if (!data) return { ambiguous: true };
	const version =
		typeof item.liveRevisionId === "string" && item.liveRevisionId
			? item.liveRevisionId
			: typeof item.publishedAt === "string" && item.publishedAt
				? item.publishedAt
				: "published";
	return { ambiguous: false, slug, data, version };
}

async function readPublishedEntryWith({
	reader,
	fields,
	scope,
	item,
	listed,
	now,
	collection = null,
	pathFor = null,
}) {
	const proof = publishedItem(item, listed, scope, now);
	if (proof.ambiguous) return { skipped: true };
	let result;
	try {
		result = await reader(proof.data, {
			id: item.id,
			slug: proof.slug,
			...(collection ? { collection } : {}),
		});
	} catch {
		result = { passages: [], skipped: true, skippedDetails: ["Some text could not be read."] };
	}
	const read = readResult(result);
	if (read.excluded) return { excluded: true };
	const info = pathFor ? pathFor({ collection, id: item.id, slug: proof.slug }) : {};
	const entry = makeEntry({
		id: item.id,
		slug: proof.slug,
		label: text(proof.data[scope.fields.find((field) => field.key === "title")?.slug]),
		version: proof.version,
		fields: extractFields(proof.data, scope.fields),
		passages: read.passages,
		links: read.links,
		collection,
		path: info.path ?? null,
		aliases: info.aliases ?? [],
		incomplete: read.skipped,
		skippedDetails: read.skippedDetails,
	});
	return { entry };
}

async function readPublishedEntry(adapter, scope, item, listed, now = Date.now()) {
	return readPublishedEntryWith({
		reader: adapter.readEntry,
		fields: scope.fields,
		scope,
		item,
		listed,
		now,
	});
}

async function runLiveCheck(adapter, scope, userId, phrase, origin) {
	const now = Date.now();
	const startedAt = new Date(now).toISOString();
	const timeoutMs = adapter.liveTimeoutMs ?? DEFAULT_TIMEOUT;
	const session = await openContentSession(adapter, userId, origin);
	try {
		const tools = await discoverContentTools(session.client);
		const listed = await listPublished(session.client, tools.list, scope, timeoutMs);
		if (listed.interrupted && listed.items.length === 0)
			throw new AbilityError("Couldn’t read published pages. Try again.", 502);
		if (listed.truncated && listed.items.length === 0)
			throw new AbilityError("EmDash returned an invalid content list.", 502);

		const entries = [];
		let skipped = listed.duplicates;
		let excluded = 0;
		let processed = 0;
		let partialReason = listed.interrupted ? "connection" : listed.truncated ? "truncated" : null;
		let remaining = null;

		for (const [index, listedItem] of listed.items.entries()) {
			let payload;
			try {
				const result = await callTool(
					session.client,
					{
						name: tools.get.name,
						arguments: { collection: scope.collection, id: listedItem.id },
					},
					timeoutMs,
				);
				payload = parseToolJson(result);
			} catch (error) {
				if (error instanceof AbilityError) throw error;
				if (error instanceof ReadInterrupted) {
					partialReason = "connection";
					remaining = listed.total !== null ? Math.max(0, listed.total - processed) : null;
					break;
				}
				throw error;
			}
			if (!isRecord(payload) || !isRecord(payload.item))
				throw new AbilityError("EmDash returned an invalid content item.", 502);
			processed++;
			const read = await readPublishedEntry(adapter, scope, payload.item, listedItem, now);
			if (read.excluded) {
				excluded++;
				continue;
			}
			if (read.skipped) {
				skipped++;
				continue;
			}
			entries.push(read.entry);
		}

		if (!partialReason && (listed.interrupted || listed.truncated))
			partialReason = listed.interrupted ? "connection" : "truncated";
		if (partialReason && remaining === null && listed.total !== null)
			remaining = Math.max(0, listed.total - processed);
		const complete = !partialReason && listed.listComplete;
		const total = complete ? entries.length + skipped : listed.total;
		return await buildCheck({
			phrase,
			entries,
			skipped,
			source: "live",
			sourceLabel: adapter.liveLabel ?? "Published content",
			scope: { ...publicScope(scope), site: origin },
			startedAt,
			checkedAt: new Date().toISOString(),
			status: complete ? "complete" : "partial",
			partialReason: complete ? null : partialReason || "interrupted",
			total,
			remaining: complete ? 0 : remaining,
		});
	} finally {
		await closeSession(session);
	}
}

async function runLiveEntries(adapter, collections, scope, userId, origin) {
	const now = Date.now();
	const startedAt = new Date(now).toISOString();
	const timeoutMs = adapter.liveTimeoutMs ?? DEFAULT_TIMEOUT;
	const session = await openContentSession(adapter, userId, origin);
	try {
		const tools = await discoverContentTools(session.client);
		const entries = [];
		let skipped = 0;
		let partialReason = null;
		let totalSum = 0;
		let totalKnown = true;
		let anyListed = false;

		outer: for (const config of collections) {
			const listed = await listPublished(
				session.client,
				tools.list,
				{ ...scope, collection: config.collection },
				timeoutMs,
			);
			if (listed.interrupted && listed.items.length === 0 && !anyListed)
				throw new AbilityError("Couldn’t read published pages. Try again.", 502);
			if (listed.truncated && listed.items.length === 0 && !anyListed)
				throw new AbilityError("EmDash returned an invalid content list.", 502);
			anyListed = true;
			if (listed.interrupted) partialReason = "connection";
			else if (listed.truncated && !partialReason) partialReason = "truncated";
			if (listed.total !== null) totalSum += listed.total;
			else totalKnown = false;
			skipped += listed.duplicates;

			for (const listedItem of listed.items) {
				let payload;
				try {
					const result = await callTool(
						session.client,
						{
							name: tools.get.name,
							arguments: { collection: config.collection, id: listedItem.id },
						},
						timeoutMs,
					);
					payload = parseToolJson(result);
				} catch (error) {
					if (error instanceof AbilityError) throw error;
					if (error instanceof ReadInterrupted) {
						partialReason = "connection";
						break outer;
					}
					throw error;
				}
				if (!isRecord(payload) || !isRecord(payload.item))
					throw new AbilityError("EmDash returned an invalid content item.", 502);
				const read = await readPublishedEntryWith({
					reader: config.readEntry,
					fields: scope.fields,
					scope,
					item: payload.item,
					listed: listedItem,
					now,
					collection: config.collection,
					pathFor: (meta) => pathInfo(config, meta),
				});
				if (read.excluded) continue;
				if (read.skipped) {
					skipped++;
					continue;
				}
				entries.push(read.entry);
			}
			if (partialReason) break;
		}

		const complete = !partialReason;
		const known = entries.length + skipped;
		const total = complete ? known : totalKnown ? Math.max(totalSum, known) : known;
		return {
			entries,
			skipped,
			status: complete ? "complete" : "partial",
			partialReason: complete ? null : partialReason || "interrupted",
			startedAt,
			checkedAt: new Date().toISOString(),
			total,
			remaining: complete ? 0 : Math.max(0, total - known),
		};
	} finally {
		await closeSession(session);
	}
}

async function loadPhraseExample(adapter, scope) {
	if (typeof adapter?.readEntry !== "function" || typeof adapter?.example !== "function")
		throw new AbilityError("The Site intelligence example isn’t available.", 404);
	let raw;
	try {
		raw = await adapter.example();
	} catch {
		throw new AbilityError("Couldn’t load the Site intelligence example.", 502);
	}
	if (!Array.isArray(raw) || raw.length > 200)
		throw new AbilityError("The Site intelligence example is invalid.", 502);
	const entries = [];
	for (const item of raw) {
		const entry = prepareExampleEntry(item, adapter, scope);
		if (entry) entries.push(entry);
	}
	return {
		source: "example",
		sourceLabel: adapter.exampleLabel ?? "Example data",
		scope: publicScope(scope),
		entries,
	};
}

async function loadLinkExample(adapter, linkScope, scope) {
	if (!linkScope || !linkScope.example)
		throw new AbilityError("The internal link example isn’t available.", 404);
	let raw;
	try {
		raw = await linkScope.example();
	} catch {
		throw new AbilityError("Couldn’t load the Site intelligence example.", 502);
	}
	if (!Array.isArray(raw) || raw.length > 400)
		throw new AbilityError("The Site intelligence example is invalid.", 502);
	const entries = [];
	for (const item of raw) {
		if (!isRecord(item)) throw new AbilityError("The Site intelligence example is invalid.", 502);
		const collection = text(item.collection) || linkScope.collections[0].collection;
		const config = linkScope.collections.find((entry) => entry.collection === collection);
		if (!config) continue;
		const slug = typeof item.slug === "string" ? item.slug : null;
		const info = pathInfo(config, { collection, id: item.id, slug });
		const entry = prepareExampleEntryWith(item, {
			reader: config.readEntry,
			scope,
			collection,
			path: info.path,
			aliases: info.aliases,
		});
		if (entry) entries.push(entry);
	}
	return {
		source: "example",
		sourceLabel: linkScope.exampleLabel || adapter.exampleLabel || "Example data",
		scope: publicLinkScope(linkScope, scope),
		entries,
	};
}

async function loadConsistencyExample(adapter, collections, linkScope, scope, reference) {
	let entries;
	let sourceLabel;
	if (linkScope?.example) {
		const example = await loadLinkExample(adapter, linkScope, scope);
		entries = example.entries;
		sourceLabel = example.sourceLabel;
	} else {
		const example = await loadPhraseExample(adapter, scope);
		const config = collections[0];
		entries = [];
		for (const entry of example.entries) {
			const info = pathInfo(config, { collection: config.collection, id: entry.id, slug: entry.slug });
			entries.push({
				...entry,
				collection: config.collection,
				path: info.path,
				aliases: info.aliases,
			});
		}
		sourceLabel = example.sourceLabel;
	}
	return {
		source: "example",
		sourceLabel,
		scope: linkScope
			? publicLinkScope(linkScope, scope)
			: {
					...publicScope(scope),
					collections: [{ collection: scope.collection, noun: scope.noun, label: scope.noun }],
				},
		reference: publicReference(reference),
		entries,
	};
}

function linkDestinationsFromEntries(entries) {
	return entries
		.map((entry) => ({
			collection: entry.collection,
			id: entry.id,
			slug: entry.slug,
			label: entry.label,
			path: entry.path ?? "/",
			aliases: entry.aliases ?? [],
		}))
		.sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id));
}

async function runLiveLinkDestinations(adapter, linkScope, scope, userId, origin) {
	const data = await runLiveEntries(adapter, linkScope.collections, scope, userId, origin);
	return {
		source: "live",
		sourceLabel: adapter.liveLabel ?? "Published content",
		scope: { ...publicLinkScope(linkScope, scope), site: origin },
		status: data.status,
		partialReason: data.partialReason,
		counts: {
			checked: data.entries.length,
			skipped: data.skipped,
			incomplete: data.entries.filter((entry) => entry.incomplete).length,
		},
		destinations: linkDestinationsFromEntries(data.entries),
		checkedAt: data.checkedAt,
	};
}

async function buildExampleLinkCheck(adapter, linkScope, scope, destinationInput, topicInput) {
	const example = await loadLinkExample(adapter, linkScope, scope);
	const destination = example.entries.find(
		(entry) =>
			entry.collection === destinationInput.collection && entry.id === destinationInput.id,
	);
	if (!destination) throw new AbilityError("Choose a published destination.", 404);
	const topic = topicInput ?? destination.label;
	const parsed = parsePhrase(topic);
	if (!parsed.ok) throw new AbilityError(parsed.message, 400);
	const startedAt = new Date().toISOString();
	return await buildLinkCheck({
		destination: {
			id: destination.id,
			collection: destination.collection,
			label: destination.label,
			slug: destination.slug,
			path: destination.path ?? "/",
			aliases: destination.aliases ?? [],
			version: destination.version,
		},
		topic: parsed.phrase,
		entries: example.entries,
		skipped: 0,
		source: "example",
		sourceLabel: example.sourceLabel,
		scope: example.scope,
		startedAt,
		checkedAt: new Date().toISOString(),
		status: "complete",
		total: example.entries.length,
		remaining: 0,
	});
}

async function runLiveLinkCheck(adapter, linkScope, scope, userId, destinationInput, topicInput, origin) {
	const data = await runLiveEntries(adapter, linkScope.collections, scope, userId, origin);
	const destination = data.entries.find(
		(entry) =>
			entry.collection === destinationInput.collection && entry.id === destinationInput.id,
	);
	if (!destination) throw new AbilityError("Choose a published destination.", 404);
	const topic = topicInput ?? destination.label;
	const parsed = parsePhrase(topic);
	if (!parsed.ok) throw new AbilityError(parsed.message, 400);
	return await buildLinkCheck({
		destination: {
			id: destination.id,
			collection: destination.collection,
			label: destination.label,
			slug: destination.slug,
			path: destination.path ?? "/",
			aliases: destination.aliases ?? [],
			version: destination.version,
		},
		topic: parsed.phrase,
		entries: data.entries,
		skipped: data.skipped,
		source: "live",
		sourceLabel: adapter.liveLabel ?? "Published content",
		scope: { ...publicLinkScope(linkScope, scope), site: origin },
		startedAt: data.startedAt,
		checkedAt: data.checkedAt,
		status: data.status,
		partialReason: data.partialReason,
		total: data.total,
		remaining: data.remaining,
	});
}

async function buildExampleConsistencyCheck(adapter, collections, linkScope, scope, reference) {
	const example = await loadConsistencyExample(adapter, collections, linkScope, scope, reference);
	const startedAt = new Date().toISOString();
	return await buildConsistencyCheck({
		reference,
		entries: example.entries,
		skipped: 0,
		source: "example",
		sourceLabel: example.sourceLabel,
		scope: example.scope,
		startedAt,
		checkedAt: new Date().toISOString(),
		status: "complete",
		total: example.entries.length,
		remaining: 0,
	});
}

async function runLiveConsistencyCheck(adapter, collections, linkScope, scope, reference, userId, origin) {
	const data = await runLiveEntries(adapter, collections, scope, userId, origin);
	return await buildConsistencyCheck({
		reference,
		entries: data.entries,
		skipped: data.skipped,
		source: "live",
		sourceLabel: adapter.liveLabel ?? "Published content",
		scope: linkScope
			? { ...publicLinkScope(linkScope, scope), site: origin }
			: {
					...publicScope(scope),
					site: origin,
					collections: [{ collection: scope.collection, noun: scope.noun, label: scope.noun }],
				},
		startedAt: data.startedAt,
		checkedAt: data.checkedAt,
		status: data.status,
		partialReason: data.partialReason,
		total: data.total,
		remaining: data.remaining,
	});
}

async function runRevalidate(adapter, scope, userId, phrase, previous, origin) {
	const now = Date.now();
	const timeoutMs = adapter.liveTimeoutMs ?? DEFAULT_TIMEOUT;
	const session = await openContentSession(adapter, userId, origin);
	try {
		const tools = await discoverContentTools(session.client);
		const changedIds = [];
		let unverified = false;
		for (const [index, item] of previous.entries()) {
			let payload;
			try {
				const result = await callTool(
					session.client,
					{
						name: tools.get.name,
						arguments: { collection: scope.collection, id: item.id },
					},
					timeoutMs,
				);
				payload = parseToolJson(result);
			} catch (error) {
				if (error instanceof AbilityError) throw error;
				if (error instanceof ReadInterrupted) {
					unverified = true;
					for (const rest of previous.slice(index)) changedIds.push(rest.id);
					break;
				}
				throw error;
			}
			if (!isRecord(payload) || !isRecord(payload.item)) {
				unverified = true;
				for (const rest of previous.slice(index)) changedIds.push(rest.id);
				break;
			}
			const read = await readPublishedEntry(
				adapter,
				scope,
				payload.item,
				{
					id: item.id,
					slug: null,
				},
				now,
			);
			if (read.excluded || read.skipped) {
				changedIds.push(item.id);
				continue;
			}
			const fingerprint = await entryFingerprint(read.entry);
			if (fingerprint !== item.fingerprint) changedIds.push(item.id);
		}
		return {
			changed: changedIds.length > 0,
			changedIds,
			unverified,
			checkedAt: new Date().toISOString(),
		};
	} finally {
		await closeSession(session);
	}
}

async function runRevalidateCollections(adapter, collections, scope, userId, previous, origin) {
	const now = Date.now();
	const timeoutMs = adapter.liveTimeoutMs ?? DEFAULT_TIMEOUT;
	const configs = new Map(collections.map((config) => [config.collection, config]));
	const session = await openContentSession(adapter, userId, origin);
	try {
		const tools = await discoverContentTools(session.client);
		const changedIds = [];
		let unverified = false;
		for (const [index, item] of previous.entries()) {
			const collection = item.collection ?? collections[0].collection;
			const config = configs.get(collection);
			if (!config) {
				changedIds.push(item.id);
				continue;
			}
			let payload;
			try {
				const result = await callTool(
					session.client,
					{
						name: tools.get.name,
						arguments: { collection, id: item.id },
					},
					timeoutMs,
				);
				payload = parseToolJson(result);
			} catch (error) {
				if (error instanceof AbilityError) throw error;
				if (error instanceof ReadInterrupted) {
					unverified = true;
					for (const rest of previous.slice(index)) changedIds.push(rest.id);
					break;
				}
				throw error;
			}
			if (!isRecord(payload) || !isRecord(payload.item)) {
				unverified = true;
				for (const rest of previous.slice(index)) changedIds.push(rest.id);
				break;
			}
			const read = await readPublishedEntryWith({
				reader: config.readEntry,
				fields: scope.fields,
				scope,
				item: payload.item,
				listed: { id: item.id, slug: null },
				now,
				collection,
				pathFor: (meta) => pathInfo(config, meta),
			});
			if (read.excluded || read.skipped) {
				changedIds.push(item.id);
				continue;
			}
			const fingerprint = await entryFingerprint(read.entry);
			if (fingerprint !== item.fingerprint) changedIds.push(item.id);
		}
		return {
			changed: changedIds.length > 0,
			changedIds,
			unverified,
			checkedAt: new Date().toISOString(),
		};
	} finally {
		await closeSession(session);
	}
}

function clipPassage(passage) {
	const textValue = passage.text;
	const first = passage.matches?.[0];
	if (!first || textValue.length <= 600) return passage;
	const start = Math.max(0, first.start - 160);
	const end = Math.min(textValue.length, first.end + 260);
	const prefix = start > 0 ? "…" : "";
	const suffix = end < textValue.length ? "…" : "";
	const offset = first.start - start + prefix.length;
	const matches = passage.matches
		.filter((match) => match.start >= start && match.end <= end)
		.map((match) => ({ start: match.start - start + prefix.length, end: match.end - start + prefix.length }));
	return { ...passage, text: prefix + textValue.slice(start, end) + suffix, matches };
}

function boundedEntry(entry) {
	return {
		id: entry.id,
		...(entry.collection ? { collection: entry.collection } : {}),
		label: entry.label,
		slug: entry.slug ?? null,
		...(entry.path ? { path: entry.path } : {}),
		version: entry.version ?? null,
		copyCount: entry.copy?.count ?? 0,
		passages: (entry.copy?.passages ?? []).slice(0, 3).map(clipPassage),
		incomplete: Boolean(entry.incomplete),
	};
}

function normalizeQuestionText(value) {
	return text(value).toLowerCase().replace(/[“”"'?.,!]+/g, " ").replace(/\s+/g, " ").trim();
}

function resolveDestination(destinations, query) {
	const raw = text(query);
	const needle = normalizeQuestionText(raw);
	if (!needle) return { error: "Name a destination page or article." };
	const pathNeedle = normalizeQuestionText(raw.replace(/[?#].*$/, ""));
	const exact = destinations.filter((item) => {
		const label = normalizeQuestionText(item.label);
		const slug = normalizeQuestionText(item.slug ?? "");
		const path = normalizeQuestionText(item.path ?? "");
		return (
			label === needle ||
			slug === needle ||
			(Boolean(pathNeedle) && (path === "/" + pathNeedle || path === pathNeedle))
		);
	});
	if (exact.length === 1) return { destination: exact[0] };
	const partial = destinations.filter((item) => {
		const label = normalizeQuestionText(item.label);
		const slug = normalizeQuestionText(item.slug ?? "");
		return label.includes(needle) || slug.includes(needle);
	});
	if (partial.length === 1) return { destination: partial[0] };
	if (exact.length > 1 || partial.length > 1)
		return { error: "More than one published entry matches “" + text(query) + "”. Name the exact title or slug." };
	return { error: "I couldn’t find a published destination matching “" + text(query) + "”." };
}

export async function answerSiteQuestion(adapter, { question, source, userId, origin }) {
	const parsed = classifySiteQuestion(question);
	if (!parsed.site) return { kind: "unsupported", message: SITE_QUESTION_LIMITS };
	if (parsed.kind === "help")
		return {
			kind: "help",
			message: SITE_QUESTION_LIMITS,
			examples: [
				"Where do we mention backups?",
				"Which articles could link to Hosting?",
				"Does our copy match the approved wording?",
			],
		};
	if (parsed.kind === "unsupported") return { kind: "unsupported", message: parsed.message };

	const scope = resolveSiteScope(adapter);
	const linkScope = resolveLinkScope(adapter);
	const reference = normalizeReference(adapter?.reference);
	const collections = reviewCollections(adapter, scope, linkScope);
	const base = { source, sourceLabel: adapter?.exampleLabel ?? "Example data" };

	if (parsed.kind === "phrase") {
		let result;
		if (source === "example") {
			const example = await loadPhraseExample(adapter, scope);
			const startedAt = new Date().toISOString();
			result = await buildCheck({
				phrase: parsed.phrase,
				entries: example.entries,
				skipped: 0,
				source: "example",
				sourceLabel: example.sourceLabel,
				scope: example.scope,
				startedAt,
				checkedAt: new Date().toISOString(),
				status: "complete",
				total: example.entries.length,
				remaining: 0,
			});
		} else {
			result = await runLiveCheck(adapter, scope, userId, parsed.phrase, origin);
		}
		const entries = result.entries.slice(0, 20).map(boundedEntry);
		return {
			kind: "phrase",
			source,
			sourceLabel: result.sourceLabel,
			interpreted: { phrase: result.phrase },
			scope: result.scope,
			status: result.status,
			partialReason: result.partialReason,
			counts: result.counts,
			checked: result.counts.checked,
			totalMatching: result.counts.matching,
			entries,
			truncated: result.entries.length > entries.length,
			checkedAt: result.checkedAt,
		};
	}

	if (parsed.kind === "links") {
		if (!linkScope)
			return {
				kind: "unsupported",
				message: "Internal link checks aren’t configured for this site.",
			};
		let destinations;
		if (source === "example") {
			const example = await loadLinkExample(adapter, linkScope, scope);
			destinations = linkDestinationsFromEntries(example.entries);
		} else {
			const listing = await runLiveLinkDestinations(adapter, linkScope, scope, userId, origin);
			destinations = listing.destinations;
		}
		const resolved = resolveDestination(destinations, parsed.destination);
		if (resolved.error) return { kind: "unsupported", message: resolved.error };
		const destination = resolved.destination;
		const result =
			source === "example"
				? await buildExampleLinkCheck(adapter, linkScope, scope, destination, destination.label)
				: await runLiveLinkCheck(adapter, linkScope, scope, userId, destination, destination.label, origin);
		const entries = result.entries.slice(0, 20).map(boundedEntry);
		return {
			kind: "links",
			source,
			sourceLabel: result.sourceLabel,
			interpreted: {
				destination: {
					collection: result.destination.collection,
					id: result.destination.id,
					label: result.destination.label,
					path: result.destination.path,
				},
				topic: result.topic,
			},
			scope: result.scope,
			status: result.status,
			partialReason: result.partialReason,
			counts: result.counts,
			destination: result.destination,
			entries,
			totalMatching: result.counts.matching,
			truncated: result.entries.length > entries.length,
			checkedAt: result.checkedAt,
		};
	}

	if (parsed.kind === "consistency") {
		if (!reference)
			return {
				kind: "unsupported",
				message: "The editorial reference isn’t configured for this site.",
			};
		const result =
			source === "example"
				? await buildExampleConsistencyCheck(adapter, collections, linkScope, scope, reference)
				: await runLiveConsistencyCheck(adapter, collections, linkScope, scope, reference, userId, origin);
		const findings = result.findings.slice(0, 50);
		return {
			kind: "consistency",
			source,
			sourceLabel: result.sourceLabel,
			interpreted: {
				reference: { label: result.reference.label, version: result.reference.version },
			},
			scope: result.scope,
			status: result.status,
			partialReason: result.partialReason,
			counts: result.counts,
			reference: result.reference,
			findings,
			truncated: result.findings.length > findings.length,
			checkedAt: result.checkedAt,
		};
	}

	return { kind: "unsupported", message: SITE_QUESTION_LIMITS };
}

export async function getSiteIntelligenceStatus(adapter, user, origin) {
	const scope = resolveSiteScope(adapter);
	const linkScope = resolveLinkScope(adapter);
	const reference = normalizeReference(adapter?.reference);
	const hasReader = typeof adapter?.readEntry === "function";
	const example = hasReader && typeof adapter?.example === "function";
	const hasLive = hasReader && typeof adapter?.connect === "function";
	let live = hasLive;
	if (live && typeof adapter?.liveAvailable === "function") {
		try {
			live = Boolean(await adapter.liveAvailable(user.id, { site: origin }));
		} catch {
			live = false;
		}
	}
	const linkExample = Boolean(linkScope?.example);
	const linkLive = Boolean(linkScope && hasLive && live);
	const consistencyExample = Boolean(reference && (linkScope?.example || example));
	const consistencyLive = Boolean(reference && hasLive && live);
	return {
		accessKey: await accessKey(user),
		configured: example || hasLive || Boolean(linkScope) || Boolean(reference),
		example,
		live,
		site: origin,
		account: { name: user.name ?? "", email: user.email ?? "" },
		collection: scope.collection,
		locale: scope.locale,
		fields: scope.fields,
		scope: {
			description: scope.description,
			noun: scope.noun,
			excludes: scope.excludes,
			compareWith: scope.compareWith,
			exampleCount: scope.exampleCount,
		},
		labels: {
			example: adapter?.exampleLabel ?? "Example data",
			live: adapter?.liveLabel ?? "Published content",
		},
		links: linkScope
			? {
					configured: true,
					example: linkExample,
					live: linkLive,
					description: linkScope.description,
					noun: linkScope.noun,
					excludes: linkScope.excludes,
					collections: linkScope.collections.map(({ collection, noun, label }) => ({ collection, noun, label })),
				}
			: { configured: false, example: false, live: false, collections: [] },
		consistency: reference
			? {
					configured: true,
					example: consistencyExample,
					live: consistencyLive,
					label: reference.label,
					version: reference.version,
					collections: (linkScope
						? linkScope.collections
						: [{ collection: scope.collection, noun: scope.noun, label: scope.noun }]
					).map(({ collection, noun, label }) => ({ collection, noun, label })),
				}
			: { configured: false, example: false, live: false },
	};
}

const phraseInput = z.strictObject({ phrase: z.string().min(1).max(200) });
const fingerprintSchema = z.string().regex(/^[a-f0-9]{64}$/);
const revalidateInput = z.strictObject({
	phrase: z.string().min(1).max(200),
	entries: z
		.array(z.strictObject({ id: z.string().min(1).max(256), fingerprint: fingerprintSchema }))
		.min(1)
		.max(MAX_REVALIDATE),
});
const destinationInput = z.strictObject({
	collection: z.string().min(1).max(128),
	id: z.string().min(1).max(256),
});
const linkCheckInput = z.strictObject({
	destination: destinationInput,
	topic: z.string().min(1).max(200).optional(),
});
const collectionEntrySchema = z.strictObject({
	collection: z.string().min(1).max(128),
	id: z.string().min(1).max(256),
	fingerprint: fingerprintSchema,
});
const collectionRevalidateInput = z.strictObject({
	entries: z.array(collectionEntrySchema).min(1).max(MAX_REVALIDATE),
});
const emptyInput = z.strictObject({});

export function siteIntelligenceRoutes(config, { siteIntelligence: adapter } = {}) {
	const scope = resolveSiteScope(adapter);
	const linkScope = resolveLinkScope(adapter);
	const reference = normalizeReference(adapter?.reference);
	const collections = reviewCollections(adapter, scope, linkScope);
	const originOf = (ctx) => {
		try {
			return new URL(ctx.request.url).origin;
		} catch {
			return "";
		}
	};
	function requireContentRead(ctx) {
		if (!hasPermission(ctx.user, "content:read"))
			throw new AbilityError("Site intelligence needs content read access.", 403);
	}
	function requireUser(ctx) {
		if (!ctx.user?.id) throw new AbilityError("Sign in to use Site intelligence.", 401);
	}
	function requireLinkExample() {
		if (!linkScope || typeof linkScope.example !== "function")
			throw new AbilityError("The internal link example isn’t available.", 404);
	}
	function requireLinkLive() {
		if (!linkScope)
			throw new AbilityError("Internal link checks aren’t connected.", 503);
	}
	function requireReference() {
		if (!reference) throw new AbilityError("The editorial reference isn’t configured.", 404);
	}
	return {
		"site-intelligence": {
			methods: ["GET"],
			permission: "plugins:read",
			async handler(ctx) {
				requireUser(ctx);
				return await getSiteIntelligenceStatus(adapter, ctx.user, originOf(ctx));
			},
		},
		"site-intelligence/example": {
			methods: ["GET"],
			permission: "plugins:read",
			async handler(ctx) {
				requireUser(ctx);
				return await loadPhraseExample(adapter, scope);
			},
		},
		"site-intelligence/check": {
			methods: ["POST"],
			permission: "plugins:read",
			request: { body: "json", maxBytes: 4096 },
			input: phraseInput,
			async handler(ctx) {
				requireUser(ctx);
				requireContentRead(ctx);
				const parsed = parsePhrase(ctx.input.phrase);
				if (!parsed.ok) throw new AbilityError(parsed.message, 400);
				if (typeof adapter?.readEntry !== "function" || typeof adapter?.connect !== "function")
					throw new AbilityError(
						"Published content isn’t connected. Ask the site owner to enable access and grant your account.",
						503,
					);
				return await runLiveCheck(adapter, scope, ctx.user.id, parsed.phrase, originOf(ctx));
			},
		},
		"site-intelligence/revalidate": {
			methods: ["POST"],
			permission: "plugins:read",
			request: { body: "json", maxBytes: 98304 },
			input: revalidateInput,
			async handler(ctx) {
				requireUser(ctx);
				requireContentRead(ctx);
				const parsed = parsePhrase(ctx.input.phrase);
				if (!parsed.ok) throw new AbilityError(parsed.message, 400);
				if (typeof adapter?.readEntry !== "function" || typeof adapter?.connect !== "function")
					throw new AbilityError(
						"Published content isn’t connected. Ask the site owner to enable access and grant your account.",
						503,
					);
				return await runRevalidate(
					adapter,
					scope,
					ctx.user.id,
					parsed.phrase,
					ctx.input.entries,
					originOf(ctx),
				);
			},
		},
		"site-intelligence/links/example": {
			methods: ["GET"],
			permission: "plugins:read",
			async handler(ctx) {
				requireUser(ctx);
				requireLinkExample();
				return await loadLinkExample(adapter, linkScope, scope);
			},
		},
		"site-intelligence/links/destinations": {
			methods: ["POST"],
			permission: "plugins:read",
			request: { body: "json", maxBytes: 4096 },
			input: emptyInput,
			async handler(ctx) {
				requireUser(ctx);
				requireContentRead(ctx);
				requireLinkLive();
				if (typeof adapter?.connect !== "function")
					throw new AbilityError(
						"Published content isn’t connected. Ask the site owner to enable access and grant your account.",
						503,
					);
				return await runLiveLinkDestinations(adapter, linkScope, scope, ctx.user.id, originOf(ctx));
			},
		},
		"site-intelligence/links/check": {
			methods: ["POST"],
			permission: "plugins:read",
			request: { body: "json", maxBytes: 4096 },
			input: linkCheckInput,
			async handler(ctx) {
				requireUser(ctx);
				requireContentRead(ctx);
				requireLinkLive();
				if (typeof adapter?.connect !== "function")
					throw new AbilityError(
						"Published content isn’t connected. Ask the site owner to enable access and grant your account.",
						503,
					);
				return await runLiveLinkCheck(
					adapter,
					linkScope,
					scope,
					ctx.user.id,
					ctx.input.destination,
					ctx.input.topic,
					originOf(ctx),
				);
			},
		},
		"site-intelligence/links/revalidate": {
			methods: ["POST"],
			permission: "plugins:read",
			request: { body: "json", maxBytes: 98304 },
			input: collectionRevalidateInput,
			async handler(ctx) {
				requireUser(ctx);
				requireContentRead(ctx);
				requireLinkLive();
				if (typeof adapter?.connect !== "function")
					throw new AbilityError(
						"Published content isn’t connected. Ask the site owner to enable access and grant your account.",
						503,
					);
				return await runRevalidateCollections(
					adapter,
					linkScope.collections,
					scope,
					ctx.user.id,
					ctx.input.entries,
					originOf(ctx),
				);
			},
		},
		"site-intelligence/consistency/example": {
			methods: ["GET"],
			permission: "plugins:read",
			async handler(ctx) {
				requireUser(ctx);
				requireReference();
				return await loadConsistencyExample(adapter, collections, linkScope, scope, reference);
			},
		},
		"site-intelligence/consistency/check": {
			methods: ["POST"],
			permission: "plugins:read",
			request: { body: "json", maxBytes: 4096 },
			input: emptyInput,
			async handler(ctx) {
				requireUser(ctx);
				requireContentRead(ctx);
				requireReference();
				if (typeof adapter?.connect !== "function")
					throw new AbilityError(
						"Published content isn’t connected. Ask the site owner to enable access and grant your account.",
						503,
					);
				return await runLiveConsistencyCheck(
					adapter,
					collections,
					linkScope,
					scope,
					reference,
					ctx.user.id,
					originOf(ctx),
				);
			},
		},
		"site-intelligence/consistency/revalidate": {
			methods: ["POST"],
			permission: "plugins:read",
			request: { body: "json", maxBytes: 98304 },
			input: collectionRevalidateInput,
			async handler(ctx) {
				requireUser(ctx);
				requireContentRead(ctx);
				requireReference();
				if (typeof adapter?.connect !== "function")
					throw new AbilityError(
						"Published content isn’t connected. Ask the site owner to enable access and grant your account.",
						503,
					);
				return await runRevalidateCollections(
					adapter,
					collections,
					scope,
					ctx.user.id,
					ctx.input.entries,
					originOf(ctx),
				);
			},
		},
	};
}

export {
	buildExampleConsistencyCheck,
	buildExampleLinkCheck,
	loadConsistencyExample,
	loadLinkExample,
	loadPhraseExample,
	runLiveCheck,
	runLiveConsistencyCheck,
	runLiveLinkCheck,
	runLiveLinkDestinations,
};
