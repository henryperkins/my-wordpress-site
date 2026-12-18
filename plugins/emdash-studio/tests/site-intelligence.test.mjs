import assert from "node:assert/strict";
import test from "node:test";
import { createPlugin } from "../index.mjs";
import {
	buildCheck,
	entryFingerprint,
	findMatches,
	makeEntry,
	parsePhrase,
} from "../site-intelligence-core.mjs";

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
	description: "block pages in English",
	noun: "block pages",
	excludes: "Excludes legal pages and posts",
	compareWith: "Title, summary and search keywords",
	exampleCount: 3,
};

function entry(id, label, passages, fields = {}, extra = {}) {
	return makeEntry({
		id,
		slug: extra.slug ?? id,
		label,
		version: extra.version ?? "v1",
		fields: {
			title: { available: true, value: fields.title ?? label },
			summary: { available: fields.summaryAvailable ?? true, value: fields.summary ?? "" },
			keywords: { available: fields.keywordsAvailable ?? true, value: fields.keywords ?? "" },
		},
		passages: passages.map((text, index) => ({
			location: "Block " + (index + 1) + " · " + label,
			field: "text",
			text,
		})),
		incomplete: extra.incomplete ?? false,
		skippedDetails: extra.skippedDetails ?? [],
	});
}

const text = (value) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
const toolError = (code) => ({
	isError: true,
	_meta: { code },
	content: [{ type: "text", text: "[" + code + "]" }],
});

