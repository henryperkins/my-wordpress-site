import test from "node:test";
import assert from "node:assert/strict";
import { createPlugin } from "../index.mjs";
import { defaults, tasks } from "../ai-options.mjs";
import { defaultModel } from "../generate.mjs";
import { themeExample } from "../examples.mjs";
import { baseTheme } from "../theme.mjs";

const small = "@cf/meta/llama-3-8b-instruct";
const alternate = "@hf/nousresearch/hermes-2-pro-mistral-7b";
const experimental = "@cf/vendor/new-chat";
const image = "@cf/example/paint";
const retired = "@cf/example/retired";
const model = (name, task = "Text Generation") => ({
	name,
	task: { name: task },
	id: "internal-id",
	secret: "secret token",
});
const models = [
	model(defaultModel),
	model(small),
	model(alternate),
	model(experimental),
	model(image, "Text-to-Image"),
	{ ...model(retired), deprecated: true },
];
const post = { title: "Example", excerpt: "Example lead", body: "Example body" };
const input = { model: small, task: "post", confirmed: true, parameters: {} };

function store() {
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
			await this.set(key, value);
			return { applied: true, revision: entries.get(key).revision };
		},
	};
}

function fixture({ list = async () => models, run, schema, offline = false, options = {} } = {}) {
	const settings = store(),
		kv = store(),
		calls = [];
	const ai = {
		models: list,
		schema,
		async run(name, body, opts) {
			calls.push({ name, body });
			if (run) return run(name, body, opts);
			const fields = body.response_format.json_schema.properties;
			return { response: fields.view ? { view: "required" } : fields.title ? post : baseTheme };
		},
	};
	const plugin = createPlugin(options, {
		getAI: () => (offline ? null : ai),
		assistant: {
			source: "example",
			async connect(userId) {
				return {
					userId,
					client: {
						async listTools() {
							return {
								tools: [
									{
										name: "schema_get_collection",
										description: "Read fields",
										inputSchema: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] },
										annotations: { readOnlyHint: true },
									},
								],
							};
						},
						async callTool() {
							return { content: [{ type: "text", text: JSON.stringify({ slug: "posts", fields: [] }) }] };
						},
						async close() {},
					},
				};
			},
		},
	});
	async function call(path, body = {}, id = "admin") {
		const route = plugin.routes[path];
		const input = route.input ? route.input.parse(body) : body;
		return route.handler({ settings, kv, user: { id, role: 50 }, input });
	}
	return {
		plugin,
		call,
		kv,
		settings,
		calls,
		save: (value, revision = null) => call("settings/ai/save", { value, revision }),
		check: (changes = {}) => call("settings/ai/test", { ...input, ...changes }),
		generate: (kind) => call("abilities/studio/generate-" + kind + "/run", { prompt: "Test prompt" }),
	};
}

test("only private administrator routes can browse, test or configure AI", async () => {
	const { plugin, call, calls, settings } = fixture();
	for (const key of [
		"settings/ai",
		"settings/ai/models",
		"settings/ai/model",
		"settings/ai/save",
		"settings/ai/test",
	]) {
		const route = plugin.routes[key];
		assert.equal(route.permission, "plugins:manage");
		assert.ok(!route.public);
		assert.deepEqual(route.methods, [/save|test/.test(key) ? "POST" : "GET"]);
		assert.ok(!Object.values(plugin.mcp.tools).some((tool) => tool.route === key));
	}
	assert.equal(plugin.routes["ai/status"].permission, "plugins:read");
	const status = plugin.routes["ai/status"].handler;
	const reader = await status({ settings, user: { id: "editor", role: 40 } });
	assert.equal(reader.canManage, false);
	assert.equal((await call("ai/status")).canManage, true);
	assert.deepEqual(Object.keys(reader).sort(), ["canManage", "enabled", "models", "ready"]);
	assert.equal((await call("settings/ai")).revision, null);
	assert.deepEqual((await call("settings/ai")).value, defaults);
	assert.equal(settings.entries.size, 0);
	assert.equal(calls.length, 0);
});

