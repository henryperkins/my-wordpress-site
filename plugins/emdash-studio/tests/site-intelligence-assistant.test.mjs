import assert from "node:assert/strict";
import test from "node:test";
import { createPlugin } from "../index.mjs";
import { answerSiteQuestion } from "../site-intelligence.mjs";
import { classifySiteQuestion, SITE_QUESTION_LIMITS } from "../site-questions.mjs";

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
	exampleCount: 3,
};
const reference = {
	label: "Owner reference",
	version: "v1",
	approvedText: "Only the first consultation is free. The hosting page states a 99.9% uptime target.",
	rules: [
		{
			id: "uptime",
			label: "99.9% is a target",
			approved: "The hosting page states a 99.9% uptime target.",
			detect: ["99.9%"],
			requires: ["target"],
			contradictions: ["uptime guarantee"],
		},
	],
	prohibited: [{ id: "team", label: "No team language", patterns: ["our team"], note: "One founder does the work." }],
};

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

function reader(fields) {
	return {
		passages: (fields.passages ?? []).map((value, index) => ({
			location: "Block " + (index + 1),
			field: "text",
			text: value,
		})),
		links: fields.links ?? [],
	};
}

function raw(collection, id, slug, label, fields = {}) {
	return { collection, id, slug, label, version: "v1", fields: { title: label, ...fields } };
}

function fixture({ rawEntries, live, connect = false, referenceValue = reference, assistant } = {}) {
	const calls = [];
	const connections = [];
	const state = { ...(live ?? {}) };
	const adapter = {
		scope,
		exampleLabel: "Sample content",
		liveLabel: "Published content",
		example: async () => (rawEntries ?? []).filter((item) => item.collection === "pages"),
		readEntry: reader,
		reference: referenceValue,
		links: {
			description: "pages and articles in English",
			noun: "pages and articles",
			exampleLabel: "Sample content",
			collections: [
				{
					collection: "pages",
					noun: "pages",
					label: "Pages",
					readEntry: reader,
					paths: ({ slug }) => ({ path: slug === "home" ? "/" : "/" + slug, aliases: slug === "home" ? ["/home"] : [] }),
				},
				{
					collection: "posts",
					noun: "articles",
					label: "Articles",
					readEntry: reader,
					paths: ({ slug }) => ({ path: "/blog/" + slug, aliases: [] }),
				},
			],
			example: async () => rawEntries ?? [],
		},
	};
	if (connect) {
		adapter.connect = async (userId) => {
			connections.push(userId);
			return {
				userId,
				client: {
					async listTools() {
						return { tools: [listTool, getTool] };
					},
					async callTool(request) {
						calls.push(request);
						if (request.name === "content_list") {
							const items = Object.values(state[request.arguments.collection] ?? {});
							return text({ items: items.map((item) => ({ id: item.id, slug: item.slug })), total: items.length });
						}
						if (request.name === "content_get") {
							return text({ item: state[request.arguments.collection]?.[request.arguments.id] ?? null });
						}
						throw new Error("Unexpected tool call");
					},
					async close() {},
				},
			};
		};
	}
	const plugin = createPlugin({}, { siteIntelligence: adapter, assistant });
	const call = (name, input, context = {}) =>
		plugin.routes[name].handler({
			user,
			input,
			request: { url: origin + "/_emdash/api/plugins/model-studio/" + name },
			...context,
		});
	return { adapter, plugin, call, calls, connections };
}

const sample = [
	raw("pages", "page-home", "home", "Home", { passages: ["We look after websites."], links: [{ href: "/hosting", location: "Block 1", field: "primary_cta_url" }] }),
	raw("pages", "page-services", "services", "Services", { passages: ["Managed hosting and backups."], links: [] }),
	raw("pages", "page-hosting", "hosting", "Hosting", { passages: ["Hosting and care. Daily backups."], links: [] }),
	raw("pages", "page-team", "about", "About", { passages: ["Our team can help."], links: [] }),
	raw("posts", "post-guide", "guide", "Hosting guide", { passages: ["A guide to managed hosting."], links: [] }),
];

