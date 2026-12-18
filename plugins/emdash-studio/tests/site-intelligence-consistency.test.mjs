import assert from "node:assert/strict";
import test from "node:test";
import { createPlugin } from "../index.mjs";
import { makeEntry } from "../site-intelligence-core.mjs";
import {
	buildConsistencyCheck,
	normalizeReference,
	publicReference,
} from "../site-intelligence-consistency.mjs";

const user = { id: "editor-1", role: 40, email: "editor@example.org", name: "Editor" };
const origin = "https://example.test";

const scope = {
	collection: "pages",
	locale: "en",
	fields: [
		{ key: "title", slug: "title", label: "Title", detailLabel: "Title" },
		{ key: "summary", slug: "summary", label: "Summary", detailLabel: "Summary" },
		{ key: "keywords", slug: "keywords", label: "Keywords", detailLabel: "Search keywords" },
	],
	description: "pages in English",
	noun: "pages",
	excludes: "Excludes legal pages",
	compareWith: "Title, summary and search keywords",
	exampleCount: 2,
};

const reference = {
	label: "Owner reference",
	version: "v1",
	approvedText:
		"Only the first consultation is free. The hosting page states a 99.9% uptime target. Contact us for help.",
	rules: [
		{
			id: "first-consultation-free",
			label: "Only the first consultation is free",
			kind: "claim",
			approved: "Only the first consultation is free.",
			detect: ["free consultation", "first consultation is free"],
			requires: ["first"],
			contradictions: ["all consultations are free"],
		},
		{
			id: "uptime-target",
			label: "99.9% is a target",
			kind: "qualifier",
			approved: "The hosting page states a 99.9% uptime target.",
			detect: ["99.9%"],
			requires: ["target"],
			contradictions: ["uptime guarantee", "guaranteed uptime"],
		},
	],
	prohibited: [
		{
			id: "team-language",
			label: "No team language",
			patterns: ["our team", "our staff"],
			note: "One founder does the work.",
		},
	],
};

function entry(id, label, passages, extra = {}) {
	return makeEntry({
		id,
		collection: extra.collection ?? "pages",
		slug: id,
		label,
		version: "v1",
		path: extra.path ?? "/" + id,
		fields: {
			title: { available: true, value: label },
			summary: { available: true, value: "" },
			keywords: { available: true, value: "" },
		},
		passages: passages.map((text, index) => ({
			location: (extra.location ?? "Block " + (index + 1) + " · " + label),
			field: "text",
			text,
		})),
		incomplete: extra.incomplete ?? false,
		skippedDetails: extra.skippedDetails ?? [],
	});
}

const text = (value) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
const listTool = {
	name: "content_list",
	description: "List content items in a collection with pagination.",
	annotations: { readOnlyHint: true },
	inputSchema: {
		type: "object",
		properties: {
			collection: { type: "string" },
			status: { type: "string", enum: ["draft", "published"] },
			limit: { type: "integer" },
			cursor: { type: "string" },
			locale: { type: "string" },
		},
		required: ["collection"],
	},
};
const getTool = {
	name: "content_get",
	description: "Get a single content item by its ID or slug.",
	annotations: { readOnlyHint: true },
	inputSchema: {
		type: "object",
		properties: { collection: { type: "string" }, id: { type: "string" }, locale: { type: "string" } },
		required: ["collection", "id"],
	},
};

function publishedItem(id, slug, data, extra = {}) {
	return {
		id,
		slug,
		locale: "en",
		status: "published",
		liveRevisionId: "live-" + id,
		publishedAt: "2026-12-01T00:00:00.000Z",
		data,
		...extra,
	};
}

function reader(fields) {
	return {
		passages: (fields.passages ?? []).map((value, index) => ({
			location: "Block " + (index + 1),
			field: "text",
			text: value,
		})),
	};
}

