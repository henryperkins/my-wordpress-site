import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { createPlugin } from "../index.mjs";
import { defaults, tokenLimit } from "../ai-options.mjs";
import { fromSchema } from "../ai-capabilities.mjs";
import { taskConfig } from "../ai-preferences.mjs";
import { postSchema } from "../content.mjs";
import { classifyTurn } from "../media-view.mjs";
import { baseTheme, sameTheme } from "../theme.mjs";

const model = "@cf/example/test-model";
const post = { title: "Opening", excerpt: "The library opens.", body: "The library opens Monday." };
const schema = {
	input: {
		properties: {
			messages: { type: "array" },
			response_format: { properties: { json_schema: { required: ["name"] } } },
			max_completion_tokens: { type: "integer", minimum: 1, maximum: 1000 },
			top_k: { type: "integer", minimum: 1, maximum: 20 },
			temperature: { type: "number", minimum: 0, maximum: 1 },
		},
	},
};
const tool = {
	name: "schema_get_collection",
	description: "Read fields",
	inputSchema: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] },
	annotations: { readOnlyHint: true },
};

function memoryStore() {
	const entries = new Map();
	return {
		entries,
		async get(key) {
			return entries.get(key)?.value ?? null;
		},
		async getVersioned(key) {
			return entries.get(key) ?? null;
		},
		async set(key, value) {
			entries.set(key, { value, revision: crypto.randomUUID() });
		},
		async compareAndSet(key, expected, value) {
			if ((entries.get(key)?.revision ?? null) !== expected) return { applied: false };
			const revision = crypto.randomUUID();
			entries.set(key, { value, revision });
			return { applied: true, revision };
		},
	};
}

function exampleAssistant() {
	return {
		source: "example",
		async connect(userId) {
			return {
				userId,
				client: {
					async listTools() {
						return { tools: [tool] };
					},
					async callTool() {
						return {
							content: [
								{
									type: "text",
									text: JSON.stringify({
										slug: "posts",
										fields: [{ slug: "title", label: "Title", type: "string", required: true }],
									}),
								},
							],
						};
					},
					async close() {},
				},
			};
		},
	};
}

function fixture({ ai, assistant, value, revision = null, options = {} } = {}) {
	const settings = memoryStore();
	const kv = memoryStore();
	if (value !== undefined) settings.entries.set("workers-ai", { value, revision });
	const plugin = createPlugin(options, { getAI: () => ai ?? null, assistant, purge: async () => {} });
	const call = async (path, input = {}, user = { id: "admin", role: 50 }) => {
		const route = plugin.routes[path];
		const parsed = route.input ? route.input.parse(input) : input;
		return route.handler({ settings, kv, user, input: parsed });
	};
	return { plugin, settings, kv, call };
}

test("live inference uses stale catalog rows and caches direct schema lookups", async () => {
	let fail = false;
	let schemaCalls = 0;
	const inputs = [];
	const ai = {
		models: async () => {
			if (fail) throw Object.assign(new Error("denied"), { status: 403 });
			return [{ name: model, task: { name: "Text Generation" } }];
		},
		schema: async () => {
			schemaCalls++;
			return schema;
		},
		run: async (_id, input) => {
			inputs.push(input);
			return { response: post };
		},
	};
	const value = {
		...defaults,
		overrides: { post: model },
		parameters: { post: { top_k: 4, temperature: 0.5 } },
	};
	const stale = fixture({ ai, value, revision: "r1" });
	await stale.call("settings/ai/models");
	fail = true;
	assert.equal((await stale.call("settings/ai/models", { refresh: "1" })).stale, true);
	assert.deepEqual((await stale.call("abilities/studio/generate-post/run", { prompt: "Brief" })).result, post);
	assert.equal(inputs.at(-1).top_k, 4);
	assert.equal(schemaCalls, 1);

	let coldSchemaCalls = 0;
	const coldAi = {
		models: async () => {
			throw Object.assign(new Error("denied"), { status: 403 });
		},
		schema: async () => {
			coldSchemaCalls++;
			return schema;
		},
		run: async (_id, input) => {
			assert.equal(input.top_k, 4);
			return { response: post };
		},
	};
	const cold = fixture({ ai: coldAi, value, revision: "r1" });
	assert.deepEqual((await cold.call("abilities/studio/generate-post/run", { prompt: "Brief" })).result, post);
	assert.deepEqual((await cold.call("abilities/studio/generate-post/run", { prompt: "Brief" })).result, post);
	assert.equal(coldSchemaCalls, 1);
	await cold.call("settings/ai/models", { refresh: "1" });
	assert.deepEqual((await cold.call("abilities/studio/generate-post/run", { prompt: "Brief" })).result, post);
	assert.equal(coldSchemaCalls, 2);
});