test("site question classification supports bounded checks and rejects edits", () => {
	assert.deepEqual(classifySiteQuestion("Where do we mention backups?"), {
		site: true,
		kind: "phrase",
		phrase: "backups",
	});
	assert.deepEqual(classifySiteQuestion("Where do we mention “first consultation”?"), {
		site: true,
		kind: "phrase",
		phrase: "first consultation",
	});
	assert.deepEqual(classifySiteQuestion("Which articles could link to Hosting?"), {
		site: true,
		kind: "links",
		destination: "Hosting",
	});
	assert.deepEqual(classifySiteQuestion("Which articles could link to the Hosting page?"), {
		site: true,
		kind: "links",
		destination: "Hosting",
	});
	assert.deepEqual(classifySiteQuestion("Where is backups mentioned?"), {
		site: true,
		kind: "phrase",
		phrase: "backups",
	});
	assert.deepEqual(classifySiteQuestion("Do our pages describe the same offer?"), {
		site: true,
		kind: "consistency",
	});
	assert.equal(classifySiteQuestion("What can you check?").kind, "help");
	assert.equal(classifySiteQuestion("What else needs attention before I change this offer?").kind, "help");
	assert.equal(classifySiteQuestion("Which fields does a blog post have?").site, false);
	assert.equal(classifySiteQuestion("Publish the post").site, false);
	const edit = classifySiteQuestion("Add a link to Hosting");
	assert.equal(edit.kind, "unsupported");
	assert.match(edit.message, /can’t make changes/);
	assert.equal(classifySiteQuestion("Rewrite the homepage").kind, "unsupported");
	// Every name and example on screen works when someone types it.
	for (const question of ["Does our copy match the approved wording?", "Compare with approved wording", "approved wording"])
		assert.equal(classifySiteQuestion(question).kind, "consistency", question);
	for (const question of ["Find places to add links to Hosting", "Where could we add links to Hosting?"])
		assert.deepEqual(classifySiteQuestion(question), { site: true, kind: "links", destination: "Hosting" }, question);
	assert.match(classifySiteQuestion("Find places to add links").message, /Name a destination/);
	assert.match(classifySiteQuestion("Find a phrase").message, /Include a word/);
	assert.equal(classifySiteQuestion("Find a phrase: backups").phrase, "backups");
	// A request to change something is still refused, whichever words it uses.
	for (const question of [
		"On the services page, add links to Hosting",
		"Create a page about hosting and add links to it",
		"Change our copy to the approved wording",
	])
		assert.match(classifySiteQuestion(question).message, /can’t make changes/, question);
	assert.equal(classifySiteQuestion("Where do we mention ???").kind, "unsupported");
});

test("example site answers run phrase, link and consistency checks with interpreted scope and citations", async () => {
	const { adapter } = fixture({ rawEntries: sample });
	const phrase = await answerSiteQuestion(adapter, {
		question: "Where do we mention backups?",
		source: "example",
		userId: user.id,
		origin,
	});
	assert.equal(phrase.kind, "phrase");
	assert.equal(phrase.interpreted.phrase, "backups");
	assert.equal(phrase.source, "example");
	assert.equal(phrase.status, "complete");
	assert.equal(phrase.counts.matching, 2);
	assert.deepEqual(phrase.entries.map((entry) => entry.label), ["Hosting", "Services"]);
	assert.equal(phrase.entries[0].passages[0].location, "Block 1");
	assert.match(phrase.entries[0].passages[0].text, /backups/);
	assert.ok(phrase.entries[0].passages[0].matches[0].end > phrase.entries[0].passages[0].matches[0].start);
	assert.equal(phrase.checked, 4);

	const links = await answerSiteQuestion(adapter, {
		question: "Which articles could link to Hosting?",
		source: "example",
		userId: user.id,
		origin,
	});
	assert.equal(links.kind, "links");
	assert.equal(links.interpreted.destination.label, "Hosting");
	assert.equal(links.interpreted.topic, "Hosting");
	assert.equal(links.counts.suppressedExisting, 1);
	assert.equal(links.counts.suppressedSelf, 1);
	assert.deepEqual(links.entries.map((entry) => entry.label), ["Hosting guide", "Services"]);
	assert.equal(links.entries[0].collection, "posts");

	const anchored = await answerSiteQuestion(adapter, {
		question: "Which articles could link to /hosting#specs?",
		source: "example",
		userId: user.id,
		origin,
	});
	assert.equal(anchored.kind, "links");
	assert.equal(anchored.interpreted.destination.label, "Hosting");

	const consistency = await answerSiteQuestion(adapter, {
		question: "Check editorial consistency",
		source: "example",
		userId: user.id,
		origin,
	});
	assert.equal(consistency.kind, "consistency");
	assert.equal(consistency.interpreted.reference.label, "Owner reference");
	assert.equal(consistency.counts.findings, 1);
	assert.equal(consistency.findings[0].status, "contradictory");
	assert.equal(consistency.findings[0].entry.label, "About");
	assert.equal(consistency.findings[0].location, "Block 1");
	assert.match(consistency.findings[0].text, /Our team/);

	const help = await answerSiteQuestion(adapter, {
		question: "What can you check?",
		source: "example",
		userId: user.id,
		origin,
	});
	assert.equal(help.kind, "help");
	assert.ok(help.examples.length >= 3);

	const unknownDestination = await answerSiteQuestion(adapter, {
		question: "Which articles could link to Nonexistent?",
		source: "example",
		userId: user.id,
		origin,
	});
	assert.equal(unknownDestination.kind, "unsupported");
	assert.match(unknownDestination.message, /couldn’t find a published destination/);
	const unsupported = await answerSiteQuestion(adapter, {
		question: "What should I write next?",
		source: "example",
		userId: user.id,
		origin,
	});
	assert.equal(unsupported.kind, "unsupported");
	assert.equal(unsupported.message, SITE_QUESTION_LIMITS);
});

