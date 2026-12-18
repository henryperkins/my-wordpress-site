import { hasPermission } from "@emdash-cms/auth";
import { z } from "zod";
import { discoverTools } from "./assistant-mcp.mjs";
import { AbilityError } from "./registry.mjs";
import {
	buildCheck,
	entryFingerprint,
	extractFields,
	makeEntry,
	normalizePassages,
	parsePhrase,
} from "./site-intelligence-core.mjs";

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

async function accessKey(user) {
	if (!user?.id) return null;
	const identity = new TextEncoder().encode(JSON.stringify([user.id, user.role]));
	const hash = await crypto.subtle.digest("SHA-256", identity);
	return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function readResult(result) {
	if (!isRecord(result)) {
		return { passages: [], skipped: true, skippedDetails: ["Some text could not be read."] };
	}
	if (result.excluded === true) return { excluded: true };
	const normalized = normalizePassages(result.passages);
	const details = Array.isArray(result.skippedDetails)
		? result.skippedDetails.filter((item) => typeof item === "string" && item.trim())
		: [];
	const skipped = result.skipped === true || normalized.skipped;
	if (skipped && !details.length) details.push("Some text was skipped.");
	return {
		passages: normalized.passages,
		skipped,
		skippedDetails: details,
	};
}

function prepareExampleEntry(raw, adapter, scope) {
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
	let reader;
	try {
		reader = adapter.readEntry(fields, { id: raw.id, slug });
	} catch {
		throw new AbilityError("The Site intelligence example is invalid.", 502);
	}
	const read = readResult(reader);
	if (read.excluded) return null;
	return makeEntry({
		id: raw.id,
		slug,
		label: raw.label,
		version: raw.version ?? null,
		fields: extractFields(fields, scope.fields),
		passages: read.passages,
		incomplete: read.skipped,
		skippedDetails: read.skippedDetails,
	});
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

async function readPublishedEntry(adapter, scope, item, listed, now = Date.now()) {
	const proof = publishedItem(item, listed, scope, now);
	if (proof.ambiguous) return { skipped: true };
	let result;
	try {
		result = await adapter.readEntry(proof.data, { id: item.id, slug: proof.slug });
	} catch {
		result = { passages: [], skipped: true, skippedDetails: ["Some text could not be read."] };
	}
	const read = readResult(result);
	if (read.excluded) return { excluded: true };
	const entry = makeEntry({
		id: item.id,
		slug: proof.slug,
		label: text(proof.data[scope.fields.find((field) => field.key === "title")?.slug]),
		version: proof.version,
		fields: extractFields(proof.data, scope.fields),
		passages: read.passages,
		incomplete: read.skipped,
		skippedDetails: read.skippedDetails,
	});
	return { entry };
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

const phraseInput = z.strictObject({ phrase: z.string().min(1).max(200) });
const fingerprintSchema = z.string().regex(/^[a-f0-9]{64}$/);
const revalidateInput = z.strictObject({
	phrase: z.string().min(1).max(200),
	entries: z
		.array(z.strictObject({ id: z.string().min(1).max(256), fingerprint: fingerprintSchema }))
		.min(1)
		.max(MAX_REVALIDATE),
});

export function siteIntelligenceRoutes(config, { siteIntelligence: adapter } = {}) {
	const scope = resolveSiteScope(adapter);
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
	return {
		"site-intelligence": {
			methods: ["GET"],
			permission: "plugins:read",
			async handler(ctx) {
				if (!ctx.user?.id) throw new AbilityError("Sign in to use Site intelligence.", 401);
				const hasReader = typeof adapter?.readEntry === "function";
				const example = hasReader && typeof adapter?.example === "function";
				const hasLive = hasReader && typeof adapter?.connect === "function";
				let live = hasLive;
				if (live && typeof adapter?.liveAvailable === "function") {
					try {
						live = Boolean(await adapter.liveAvailable(ctx.user.id, { site: originOf(ctx) }));
					} catch {
						live = false;
					}
				}
				return {
					accessKey: await accessKey(ctx.user),
					configured: example || hasLive,
					example,
					live,
					site: originOf(ctx),
					account: { name: ctx.user.name ?? "", email: ctx.user.email ?? "" },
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
				};
			},
		},
		"site-intelligence/example": {
			methods: ["GET"],
			permission: "plugins:read",
			async handler(ctx) {
				if (!ctx.user?.id) throw new AbilityError("Sign in to use Site intelligence.", 401);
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
			},
		},
		"site-intelligence/check": {
			methods: ["POST"],
			permission: "plugins:read",
			request: { body: "json", maxBytes: 4096 },
			input: phraseInput,
			async handler(ctx) {
				if (!ctx.user?.id) throw new AbilityError("Sign in to use Site intelligence.", 401);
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
				if (!ctx.user?.id) throw new AbilityError("Sign in to use Site intelligence.", 401);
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
	};
}
