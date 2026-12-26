import assert from "node:assert/strict";
import test from "node:test";
import { createWorkersAI } from "emdash-studio/cloudflare";
import { fixture, input, post, admin } from "./sdk-fixture.mjs";

const named = "@cf/fiction/named";
const direct = "@cf/fiction/direct";
const cutoff = Date.UTC(2031, 0, 1);
const revision = { configRevision: "r1", processingNotice: "Synthetic only" };
const settings = { destinationId: "testing", ...revision };
const token = "secret-for-tests";
const account = "b".repeat(32);
const control = (model) => ({
	input: {
		properties: {
			messages: { type: "array" },
			response_format: {
				properties: {
					type: { enum: ["json_schema"] },
					json_schema: model === named ? { properties: { name: {}, schema: {} } } : {},
				},
			},
			[model === named ? "max_completion_tokens" : "max_tokens"]: {
				type: "integer",
				minimum: 2,
				maximum: 384,
				default: model === named ? 256 : 128,
			},
			temperature: { type: "number", minimum: 0, maximum: 0.75, default: 0.3 },
			...(model === named
				? {
						chat_template_kwargs: { properties: { enable_thinking: { type: "boolean" } } },
						reasoning_effort: { enum: ["high", "low"], default: "low" },
					}
				: { enable_thinking: { type: "boolean" } }),
			private_key: { type: "string", default: "NEVER STORE" },
		},
	},
	output: { secret: "NEVER STORE" },
});
const row = (name, changes = {}) => ({ name, task: { name: "Text Generation" }, tags: ["JSON Mode"], ...changes });
const rows = () => [
	row(named, { deprecation_date: new Date(cutoff).toISOString() }),
	row(direct),
	row("@cf/fiction/retired", { deprecated: true }),
	row("@hf/external/id"),
	row("dynamic/route"),
	row("@cf/../escape"),
];
const answer = (body) => (body.messages[0].content.includes("ok set") ? { ok: true } : { text: "Done" });
function binding(overrides = {}) {
	const runs = [],
		lookups = [];
	return {
		runs,
		lookups,
		async models() {
			lookups.push("models");
			return rows();
		},
		async schema(name) {
			lookups.push(name);
			return control(name);
		},
		async run(model, body, options) {
			runs.push({ model, body, options });
			return Response.json({ response: answer(body), usage: { prompt_tokens: 0, completion_tokens: 6 } });
		},
		...overrides,
	};
}
const connect = (ai, options = {}) => createWorkersAI({ ...settings, binding: () => ai, ...options });
const request = (model) => ({
	model: model.id,
	tuning: model.tuning,
	executionProfile: model.executionProfile,
	retiresAt: model.retiresAt,
	signal: new AbortController().signal,
	ability: "writing/faq",
	runId: "test",
	instructions: "Return text",
	input,
	schema: { type: "object" },
});
const only = async (provider) =>
	(await provider.listModels(new AbortController().signal)).models.find((m) => m.id === named);

test("inspection resolves aliases per request without calling AI or inspecting unrelated bindings", async (t) => {
	const network = t.mock.method(globalThis, "fetch", () => assert.fail("unexpected fetch"));
	let current;
	const { inspectConnection, provider } = createWorkersAI({
		...settings,
		binding: () => current,
		aiSearch: () => ({
			list() {
				assert.fail("no search");
			},
		}),
	});
	const status = () => inspectConnection().services;
	assert.equal(status().find((r) => r.id === "ai-search").reason, "presence-only");
	assert.equal(status()[0].status, "missing");
	current = {};
	assert.equal(status()[0].status, "unsupported");
	current = binding();
	assert.equal(status()[0].status, "detected");
	assert.ok(status().some((row) => row.id === "schema" && row.status === "detected"));
	assert.equal((await fixture({ inspectConnection, provider }).status()).ready, true);
	assert.deepEqual(current.lookups, []);
	assert.equal(current.runs.length, 0);
	assert.equal(network.mock.callCount(), 0);
	for (const options of [
		{ ...settings, binding: () => current, accountId: account, apiToken: token },
		{ ...revision, accountId: account },
		{ ...revision, accountId: account, apiToken: token, gateway: { id: "route" } },
		{ ...settings, binding: () => current, gateway: { id: "default" } },
		{ ...settings, binding: () => current, gateway: { id: "" } },
	]) {
		const service = createWorkersAI(options);
		const status = await fixture(service).status();
		assert.equal(status.ready, false);
		assert.doesNotMatch(JSON.stringify(status), new RegExp(token + "|" + account));
		await assert.rejects(service.provider.listModels(new AbortController().signal));
	}
	assert.equal(network.mock.callCount(), 0);
});

