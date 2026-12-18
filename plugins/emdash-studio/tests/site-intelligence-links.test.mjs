import assert from "node:assert/strict";
import test from "node:test";
import { createPlugin } from "../index.mjs";
import { makeEntry } from "../site-intelligence-core.mjs";
import {
	buildLinkCheck,
	linksToDestination,
	normalizePath,
	resolveSitePath,
} from "../site-intelligence-links.mjs";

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

function linkEntry({ collection = "pages", id, label, slug = id, path, links = [], passages = [], fields = {}, extra = {} }) {
	return makeEntry({
		id,
		collection,
		slug,
		label,
		version: extra.version ?? "v1",
		path: path ?? (collection === "posts" ? "/blog/" + slug : "/" + slug),
		aliases: extra.aliases ?? [],
		fields: {
			title: { available: true, value: fields.title ?? label },
			summary: { available: true, value: fields.summary ?? "" },
			keywords: { available: true, value: fields.keywords ?? "" },
		},
		passages: passages.map((text, index) => ({
			location: extra.location ?? "Block " + (index + 1) + " · " + label,
			field: "text",
			text,
		})),
		links: links.map((href) => ({ href, location: extra.location ?? "Block 1 · " + label, field: "link_url" })),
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

function rawEntry(collection, id, slug, label, fields) {
	return {
		collection,
		id,
		slug,
		label,
		version: "v1",
		fields: { title: label, ...fields },
	};
}

function reader(fields, meta) {
	if (fields.excluded) return { excluded: true };
	return {
		passages: (fields.passages ?? []).map((value, index) => ({
			location: (fields.location ?? "Block 1") + (index ? " · " + index : ""),
			field: "text",
			text: value,
		})),
		links: fields.links ?? [],
		skipped: fields.skipped === true,
		skippedDetails: fields.skipped ? ["Some text was skipped."] : [],
	};
}

function adapterFor({ raw = [], live = {}, overrides = {} } = {}) {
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
		links: {
			description: "pages and articles in English",
			noun: "pages and articles",
			excludes: "Excludes legal pages",
			exampleLabel: "Sample content",
			collections: [
				{
					collection: "pages",
					noun: "pages",
					label: "Pages",
					readEntry: reader,
					paths: ({ slug }) => (slug === "home" ? { path: "/", aliases: ["/home"] } : { path: "/" + slug, aliases: [] }),
				},
				{
					collection: "posts",
					noun: "articles",
					label: "Articles",
					readEntry: reader,
					paths: ({ slug }) => ({ path: "/blog/" + slug, aliases: [] }),
				},
			],
			example: async () => raw,
		},
		async connect(userId) {
			connections.push(userId);
			if (overrides.session === null) return null;
			return {
				userId: overrides.userId ?? userId,
				client: {
					async listTools() {
						return { tools: [listTool, getTool] };
					},
					async callTool(request) {
						calls.push(request);
						if (request.name === "content_list") {
							if (overrides.list) return overrides.list(request.arguments);
							const collection = request.arguments.collection;
							const items = Object.values(state[collection] ?? {}).filter((item) => item.status === "published");
							return text({ items: items.map((item) => ({ id: item.id, slug: item.slug })), total: items.length });
						}
						if (request.name === "content_get") {
							if (overrides.get) return overrides.get(request.arguments);
							const item = state[request.arguments.collection]?.[request.arguments.id];
							return text({ item: item ?? null });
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

test("link paths normalize anchors, queries, aliases, external URLs and schemes", () => {
	assert.equal(normalizePath("/hosting#specs"), "/hosting");
	assert.equal(normalizePath("hosting/?ref=1"), "/hosting");
	assert.equal(normalizePath("/"), "/");
	assert.equal(resolveSitePath("/hosting#specs", "/services"), "/hosting");
	assert.equal(resolveSitePath("/hosting?ref=1", "/services"), "/hosting");
	assert.equal(resolveSitePath("/home/", "/services"), "/home");
	assert.equal(resolveSitePath("#enquiry", "/consultation"), "/consultation");
	assert.equal(resolveSitePath("?service=hosting", "/contact"), "/contact");
	assert.equal(resolveSitePath("https://example.test/hosting", "/services"), null);
	assert.equal(resolveSitePath("https://lakefrontdigital.io/hosting", "/services"), null);
	assert.equal(resolveSitePath("mailto:henry@example.org", "/contact"), null);
	assert.equal(resolveSitePath("tel:+17732318020", "/contact"), null);
	assert.equal(resolveSitePath("javascript:alert(1)", "/"), null);
	assert.equal(
		linksToDestination(
			linkEntry({ id: "home", label: "Home", path: "/", links: ["/home#top"] }),
			{ id: "home", collection: "pages", path: "/", aliases: ["/home"] },
		),
		true,
	);
	assert.equal(
		linksToDestination(
			linkEntry({ id: "services", label: "Services", path: "/services", links: ["/hosting#specs"] }),
			{ id: "hosting", collection: "pages", path: "/hosting" },
		),
		true,
	);
});

test("link checks suppress existing links, aliases, self links and ambiguous entries while keeping citations", async () => {
	const entries = [
		linkEntry({ id: "home", label: "Home", path: "/", links: ["/hosting?ref=nav#specs"] }),
		linkEntry({ id: "services", label: "Services", links: ["/hosting#apps"], passages: ["Managed hosting and backups."] }),
		linkEntry({ id: "hosting", label: "Hosting", links: [], passages: ["Managed hosting and backups."] }),
		linkEntry({
			collection: "posts",
			id: "guide",
			label: "Guide to hosting",
			slug: "guide",
			links: ["https://external.example/hosting"],
			passages: ["Choose managed hosting for daily backups."],
		}),
		linkEntry({ id: "contact", label: "Contact", links: [], passages: ["Start a project."] }),
		linkEntry({
			id: "partial",
			label: "Partial",
			links: [],
			passages: ["Hosting notes."],
			extra: { incomplete: true, skippedDetails: ["Block 2 uses unsupported content"] },
		}),
	];
	const result = await buildLinkCheck({
		destination: { id: "hosting", collection: "pages", label: "Hosting", slug: "hosting", path: "/hosting", aliases: [] },
		topic: "hosting",
		entries,
		skipped: 1,
		source: "live",
		sourceLabel: "Published content",
		scope: { ...scope, site: origin },
		startedAt: "2026-12-18T10:00:00.000Z",
		checkedAt: "2026-12-18T10:00:01.000Z",
		total: 7,
	});
	assert.equal(result.mode, "links");
	assert.equal(result.topic, "hosting");
	assert.equal(result.destination.path, "/hosting");
	assert.equal(result.counts.checked, 6);
	assert.equal(result.counts.skipped, 1);
	assert.equal(result.counts.incomplete, 1);
	assert.equal(result.counts.suppressedExisting, 2);
	assert.equal(result.counts.suppressedSelf, 1);
	assert.equal(result.counts.matching, 2);
	assert.equal(result.counts.mentions, 2);
	assert.deepEqual(
		result.entries.map((entry) => entry.label),
		["Guide to hosting", "Partial"],
	);
	assert.equal(result.entries[0].collection, "posts");
	assert.equal(result.entries[0].path, "/blog/guide");
	assert.equal(result.entries[0].copy.passages[0].location, "Block 1 · Guide to hosting");
	assert.equal(
		result.entries[0].copy.passages[0].text.slice(
			result.entries[0].copy.passages[0].matches[0].start,
			result.entries[0].copy.passages[0].matches[0].end,
		),
		"hosting",
	);
	assert.equal(result.checked.find((entry) => entry.id === "home").reason, "existing");
	assert.equal(result.checked.find((entry) => entry.id === "hosting").reason, "self");
	assert.equal(result.checked.find((entry) => entry.id === "contact").reason, "none");
	assert.equal(result.checked.find((entry) => entry.id === "partial").reason, "candidate");

	// A link change changes the fingerprint so revalidation catches it.
	const before = result.checked.find((entry) => entry.id === "contact").fingerprint;
	const changed = await buildLinkCheck({
		destination: { id: "hosting", collection: "pages", label: "Hosting", slug: "hosting", path: "/hosting" },
		topic: "hosting",
		entries: entries.map((entry) =>
			entry.id === "contact" ? { ...entry, links: [{ href: "/hosting", location: "Block 1", field: "link_url" }] } : entry,
		),
		source: "live",
		scope,
		startedAt: "2026-12-18T10:00:00.000Z",
	});
	assert.notEqual(changed.checked.find((entry) => entry.id === "contact").fingerprint, before);
	assert.equal(changed.checked.find((entry) => entry.id === "contact").reason, "existing");
});

test("Site intelligence status reports link and consistency capabilities without reading content", async () => {
	const { adapter, connections } = adapterFor({ raw: [] });
	adapter.reference = {
		label: "Owner reference",
		version: "v1",
		approvedText: "Only the first consultation is free.",
		rules: [{ id: "free", label: "Free", approved: "Only the first consultation is free.", detect: ["free consultation"], requires: ["first"], contradictions: ["all consultations are free"] }],
	};
	const { call } = fixture(adapter);
	const status = await call("site-intelligence", {});
	assert.equal(status.links.configured, true);
	assert.equal(status.links.example, true);
	assert.equal(status.links.live, true);
	assert.deepEqual(status.links.collections.map((item) => item.collection), ["pages", "posts"]);
	assert.equal(status.consistency.configured, true);
	assert.equal(status.consistency.label, "Owner reference");
	assert.equal(status.consistency.version, "v1");
	assert.deepEqual(connections, []);
	const bare = await fixture(adapterFor({ raw: [] }).adapter).call("site-intelligence", {});
	assert.equal(bare.links.configured, true);
	assert.equal(bare.consistency.configured, false);
	const none = await fixture(undefined).call("site-intelligence", {});
	assert.equal(none.links.configured, false);
	assert.equal(none.consistency.configured, false);
});

test("link example normalizes pages and articles with links, paths and aliases without connecting", async () => {
	const raw = [
		rawEntry("pages", "page-home", "home", "Home", {
			links: [{ href: "/hosting", location: "Block 1 · Home", field: "primary_cta_url" }],
			passages: ["Hosting and care."],
		}),
		rawEntry("posts", "post-guide", "guide", "Hosting guide", {
			links: [{ href: "/blog/other", location: "Paragraph 1", field: "content" }],
			passages: ["A plain-English guide to managed hosting."],
		}),
	];
	const { adapter, connections } = adapterFor({ raw });
	const { call } = fixture(adapter);
	const example = await call("site-intelligence/links/example", {});
	assert.equal(example.source, "example");
	assert.equal(example.scope.description, "pages and articles in English");
	assert.deepEqual(example.entries.map((entry) => entry.collection), ["pages", "posts"]);
	assert.equal(example.entries[0].path, "/");
	assert.deepEqual(example.entries[0].aliases, ["/home"]);
	assert.equal(example.entries[0].links[0].href, "/hosting");
	assert.equal(example.entries[1].path, "/blog/guide");
	assert.equal(example.entries[1].links[0].href, "/blog/other");
	assert.deepEqual(connections, []);
	await assert.rejects(
		fixture(adapterFor({ raw }).adapter).call("site-intelligence/links/check", {
			destination: { collection: "pages", id: "missing" },
		}),
		(error) => error.status === 404 && /published destination/.test(error.message),
	);
});

test("live link destinations and checks use proven published entries across collections", async () => {
	const raw = [];
	const live = {
		pages: {
			"page-home": publishedItem("page-home", "home", {
				title: "Home",
				passages: ["We look after websites."],
				links: [{ href: "/hosting", location: "Block 1", field: "primary_cta_url" }],
			}),
			"page-hosting": publishedItem("page-hosting", "hosting", {
				title: "Hosting",
				passages: ["Managed hosting."],
				links: [],
			}),
			"page-draft": {
				...publishedItem("page-draft", "draft", { title: "Draft only", passages: ["Secret draft hosting."], links: [] }),
				status: "draft",
			},
			"page-ambiguous": publishedItem(
				"page-ambiguous",
				"ambiguous",
				{ title: "Draft overlay", passages: ["Secret overlay hosting."], links: [] },
				{ draftRevisionId: "rev-draft" },
			),
		},
		posts: {
			"post-guide": publishedItem("post-guide", "guide", {
				title: "Hosting guide",
				passages: ["Choose managed hosting for daily backups."],
				links: [],
			}),
		},
	};
	const { adapter, calls, connections, closes } = adapterFor({ live });
	const { call } = fixture(adapter);

	const listing = await call("site-intelligence/links/destinations", {});
	assert.equal(listing.source, "live");
	assert.equal(listing.status, "complete");
	assert.deepEqual(
		listing.destinations.map((item) => [item.collection, item.label, item.path]),
		[
			["pages", "Home", "/"],
			["pages", "Hosting", "/hosting"],
			["posts", "Hosting guide", "/blog/guide"],
		],
	);
	assert.doesNotMatch(JSON.stringify(listing), /Draft only|Secret draft|Draft overlay|Secret overlay/);
	assert.deepEqual(connections, [user.id]);
	assert.equal(closes(), 1);
	assert.deepEqual(calls.filter((item) => item.name === "content_list").map((item) => item.arguments.collection), ["pages", "posts"]);

	const result = await call("site-intelligence/links/check", {
		destination: { collection: "pages", id: "page-hosting" },
	});
	assert.equal(result.mode, "links");
	assert.equal(result.topic, "Hosting");
	assert.equal(result.destination.path, "/hosting");
	assert.equal(result.status, "complete");
	assert.equal(result.counts.suppressedExisting, 1);
	assert.equal(result.counts.suppressedSelf, 1);
	assert.equal(result.counts.matching, 1);
	assert.deepEqual(result.entries.map((entry) => entry.label), ["Hosting guide"]);
	assert.equal(result.entries[0].collection, "posts");
	assert.match(result.entries[0].copy.passages[0].text, /managed hosting/);
	assert.doesNotMatch(JSON.stringify(result), /Draft only|Secret draft|Draft overlay|Secret overlay/);

	const custom = await call("site-intelligence/links/check", {
		destination: { collection: "pages", id: "page-hosting" },
		topic: "websites",
	});
	assert.equal(custom.topic, "websites");
	assert.equal(custom.counts.matching, 0);
	assert.equal(custom.entries.length, 0);

	await assert.rejects(
		call("site-intelligence/links/check", { destination: { collection: "pages", id: "page-draft" } }),
		(error) => error.status === 404 && /published destination/.test(error.message),
	);
	await assert.rejects(
		call("site-intelligence/links/check", { destination: { collection: "pages", id: "page-ambiguous" } }),
		(error) => error.status === 404 && !/Draft overlay/.test(error.message),
	);
});

test("link revalidation detects changed links and drafts across collections and fails closed on permission loss", async () => {
	const live = {
		pages: {
			"page-hosting": publishedItem("page-hosting", "hosting", { title: "Hosting", passages: ["Hosting."], links: [] }),
			"page-services": publishedItem("page-services", "services", {
				title: "Services",
				passages: ["Managed hosting."],
				links: [],
			}),
		},
		posts: {
			"post-guide": publishedItem("post-guide", "guide", {
				title: "Guide",
				passages: ["Managed hosting."],
				links: [],
			}),
		},
	};
	let denied = false;
	const { adapter, calls } = adapterFor({
		live,
		overrides: {
			get(args) {
				if (denied) return toolError("FORBIDDEN");
				return text({ item: live[args.collection]?.[args.id] ?? null });
			},
		},
	});
	const { call } = fixture(adapter);
	const result = await call("site-intelligence/links/check", {
		destination: { collection: "pages", id: "page-hosting" },
	});
	const entries = result.checked.map(({ collection, id, fingerprint }) => ({ collection, id, fingerprint }));
	const same = await call("site-intelligence/links/revalidate", { entries });
	assert.equal(same.changed, false);
	assert.deepEqual(same.changedIds, []);
	assert.equal(same.unverified, false);

	live.pages["page-services"].data.links = [{ href: "/hosting", location: "Block 1", field: "link_url" }];
	const changed = await call("site-intelligence/links/revalidate", { entries });
	assert.equal(changed.changed, true);
	assert.ok(changed.changedIds.includes("page-services"));
	assert.deepEqual(
		calls.slice(-3).map((item) => item.arguments.collection),
		["pages", "pages", "posts"],
	);

	denied = true;
	await assert.rejects(call("site-intelligence/links/revalidate", { entries }), (error) => {
		return error.status === 403 && /Access changed/.test(error.message);
	});
});

test("link routes enforce permissions, strict input and no MCP tools", async () => {
	const raw = [rawEntry("pages", "page-hosting", "hosting", "Hosting", { passages: ["Hosting."], links: [] })];
	const { adapter } = adapterFor({ raw });
	const { plugin, call } = fixture(adapter);
	for (const name of [
		"site-intelligence/links/example",
		"site-intelligence/links/destinations",
		"site-intelligence/links/check",
		"site-intelligence/links/revalidate",
	]) {
		assert.equal(plugin.routes[name].permission, "plugins:read");
	}
	assert.deepEqual(plugin.routes["site-intelligence/links/example"].methods, ["GET"]);
	assert.deepEqual(plugin.routes["site-intelligence/links/destinations"].methods, ["POST"]);
	assert.equal(plugin.routes["site-intelligence/links/check"].request.body, "json");
	assert.ok(!Object.keys(plugin.mcp.tools).some((name) => name.includes("site-intelligence")));
	await assert.rejects(call("site-intelligence/links/example", {}, { user: undefined }), { status: 401 });
	await assert.rejects(
		call("site-intelligence/links/check", { destination: { collection: "pages", id: "page-hosting" } }, { user: { id: "u", role: 0 } }),
		{ status: 403 },
	);
	const route = plugin.routes["site-intelligence/links/check"];
	assert.equal(route.input.safeParse({ destination: { collection: "pages", id: "page-hosting" }, extra: true }).success, false);
	assert.equal(route.input.safeParse({ destination: { collection: "pages" } }).success, false);
	const noAdapter = createPlugin({}).routes["site-intelligence/links/example"];
	await assert.rejects(
		noAdapter.handler({ user, input: {}, request: { url: origin + "/" } }),
		{ status: 404 },
	);
});
