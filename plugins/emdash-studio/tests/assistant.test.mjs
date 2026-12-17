import assert from "node:assert/strict";
import test from "node:test";
import { createPlugin } from "../index.mjs";

const tool = {
	name: "schema_get_collection",
	description: "Read collection fields",
	inputSchema: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] },
	annotations: { readOnlyHint: true },
};
const write = { ...tool, name: "content_publish", description: "Never send this tool to AI" };
const question = "Which fields does a blog post have?";
const user = { id: "editor-1", role: 40, email: "private@example.org" };
const fields = [
	{ slug: "headline", label: "Headline", type: "string", required: true, defaultValue: "private" },
	{ slug: "story", label: "Story", type: "portableText", required: false },
	{ slug: "cover", label: "Cover", type: "image", required: false },
];
const schema = { slug: "articles", fields };
const text = (value) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
const options = { collection: "articles", titleField: "headline", bodyField: "story", excerptField: null };

function fixture({ tools = [write, tool], result = text(schema), identity = user.id, run, listTools, getAI } = {}) {
	const calls = [];
	const connections = [];
	let closed = 0;
	const client = {
		listTools: listTools ?? (async () => ({ tools })),
		async callTool(request) {
			calls.push(request);
			return result;
		},
		async close() {
			closed++;
		},
	};
	const plugin = createPlugin(options, {
		assistant: {
			source: "example",
			async connect(id) {
				connections.push(id);
				if (!identity) return null;
				return { userId: identity, client, token: "server-only" };
			},
		},
		getAI: getAI ?? (() => ({ run })),
		purge: () => assert.fail("No cache writes"),
	});
	return {
		plugin,
		calls,
		connections,
		closed: () => closed,
		ask: (value = question, ai = false, previousView) =>
			plugin.routes[ai ? "assistant/ask-ai" : "assistant/ask"].handler({
				user,
				input: { question: value, previousView },
				request: { headers: { authorization: "secret" } },
			}),
	};
}

test("private assistant rejects caller-selected tools, arguments, user identities and credentials", async () => {
	const { plugin } = fixture();
	assert.equal(plugin.routes.assistant.permission, "schema:read");
	assert.equal(plugin.routes["assistant/ask-ai"].permission, "plugins:manage");
	const route = plugin.routes["assistant/ask"];
	assert.equal(route.permission, "schema:read");
	assert.deepEqual(route.methods, ["POST"]);
	assert.equal(Object.keys(plugin.mcp.tools).length, 4);
	for (const extra of [
		{ tool: "content_create" },
		{ slug: "pages" },
		{ userId: "admin" },
		{ token: "token" },
		{ question: " " },
		{ question: "a".repeat(501) },
		{ previousView: "publish" },
	]) {
		assert.equal(route.input.safeParse({ question, ...extra }).success, false);
	}
	await assert.rejects(route.handler({ input: { question } }), { status: 401 });
});

test("uses discovered read only, custom collection and mappings, and drops non-field data", async () => {
	const { ask, calls, connections, closed } = fixture({
		listTools: async ({ cursor }) => (cursor === "page2" ? { tools: [tool] } : { tools: [write], nextCursor: "page2" }),
	});
	const answer = await ask();
	assert.equal(answer.source, "example");
	assert.equal(answer.collection, "articles");
	assert.equal(answer.view, "all");
	assert.deepEqual(
		answer.fields.map((field) => field.mapped),
		["title", "body", null],
	);
	assert.doesNotMatch(JSON.stringify(answer), /private|secret|server-only/);
	assert.deepEqual(
		(await ask("Which ones are required?")).fields.map((f) => f.slug),
		["headline"],
	);
	assert.deepEqual(
		(await ask("What about the others?", false, "required")).fields.map((f) => f.slug),
		["story", "cover"],
	);
	assert.deepEqual(
		(await ask("Which fields does Studio fill?")).fields.map((f) => f.slug),
		["headline", "story"],
	);
	assert.deepEqual(await ask("Publish the blog post"), { view: "unsupported" });
	assert.deepEqual(connections, Array(5).fill(user.id));
	assert.equal(closed(), 5);
	assert.deepEqual(calls, Array(4).fill({ name: tool.name, arguments: { slug: "articles" } }));
});