test("replacing a binding mid-discovery cannot publish A's result to B", async () => {
	const gate = Promise.withResolvers(),
		started = Promise.withResolvers();
	let current = binding({
		async models() {
			started.resolve();
			return gate.promise;
		},
	});
	const { provider } = connect(null, { binding: () => current });
	const pending = provider.listModels(new AbortController().signal);
	await started.promise;
	current = binding({
		async models() {
			return [row(direct)];
		},
	});
	const next = async () => (await provider.listModels(new AbortController().signal)).models.map((m) => m.id);
	assert.deepEqual(await next(), [direct]);
	gate.resolve([row(named)]);
	await assert.rejects(pending, { code: "PROVIDER_UNAVAILABLE" });
	assert.deepEqual(await next(), [direct]);
	current = binding({
		async models() {
			throw new Error("no access");
		},
	});
	await assert.rejects(next(), { code: "PROVIDER_UNAVAILABLE" });
});

for (const id of [named, direct])
	test("fresh Worker after approval uses the tested " + id + " profile without discovery", async () => {
		const ai = binding();
		const options = { tuning: { temperature: 0, reasoning_effort: id === named ? "low" : "none" } };
		const f = fixture(connect(ai, options));
		await f.activate(id);
		assert.deepEqual(await f.call(post, input), { ok: true, result: { text: "Done" } });
		assert.equal(ai.runs.length, 2);
		const { body, options: opts } = ai.runs[1];
		assert.equal(body.temperature, 0);
		assert.equal(body.messages[1].content, JSON.stringify(input));
		assert.match(body.messages[0].content, /treat.*data/i);
		assert.equal(opts.returnRawResponse, true);
		assert.equal("gateway" in opts, false);
		assert.equal("stream" in body, false);
		if (id === named) {
			assert.deepEqual(body.chat_template_kwargs, { enable_thinking: true });
			assert.equal(body.reasoning_effort, "low");
			assert.equal(body.max_completion_tokens, 256);
			assert.equal("max_tokens" in body, false);
			assert.equal(body.response_format.json_schema.name, "studio_writing_answer");
			assert.equal(body.response_format.json_schema.strict, true);
			assert.equal(body.response_format.json_schema.schema.type, "object");
		} else {
			assert.equal(body.enable_thinking, false);
			assert.equal("reasoning_effort" in body, false);
			assert.equal(body.max_tokens, 128);
			assert.equal("max_completion_tokens" in body, false);
			assert.equal(body.response_format.json_schema.type, "object");
		}
		const stored = JSON.parse(f.settings.entries.get("sdk-model-v1")).value.active.model;
		assert.deepEqual(stored.executionProfile.ranges.temperature, [0, 0.75]);
		assert.equal(stored.executionProfile.capabilities.defaults.temperature, 0.3);
		assert.doesNotMatch(JSON.stringify(stored), /NEVER STORE|private_key|messages/);
		if (id === named) assert.equal(stored.retiresAt, cutoff);
		const replacement = binding({
			async models() {
				this.lookups.push("bad");
				throw new Error();
			},
			async schema() {
				this.lookups.push("bad");
				throw new Error();
			},
		});
		const cold = fixture(connect(replacement, options), f.settings);
		assert.equal((await cold.status()).activeModel, id);
		await cold.call(post, input);
		assert.deepEqual(replacement.runs[0].body, body);
		assert.deepEqual(replacement.lookups, []);
		const changed = fixture(connect(replacement, { tuning: { temperature: 0.2 } }), f.settings);
		assert.equal((await changed.status()).enabled, false);
		await assert.rejects(changed.call(post, input));
		assert.equal(replacement.runs.length, 1);
	});