const listTool = {
	name: "content_list",
	description: "List content items in a collection with pagination.",
	annotations: { readOnlyHint: true },
	inputSchema: {
		type: "object",
		properties: {
			collection: { type: "string" },
			status: { type: "string", enum: ["draft", "published", "scheduled"] },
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
		properties: {
			collection: { type: "string" },
			id: { type: "string" },
			locale: { type: "string" },
		},
		required: ["collection", "id"],
	},
};
const otherTool = {
	...listTool,
	name: "content_publish",
	description: "Never call this write tool.",
	annotations: { readOnlyHint: false },
};

function adapterFor(rawEntries, overrides = {}) {
	const calls = [];
	const connections = [];
	const closes = [];
	const state = {
		list: overrides.list,
		get: overrides.get,
		close: overrides.close,
		userId: overrides.userId ?? user.id,
		session: overrides.session,
	};
	const adapter = {
		scope,
		exampleLabel: "Sample content",
		example: async () => rawEntries,
		readEntry(fields, meta) {
			if (fields.template === "legal") return { excluded: true };
			return {
				passages: (fields.passages ?? []).map((text, index) => ({
					location: (fields.location ?? "Block 1") + (index ? " · " + index : ""),
					field: "text",
					text,
				})),
				skipped: fields.skipped === true,
				skippedDetails: fields.skipped ? ["Block 2 uses unsupported content"] : [],
			};
		},
		async connect(userId) {
			connections.push(userId);
			if (state.session === null) return null;
			if (overrides.connectThrows) throw overrides.connectThrows;
			return {
				userId: state.userId,
				client: {
					async listTools(params = {}) {
						if (overrides.listTools) return overrides.listTools(params);
						return { tools: [otherTool, listTool, getTool] };
					},
					async callTool(request) {
						calls.push(request);
						if (request.name === "content_list") {
							if (state.list) return state.list(request.arguments, calls.filter((c) => c.name === "content_list").length);
							return text({ items: [], nextCursor: undefined, total: 0 });
						}
						if (request.name === "content_get") {
							if (state.get) return state.get(request.arguments, calls.filter((c) => c.name === "content_get").length);
							return text({ item: null });
						}
						throw new Error("Unexpected tool call");
					},
					async close() {
						closes.push(true);
						if (state.close) await state.close();
					},
				},
			};
		},
	};
	return { adapter, calls, connections, closes, state };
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

function listItem(id, slug = id) {
	return { id, slug, status: "published" };
}

function publishedItem(id, slug, fields, extra = {}) {
	return {
		id,
		slug,
		locale: "en",
		status: "published",
		liveRevisionId: "live-" + id,
		publishedAt: "2026-12-01T00:00:00.000Z",
		data: fields,
		...extra,
	};
}

test("phrases normalize case and whitespace, match whole words in order and keep word forms distinct", () => {
	assert.deepEqual(parsePhrase("  Backups  "), { ok: true, phrase: "Backups" });
	assert.equal(parsePhrase("2026").ok, true);
	assert.equal(parsePhrase("").ok, false);
	assert.equal(parsePhrase("   ").ok, false);
	assert.equal(parsePhrase("!!!").ok, false);
	assert.equal(parsePhrase("a".repeat(81)).ok, false);
	assert.equal(parsePhrase("one two three four five six seven eight nine").ok, false);
	assert.equal(parsePhrase("bad\u0000phrase").ok, false);

	const text = "Daily backups and backup. BACKUPS! First   consultation? Open 24/7.";
	assert.deepEqual(findMatches("backups", text), [
		{ start: 6, end: 13 },
		{ start: 26, end: 33 },
	]);
	assert.deepEqual(findMatches("backup", text), [{ start: 18, end: 24 }]);
	assert.deepEqual(findMatches("first consultation", text), [{ start: 35, end: 55 }]);
	assert.deepEqual(findMatches("24/7", text), [{ start: 62, end: 66 }]);
	assert.deepEqual(findMatches("my backups", text), []);
	assert.deepEqual(findMatches("backups", "backupses"), []);
});

test("passages keep list and structured-field lines and match across them", async () => {
	const multiline = entry("hosting", "Hosting", [
		"99.9% | Uptime target, WordPress hosting\n  24/7 | New Relic alerts, WordPress hosting\nDaily | Jetpack backups, WordPress sites",
	]);
	const result = await buildCheck({
		phrase: "jetpack backups",
		entries: [multiline],
		source: "example",
		sourceLabel: "Sample content",
		scope,
		startedAt: "2026-12-18T10:00:00.000Z",
		checkedAt: "2026-12-18T10:00:01.000Z",
		total: 1,
	});
	const passage = result.entries[0].copy.passages[0];
	assert.equal(
		passage.text,
		"99.9% | Uptime target, WordPress hosting\n24/7 | New Relic alerts, WordPress hosting\nDaily | Jetpack backups, WordPress sites",
	);
	assert.equal(result.entries[0].copy.count, 1);
	assert.equal(passage.text.slice(passage.matches[0].start, passage.matches[0].end), "Jetpack backups");

	const crossLine = await buildCheck({
		phrase: "hosting 24/7",
		entries: [multiline],
		source: "example",
		sourceLabel: "Sample content",
		scope,
		startedAt: "2026-12-18T10:00:00.000Z",
		total: 1,
	});
	assert.equal(crossLine.entries[0].copy.count, 1);
});

test("checks count copy mentions, compare search fields, sort copy-only matches first and keep zero matches", async () => {
	const entries = [
		entry("hosting", "Hosting", ["Daily backups."], {
			summary: "Daily backups included",
			keywords: "hosting, backups",
		}),
		entry("services", "Services", ["Updates, backups and monitoring."]),
		entry("home", "Home", ["Daily backups.", "More backups."]),
		entry("contact", "Contact", ["Start a project."], { summaryAvailable: false }),
		entry("search", "Search only", [], { keywords: "backups" }),
	];
	const result = await buildCheck({
		phrase: "backups",
		entries,
		source: "example",
		sourceLabel: "Sample content",
		scope,
		startedAt: "2026-12-18T10:00:00.000Z",
		checkedAt: "2026-12-18T10:00:01.000Z",
		total: entries.length,
	});
	assert.deepEqual(
		result.entries.map((item) => item.label),
		["Home", "Services", "Hosting", "Search only"],
	);
	assert.deepEqual(
		result.entries.map((item) => item.copy.count),
		[2, 1, 1, 0],
	);
	assert.equal(result.entries[0].copyOnly, true);
	assert.equal(result.entries[2].fields.summary.state, "present");
	assert.equal(result.entries[2].fields.keywords.state, "present");
	assert.equal(result.entries[3].copyOnly, false);
	assert.equal(result.entries[3].fields.keywords.state, "present");
	assert.equal(result.checked.length, 5);
	assert.equal(result.checked.find((item) => item.id === "contact").matched, false);
	assert.equal(result.checked.find((item) => item.id === "search").matched, true);
	assert.deepEqual(result.checked.find((item) => item.id === "search").searchFields, ["keywords"]);
	assert.equal(result.counts.checked, 5);
	assert.equal(result.counts.matching, 4);
	assert.equal(result.counts.mentions, 4);
	assert.equal(result.counts.skipped, 0);
	assert.equal(result.counts.incomplete, 0);
	assert.equal(result.total, 5);
	assert.equal(result.remaining, 0);
	assert.equal(result.checked[0].fingerprint.length, 64);
	assert.equal(
		result.checked.find((item) => item.id === "home").fingerprint,
		result.entries[0].fingerprint,
	);

	// Missing fields are unknown, while an empty field is absent.
	const unknown = await buildCheck({
		phrase: "backups",
		entries: [entry("x", "X", [], { summaryAvailable: false, summary: "", keywords: "" })],
		source: "example",
		scope,
		startedAt: "2026-12-18T10:00:00.000Z",
	});
	assert.equal(unknown.checked.length, 1);
	const withField = await buildCheck({
		phrase: "backups",
		entries: [entry("x", "X", ["backups"], { summaryAvailable: false })],
		source: "example",
		scope,
		startedAt: "2026-12-18T10:00:00.000Z",
	});
	assert.equal(withField.entries[0].fields.summary.state, "unknown");
	assert.equal(withField.entries[0].fields.keywords.state, "absent");
	assert.equal(withField.entries[0].fields.title.state, "absent");
});

test("fingerprints change when checked fields or passages change and partial checks keep their scope", async () => {
	const first = entry("a", "A", ["Daily backups."]);
	const second = entry("a", "A", ["Daily backups."]);
	const changed = entry("a", "A", ["Daily backup."]);
	assert.equal(await entryFingerprint(first), await entryFingerprint(second));
	assert.notEqual(await entryFingerprint(first), await entryFingerprint(changed));

	const result = await buildCheck({
		phrase: "backups",
		entries: [
			entry("a", "A", ["backups"], {}, { incomplete: true, skippedDetails: ["Block 2 uses unsupported content"] }),
			entry("b", "B", []),
		],
		skipped: 1,
		source: "live",
		sourceLabel: "Published content",
		scope,
		startedAt: "2026-12-18T10:00:00.000Z",
		status: "partial",
		partialReason: "connection",
		total: 5,
		remaining: 2,
	});
	assert.equal(result.status, "partial");
	assert.equal(result.partialReason, "connection");
	assert.equal(result.counts.checked, 2);
	assert.equal(result.counts.skipped, 1);
	assert.equal(result.counts.incomplete, 1);
	assert.equal(result.total, 5);
	assert.equal(result.remaining, 2);
	assert.equal(result.entries[0].incomplete, true);
	assert.deepEqual(result.entries[0].skippedDetails, ["Block 2 uses unsupported content"]);
});

test("private Site intelligence routes expose no MCP tools and require permissions", async () => {
	const { adapter } = adapterFor([]);
	const { plugin, call } = fixture(adapter);
	assert.equal(plugin.routes["site-intelligence"].permission, "plugins:read");
	assert.equal(plugin.routes["site-intelligence/example"].permission, "plugins:read");
	assert.equal(plugin.routes["site-intelligence/check"].permission, "plugins:read");
	assert.equal(plugin.routes["site-intelligence/revalidate"].permission, "plugins:read");
	assert.deepEqual(plugin.routes["site-intelligence"].methods, ["GET"]);
	assert.deepEqual(plugin.routes["site-intelligence/example"].methods, ["GET"]);
	assert.deepEqual(plugin.routes["site-intelligence/check"].methods, ["POST"]);
	assert.deepEqual(plugin.routes["site-intelligence/revalidate"].methods, ["POST"]);
	assert.equal(plugin.routes["site-intelligence/check"].request.body, "json");
	assert.equal(plugin.routes["site-intelligence/revalidate"].request.body, "json");
	assert.ok(!Object.keys(plugin.mcp.tools).some((name) => name.includes("site-intelligence")));
	await assert.rejects(call("site-intelligence", {}, { user: undefined }), { status: 401 });
	await assert.rejects(call("site-intelligence/example", {}, { user: undefined }), { status: 401 });

	const status = await call("site-intelligence", {});
	assert.equal(status.configured, true);
	assert.equal(status.example, true);
	assert.equal(status.live, true);
	assert.equal(status.site, origin);
	assert.equal(status.collection, "pages");
	assert.equal(status.scope.exampleCount, 3);
	assert.equal(status.account.email, user.email);
	assert.equal(status.accessKey.length, 64);
	assert.deepEqual(status.fields.map((field) => field.key), ["title", "summary", "keywords"]);
	assert.deepEqual(status.labels, { example: "Sample content", live: "Published content" });

	const bare = fixture(undefined).call("site-intelligence", {});
	const bareStatus = await bare;
	assert.equal(bareStatus.configured, false);
	assert.equal(bareStatus.example, false);
	assert.equal(bareStatus.live, false);

	const unavailable = adapterFor([]);
	unavailable.adapter.liveAvailable = async (userId) => userId !== user.id;
	const unavailableStatus = await fixture(unavailable.adapter).call("site-intelligence", {});
	assert.equal(unavailableStatus.configured, true);
	assert.equal(unavailableStatus.live, false);
	const throwing = adapterFor([]);
	throwing.adapter.liveAvailable = async () => {
		throw new Error("unavailable");
	};
	assert.equal((await fixture(throwing.adapter).call("site-intelligence", {})).live, false);
});

test("example route normalizes starter entries, marks skipped blocks and never touches a live connection", async () => {
	const raw = [
		{
			id: "page-services",
			slug: "services",
			label: "Services",
			version: "Starter seed",
			fields: {
				title: "Services",
				summary: "Managed hosting.",
				keywords: "hosting",
				passages: [
					"WordPress hosting, updates, backups and monitoring.",
					"Speed | Fast\n  Security |  Reviewed",
				],
			},
		},
		{
			id: "page-legal",
			slug: "terms",
			fields: { template: "legal", title: "Terms" },
		},
		{
			id: "page-partial",
			slug: "partial",
			fields: {
				title: "Partial",
				summary: "",
				passages: ["One passage."],
				skipped: true,
			},
		},
	];
	const { adapter, connections } = adapterFor(raw);
	const { call } = fixture(adapter);
	const example = await call("site-intelligence/example", {});
	assert.equal(example.source, "example");
	assert.equal(example.sourceLabel, "Sample content");
	assert.equal(example.scope.collection, "pages");
	assert.deepEqual(
		example.entries.map((item) => item.id),
		["page-services", "page-partial"],
	);
	assert.equal(example.entries[0].fields.title.value, "Services");
	assert.equal(example.entries[0].passages[0].text, "WordPress hosting, updates, backups and monitoring.");
	assert.equal(example.entries[0].passages[1].text, "Speed | Fast\nSecurity | Reviewed");
	assert.equal(example.entries[1].incomplete, true);
	assert.match(example.entries[1].skippedDetails.join(" "), /unsupported content/);
	assert.deepEqual(connections, []);

	const none = fixture({ ...adapter, example: undefined });
	await assert.rejects(none.call("site-intelligence/example", {}), { status: 404 });
	const bad = adapterFor([{ id: "" }]);
	await assert.rejects(fixture(bad.adapter).call("site-intelligence/example", {}), { status: 502 });
});

test("live check reads only compatible read-only tools with server-built arguments and uses published values", async () => {
	const raw = [
		{
			id: "page-services",
			slug: "services",
			fields: { title: "Services", summary: "Managed hosting.", keywords: "hosting" },
		},
		{
			id: "page-legal",
			slug: "terms",
			fields: { template: "legal", title: "Terms" },
		},
		{
			id: "page-draft",
			slug: "draft-page",
			fields: { title: "Draft page", summary: "", keywords: "" },
		},
	];
	const { adapter, calls, closes } = adapterFor(raw, {
		list: () =>
			text({
				items: [listItem("page-services", "services"), listItem("page-legal", "terms"), listItem("page-draft", "draft-page")],
				total: 3,
			}),
		get: ({ id }) => {
			if (id === "page-services") {
				return text({
					item: publishedItem(
						"page-services",
						"services",
						{
							title: "DRAFT TITLE",
							summary: "Draft summary",
							keywords: "draft backups",
							passages: ["Draft backups passage."],
						},
						{
							draftRevisionId: "rev-draft",
							liveData: {
								title: "Services",
								summary: "Managed hosting.",
								keywords: "hosting",
								passages: ["WordPress hosting, updates, backups and monitoring."],
							},
						},
					),
				});
			}
			if (id === "page-legal") {
				return text({
					item: publishedItem("page-legal", "terms", { template: "legal", title: "Terms", passages: ["backups"] }),
				});
			}
			return text({
				item: publishedItem(
					"page-draft",
					"draft-page",
					{ title: "Draft title only", passages: ["Secret draft backups."] },
					{ draftRevisionId: "rev-unproven" },
				),
			});
		},
	});
	const { call } = fixture(adapter);
	const result = await call("site-intelligence/check", { phrase: "backups" });
	assert.equal(result.source, "live");
	assert.equal(result.status, "complete");
	assert.equal(result.phrase, "backups");
	assert.deepEqual(
		calls.map((item) => item.name),
		["content_list", "content_get", "content_get", "content_get"],
	);
	assert.deepEqual(calls[0].arguments, {
		collection: "pages",
		status: "published",
		limit: 100,
		locale: "en",
	});
	assert.deepEqual(calls[1].arguments, { collection: "pages", id: "page-services" });
	assert.deepEqual(calls[2].arguments, { collection: "pages", id: "page-legal" });
	assert.deepEqual(calls[3].arguments, { collection: "pages", id: "page-draft" });
	assert.equal(closes.length, 1);
	assert.equal(result.counts.checked, 1);
	assert.equal(result.counts.skipped, 1);
	assert.equal(result.total, 2);
	assert.equal(result.entries.length, 1);
	assert.equal(result.entries[0].label, "Services");
	assert.equal(result.entries[0].slug, "services");
	assert.equal(result.entries[0].version, "live-page-services");
	assert.equal(result.entries[0].copy.count, 1);
	assert.match(result.entries[0].copy.passages[0].text, /WordPress hosting/);
	const serialized = JSON.stringify(result);
	assert.doesNotMatch(serialized, /DRAFT TITLE|Draft summary|Draft backups|Secret draft|draft-page/);
	assert.equal(result.scope.site, origin);
});

test("live checks keep scheduled revisions out and skip entries whose published version is ambiguous", async () => {
	const { adapter } = adapterFor([], {
		list: () =>
			text({
				items: [listItem("scheduled", "scheduled"), listItem("mismatch", "mismatch"), listItem("unpublished", "draft")],
				total: 3,
			}),
		get: ({ id }) => {
			if (id === "scheduled") {
				return text({
					item: publishedItem(
						"scheduled",
						"scheduled",
						{ title: "Scheduled draft", passages: ["Draft backups."] },
						{
							draftRevisionId: "rev-scheduled",
							scheduledAt: "2027-01-01T00:00:00.000Z",
							liveData: { title: "Scheduled live", passages: ["Published backups."] },
						},
					),
				});
			}
			if (id === "mismatch") {
				return text({
					item: publishedItem("mismatch", "different-slug", {
						title: "Mismatch",
						passages: ["backups"],
					}),
				});
			}
			return text({
				item: {
					...publishedItem("unpublished", "draft", { title: "Unpublished", passages: ["backups"] }),
					status: "draft",
				},
			});
		},
	});
	const result = await fixture(adapter).call("site-intelligence/check", { phrase: "backups" });
	assert.equal(result.status, "complete");
	assert.equal(result.counts.checked, 1);
	assert.equal(result.counts.skipped, 2);
	assert.equal(result.total, 3);
	assert.equal(result.entries[0].label, "Scheduled live");
	assert.equal(result.entries[0].copy.passages[0].text, "Published backups.");
	assert.doesNotMatch(JSON.stringify(result), /Scheduled draft|Mismatch|Unpublished|different-slug/);
});

test("live checks accept integer and numeric limit schemas and pass the configured locale", async () => {
	const raw = [{ id: "a", slug: "a", fields: { title: "A" } }];
	for (const limitType of ["integer", "number"]) {
		const list = {
			...listTool,
			inputSchema: {
				...listTool.inputSchema,
				properties: { ...listTool.inputSchema.properties, limit: { type: limitType } },
			},
		};
		const { adapter, calls } = adapterFor(raw, {
			listTools: async () => ({ tools: [list, getTool] }),
			list: () => text({ items: [listItem("a", "a")], total: 1 }),
			get: ({ id }) => text({ item: publishedItem(id, "a", { title: "A", passages: ["backups"] }) }),
		});
		const result = await fixture(adapter).call("site-intelligence/check", { phrase: "backups" });
		assert.equal(result.status, "complete");
		assert.equal(result.entries.length, 1);
		assert.equal(calls[0].arguments.locale, "en");
	}
});

test("live checks skip entries outside the configured locale and future-dated published entries", async () => {
	const future = new Date(Date.now() + 86_400_000).toISOString();
	const { adapter } = adapterFor([], {
		list: () =>
			text({
				items: [
					listItem("wrong-locale", "wrong-locale"),
					listItem("missing-locale", "missing-locale"),
					listItem("future", "future"),
					listItem("current", "current"),
				],
				total: 4,
			}),
		get: ({ id }) => {
			if (id === "wrong-locale")
				return text({
					item: publishedItem(id, id, { title: "Wrong locale", passages: ["backups"] }, { locale: "fr" }),
				});
			if (id === "missing-locale")
				return text({
					item: publishedItem(id, id, { title: "Missing locale", passages: ["backups"] }, { locale: undefined }),
				});
			if (id === "future")
				return text({
					item: publishedItem(id, id, { title: "Future", passages: ["backups"] }, { publishedAt: future }),
				});
			return text({ item: publishedItem(id, id, { title: "Current", passages: ["Published backups."] }) });
		},
	});
	const result = await fixture(adapter).call("site-intelligence/check", { phrase: "backups" });
	assert.equal(result.status, "complete");
	assert.equal(result.counts.checked, 1);
	assert.equal(result.counts.skipped, 3);
	assert.equal(result.total, 4);
	assert.deepEqual(
		result.entries.map((entry) => entry.label),
		["Current"],
	);
	assert.doesNotMatch(JSON.stringify(result), /Wrong locale|Missing locale|Future/);
});

test("live checks report partial results when listed items disagree with the declared total", async () => {
	const raw = [
		{ id: "a", slug: "a", fields: { title: "A" } },
		{ id: "b", slug: "b", fields: { title: "B" } },
	];
	const { adapter } = adapterFor(raw, {
		list: () => text({ items: [listItem("a", "a"), listItem("b", "b")], total: 3 }),
		get: ({ id }) => text({ item: publishedItem(id, id, { title: id.toUpperCase(), passages: ["backups"] }) }),
	});
	const result = await fixture(adapter).call("site-intelligence/check", { phrase: "backups" });
	assert.equal(result.status, "partial");
	assert.equal(result.partialReason, "truncated");
	assert.equal(result.counts.checked, 2);
	assert.equal(result.total, 3);
	assert.equal(result.remaining, 1);
});

test("live checks paginate, bound pagination and report repeated cursors as partial results", async () => {
	const raw = [
		{ id: "a", slug: "a", fields: { title: "A" } },
		{ id: "b", slug: "b", fields: { title: "B" } },
	];
	const paged = adapterFor(raw, {
		list: (args) => {
			if (!args.cursor)
				return text({
					items: [listItem("a", "a")],
					nextCursor: "cursor-2",
					total: 2,
				});
			return text({ items: [listItem("b", "b")], total: 2 });
		},
		get: ({ id }) =>
			text({ item: publishedItem(id, id, { title: id.toUpperCase(), passages: ["backups"] }) }),
	});
	const { calls } = paged;
	const complete = await fixture(paged.adapter).call("site-intelligence/check", { phrase: "backups" });
	assert.equal(complete.status, "complete");
	assert.equal(complete.counts.checked, 2);
	assert.deepEqual(
		calls.filter((call) => call.name === "content_list").map((call) => call.arguments),
		[
			{ collection: "pages", status: "published", limit: 100, locale: "en" },
			{ collection: "pages", status: "published", limit: 100, locale: "en", cursor: "cursor-2" },
		],
	);

	const repeated = adapterFor(raw, {
		list: (args) => {
			if (!args.cursor) return text({ items: [listItem("a", "a")], nextCursor: "loop", total: 2 });
			return text({ items: [listItem("b", "b")], nextCursor: "loop", total: 2 });
		},
		get: ({ id }) =>
			text({ item: publishedItem(id, id, { title: id.toUpperCase(), passages: ["backups"] }) }),
	});
	const partial = await fixture(repeated.adapter).call("site-intelligence/check", { phrase: "backups" });
	assert.equal(partial.status, "partial");
	assert.equal(partial.partialReason, "truncated");
	assert.equal(partial.counts.checked, 2);

	const capped = adapterFor(raw, {
		list: (args) => {
			const page = Number((args.cursor ?? "0").split("-")[1] ?? 0);
			return text({
				items: [listItem("p" + page, "p" + page)],
				nextCursor: "page-" + (page + 1),
				total: 10,
			});
		},
		get: ({ id }) => text({ item: publishedItem(id, id, { title: id, passages: ["backups"] }) }),
	});
	const truncated = await fixture(capped.adapter).call("site-intelligence/check", { phrase: "backups" });
	assert.equal(truncated.status, "partial");
	assert.equal(truncated.partialReason, "truncated");
	assert.equal(truncated.counts.checked, 3);
	assert.equal(capped.calls.filter((call) => call.name === "content_list").length, 3);
});

test("live checks fail closed on permission loss and return partial results when the connection stops", async () => {
	const raw = [{ id: "a", slug: "a", fields: { title: "A" } }];
	const denied = adapterFor(raw, {
		list: () => toolError("INSUFFICIENT_SCOPE"),
	});
	await assert.rejects(
		fixture(denied.adapter).call("site-intelligence/check", { phrase: "backups" }),
		(error) => error.status === 403 && error.message === "Access changed. Reconnect to check again.",
	);
	assert.equal(denied.closes.length, 1);

	const getDenied = adapterFor(raw, {
		list: () => text({ items: [listItem("a", "a")], total: 1 }),
		get: () => toolError("UNAUTHORIZED"),
	});
	await assert.rejects(
		fixture(getDenied.adapter).call("site-intelligence/check", { phrase: "backups" }),
		(error) => error.status === 401 && /Access changed/.test(error.message),
	);

	const stopped = adapterFor(raw, {
		list: () =>
			text({
				items: [listItem("a", "a"), listItem("b", "b"), listItem("c", "c")],
				total: 3,
			}),
		get: ({ id }) => {
			if (id === "c") return toolError("INTERNAL_ERROR");
			return text({ item: publishedItem(id, id, { title: id.toUpperCase(), passages: ["backups"] }) });
		},
	});
	const partial = await fixture(stopped.adapter).call("site-intelligence/check", { phrase: "backups" });
	assert.equal(partial.status, "partial");
	assert.equal(partial.partialReason, "connection");
	assert.equal(partial.counts.checked, 2);
	assert.equal(partial.total, 3);
	assert.equal(partial.remaining, 1);
	assert.deepEqual(partial.entries.map((item) => item.label), ["A", "B"]);
	assert.equal(stopped.closes.length, 1);
});

test("live checks reject incompatible tools, missing sessions, bad input and missing content permission", async () => {
	const raw = [{ id: "a", slug: "a", fields: { title: "A" } }];
	for (const tools of [
		[otherTool],
		[listTool],
		[getTool],
		[listTool, listTool, getTool],
		[{ ...listTool, annotations: { readOnlyHint: true, destructiveHint: true } }, getTool],
		[{ ...listTool, annotations: {} }, getTool],
		[{ ...listTool, inputSchema: { ...listTool.inputSchema, required: ["collection", "status"] } }, getTool],
		[
			{
				...listTool,
				inputSchema: {
					...listTool.inputSchema,
					properties: { ...listTool.inputSchema.properties, status: { type: "string", enum: ["draft"] } },
				},
			},
			getTool,
		],
		[
			{
				...listTool,
				inputSchema: {
					...listTool.inputSchema,
					properties: { ...listTool.inputSchema.properties, limit: { type: "string" } },
				},
			},
			getTool,
		],
	]) {
		const invalid = adapterFor(raw, { listTools: async () => ({ tools }) });
		await assert.rejects(fixture(invalid.adapter).call("site-intelligence/check", { phrase: "backups" }), {
			status: 502,
		});
		assert.equal(invalid.calls.length, 0);
		assert.equal(invalid.closes.length, 1);
	}

	const none = adapterFor(raw, { session: null });
	await assert.rejects(fixture(none.adapter).call("site-intelligence/check", { phrase: "backups" }), {
		status: 503,
	});
	const wrongUser = adapterFor(raw, { userId: "someone-else" });
	await assert.rejects(fixture(wrongUser.adapter).call("site-intelligence/check", { phrase: "backups" }), {
		status: 401,
	});
	const { call } = fixture(adapterFor(raw).adapter);
	await assert.rejects(call("site-intelligence/check", { phrase: "backups" }, { user: { id: "u", role: 0 } }), {
		status: 403,
	});
	await assert.rejects(call("site-intelligence/check", { phrase: "!!!" }), { status: 400 });
	await assert.rejects(call("site-intelligence/check", { phrase: "a".repeat(81) }), { status: 400 });
	const route = createPlugin({}, { siteIntelligence: adapterFor(raw).adapter }).routes["site-intelligence/check"];
	assert.equal(route.input.safeParse({ phrase: "backups", collection: "posts" }).success, false);
	const noAdapter = createPlugin({}).routes["site-intelligence/check"];
	await assert.rejects(
		noAdapter.handler({ user, input: { phrase: "backups" }, request: { url: origin + "/" } }),
		{ status: 503 },
	);
	await assert.rejects(
		noAdapter.handler({ user, input: { phrase: "!!!" }, request: { url: origin + "/" } }),
		{ status: 400 },
	);
});

test("revalidation compares published fingerprints without returning content and fails closed on permission loss", async () => {
	const raw = [{ id: "a", slug: "a", fields: { title: "A" } }];
	let fields = { title: "A", passages: ["Daily backups."] };
	let denied = false;
	let interrupted = false;
	const { adapter, calls, closes } = adapterFor(raw, {
		list: () => text({ items: [listItem("a", "a")], total: 1 }),
		get: ({ id }) => {
			if (denied) return toolError("FORBIDDEN");
			if (interrupted) return toolError("INTERNAL_ERROR");
			return text({ item: publishedItem(id, "a", fields) });
		},
	});
	const { call } = fixture(adapter);
	const first = await call("site-intelligence/check", { phrase: "backups" });
	const entry = first.checked[0];
	const same = await call("site-intelligence/revalidate", {
		phrase: "backups",
		entries: [{ id: entry.id, fingerprint: entry.fingerprint }],
	});
	assert.deepEqual(same.changed, false);
	assert.deepEqual(same.changedIds, []);
	assert.equal(same.unverified, false);
	assert.doesNotMatch(JSON.stringify(same), /Daily backups|"title"|passages/);
	assert.deepEqual(calls.at(-1).arguments, { collection: "pages", id: "a" });

	fields = { title: "A", passages: ["Daily backup."] };
	const changed = await call("site-intelligence/revalidate", {
		phrase: "backups",
		entries: [{ id: entry.id, fingerprint: entry.fingerprint }],
	});
	assert.equal(changed.changed, true);
	assert.deepEqual(changed.changedIds, ["a"]);

	interrupted = true;
	const unverified = await call("site-intelligence/revalidate", {
		phrase: "backups",
		entries: [{ id: entry.id, fingerprint: entry.fingerprint }],
	});
	assert.equal(unverified.changed, true);
	assert.equal(unverified.unverified, true);
	assert.deepEqual(unverified.changedIds, ["a"]);

	interrupted = false;
	denied = true;
	await assert.rejects(
		call("site-intelligence/revalidate", {
			phrase: "backups",
			entries: [{ id: entry.id, fingerprint: entry.fingerprint }],
		}),
		(error) => error.status === 403 && error.message === "Access changed. Reconnect to check again.",
	);
	assert.ok(closes.length >= 4);
	const route = createPlugin({}, { siteIntelligence: adapter }).routes["site-intelligence/revalidate"];
	assert.equal(route.input.safeParse({ phrase: "backups", entries: [] }).success, false);
	assert.equal(
		route.input.safeParse({
			phrase: "backups",
			entries: [{ id: "a", fingerprint: "not-a-fingerprint" }],
		}).success,
		false,
	);
});
