import assert from "node:assert/strict";
import test from "node:test";
import { createPlugin } from "../index.mjs";
import { defaults } from "../ai-options.mjs";

const name = "@cf/example/new-reasoner";
const post = { title: "Opening day", excerpt: "The library opens.", body: "The library opens Monday." };
const numeric = (type, min, max) => ({ anyOf: [{ type, minimum: min, maximum: max }, { type: "null" }] });
const named = {
	anyOf: [
		{
			oneOf: [
				{ properties: { type: { const: "text" } } },
				{
					properties: {
						type: { enum: ["json_schema"] },
						json_schema: { required: ["name"], properties: { name: {}, schema: {}, strict: {} } },
					},
				},
			],
		},
	],
};
const fields = {
	messages: { type: "array" },
	response_format: named,
	max_completion_tokens: numeric("integer", 1, 384),
	temperature: numeric("number", 0, 0.8),
	top_k: { type: "integer", minimum: 1, maximum: 20 },
	seed: { type: "integer" },
	reasoning_effort: { anyOf: [{ type: "string", enum: ["high", "low", "none"] }, { type: "null" }], default: "high" },
	api_key: { type: "string", default: "private" },
	temperature_secret: { type: "number" },
};
const schema = (properties = fields) => ({
	input: { anyOf: [{ oneOf: [{ properties: { prompt: {}, top_p: { type: "number" } } }, { properties }] }] },
	output: { private: "secret" },
});
const meta = (efforts, mandatory = false) => [
	{ property_id: "reasoning", value: "true" },
	{
		property_id: "reasoning_effort",
		value: { supported_efforts: efforts, mandatory, default_effort: "high", default_enabled: true },
	},
	{ property_id: "vision", value: true },
	{ property_id: "function_calling", value: "true" },
	{ property_id: "context_window", value: "65536" },
];
function fixture({ model = name, properties = [], getSchema = () => schema() } = {}) {
	const inputs = [],
		lookups = [],
		kv = new Map();
	const ai = {
		models: async () => [{ name: model, task: { name: "Text Generation" }, properties }],
		schema:
			getSchema &&
			(async (id) => {
				lookups.push(id);
				return getSchema();
			}),
		async run(id, input) {
			inputs.push(input);
			const answer = input.messages[1].content.includes("Which fields") ? { view: "required" } : post;
			return { choices: [{ finish_reason: "stop", message: { content: JSON.stringify(answer) } }] };
		},
	};
	const plugin = createPlugin({}, { getAI: () => ai });
	let value;
	const context = {
		user: { id: "editor", role: 50 },
		kv: {
			get: async (key) => kv.get(key),
			set: async (k, v) => kv.set(k, v),
			getVersioned: async () => null,
			compareAndSet: async () => ({ applied: true }),
		},
		settings: {
			getVersioned: async () => (value ? { revision: "a", value } : null),
			compareAndSet: async (_, __, next) => {
				value = next;
				return { applied: true, revision: "a" };
			},
		},
	};
	const call = (path, body = {}) => {
		const route = plugin.routes[path];
		return route.handler({ ...context, input: route.input?.parse(body) ?? body });
	};
	return {
		inputs,
		lookups,
		call,
		info: () => call("settings/ai/model", { name: model }),
		refresh: () => call("settings/ai/models", { refresh: "1" }),
		check: (parameters = {}, task = "post") => call("settings/ai/test", { confirmed: true, model, task, parameters }),
		save: (parameters = {}) =>
			call("settings/ai/save", {
				revision: null,
				value: { ...defaults, overrides: { post: model }, parameters: { post: parameters } },
			}),
		generate: () => call("abilities/studio/generate-post/run", { prompt: "The library opens Monday." }),
	};
}