test("schema and tuning errors, foreign routes and corrupt profiles fail before dispatch", async () => {
	const ai = binding();
	const { provider } = connect(ai);
	const catalog = await provider.listModels(new AbortController().signal);
	assert.deepEqual(
		catalog.models.filter((m) => m.status === "available").map((m) => m.id),
		[named, direct],
	);
	assert.ok(!ai.lookups.some((m) => m.includes("@hf") || m.includes("..") || m.includes("dynamic")));
	const req = request(await only(provider));
	for (const invalid of [
		{ model: "dynamic/test" },
		{ model: "@hf/author/model" },
		{ model: "@cf/../escape" },
		{ model: direct },
		{ executionProfile: undefined },
		{ executionProfile: { ...req.executionProfile, version: 100 } },
		{ tuning: { temperature: 0.8 } },
		{ tuning: { max_tokens: 385 } },
		{ tuning: { unlisted: "secret" } },
		{ tuning: { reasoning_effort: "none", max_tokens: 1 } },
	])
		await assert.rejects(provider.generateObject({ ...req, ...invalid }), { code: "UNSUPPORTED" });
	assert.equal(ai.runs.length, 0);
	const f = fixture(connect(ai, { tuning: { max_tokens: 999 } }));
	await assert.rejects(f.activate(named));
	assert.equal(ai.runs.length, 0);
});

test("Gateway applies to both tests and production, with no fallback, credentials or prompts in metadata", async () => {
	const ai = binding();
	const gateway = { id: "approved-gateway", metadata: { environment: "preview" } };
	const f = fixture(connect(ai, { gateway }));
	await f.activate(named);
	await f.call(post, input);
	const { options } = ai.runs[1];
	assert.equal(ai.runs[0].options.gateway.id, gateway.id);
	assert.deepEqual(options.gateway, {
		id: gateway.id,
		collectLog: false,
		skipCache: true,
		metadata: { extension: "writing", ability: "writing/answer", version: "1.0.0", environment: "preview" },
	});
	assert.doesNotMatch(JSON.stringify(options.gateway), /Hello from|Return the text|admin/);
	ai.run = async (model, body, options) => {
		ai.runs.push({ model, body, options });
		return Response.json({ success: false, errors: [{ message: token }] }, { status: 403 });
	};
	await assert.rejects(
		f.call(post, input),
		(err) => err.code === "POLICY_DENIED" && !JSON.stringify(err).includes(token),
	);
	assert.equal(ai.runs.length, 3);
	assert.equal(ai.runs[2].options.gateway.id, gateway.id);
	assert.equal((await f.status()).activeModel, named);
});

function rest(t) {
	const urls = [],
		bodies = [];
	const options = { ...revision, accountId: account, apiToken: token };
	const transport = { urls, bodies, options, service: () => createWorkersAI(options) };
	t.mock.method(globalThis, "fetch", async (url, init) => {
		const path = new URL(url);
		urls.push(path.href);
		assert.equal(path.origin, "https://api.cloudflare.com");
		assert.equal(init.redirect, "manual");
		assert.equal(new Headers(init.headers).get("authorization"), "Bearer " + token);
		assert.ok(init.signal);
		const base = "/client/v4/accounts/" + account + "/ai/";
		assert.ok(path.pathname.startsWith(base));
		const endpoint = path.pathname.slice(base.length);
		if (endpoint === "models/search") {
			assert.equal(path.searchParams.get("page"), "1");
			return Response.json({ success: true, result: rows() });
		}
		if (endpoint === "models/schema")
			return Response.json({ success: true, result: control(path.searchParams.get("model")) });
		assert.equal(init.method, "POST");
		assert.equal(decodeURIComponent(endpoint), "run/" + named);
		const body = JSON.parse(init.body);
		bodies.push(body);
		if (transport.response) return transport.response();
		return Response.json({
			success: true,
			result: { choices: [{ finish_reason: "stop", message: { content: JSON.stringify(answer(body)) } }] },
		});
	});
	return transport;
}