test("catalog pages, deduplicates, caches, filters private metadata, and handles failed refresh", async () => {
	const pages = [];
	const { call, calls } = fixture({
		list: async ({ page, per_page }) => {
			pages.push(page);
			if (pages.length > 2) throw Object.assign(new Error("secret token"), { status: 403 });
			return page === 1
				? Array.from({ length: per_page }, (_, i) => model("@cf/example/m" + i))
				: [model("@cf/example/m1"), ...models];
		},
	});
	const first = await call("settings/ai/models");
	assert.equal(first.models.length, 106);
	assert.doesNotMatch(JSON.stringify(first), /secret token/);
	assert.deepEqual(
		first.models.slice(-6).map((m) => m.support),
		["supported", "supported", "supported", "test", "unsupported", "retired"],
	);
	assert.deepEqual(await call("settings/ai/models"), first);
	assert.deepEqual(pages, [1, 2]);
	const stale = await call("settings/ai/models", { refresh: "1" });
	assert.equal(stale.issue, "denied");
	assert.equal(stale.stale, true);
	assert.deepEqual(stale.models, first.models);
	await assert.rejects(call("settings/ai/test", input), { status: 503 });
	await assert.rejects(call("settings/ai/save", { revision: null, value: { ...defaults, model: small } }), {
		status: 503,
	});
	assert.equal(calls.length, 0);
});

test("repeated catalog pages are bounded and flagged as incomplete", async () => {
	let count = 0;
	const { call } = fixture({
		list: async () => {
			count++;
			return Array(100).fill(model(small));
		},
	});
	assert.equal((await call("settings/ai/models")).issue, "partial");
	assert.equal(count, 2);
});

test("request-time resolution uses site default, dashboard default, task overrides, tuning and restore", async () => {
	const { call, generate, calls, save, settings } = fixture({ options: { model: alternate } });
	await generate("post");
	assert.equal(calls[0].name, alternate);
	const value = {
		...defaults,
		model: small,
		overrides: { post: defaultModel, assistant: alternate },
		parameters: { post: { temperature: 0.4, top_p: 0.8, max_tokens: 300 }, assistant: { max_tokens: 40 } },
	};
	const result = await save(value);
	assert.deepEqual(await settings.get("workers-ai"), value);
	assert.deepEqual((await call("ai/status")).models, { post: defaultModel, assistant: alternate, theme: small });
	assert.equal((await call("abilities/studio/get-theme/run")).result.model, small);
	await generate("post");
	await generate("theme");
	await call("assistant/ask-ai", { question: "Which are required?" });
	assert.deepEqual(
		calls.slice(1).map((c) => c.name),
		[defaultModel, small, alternate],
	);
	assert.equal(calls[1].body.max_tokens, 300);
	assert.equal(calls[1].body.temperature, 0.4);
	assert.equal(calls[1].body.top_p, 0.8);
	assert.equal(calls[2].body.temperature, undefined);
	assert.equal(calls[3].body.max_tokens, 40);
	await assert.rejects(save(defaults), { status: 409 });
	assert.deepEqual(await settings.get("workers-ai"), value);
	await save(defaults, result.revision);
	await generate("theme");
	assert.equal(calls.at(-1).name, alternate);
});

test("global off disables every inference route, including model tests, and leaves local questions available", async () => {
	const { save, call, generate, check, calls } = fixture();
	await save({ ...defaults, enabled: false });
	assert.equal((await call("abilities/studio/get-theme/run")).result.ready, false);
	for (const task of ["post", "theme"]) await assert.rejects(generate(task), { status: 403 });
	await assert.rejects(call("assistant/ask-ai", { question: "Fields?" }), { status: 403 });
	await assert.rejects(check(), { status: 403 });
	assert.equal((await call("assistant/ask", { question: "Fields?" })).view, "all");
	assert.equal(calls.length, 0);
});

test("offline mode still permits disabling and restoring without catalog access", async () => {
	const { call, save, check, calls } = fixture({ offline: true });
	assert.equal((await call("settings/ai")).source, "offline");
	assert.equal((await call("settings/ai/models")).issue, "offline");
	await assert.rejects(check(), { status: 503 });
	await assert.rejects(save({ ...defaults, model: small }), { status: 503 });
	const disabled = await save({ ...defaults, enabled: false });
	await save(defaults, disabled.revision);
	assert.equal(calls.length, 0);
});