test("discovery uses the selected message schema, shares it with tests and generation and binds evidence to tuning", async () => {
	const f = fixture({ properties: meta(["none", "low", "high"]) });
	await f.refresh();
	assert.equal(f.lookups.length, 0);
	const info = await f.info();
	assert.equal(f.inputs.length, 0);
	assert.deepEqual(info.ranges.temperature, [0, 0.8]);
	assert.equal(info.controls.includes("top_p"), false);
	assert.ok(["temperature", "top_k", "seed", "max_tokens", "reasoning_effort"].every((k) => info.controls.includes(k)));
	assert.equal(info.capabilities.format, "named");
	assert.equal(info.capabilities.reasoning.automatic, "high");
	assert.doesNotMatch(JSON.stringify(info), /secret|private|api_key/);
	const params = { top_k: 10, seed: 24, reasoning_effort: "low", temperature: 0.5 };
	await f.check(params);
	await assert.rejects(f.save({ ...params, seed: 25 }), /Test the selected/);
	await assert.rejects(f.save({ ...params, reasoning_effort: "high" }), /Test the selected/);
	await f.save(params);
	await f.generate();
	assert.deepEqual(f.lookups, [name]);
	assert.deepEqual(
		f.inputs.map((r) => r.max_completion_tokens),
		[undefined, undefined],
	);
	for (const input of f.inputs) {
		assert.equal(input.response_format.json_schema.name, "studio_post");
		assert.equal(input.max_tokens, undefined);
		assert.equal(input.reasoning_effort, "low");
		assert.equal(input.top_k, 10);
		assert.equal(input.seed, 24);
	}
});

test("reasoning metadata distinguishes mandatory efforts, optional switches and conflicts", async () => {
	const required = fixture({ properties: meta(["none", "high", "low"], true) });
	await assert.rejects(required.check({ reasoning_effort: "none" }));
	await required.check({}, "assistant");
	assert.equal(required.inputs[0].reasoning_effort, "high");
	assert.equal(required.inputs[0].max_completion_tokens, undefined);
	const toggle = fixture({
		getSchema: () =>
			schema({
				...fields,
				reasoning_effort: undefined,
				chat_template_kwargs: { properties: { enable_thinking: { type: "boolean", default: true } } },
			}),
	});
	await toggle.check();
	await toggle.check({ reasoning_effort: "none" });
	assert.deepEqual(
		toggle.inputs.map((i) => i.chat_template_kwargs),
		[{ enable_thinking: true }, { enable_thinking: false }],
	);
	assert.equal(toggle.inputs[0].reasoning_effort, undefined);
	const conflict = fixture({ properties: meta(["medium"], true) });
	await assert.rejects(conflict.check({ reasoning_effort: "none" }));
	assert.equal(conflict.inputs.length, 0);
});

test("dual-control reasoning enables thinking for selected effort levels and disables it only for off", async () => {
	const dual = fixture({
		properties: [],
		getSchema: () =>
			schema({
				...fields,
				reasoning_effort: { anyOf: [{ type: "string", enum: ["low", "medium", "high"] }, { type: "null" }] },
				chat_template_kwargs: { properties: { enable_thinking: { type: "boolean", default: false } } },
			}),
	});
	const info = await dual.info();
	assert.deepEqual(info.capabilities.reasoning.choices, ["none", "low", "medium", "high"]);
	assert.equal(info.capabilities.reasoning.toggle, "template");
	assert.equal(info.capabilities.reasoning.automatic, "low");
	await dual.check();
	assert.deepEqual(dual.inputs[0].chat_template_kwargs, { enable_thinking: true });
	assert.equal(dual.inputs[0].reasoning_effort, "low");
	await dual.check({ reasoning_effort: "high" });
	assert.deepEqual(dual.inputs[1].chat_template_kwargs, { enable_thinking: true });
	assert.equal(dual.inputs[1].reasoning_effort, "high");
	await dual.check({ reasoning_effort: "none" });
	assert.deepEqual(dual.inputs[2].chat_template_kwargs, { enable_thinking: false });
	assert.equal(dual.inputs[2].reasoning_effort, undefined);
	const direct = fixture({
		properties: [],
		getSchema: () =>
			schema({
				...fields,
				reasoning_effort: { type: "string", enum: ["low", "high"] },
				enable_thinking: { type: "boolean", default: false },
			}),
	});
	const directInfo = await direct.info();
	assert.equal(directInfo.capabilities.reasoning.toggle, "toggle");
	await direct.check({ reasoning_effort: "high" });
	assert.equal(direct.inputs[0].enable_thinking, true);
	assert.equal(direct.inputs[0].reasoning_effort, "high");
	await direct.check({ reasoning_effort: "none" });
	assert.equal(direct.inputs[1].enable_thinking, false);
	assert.equal(direct.inputs[1].reasoning_effort, undefined);
});