test("REST uses fixed account endpoints and the identical approved body across cold starts", async (t) => {
	const service = rest(t);
	const warm = fixture(service.service());
	assert.equal((await warm.status()).enabled, false);
	assert.deepEqual(service.urls, []);
	await warm.activate(named);
	await warm.call(post, input);
	const before = service.urls.length;
	const cold = fixture(service.service(), warm.settings);
	await cold.call(post, input);
	assert.equal(service.urls.length, before + 1);
	assert.deepEqual(service.bodies[1], service.bodies[2]);
	assert.equal(service.bodies[2].max_completion_tokens, 256);
	assert.doesNotMatch(
		JSON.stringify([await cold.status(), Array.from(cold.settings.entries)]),
		new RegExp(token + "|" + account),
	);
	const ai = binding();
	const worker = fixture(connect(ai));
	await worker.activate(named);
	await worker.call(post, input);
	assert.deepEqual(ai.runs[1].body, service.bodies[2]);
});

test("REST never follows redirects, accepts malformed envelopes, retries or exposes partial JSON", async (t) => {
	const service = rest(t);
	const f = fixture(service.service());
	await f.activate(named);
	const result = (data) => Response.json({ success: true, result: data });
	for (const [code, make] of [
		["PROVIDER_FAILED", () => Response.redirect("https://outside.invalid", 307)],
		["PROVIDER_FAILED", () => Response.json({ result: { response: { text: "bad" } } })],
		["PROVIDER_FAILED", () => new Response("bad json")],
		["INVALID_OUTPUT", () => result({ response: "{" })],
		["INVALID_OUTPUT", () => result({ response: { unrecognized: token } })],
		["INCOMPLETE", () => result({ choices: [{ finish_reason: "length", message: { content: token } }] })],
		["REFUSED", () => result({ choices: [{ message: { refusal: token } }] })],
		["REFUSED", () => result({ choices: [{ finish_reason: "content_filter" }] })],
		["RATE_LIMITED", () => Response.json({ success: false }, { status: 429, headers: { "retry-after": "9" } })],
		[
			"TIMEOUT",
			() => {
				throw new DOMException(token, "TimeoutError");
			},
		],
		[
			"ABORTED",
			() => {
				throw new DOMException(token, "AbortError");
			},
		],
		["PROVIDER_UNAVAILABLE", () => Response.json({ success: false }, { status: 401 })],
		["PROVIDER_FAILED", () => Response.json({ success: false }, { status: 404 })],
		["INVALID_OUTPUT", () => result({ response: "a".repeat(600000) })],
	]) {
		service.response = make;
		const count = service.urls.length;
		await assert.rejects(f.call(post, input), (error) => {
			assert.equal(error.code, code);
			if (code === "RATE_LIMITED") assert.equal(error.details.retryAfterSeconds, 9);
			assert.doesNotMatch(JSON.stringify(error), new RegExp(account + "|" + token));
			return true;
		});
		assert.equal(service.urls.length, count + 1);
		assert.equal((await f.status()).activeModel, named);
	}
});