test("invalid inputs, non-text models, missing confirmations and unknown settings never reach inference or storage", async () => {
	const { check, calls, save, settings } = fixture();
	for (const changes of [
		{ confirmed: false },
		{ prompt: "secret" },
		{ task: "publish" },
		{ token: "secret" },
		{ model: image },
		{ model: retired },
		{ model: "@cf/missing/name" },
		{ model: "@cf/../token" },
		{ parameters: { top_p: 2 } },
		{ parameters: { max_tokens: 0 } },
		{ parameters: { stream: true } },
	])
		await assert.rejects(check(changes));
	for (const extra of [
		{ model: image },
		{ model: retired },
		{ model: "@cf/not/listed" },
		{ overrides: { post: image } },
		{ parameters: { assistant: { temperature: 4 } } },
		{ parameters: { post: { max_tokens: 1.5 } } },
		{ token: "secret" },
	])
		await assert.rejects(save({ ...defaults, ...extra }));
	assert.equal(calls.length, 0);
	assert.equal(settings.entries.size, 0);
});

test("an unknown text model needs a fresh successful check for the exact caller and task", async () => {
	const { check, call, save, calls, settings, kv } = fixture({ options: { voice: "SECRET VOICE" } });
	const value = { ...defaults, overrides: { post: experimental } };
	await assert.rejects(save(value), /Test the selected/);
	const evidence = await check({ model: experimental });
	assert.equal(evidence.task, "post");
	assert.equal(settings.entries.size, 0);
	assert.doesNotMatch(JSON.stringify(calls), /SECRET VOICE/);
	assert.equal("max_tokens" in calls[0].body, false);
	await assert.rejects(check(), { status: 429 });
	await assert.rejects(call("settings/ai/save", { value, revision: null }, "other"), /Test the selected/);
	await assert.rejects(save({ ...defaults, overrides: { theme: experimental } }), /Test the selected/);
	await save(value);
	assert.ok(!kv.entries.has("state:theme"));
	assert.equal(calls.length, 1);
});

test("all three tests validate synthetic outputs and sanitize upstream errors without writing settings", async () => {
	for (const task of tasks) {
		const ok = fixture();
		const check = await ok.check({ task });
		assert.equal(check.task, task);
		assert.equal(ok.calls.length, 1);
		assert.equal(ok.settings.entries.size, 0);
		for (const run of [
			() => ({ response: { unrecognized: "secret" } }),
			() => {
				throw new Error("secret token");
			},
		]) {
			const failed = fixture({ run });
			await assert.rejects(failed.check({ task }), (e) => e.status === 502 && !e.message.includes("secret"));
			assert.equal(failed.settings.entries.size, 0);
			const record = (await failed.call("settings/ai")).checks[task];
			assert.equal(record.passed, false);
			assert.doesNotMatch(JSON.stringify(record), /secret/);
		}
	}
});

test("disabling preserves assignments and enabling can be saved as its own step", async () => {
	const { save, check, settings, calls } = fixture();
	const configured = { ...defaults, overrides: { post: experimental } };
	await check({ model: experimental });
	const saved = await save(configured);
	const count = calls.length;
	const disabled = await save({ ...configured, enabled: false }, saved.revision);
	assert.equal(disabled.value.enabled, false);
	const enabled = await save({ ...configured, enabled: true }, disabled.revision);
	assert.equal(enabled.value.enabled, true);
	assert.equal(calls.length, count);
	assert.deepEqual(await settings.get("workers-ai"), configured);
});

test("chat completions use the binding's named schema and require checks for the exact tuning", async () => {
	const chat = "@cf/google/gemma-4-26b-a4b-it";
	const { check, save, generate, calls, settings, kv } = fixture({
		list: async () => [model(chat, "Multimodal")],
		run: () => ({ choices: [{ message: { content: JSON.stringify(post) } }] }),
	});
	const value = {
		...defaults,
		overrides: { post: chat },
		parameters: { post: { temperature: 0.25, max_tokens: 512 } },
	};
	await check({ model: chat, parameters: value.parameters.post });
	const body = calls[0].body;
	assert.equal(body.response_format.json_schema.name, "studio_post");
	assert.deepEqual(body.response_format.json_schema.schema.required, ["title", "excerpt", "body"]);
	assert.equal(body.max_completion_tokens, 512);
	assert.equal(body.max_tokens, undefined);
	await assert.rejects(save({ ...value, parameters: { post: { temperature: 0.2 } } }), /Test the selected/);
	const evidence = await kv.get("ai-check:admin:post");
	for (const mismatch of [{ source: "rest" }, { at: Date.now() - 86400000 }]) {
		await kv.set("ai-check:admin:post", { ...evidence, ...mismatch });
		await assert.rejects(save(value), /Test the selected/);
	}
	await kv.set("ai-check:admin:post", evidence);
	assert.equal(settings.entries.size, 0);
	await save(value);
	assert.deepEqual((await generate("post")).result, post);
	assert.equal(calls.at(-1).body.max_completion_tokens, 512);
});