function adapterFor({ raw = [], live = {}, referenceValue = reference, overrides = {} } = {}) {
	const calls = [];
	const connections = [];
	let closes = 0;
	const state = { ...live };
	const adapter = {
		scope,
		exampleLabel: "Sample content",
		liveLabel: "Published content",
		example: async () => raw.filter((item) => item.collection === "pages"),
		readEntry: reader,
		reference: referenceValue,
		links: {
			description: "pages and articles in English",
			noun: "pages and articles",
			exampleLabel: "Sample content",
			collections: [
				{ collection: "pages", noun: "pages", label: "Pages", readEntry: reader, paths: ({ slug }) => ({ path: "/" + slug, aliases: [] }) },
				{ collection: "posts", noun: "articles", label: "Articles", readEntry: reader, paths: ({ slug }) => ({ path: "/blog/" + slug, aliases: [] }) },
			],
			example: async () => raw,
		},
		async connect(userId) {
			connections.push(userId);
			if (overrides.session === null) return null;
			return {
				userId,
				client: {
					async listTools() {
						return { tools: [listTool, getTool] };
					},
					async callTool(request) {
						calls.push(request);
						if (request.name === "content_list") {
							if (overrides.list) return overrides.list(request.arguments);
							const items = Object.values(state[request.arguments.collection] ?? {}).filter(
								(item) => item.status === "published",
							);
							return text({ items: items.map((item) => ({ id: item.id, slug: item.slug })), total: items.length });
						}
						if (request.name === "content_get") {
							if (overrides.get) return overrides.get(request.arguments);
							return text({ item: state[request.arguments.collection]?.[request.arguments.id] ?? null });
						}
						throw new Error("Unexpected tool call");
					},
					async close() {
						closes++;
					},
				},
			};
		},
	};
	return { adapter, calls, connections, closes: () => closes, state };
}

function fixture(adapter) {
	const plugin = createPlugin({}, { siteIntelligence: adapter });
	const call = (name, input, context = {}) =>
		plugin.routes[name].handler({
			user,
			input,
			request: { url: origin + "/_emdash/api/plugins/model-studio/" + name },
			...context,
		});
	return { plugin, call };
}

test("reference normalization keeps owner-approved wording and rejects empty references", () => {
	assert.equal(normalizeReference(null), null);
	assert.equal(normalizeReference({ rules: [] }), null);
	const normalized = normalizeReference({
		...reference,
		rules: [...reference.rules, { id: "empty", label: "Empty", detect: [], contradictions: [] }],
	});
	assert.equal(normalized.label, "Owner reference");
	assert.equal(normalized.version, "v1");
	assert.equal(normalized.rules.length, 2);
	const shown = publicReference(normalized);
	assert.equal(shown.rules[0].approved, "Only the first consultation is free.");
	assert.equal(shown.rules[0].detect, undefined);
	assert.equal(shown.rules[0].requires, undefined);
	assert.equal(shown.prohibited[0].patterns, undefined);
});