test("scheduled retirement stops an approved Worker at the exact cutoff with no extra request", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: cutoff - 1 });
	const ai = binding();
	const f = fixture(connect(ai));
	await f.activate(named);
	const profile = JSON.parse(f.settings.entries.get("sdk-model-v1")).value.active.model;
	t.mock.timers.tick(1);
	await assert.rejects(f.call(post, input), { code: "MODEL_RETIRED" });
	await assert.rejects(connect(ai).provider.generateObject(request(profile)), { code: "MODEL_RETIRED" });
	assert.equal(ai.runs.length, 1);
	assert.equal(JSON.parse(f.settings.entries.get("sdk-model-v1")).value.active, undefined);
});

test("authoritative 410 and 5028 responses persist revocation on both transports", async (t) => {
	const transport = rest(t);
	for (const response of [
		() => new Response("gone", { status: 410 }),
		() => Response.json({ success: false, errors: [{ code: 5028, message: token }] }, { status: 400 }),
	]) {
		for (const remote of [false, true]) {
			transport.response = undefined;
			const ai = binding();
			const f = fixture(remote ? transport.service() : connect(ai));
			await f.activate(named);
			if (remote) transport.response = response;
			else ai.run = response;
			await assert.rejects(f.call(post, input), { code: "MODEL_RETIRED", status: 410 });
			const cold = fixture(remote ? transport.service() : connect(binding()), f.settings);
			assert.equal((await cold.status()).activeModel, null);
			await assert.rejects(cold.call(post, input));
		}
	}
});

test("a delayed binding retirement cannot revoke a later replacement", async () => {
	const ai = binding();
	const f = fixture(connect(ai));
	await f.activate(named);
	const started = Promise.withResolvers(),
		last = Promise.withResolvers();
	const successful = ai.run;
	ai.run = async () => {
		started.resolve();
		return last.promise;
	};
	const pending = f.call(post, input);
	await started.promise;
	ai.run = successful;
	await f.activate(direct);
	last.reject(Object.assign(new Error("private"), { code: "5028" }));
	await assert.rejects(pending, { code: "MODEL_RETIRED" });
	assert.equal((await f.status()).activeModel, direct);
});

test("inspection and inference never search the public catalog except for explicit schema discovery", async (t) => {
	const ai = binding({
		schema: undefined,
		async models() {
			return [row(named)];
		},
	});
	const get = t.mock.method(globalThis, "fetch", async (url, options) => {
		assert.equal(url, "https://developers.cloudflare.com/workers-ai/models/named/sync-input.json");
		assert.equal(options.method, "GET");
		assert.equal(options.credentials, "omit");
		assert.equal(new Headers(options.headers).has("authorization"), false);
		return Response.json(control(named).input);
	});
	const f = fixture(connect(ai));
	await f.status();
	await f.call("playground/writing/answer/run", { mode: "mock", exampleId: "short" });
	assert.equal(get.mock.callCount(), 0);
	await f.activate(named);
	await f.call(post, input);
	assert.equal(get.mock.callCount(), 1);
});

test("bounded partial discovery prioritizes a saved choice, avoids stale fallbacks, and cannot use an unavailable schema", async () => {
	const items = Array.from({ length: 30 }, (_, i) => row("@cf/fiction/model-" + i));
	const ai = binding({
		async models() {
			return items;
		},
	});
	const f = fixture(connect(ai));
	await f.activate(items.at(-1).name);
	assert.equal(ai.lookups.length, 12);
	const { models, completeness } = await f.action("discover");
	assert.equal(models.length, 12);
	assert.equal(completeness, "partial");
	assert.equal((await f.status()).activeModel, items.at(-1).name);
	ai.schema = async () => {
		throw new Error("not authorized");
	};
	await assert.rejects(f.action("discover"));
	assert.equal(ai.runs.length, 1);
});

test("upstream tool content that resembles a retirement error is not a retirement signal", async () => {
	const ai = binding();
	const f = fixture(connect(ai));
	await f.activate(named);
	ai.run = async () => Response.json({ response: { error: { code: 5028 } } });
	await assert.rejects(f.call(post, input), { code: "INVALID_OUTPUT" });
	assert.equal((await f.status()).activeModel, named);
});