test("token limits above 2048 follow the model schema range", async () => {
	const { check, save, calls, settings } = fixture({
		schema: async () => ({
			input: {
				properties: {
					messages: { type: "array" },
					response_format: { type: "object" },
					max_tokens: { type: "integer", minimum: 1, maximum: 8192 },
				},
			},
		}),
		run: () => ({ response: post }),
	});
	await check({ model: experimental, parameters: { max_tokens: 4096 } });
	assert.equal(calls[0].body.max_tokens, 4096);
	await assert.rejects(check({ model: experimental, parameters: { max_tokens: 8193 } }), /range/);
	const value = { ...defaults, overrides: { post: experimental }, parameters: { post: { max_tokens: 4096 } } };
	const saved = await save(value);
	assert.deepEqual(saved.value, value);
	assert.deepEqual(await settings.get("workers-ai"), value);
});

test("late conflicts at compare-and-set never overwrite a concurrent admin change", async () => {
	const { settings, save } = fixture();
	const other = { ...defaults, enabled: false };
	const swap = settings.compareAndSet.bind(settings);
	settings.compareAndSet = async (key, revision, next) => {
		await settings.set(key, other);
		return swap(key, revision, next);
	};
	await assert.rejects(save({ ...defaults, model: small }), { status: 409 });
	assert.deepEqual(await settings.get("workers-ai"), other);
});

test("later failures revoke recent checks and expose no provider response, credentials or instructions", async () => {
	for (const status of [401, 403, 429, 500]) {
		let fail = false;
		const { check, kv, call, save, calls } = fixture({
			run: () => {
				if (fail) throw Object.assign(new Error("provider secret"), { status });
				return { response: post };
			},
		});
		assert.equal((await check()).passed, true);
		await kv.set("ai-test-limit:admin", 0);
		fail = true;
		await assert.rejects(
			check(),
			(e) => e.status === { 401: 403, 403: 403, 429: 429, 500: 502 }[status] && !e.message.includes("secret"),
		);
		const { checks, value } = await call("settings/ai");
		assert.equal(checks.post.passed, false);
		assert.doesNotMatch(JSON.stringify(checks), /provider|secret|Example/);
		assert.deepEqual(value, defaults);
		await assert.rejects(save({ ...defaults, overrides: { post: small } }), /Test the selected/);
		assert.equal(calls.length, 2);
	}
});

test("a timed-out sample aborts once without retries or configuration changes", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
	let notify;
	const started = new Promise((resolve) => {
		notify = resolve;
	});
	const { check, calls, settings } = fixture({
		run(_model, _body, { signal }) {
			notify(signal);
			return new Promise(() => {});
		},
	});
	const assertion = assert.rejects(check(), { status: 504 });
	const signal = await started;
	t.mock.timers.tick(45000);
	await assertion;
	assert.equal(signal.aborted, true);
	assert.equal(calls.length, 1);
	assert.equal(settings.entries.size, 0);
});

test("catalog distinguishes task metadata, lifecycle, new namespaces and missing access", async () => {
	const names = ["vendor/new-text", "@cf/new/old", "@cf/new/caption", "@cf/new/embed"];
	const { call, check } = fixture({
		list: async () => [
			{
				...model(names[0]),
				properties: [
					{ property_id: "price", value: "per token" },
					{ property_id: "author", value: "Provider" },
				],
			},
			{ ...model(names[1]), properties: [{ property_id: "deprecation_date", value: "2024-04-30" }] },
			model(names[2], "Image-to-Text"),
			model(names[3], "Text Embeddings"),
			null,
			{ name: null },
		],
	});
	const result = await call("settings/ai/models");
	assert.equal(result.models[0].price, "per token");
	assert.equal(result.models[0].author, "Provider");
	assert.deepEqual(
		result.models.map((m) => m.support),
		["test", "retired", "unsupported", "unsupported"],
	);
	await assert.rejects(check({ model: names[0], parameters: { temperature: 0.2 } }), /does not support/);
	const denied = fixture({
		list: async () => {
			throw Object.assign(new Error("private error"), { status: 403 });
		},
	});
	assert.equal((await denied.call("settings/ai/models")).issue, "denied");
	await denied.generate("theme");
	assert.equal(denied.calls.length, 1);
});