test("live inference rejects fresh catalog rows marked unsupported or retired", async () => {
	for (const item of [
		{ name: model, task: { name: "Text Generation" }, tags: ["moderation"] },
		{ name: model, task: { name: "Text Generation" }, deprecated: true },
	]) {
		let runs = 0;
		const ai = {
			models: async () => [item],
			schema: async () => schema,
			run: async () => {
				runs++;
				return { response: post };
			},
		};
		const f = fixture({ ai, value: { ...defaults, overrides: { post: model } } });
		await assert.rejects(f.call("abilities/studio/generate-post/run", { prompt: "Brief" }), { status: 400 });
		assert.equal(runs, 0);
	}
});

test("corrupted settings fail closed on inference, tests and status but remain recoverable", async () => {
	let runs = 0;
	const ai = {
		run: async () => {
			runs++;
			return { response: post };
		},
	};
	const f = fixture({ ai });
	f.settings.entries.set("workers-ai", { value: { enabled: "yes" }, revision: "bad" });

	const status = await f.call("ai/status");
	assert.equal(status.enabled, false);
	assert.equal(status.ready, false);
	const theme = await f.call("abilities/studio/get-theme/run");
	assert.equal(theme.result.ready, false);
	const settings = await f.call("settings/ai");
	assert.equal(settings.invalid, true);
	assert.deepEqual(settings.value, defaults);
	assert.equal(settings.revision, "bad");

	await assert.rejects(f.call("abilities/studio/generate-post/run", { prompt: "Brief" }), { status: 500 });
	await assert.rejects(f.call("abilities/studio/generate-theme/run", { prompt: "Brief" }), { status: 500 });
	await assert.rejects(
		f.call("settings/ai/test", { model, task: "post", parameters: {}, confirmed: true }),
		{ status: 500 },
	);
	await assert.rejects(taskConfig({ settings: f.settings }, { model }, "post"), { status: 500 });
	assert.equal(runs, 0);

	const saved = await f.call("settings/ai/save", { revision: "bad", value: defaults });
	assert.notEqual(saved.revision, "bad");
	assert.equal((await f.call("ai/status")).enabled, true);
	assert.equal((await f.call("ai/status")).ready, true);
	assert.equal((await f.call("abilities/studio/get-theme/run")).result.ready, true);
});

test("re-enabling Workers AI preserves unchanged tuning without catalog validation", async () => {
	const value = {
		...defaults,
		enabled: false,
		overrides: { post: model },
		parameters: { post: { temperature: 0.3 } },
	};
	const f = fixture({ ai: null, value, revision: "r1" });
	const enabled = await f.call("settings/ai/save", { value: { ...value, enabled: true }, revision: "r1" });
	assert.equal(enabled.value.enabled, true);
	assert.deepEqual(enabled.value.parameters, value.parameters);
	assert.notEqual(enabled.revision, "r1");
});