test("a new catalog model can describe reasoning without an input schema, with no controls invented", async () => {
	const f = fixture({ properties: meta(["high", "low"], true), getSchema: null });
	const listing = await f.refresh();
	const [row] = listing.models;
	assert.equal(row.contextWindow, 65536);
	assert.equal(row.vision, true);
	assert.equal(row.tools, true);
	await assert.rejects(f.check({ top_p: 0.5 }));
	await f.check();
	assert.equal(f.inputs[0].reasoning_effort, undefined);
	assert.equal(f.inputs[0].max_tokens, undefined);
});

test("refresh invalidates a cached contract and old evidence, and a known name accepts updated metadata", async () => {
	let current = schema();
	const f = fixture({ model: "@cf/openai/gpt-oss-120b", getSchema: () => current });
	await f.check();
	assert.equal(f.inputs[0].reasoning_effort, "high");
	current = schema({
		messages: {},
		max_tokens: { type: "integer" },
		response_format: { properties: { type: { enum: ["json_object"] } } },
	});
	await f.refresh();
	await assert.rejects(f.save(), /Test the selected/);
	await f.check();
	assert.equal(f.inputs[1].reasoning_effort, undefined);
	assert.equal(f.inputs[1].max_tokens, undefined);
	assert.deepEqual(f.inputs[1].response_format, { type: "json_object" });
	assert.match(f.inputs[1].messages[0].content, /JSON/);
	assert.equal(f.lookups.length, 2);
});

test("out-of-range or unsupported controls are rejected before inference, including the model schema's bounds", async () => {
	const f = fixture();
	for (const parameters of [
		{ temperature: 0.9 },
		{ top_k: 21 },
		{ top_k: 1.5 },
		{ max_tokens: 385 },
		{ top_p: 0.4 },
		{ reasoning_effort: "max" },
		{ seed: 1.5 },
	])
		await assert.rejects(async () => f.check(parameters));
	await assert.rejects(f.call("settings/ai/model", { name: "@cf/not/available" }));
	assert.equal(f.inputs.length, 0);
	assert.deepEqual(f.lookups, [name]);
});

test("a messages model without a format parameter uses JSON instructions and incompatible workflows are blocked", async () => {
	const f = fixture({ getSchema: () => schema({ messages: {}, max_tokens: { type: "integer" } }) });
	await f.check();
	assert.equal(f.inputs[0].response_format, undefined);
	assert.match(f.inputs[0].messages[0].content, /JSON/);
	const unsupported = fixture({ getSchema: () => schema({ documents: {}, questions: {} }) });
	await assert.rejects(unsupported.check());
	assert.equal(unsupported.inputs.length, 0);
});