test("optional REST schema lookup reveals only supported controls for a selected catalog model", async () => {
	const names = [];
	const { call, check, save, calls } = fixture({
		schema: async (name) => {
			names.push(name);
			return {
				input: {
					oneOf: [
						{ properties: { prompt: {} } },
						{
							properties: {
								messages: { type: "array" },
								response_format: { type: "object" },
								temperature: { type: "number", minimum: 0.1, maximum: 0.7 },
								top_p: { type: "number", enum: [0.2, 0.8] },
								max_tokens: { type: "integer", maximum: 1024 },
								api_key: { type: "string", default: "hidden" },
							},
						},
					],
				},
				output: { secret: "hidden" },
			};
		},
	});
	assert.equal((await call("settings/ai")).canInspect, true);
	await call("settings/ai/models");
	assert.equal(names.length, 0);
	await assert.rejects(call("settings/ai/model", { name: "@cf/unknown/model" }));
	await assert.rejects(call("settings/ai/model", { name: image }));
	assert.deepEqual(await call("settings/ai/model", { name: experimental }), {
		controls: ["temperature", "max_tokens"],
		ranges: { temperature: [0.1, 0.7], max_tokens: [0, 1024] },
	});
	assert.equal(calls.length, 0);
	await assert.rejects(check({ model: experimental, parameters: { temperature: 0.8 } }), /range/);
	await assert.rejects(check({ model: experimental, parameters: { top_p: 0.2 } }), /does not support/);
	const parameters = { temperature: 0.7, max_tokens: 1024 };
	await check({ model: experimental, parameters });
	await save({ ...defaults, overrides: { post: experimental }, parameters: { post: parameters } });
	assert.deepEqual(names, [experimental]);
	const noSchema = fixture({
		schema: async () => {
			throw new Error("denied");
		},
	});
	assert.deepEqual((await noSchema.call("settings/ai/model", { name: experimental })).controls, []);
	assert.equal((await noSchema.check({ model: experimental })).passed, true);
});

test("theme model testing enforces opted-in 18-field schema, contrast checks and policy-scoped evidence", async () => {
	const policy = { allowActions: true, allowNight: true };
	const full = themeExample(policy);
	let reply = baseTheme;
	const { check, save, call, calls, kv } = fixture({
		options: {
			themePolicy: policy,
			voice: "PRIVATE_VOICE",
			baseTheme: { canvas: "#fefefe" },
		},
		run: () => ({ response: reply }),
	});

	assert.deepEqual((await call("settings/ai")).themePolicy, policy);

	// A model that returns only the 12 daylight fields must fail when 18 fields are enabled.
	await assert.rejects(check({ model: experimental, task: "theme" }), /theme format/i);
	assert.equal(calls.length, 1);
	const schema = calls[0].body.response_format.json_schema;
	assert.equal(schema.required.length, 18);
	for (const key of ["action", "actionInk", "nightCanvas", "nightSurface", "nightInk", "nightLink"]) {
		assert.ok(schema.required.includes(key), `missing ${key} in model test schema`);
	}
	// Never send site voice or custom site baseTheme in synthetic model tests.
	assert.doesNotMatch(JSON.stringify(calls[0].body), /PRIVATE_VOICE|#fefefe/i);

	// A model that returns 18 fields with inaccessible action or night contrast fails the contrast check.
	await kv.set("ai-test-limit:admin", 0);
	reply = { ...full, action: "#f26b5b", actionInk: "#ffffff" };
	await assert.rejects(check({ model: experimental, task: "theme" }), /contrast/i);

	await kv.set("ai-test-limit:admin", 0);
	reply = { ...full, nightCanvas: "#dddddd" };
	await assert.rejects(check({ model: experimental, task: "theme" }), /contrast/i);

	// A stale 12-field evidence record (no themePolicy) must not authorize saving an opted-in 18-field model.
	const value = { ...defaults, overrides: { theme: experimental } };
	await kv.set("ai-check:admin:theme", {
		model: experimental,
		task: "theme",
		parameters: {},
		passed: true,
		at: Date.now(),
		elapsed: 10,
		source: "binding",
		contract: undefined,
	});
	await assert.rejects(save(value), /Test the selected/);

	// A valid 18-field response passes and authorizes saving.
	await kv.set("ai-test-limit:admin", 0);
	reply = full;
	const passed = await check({ model: experimental, task: "theme" });
	assert.equal(passed.passed, true);
	assert.deepEqual(passed.themePolicy, policy);
	await save(value);
});