test("schema extraction keeps defaults, prompt capabilities, explicit fields and large integer bounds", async () => {
	const withDefault = fromSchema({
		input: {
			properties: {
				messages: {},
				response_format: { type: "object" },
				max_tokens: { type: "integer", minimum: 1, maximum: 100, default: 64 },
			},
		},
	});
	assert.equal(withDefault.capabilities.defaults.max_tokens, 64);
	assert.equal(tokenLimit(withDefault, {}), 64);

	const nullable = fromSchema({
		input: {
			properties: {
				messages: {},
				max_tokens: {
					anyOf: [
						{ type: "integer", minimum: 1, maximum: 100, default: 42 },
						{ type: "null" },
					],
				},
			},
		},
	});
	assert.equal(nullable.capabilities.defaults.max_tokens, 42);

	const large = fromSchema({
		input: {
			properties: {
				messages: {},
				max_tokens: { type: "integer", minimum: 1, maximum: 18446744073709551615 },
				seed: { type: "integer", maximum: 9223372036854775807 },
			},
		},
	});
	assert.ok(large.controls.includes("max_tokens"));
	assert.ok(large.controls.includes("seed"));
	assert.equal(large.ranges.max_tokens[1], Number.MAX_SAFE_INTEGER);
	assert.equal(large.ranges.seed[1], Number.MAX_SAFE_INTEGER);

	const preserved = fromSchema(
		{
			publicPrompt: true,
			input: {
				properties: {
					prompt: {},
					max_tokens: { type: "integer", minimum: 1, maximum: 100 },
				},
			},
		},
		undefined,
		{ format: "named", tokens: "max_completion_tokens" },
	);
	assert.equal(preserved.capabilities.format, "named");
	assert.equal(preserved.capabilities.tokens, "max_completion_tokens");
	assert.deepEqual(preserved.ranges.max_tokens, [1, 100]);

	const explicit = fromSchema(
		{
			publicPrompt: true,
			input: {
				properties: {
					prompt: {},
					max_completion_tokens: { type: "integer", minimum: 1, maximum: 64 },
					response_format: { properties: { type: { enum: ["json_object"] } } },
				},
			},
		},
		undefined,
		{ format: "named", tokens: "max_tokens" },
	);
	assert.equal(explicit.capabilities.format, "object");
	assert.equal(explicit.capabilities.tokens, "max_completion_tokens");
	assert.deepEqual(explicit.ranges.max_tokens, [1, 64]);

	const { nativeAI } = await import("../ai-binding.mjs");
	const named = "@cf/google/gemma-4-26b-a4b-it";
	const binding = {
		models: async () => [{ name: named, task: { name: "Text Generation" } }],
		run() {
			assert.fail("No inference during discovery");
		},
		fetch: async () => new Response(null, { status: 404 }),
	};
	const publicRequest = async () =>
		Response.json({
			properties: {
				prompt: {},
				max_tokens: { type: "integer", minimum: 1, maximum: 100 },
				temperature: { type: "number", maximum: 0.4 },
			},
		});
	const publicPlugin = createPlugin({}, { getAI: () => nativeAI(binding, publicRequest) });
	await publicPlugin.routes["settings/ai/models"].handler({ input: {} });
	const info = await publicPlugin.routes["settings/ai/model"].handler({ input: { name: named } });
	assert.equal(info.capabilities.format, "named");
	assert.equal(info.capabilities.tokens, "max_completion_tokens");
	assert.deepEqual(info.ranges.max_tokens, [1, 100]);
});

test("provider failures near the test timeout are not misreported as timeouts", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
	const ai = {
		models: async () => [{ name: model, task: { name: "Text Generation" } }],
		schema: async () => schema,
		run: async () => {
			throw Object.assign(new Error("bad request"), { status: 400 });
		},
	};
	const f = fixture({ ai });
	const originalSet = f.kv.set.bind(f.kv);
	f.kv.set = async (key, value) => {
		t.mock.timers.tick(46000);
		return originalSet(key, value);
	};
	await assert.rejects(
		f.call("settings/ai/test", { model, task: "post", parameters: {}, confirmed: true }),
		(error) => error.status === 502 && /rejected the request/.test(error.message),
	);
});