test("consistency checks distinguish contradictions, missing qualifiers and absent support with citations", async () => {
	const entries = [
		entry("a", "Services", [
			"Your first consultation is free. Everything after that is quoted.",
			"Book a free consultation today.",
			"All consultations are free.",
			"Our team can help.",
			"We charge $99 and offer 30 days of support in 2026.",
			"The uptime guarantee applies.",
		]),
		entry("b", "Hosting", [
			"Contact us for a 99.9% uptime target.",
			"99.9% uptime with no qualifier.",
		]),
		entry("c", "Partial", ["Book a free consultation."], {
			incomplete: true,
			skippedDetails: ["Block 2 uses unsupported content"],
		}),
	];
	const result = await buildConsistencyCheck({
		reference,
		entries,
		skipped: 1,
		source: "live",
		sourceLabel: "Published content",
		scope: { ...scope, site: origin },
		startedAt: "2026-12-18T10:00:00.000Z",
		checkedAt: "2026-12-18T10:00:01.000Z",
		total: 4,
	});
	assert.equal(result.mode, "consistency");
	assert.equal(result.reference.label, "Owner reference");
	assert.equal(result.status, "complete");
	assert.equal(result.counts.checked, 3);
	assert.equal(result.counts.skipped, 1);
	assert.equal(result.counts.incomplete, 1);
	assert.equal(result.counts.entriesWithFindings, 3);
	assert.equal(result.counts.contradictions, 3); // all consultations, our team, uptime guarantee
	assert.equal(result.counts.missingQualifiers, 3); // free consultation x2, 99.9% without target
	assert.equal(result.counts.unsupported, 3); // $99, 30 days, 2026
	assert.equal(result.findings.length, 9);

	const byTerm = (term, status) => result.findings.find((finding) => finding.term === term && finding.status === status);
	assert.equal(byTerm("all consultations are free", "contradictory").entry.label, "Services");
	assert.equal(byTerm("our team", "contradictory").rule.label, "No team language");
	assert.equal(byTerm("uptime guarantee", "contradictory").entry.label, "Services");
	assert.equal(byTerm("free consultation", "missing-qualifier").message.includes("first"), true);
	assert.equal(byTerm("99.9%", "missing-qualifier").entry.label, "Hosting");
	assert.equal(byTerm("$99", "unsupported").message.includes("Amount"), true);
	assert.equal(byTerm("30 days", "unsupported").message.includes("Duration"), true);
	assert.equal(byTerm("2026", "unsupported").message.includes("Year"), true);

	// Every finding carries the source entry, location and highlighted excerpt.
	for (const finding of result.findings) {
		assert.ok(finding.entry.id);
		assert.ok(finding.location);
		assert.equal(finding.field, "text");
		assert.ok(finding.text.length > 0);
		assert.equal(finding.matches.length, 1);
		assert.ok(finding.matches[0].start >= 0);
		assert.ok(finding.matches[0].end > finding.matches[0].start);
		assert.ok(finding.matches[0].end <= finding.text.length);
	}
	// Supported wording produces no finding.
	assert.equal(
		result.findings.some((finding) => finding.entry.id === "b" && finding.term === "99.9%" && finding.status !== "missing-qualifier"),
		false,
	);
	assert.equal(result.checked.find((item) => item.id === "a").findings, 7);
	assert.equal(result.checked.find((item) => item.id === "b").findings, 1);
	assert.equal(result.checked.find((item) => item.id === "c").findings, 1);
	assert.equal(result.checked.find((item) => item.id === "c").incomplete, true);

	// Supported rule wording stays supported even when approvedText omits its claim terms.
	const supported = await buildConsistencyCheck({
		reference: { ...reference, approvedText: "" },
		entries: [entry("d", "Supported", ["Your first consultation is free."])],
		source: "live",
		scope,
		startedAt: "2026-12-18T10:00:00.000Z",
		checkedAt: "2026-12-18T10:00:01.000Z",
	});
	assert.equal(supported.counts.findings, 0);
});