test("the binding requests only selected model metadata and falls back to a bounded official public export", async () => {
	const { nativeAI, publicSchema } = await import("../ai-binding.mjs");
	const calls = [];
	let available = true;
	const binding = {
		models: async () => [{ name, task: { name: "Text Generation" } }],
		run() {
			assert.fail("No inference during discovery");
		},
		async fetch(url, opts) {
			calls.push("binding");
			assert.equal(url.searchParams.get("model"), name);
			assert.equal(opts.method, "GET");
			return available ? Response.json({ success: true, result: schema() }) : new Response(null, { status: 404 });
		},
	};
	const publicRequest = async (url, opts) => {
		calls.push("public");
		assert.equal(url, "https://developers.cloudflare.com/workers-ai/models/new-reasoner/sync-input.json");
		assert.equal(opts.redirect, "manual");
		assert.deepEqual(Object.keys(opts.headers), ["Accept"]);
		return Response.json({
			properties: { prompt: {}, max_tokens: { type: "integer" }, temperature: { type: "number", maximum: 0.4 } },
		});
	};
	const ai = nativeAI(binding, publicRequest);
	const routes = createPlugin({}, { getAI: () => ai }).routes;
	const info = () => routes["settings/ai/model"].handler({ input: { name } });
	await routes["settings/ai/models"].handler({ input: {} });
	assert.deepEqual(calls, []);
	assert.equal((await info()).capabilities.format, "named");
	await info();
	assert.deepEqual(calls, ["binding"]);
	available = false;
	await routes["settings/ai/models"].handler({ input: { refresh: "1" } });
	assert.deepEqual((await info()).ranges.temperature, [0, 0.4]);
	assert.deepEqual(calls, ["binding", "binding", "public"]);
	for (const invalid of ["@cf/vendor/..", "vendor/private", "@cf/vendor/a?q=secret", "@cf/vendor/../other"])
		assert.equal(await publicSchema(invalid, () => assert.fail()), null);
	assert.equal(await publicSchema(name, async () => new Response("x".repeat(270000))), null);
});

test("positive temperature minimums and missing schema access never trigger unsupported controls", async () => {
	const f = fixture({ getSchema: () => schema({ ...fields, temperature: numeric("number", 0.2, 1) }) });
	await f.check({}, "assistant");
	assert.equal(f.inputs[0].temperature, undefined);
	const missing = fixture({
		getSchema: () => {
			throw Error("secret");
		},
	});
	assert.deepEqual((await missing.info()).controls, []);
	await assert.rejects(missing.check({ temperature: 0.1 }), /does not support/);
	assert.equal(missing.inputs.length, 0);
});

test("cold-start generation rediscovers saved settings without opening the admin panel", async () => {
	let schemas = 0;
	const ai = {
		models: async () => [{ name, task: "Text Generation" }],
		schema: async () => {
			schemas++;
			return schema();
		},
		run: async (id, input) => {
			assert.equal(id, name);
			assert.equal(input.reasoning_effort, "low");
			assert.equal(input.max_completion_tokens, undefined);
			assert.equal(input.top_k, 4);
			return { response: post };
		},
	};
	const value = { ...defaults, model: name, parameters: { post: { reasoning_effort: "low", top_k: 4 } } };
	const plugin = createPlugin({}, { getAI: () => ai });
	const result = await plugin.routes["abilities/studio/generate-post/run"].handler({
		input: { prompt: "Test" },
		user: { id: "admin", role: 50 },
		settings: { getVersioned: async () => ({ value, revision: "x" }) },
	});
	assert.deepEqual(result.result, post);
	assert.equal(schemas, 1);
});

test("reasoning samples and live Assistant share model token defaults and explicit limits without disabling reasoning", async () => {
	const { chooseView } = await import("../assistant.mjs");
	const { catalogService } = await import("../ai-catalog.mjs");
	const properties = meta(["none", "low", "high"]);
	const getSchema = () =>
		schema({
			...fields,
			max_completion_tokens: numeric("integer", 1, 8192),
			chat_template_kwargs: { properties: { enable_thinking: { type: "boolean", default: true } } },
		});
	for (const [parameters, effort, cap] of [
		[{}, "high", undefined],
		[{ reasoning_effort: "low" }, "low", undefined],
		[{ max_tokens: 48 }, "high", 48],
		[{ max_tokens: 4096 }, "high", 4096],
		[{ reasoning_effort: "high", max_tokens: 640 }, "high", 640],
		[{ reasoning_effort: "none" }, "none", undefined],
	]) {
		const f = fixture({ properties, getSchema });
		await f.check(parameters, "assistant");
		const [input] = f.inputs;
		assert.equal(input.reasoning_effort, effort);
		assert.equal(input.max_completion_tokens, cap);
		assert.equal(input.chat_template_kwargs, undefined);
		assert.equal(input.max_tokens, undefined);
		const calls = [];
		const ai = {
			models: async () => [{ name, task: "Text Generation", properties }],
			schema: getSchema,
			run: async (_, req) => {
				calls.push(req);
				return { response: { view: "required" } };
			},
		};
		await chooseView(() => ai, { model: name, parameters, catalog: catalogService() }, {}, "Required?");
		assert.equal(calls.length, 1);
		assert.equal(calls[0].max_completion_tokens, cap);
		assert.equal(calls[0].reasoning_effort, effort);
	}
});