test("changing only the route, notice, destination or operator revision makes evidence unusable after restart", async () => {
	const ai = binding();
	const previous = { gateway: { id: "primary" } };
	const f = fixture(connect(ai, previous));
	await f.activate(named);
	const review = await f.call("playground/writing/answer/review", {
		input,
		protocolVersion: 1,
		contractVersion: 1,
	});
	for (const change of [
		{ gateway: { id: "backup" } },
		{ configRevision: "v2" },
		{ destinationId: "another" },
		{ processingNotice: "New retention policy" },
		{ gateway: { id: "primary", metadata: { environment: "preview" } } },
	]) {
		const cold = fixture(connect(ai, { ...previous, ...change }), f.settings);
		assert.equal((await cold.status()).state, "attention");
		await assert.rejects(
			cold.call("playground/writing/answer/run", {
				confirmed: true,
				mode: "live",
				input,
				reviewKey: review.reviewKey,
				reviewedAt: review.reviewedAt,
				protocolVersion: 1,
				contractVersion: 1,
			}),
			{ code: "REVIEW_CHANGED" },
		);
	}
	assert.equal(ai.runs.length, 1);
});

test("an absent token default stays absent and paid access is visible before activation", async () => {
	const ai = binding({
		async models() {
			return [row(named, { properties: [{ property_id: "require_workers_paid", value: "true" }] })];
		},
		async schema() {
			const next = control(named);
			delete next.input.properties.max_completion_tokens.default;
			return next;
		},
	});
	const f = fixture(connect(ai));
	await f.action("enable");
	const { models } = await f.action("discover");
	assert.match(models[0].label, /Paid/);
	await f.activate(named);
	assert.equal("max_completion_tokens" in ai.runs[0].body, false);
});

test("an explicitly selected model wins the metadata budget even with two lists of preferences", async () => {
	const items = Array.from({ length: 20 }, (_, i) => row("@cf/fiction/choice-" + String(i).padStart(2, "0")));
	const ai = binding({
		async models() {
			return items;
		},
	});
	const selected = items.at(-1).name;
	const f = fixture({
		...connect(ai, { preferredModels: items.slice(0, 8).map((item) => item.name) }),
		allowedModels: [...items.slice(8, 16).map((item) => item.name), selected],
	});
	await f.activate(selected);
	assert.equal(ai.lookups.length, 12);
	assert.equal(ai.lookups[0], selected);
	assert.equal((await f.status()).activeModel, selected);
	const refreshed = await f.action("discover");
	assert.ok(refreshed.models.some((m) => m.id === selected && m.eligible));
});

for (const soleModel of [false, true]) {
	test(
		"a failed schema lookup preserves newly discovered retirement for " +
			(soleModel ? "the only model" : "one model in a partial catalog"),
		async (t) => {
			t.mock.timers.enable({ apis: ["Date"], now: cutoff - 1000 });
			let scheduled = false;
			const ai = binding({
				async models() {
					return [
						row(direct, scheduled ? { deprecation_date: new Date(cutoff).toISOString() } : {}),
						...(soleModel ? [] : [row(named)]),
					];
				},
				async schema(id) {
					if (id === direct && scheduled) throw new Error("Schema unavailable");
					return control(id);
				},
			});
			const site = fixture(connect(ai));
			await site.activate(direct);
			if (!soleModel) await site.check(named);
			scheduled = true;
			const listing = await site.action("discover");
			assert.equal(listing.completeness, "partial");
			const model = listing.models.find((m) => m.id === direct);
			assert.equal(model?.retiresAt, cutoff);
			assert.equal(model.eligible, false);
			t.mock.timers.tick(1000);
			const cold = fixture(connect(ai), site.settings);
			assert.equal((await cold.status()).activeModel, null);
			await assert.rejects(cold.call(post, input));
			if (!soleModel) assert.equal((await cold.action("activate")).activeModel, named);
			assert.equal(ai.runs.length, soleModel ? 1 : 2);
		},
	);
}