test("consistency example and live checks read only proven published entries and cite sources", async () => {
	const raw = [
		{
			collection: "pages",
			id: "page-services",
			slug: "services",
			label: "Services",
			fields: { title: "Services", passages: ["Book a free consultation."] },
		},
		{
			collection: "posts",
			id: "post-guide",
			slug: "guide",
			label: "Guide",
			fields: { title: "Guide", passages: ["Contact us for a 99.9% uptime target."] },
		},
	];
	const live = {
		pages: {
			"page-services": publishedItem("page-services", "services", {
				title: "Services",
				passages: ["Our team can help.", "We charge $99."],
			}),
			"page-draft": {
				...publishedItem("page-draft", "draft", { title: "Draft", passages: ["Our team can help."] }),
				status: "draft",
			},
		},
		posts: {
			"post-guide": publishedItem("post-guide", "guide", {
				title: "Guide",
				passages: ["Contact us for a 99.9% uptime target."],
			}),
		},
	};
	const { adapter, calls, connections } = adapterFor({ raw, live });
	const { call } = fixture(adapter);

	const example = await call("site-intelligence/consistency/example", {});
	assert.equal(example.source, "example");
	assert.equal(example.reference.label, "Owner reference");
	assert.deepEqual(example.entries.map((item) => item.collection), ["pages", "posts"]);
	assert.equal(example.entries[0].path, "/services");
	assert.equal(example.entries[1].path, "/blog/guide");
	assert.deepEqual(connections, []);

	const result = await call("site-intelligence/consistency/check", {});
	assert.equal(result.mode, "consistency");
	assert.equal(result.source, "live");
	assert.equal(result.status, "complete");
	assert.equal(result.counts.checked, 2);
	assert.equal(result.counts.contradictions, 1);
	assert.equal(result.counts.unsupported, 1);
	assert.equal(result.counts.missingQualifiers, 0);
	assert.deepEqual(
		result.findings.map((finding) => [finding.entry.label, finding.status, finding.term]),
		[
			["Services", "contradictory", "our team"],
			["Services", "unsupported", "$99"],
		],
	);
	assert.doesNotMatch(JSON.stringify(result), /Draft|Our team can help\."\]/);
	assert.ok(result.checked.every((item) => item.fingerprint.length === 64));
	assert.deepEqual(connections, [user.id]);
	assert.deepEqual(calls.filter((item) => item.name === "content_list").map((item) => item.arguments.collection), ["pages", "posts"]);

	const entries = result.checked.map(({ collection, id, fingerprint }) => ({ collection, id, fingerprint }));
	const same = await call("site-intelligence/consistency/revalidate", { entries });
	assert.equal(same.changed, false);
	live.pages["page-services"].data.passages.push("All consultations are free.");
	const changed = await call("site-intelligence/consistency/revalidate", { entries });
	assert.equal(changed.changed, true);
	assert.ok(changed.changedIds.includes("page-services"));
});

test("consistency routes require configuration, permissions and strict input and expose no MCP tools", async () => {
	const raw = [{ collection: "pages", id: "page-a", slug: "a", label: "A", fields: { title: "A", passages: ["Our team can help."] } }];
	const { adapter } = adapterFor({ raw });
	const { plugin, call } = fixture(adapter);
	for (const name of [
		"site-intelligence/consistency/example",
		"site-intelligence/consistency/check",
		"site-intelligence/consistency/revalidate",
	]) {
		assert.equal(plugin.routes[name].permission, "plugins:read");
	}
	assert.deepEqual(plugin.routes["site-intelligence/consistency/example"].methods, ["GET"]);
	assert.deepEqual(plugin.routes["site-intelligence/consistency/check"].methods, ["POST"]);
	assert.ok(!Object.keys(plugin.mcp.tools).some((name) => name.includes("site-intelligence")));
	await assert.rejects(call("site-intelligence/consistency/example", {}, { user: undefined }), { status: 401 });
	await assert.rejects(
		call("site-intelligence/consistency/check", {}, { user: { id: "u", role: 0 } }),
		{ status: 403 },
	);
	assert.equal(plugin.routes["site-intelligence/consistency/check"].input.safeParse({ phrase: "x" }).success, false);
	const noReference = adapterFor({ raw, referenceValue: null });
	await assert.rejects(fixture(noReference.adapter).call("site-intelligence/consistency/example", {}), { status: 404 });
	await assert.rejects(fixture(noReference.adapter).call("site-intelligence/consistency/check", {}), { status: 404 });
	const disconnected = adapterFor({ raw, overrides: { session: null } });
	await assert.rejects(fixture(disconnected.adapter).call("site-intelligence/consistency/check", {}), {
		status: 503,
	});
	const partial = adapterFor({
		raw,
		live: { pages: { "page-a": publishedItem("page-a", "a", { title: "A", passages: ["Our team can help."] }) } },
		overrides: { list: () => text({ items: [{ id: "page-a", slug: "a" }], total: 2 }) },
	});
	const partialResult = await fixture(partial.adapter).call("site-intelligence/consistency/check", {});
	assert.equal(partialResult.status, "partial");
	assert.equal(partialResult.counts.checked, 1);
	assert.equal(partialResult.counts.skipped, 0);
	assert.equal(partialResult.findings[0].entry.id, "page-a");
});