test("a model schema token default applies when Maximum tokens is blank and an explicit value overrides it", async () => {
	const f = fixture({
		properties: meta(["none", "low", "high"]),
		getSchema: () =>
			schema({
				...fields,
				max_completion_tokens: { ...numeric("integer", 1, 8192), default: 1024 },
			}),
	});
	await f.check({}, "assistant");
	assert.equal(f.inputs[0].max_completion_tokens, 1024);
	await f.check({ max_tokens: 4096 }, "assistant");
	assert.equal(f.inputs[1].max_completion_tokens, 4096);
});

test("a catalog hint cannot add settings that a message schema omits or constrains", async () => {
	const f = fixture({
		properties: meta(["none", "low", "high"], true),
		getSchema: () =>
			schema({
				messages: {},
				max_tokens: { type: "integer", maximum: 240 },
				chat_template_kwargs: { properties: { enable_thinking: { type: "boolean", const: true } } },
				top_k: { type: "integer", const: 2 },
				seed: { type: "integer", readOnly: true },
			}),
	});
	const info = await f.info();
	assert.deepEqual(info.controls, ["max_tokens"]);
	for (const params of [
		{ reasoning_effort: "low" },
		{ reasoning_effort: "none" },
		{ seed: 5 },
		{ top_k: 2 },
		{ temperature: 0 },
		{ max_tokens: 241 },
	]) {
		await assert.rejects(f.check(params, "assistant"));
		await assert.rejects(f.save(params));
	}
	assert.equal(f.inputs.length, 0);
	await f.check({}, "assistant");
	const [request] = f.inputs;
	assert.equal(request.reasoning_effort, undefined);
	assert.equal(request.chat_template_kwargs, undefined);
	assert.equal(request.temperature, undefined);
	assert.equal(request.max_tokens, undefined);
});

test("failed schema lookup hides fallback tuning and rejects stale settings on a known model", async () => {
	const f = fixture({
		model: "@cf/thinkingmachines/inkling-2-small",
		properties: meta(["none", "low", "high"]),
		getSchema: () => {
			throw Error("unavailable");
		},
	});
	assert.deepEqual((await f.info()).controls, []);
	for (const params of [{ max_tokens: 64 }, { temperature: 0.2 }, { reasoning_effort: "high" }]) {
		await assert.rejects(f.check(params), /does not support/);
		await assert.rejects(f.save(params), /does not support/);
	}
	assert.equal(f.inputs.length, 0);
	await f.check({}, "assistant");
	assert.equal(f.inputs[0].temperature, undefined);
	assert.equal(f.inputs[0].reasoning_effort, undefined);
});

test("automatic never turns off reasoning and never chooses a provider default excluded by the schema", async () => {
	const f = fixture({
		properties: meta(["none", "low", "high"]),
		getSchema: () =>
			schema({ ...fields, reasoning_effort: { type: "string", enum: ["low", "none"], default: "none" } }),
	});
	const info = await f.info();
	assert.deepEqual(info.capabilities.reasoning.choices, ["none", "low"]);
	assert.equal(info.capabilities.reasoning.automatic, "low");
	await assert.rejects(f.check({ reasoning_effort: "high" }));
	await f.check();
	assert.equal(f.inputs[0].reasoning_effort, "low");
});