test("no access without a client bound to the current user", async () => {
	await assert.rejects(createPlugin().routes["assistant/ask"].handler({ user, input: { question } }), { status: 503 });
	for (const identity of [null, "other-user"]) {
		const { ask, calls } = fixture({ identity });
		await assert.rejects(ask(), { status: 401 });
		assert.deepEqual(calls, []);
	}
});

test("missing, ambiguous, destructive and incompatible tools are never called", async () => {
	for (const tools of [
		[write],
		[tool, tool],
		[{ ...tool, annotations: {} }],
		[{ ...tool, annotations: { readOnlyHint: true, destructiveHint: true } }],
		[{ ...tool, inputSchema: { ...tool.inputSchema, required: ["collection"] } }],
		[{ ...tool, inputSchema: { ...tool.inputSchema, properties: { slug: { type: "string", enum: ["pages"] } } } }],
	]) {
		const { ask, calls, closed } = fixture({ tools });
		await assert.rejects(ask(), { status: 502 });
		assert.deepEqual(calls, []);
		assert.equal(closed(), 1);
	}
});

test("EmDash denials and invalid results fail closed without returning raw errors", async () => {
	for (const [result, status] of [
		[{ isError: true, _meta: { code: "INSUFFICIENT_SCOPE" }, content: [{ text: "secret" }] }, 403],
		[{ isError: true, content: [{ text: "[INSUFFICIENT_PERMISSIONS] secret" }] }, 403],
		[{ isError: true, _meta: { code: "NOT_FOUND" } }, 404],
		[text({ ...schema, slug: "pages" }), 502],
		[text({ ...schema, fields: [{}] }), 502],
		[text({ ...schema, fields: [...fields, ...fields] }), 502],
		[{ content: [{ type: "text", text: "secret" }] }, 502],
	]) {
		const { ask, calls, closed } = fixture({ result });
		await assert.rejects(ask(), (error) => error.status === status && !error.message.includes("secret"));
		assert.equal(calls.length, 1);
		assert.equal(closed(), 1);
	}
	const { ask } = fixture({
		listTools: async () => {
			throw Object.assign(new Error("secret"), { status: 403 });
		},
	});
	await assert.rejects(ask(), (error) => error.status === 403 && !error.message.includes("secret"));
});

test("AI interpretation reports an unavailable Workers AI connection as 503", async () => {
	const { ask, calls, closed } = fixture({ getAI: () => null });
	await assert.rejects(
		ask(question, true),
		(error) => error.status === 503 && /Connect Workers AI/.test(error.message),
	);
	assert.deepEqual(calls, []);
	assert.equal(closed(), 1);
});

test("AI interprets the question with allowlisted metadata and cannot supply tools or facts", async () => {
	let prompt;
	const { ask, calls } = fixture({
		run: async (_, input) => {
			prompt = JSON.stringify(input.messages);
			return { response: '{"view":"required"}' };
		},
	});
	const answer = await ask("Which can't I leave blank?", true, "all");
	assert.match(prompt, /Read collection fields/);
	assert.match(prompt, /inputSchema/);
	assert.match(prompt, /previousView/);
	assert.doesNotMatch(prompt, /secret|server-only|private|editor-1|content_publish|Headline/);
	assert.deepEqual(
		answer.fields.map((f) => f.slug),
		["headline"],
	);
	assert.deepEqual(calls, [{ name: tool.name, arguments: { slug: "articles" } }]);
	for (const response of [{ view: "all", arguments: { slug: "pages" } }, { view: "content_publish" }, "secret"]) {
		const denied = fixture({ run: async () => ({ response }) });
		await assert.rejects(denied.ask(question, true), { status: 502 });
		assert.deepEqual(denied.calls, []);
	}
});