test("site answers bound result lists while reporting totals", async () => {
	const many = Array.from({ length: 25 }, (_, index) =>
		raw("pages", "page-" + index, "page-" + index, "Page " + String(index).padStart(2, "0"), {
			passages: ["Mentioning backups."],
		}),
	);
	const { adapter } = fixture({ rawEntries: many });
	const answer = await answerSiteQuestion(adapter, {
		question: "Where do we mention backups?",
		source: "example",
		userId: user.id,
		origin,
	});
	assert.equal(answer.entries.length, 20);
	assert.equal(answer.totalMatching, 25);
	assert.equal(answer.truncated, true);
	assert.equal(answer.counts.matching, 25);
});

test("live site answers read published content through the user-bound connection", async () => {
	const now = new Date().toISOString();
	const item = (id, slug, data) => ({
		id,
		slug,
		locale: "en",
		status: "published",
		liveRevisionId: "live-" + id,
		publishedAt: now,
		data,
	});
	const live = {
		pages: {
			"page-services": item("page-services", "services", {
				title: "Services",
				passages: ["Managed hosting and backups."],
				links: [],
			}),
			"page-hosting": item("page-hosting", "hosting", { title: "Hosting", passages: ["Hosting."], links: [] }),
		},
		posts: {},
	};
	const { adapter, connections } = fixture({ rawEntries: sample, live, connect: true });
	const answer = await answerSiteQuestion(adapter, {
		question: "Where do we mention backups?",
		source: "live",
		userId: user.id,
		origin,
	});
	assert.equal(answer.kind, "phrase");
	assert.equal(answer.source, "live");
	assert.equal(answer.entries.length, 1);
	assert.equal(answer.entries[0].label, "Services");
	assert.deepEqual(connections, [user.id]);
});

test("Assistant site route requires plugins:read, validates input, gates live content and adds no MCP tools", async () => {
	const { adapter, plugin, call, connections } = fixture({ rawEntries: sample });
	assert.equal(plugin.routes["assistant/site"].permission, "plugins:read");
	assert.deepEqual(plugin.routes["assistant/site"].methods, ["POST"]);
	assert.equal(plugin.routes["assistant/site"].request.body, "json");
	assert.ok(!Object.keys(plugin.mcp.tools).some((name) => /site-intelligence|assistant__site/.test(name)));
	const route = plugin.routes["assistant/site"];
	assert.equal(route.input.safeParse({ question: "Where do we mention backups?" }).success, false);
	assert.equal(route.input.safeParse({ question: "Where do we mention backups?", source: "example", extra: true }).success, false);
	await assert.rejects(call("assistant/site", { question: "Where do we mention backups?", source: "example" }, { user: undefined }), { status: 401 });
	const answer = await call("assistant/site", {
		question: "Where do we mention backups?",
		source: "example",
	});
	assert.equal(answer.kind, "phrase");
	assert.equal(answer.entries.length, 2);
	assert.deepEqual(connections, []);

	await assert.rejects(
		call(
			"assistant/site",
			{ question: "Where do we mention backups?", source: "live" },
			{ user: { id: "u", role: 0 } },
		),
		{ status: 403 },
	);
	await assert.rejects(
		call("assistant/site", { question: "Where do we mention backups?", source: "live" }),
		{ status: 503 },
	);

	const status = await call("assistant", {});
	assert.equal(status.site.configured, true);
	assert.equal(status.site.phrase, true);
	assert.equal(status.site.links, true);
	assert.equal(status.site.consistency, true);
	assert.equal(status.site.example, true);
	assert.equal(status.site.live, false);

	const bare = createPlugin({});
	assert.equal(bare.routes["assistant"].permission, "schema:read");
	await assert.rejects(
		bare.routes["assistant/site"].handler({
			user,
			input: { question: "Where do we mention backups?", source: "example" },
			request: { url: origin + "/" },
		}),
		{ status: 503 },
	);
});