test("live generation and Assistant enforce timeouts and surface completion failures", async (t) => {
	for (const [result, pattern] of [
		[{ choices: [{ finish_reason: "length", message: { content: "{}" } }] }, /token limit/i],
		[{ choices: [{ message: { refusal: "no", content: "{}" } }] }, /refused/i],
	]) {
		const generated = fixture({ ai: { run: async () => result } });
		await assert.rejects(
			generated.call("abilities/studio/generate-post/run", { prompt: "Brief" }),
			(error) => error.status === 502 && pattern.test(error.message),
		);
	}
	const assistant = fixture({
		ai: { run: async () => ({ choices: [{ finish_reason: "length", message: { content: "{}" } }] }) },
		assistant: exampleAssistant(),
	});
	await assert.rejects(
		assistant.call("assistant/ask-ai", { question: "Which fields does a blog post have?" }),
		(error) => error.status === 502 && /token limit/i.test(error.message),
	);

	t.mock.timers.enable({ apis: ["setTimeout"], now: Date.now() });
	let signal;
	const hanging = fixture({
		ai: {
			run: async (_model, _input, options) => {
				signal = options?.signal;
				return new Promise(() => {});
			},
		},
	});
	const assertion = assert.rejects(hanging.call("abilities/studio/generate-post/run", { prompt: "Brief" }), {
		status: 504,
	});
	while (!signal) await new Promise((resolve) => setImmediate(resolve));
	t.mock.timers.tick(45000);
	await assertion;
	assert.equal(signal.aborted, true);
});

test("plain-text validation allows placeholders and emails but rejects slash-separated markup", () => {
	const text = "Contact <hello@example.com> or visit <https://example.com> for <your-domain>.";
	assert.equal(postSchema.safeParse({ title: "Placeholder", excerpt: text, body: text }).success, true);
	for (const bad of ["<img/onerror=1>", "<svg/onload=1>", "<img src=x>", "<script>alert(1)</script>", "<!-- x -->"]) {
		assert.equal(postSchema.safeParse({ title: bad, excerpt: "ok", body: "ok" }).success, false);
	}
});

test("theme comparison ignores hex case and property order", () => {
	const a = { ...baseTheme, canvas: "#FFF9EE", ink: "#102434", link: "#184C20" };
	const b = {
		space: baseTheme.space,
		type: baseTheme.type,
		link: "#184c20",
		ink: "#102434",
		canvas: "#fff9ee",
	};
	assert.equal(sameTheme(a, b), true);
	assert.equal(sameTheme(a, { ...b, ink: "#102435" }), false);
});

test("catalog normalizes structured price properties", async () => {
	const ai = {
		models: async () => [
			{
				name: model,
				task: { name: "Text Generation" },
				properties: [
					{
						property_id: "price",
						value: [{ currency: "USD", price: 0.15, unit: "per million tokens" }],
					},
				],
			},
		],
	};
	const f = fixture({ ai });
	const listing = await f.call("settings/ai/models");
	assert.match(listing.models[0].price, /USD/);
	assert.match(listing.models[0].price, /0\.15/);
	assert.match(listing.models[0].price, /per million tokens/);
});

test("field questions with details, previews, numbers and demonstratives stay field questions", async () => {
	for (const question of [
		"Give me details about post fields",
		"Give me details about these fields",
		"Give me details about these 3 fields",
		"Give me a preview of the post fields",
		"Which 3 fields does Studio fill?",
	]) {
		assert.equal(classifyTurn(question, "fields"), "fields", question);
	}
	for (const question of [
		"Show required fields and the second result",
		"Which are required fields and show the second one?",
		"Show post fields and images",
		"Can I use it in a post field?",
	]) {
		assert.equal(classifyTurn(question, "fields"), "clarify", question);
	}
	const f = fixture({ assistant: exampleAssistant() });
	assert.equal((await f.call("assistant/ask", { question: "Give me details about these fields" })).view, "all");
	assert.equal((await f.call("assistant/ask", { question: "Which 3 fields does Studio fill?" })).view, "mapped");
});

test("package exports expose declarations for root and admin entrypoints", () => {
	const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
	assert.equal(pkg.exports["."].types, "./index.d.mts");
	assert.equal(pkg.exports["./admin"].types, "./admin.d.mts");
	assert.ok(pkg.files.includes("admin.d.mts"));
	assert.ok(pkg.files.includes("brief-review.jsx"));
	assert.ok(pkg.files.includes("page-panel.jsx"));
	assert.equal(existsSync(new URL("../admin.d.mts", import.meta.url)), true);
	const verification = readFileSync(
		new URL("../../../docs/verification/2026-12-13-model-studio/README.md", import.meta.url),
		"utf8",
	);
	assert.doesNotMatch(verification, /2,048-token sample limit/);
	assert.match(verification, /Task examples and limits/);
});
