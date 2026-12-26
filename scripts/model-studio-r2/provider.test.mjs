import test from "node:test";
import assert from "node:assert/strict";
import { buildBody } from "../../plugins/emdash-studio/workers-profile.mjs";
import { inspectBounded, prepareBounded, verifyBounded, sendOnce } from "./provider.mjs";
import { requestFor } from "./local-model.mjs";

const signal = () => new AbortController().signal;
const success = () => ({ response: { text: "answer" }, usage: { prompt_tokens: 4, completion_tokens: 3 } });
for (const field of ["max_tokens", "max_completion_tokens"]) {
	test(field + " is exact on the submitted body without changing saved tuning", async () => {
		for (const saved of [undefined, 1024]) {
			const r = requestFor(field);
			if (saved) r.tuning.max_tokens = saved;
			const original = structuredClone(r);
			const baseline = buildBody(r);
			assert.equal(baseline[field], saved);
			for (const limit of [640, 384]) {
				const call = prepareBounded(r, limit);
				let sent = 0;
				verifyBounded(call, limit);
				const binding = {
					async run(model, body, opts) {
						sent++;
						assert.equal(model, r.model);
						assert.equal(opts.gateway, undefined);
						assert.deepEqual(body, { ...baseline, [field]: limit });
						return success();
					},
				};
				assert.equal((await sendOnce(call, signal(), binding)).ok, true);
				assert.equal((await sendOnce(call, signal(), binding)).delivery, "not_sent");
				assert.equal(sent, 1);
			}
			assert.deepEqual(r, original);
			assert.deepEqual(buildBody(r), baseline);
		}
	});
}
test("a zero provider minimum still requires positive reservations bounded by saved tuning", () => {
	for (const field of ["max_tokens", "max_completion_tokens"]) {
		const r = requestFor(field);
		r.tuning.max_tokens = 768;
		r.executionProfile.ranges.max_tokens = [0, Number.MAX_SAFE_INTEGER];
		assert.deepEqual(inspectBounded(r), { field, min: 1, max: 768 });
		assert.equal(prepareBounded(r, 768).body[field], 768);
		assert.equal(prepareBounded(r, 1).body[field], 1);
		for (const invalid of [0, 769, -1])
			assert.throws(() => prepareBounded(r, invalid), { code: "LIMIT_UNSUPPORTED" });
		for (const invalid of [-1, 0.5, null, undefined]) {
			r.executionProfile.ranges.max_tokens[0] = invalid;
			assert.throws(() => inspectBounded(r), { code: "LIMIT_UNSUPPORTED" });
		}
	}
});
test("unsupported routes, profile bounds and saved caps cannot be lifted", () => {
	const base = requestFor();
	assert.deepEqual(inspectBounded(base), { field: "max_tokens", min: 16, max: 2048 });
	for (const limit of [15, 2049, 0, 1.5, Number.MAX_SAFE_INTEGER + 1, NaN]) {
		assert.throws(() => prepareBounded(base, limit), { code: "LIMIT_UNSUPPORTED" });
	}
	const cases = [
		(r) => (r.transport = "rest"),
		(r) => (r.gatewayId = "existing"),
		(r) => (r.noRetries = false),
		(r) => (r.tuning.max_tokens = 256),
		(r) => (r.executionProfile.capabilities.defaults.max_tokens = 128),
		(r) => (r.maxOutputTokens = 320),
		(r) => (r.executionProfile.capabilities.tokens = "unknown"),
		(r) => (r.executionProfile.controls = []),
		(r) => (r.executionProfile.model = "@cf/test/other"),
	];
	for (const edit of cases) {
		const request = requestFor();
		edit(request);
		assert.throws(() => prepareBounded(request, 640), { code: "LIMIT_UNSUPPORTED" });
	}
});
test("only the original verified body is eligible at the last send boundary", async () => {
	let calls = 0;
	const binding = {
		run() {
			calls++;
		},
	};
	for (const edit of [
		(b) => (b.max_tokens = 641),
		(b) => delete b.max_tokens,
		(b) => (b.max_completion_tokens = 640),
		(b) => (b.temperature = 0.8),
		(b) => (b.messages[0].content = "tampered"),
	]) {
		const call = prepareBounded(requestFor(), 640);
		edit(call.body);
		assert.throws(() => verifyBounded(call, 640));
		assert.equal((await sendOnce(call, signal(), binding)).delivery, "not_sent");
	}
	const value = prepareBounded(requestFor(), 640);
	assert.equal((await sendOnce(structuredClone(value), signal(), binding)).delivery, "not_sent");
	assert.equal((await sendOnce(value, AbortSignal.abort(), binding)).delivery, "not_sent");
	assert.equal(calls, 0);
});

const usage = { prompt_tokens: 0, completion_tokens: 211 };
const counted = { inputTokens: 0, outputTokens: 211 };
for (const [name, op, delivery, code, observed] of [
	[
		"lost connection",
		() => {
			throw Error("secret");
		},
		"unknown",
		"PROVIDER_FAILED",
	],
	["malformed 2xx", () => new Response("secret"), "responded", "INVALID_OUTPUT"],
	["HTTP 500", () => new Response('{"error":"secret"}', { status: 500 }), "responded", "PROVIDER_FAILED"],
	["refusal", () => Response.json({ refusal: "secret", usage }), "responded", "REFUSED", counted],
	[
		"length stop",
		() => ({ choices: [{ finish_reason: "length" }], usage }),
		"responded",
		"INCOMPLETE",
		counted,
	],
	[
		"partial usage",
		() => ({ status: "incomplete", usage: { output_tokens: 4, input_tokens: -1 } }),
		"responded",
		"INCOMPLETE",
		{ outputTokens: 4 },
	],
	[
		"untrusted usage",
		() => ({ response: "invalid", usage: { input_tokens: Infinity, output_tokens: "42" } }),
		"responded",
		"INVALID_OUTPUT",
	],
	[
		"binding retirement",
		() => {
			throw { errors: [{ code: 5028, message: "secret" }] };
		},
		"unknown",
		"MODEL_RETIRED",
	],
	[
		"binding rate limit",
		() => {
			throw { statusCode: 429, message: "secret" };
		},
		"unknown",
		"RATE_LIMITED",
	],
	["retired envelope", () => ({ success: false, code: 5028 }), "responded", "MODEL_RETIRED"],
	["upstream retirement", () => new Response("", { status: 410 }), "responded", "MODEL_RETIRED"],
	[
		"broken stream",
		() =>
			new Response(
				new ReadableStream({
					start(c) {
						c.error(Error("secret"));
					},
				}),
			),
		"unknown",
		"PROVIDER_FAILED",
	],
]) {
	test(name + " preserves delivery independently of the public error", async () => {
		const outcome = await sendOnce(prepareBounded(requestFor(), 640), signal(), { run: op });
		assert.equal(outcome.delivery, delivery);
		assert.equal(outcome.error.code, code);
		assert.deepEqual(outcome.usage, observed);
		assert.doesNotMatch(JSON.stringify(outcome), /secret/);
	});
}
for (const field of ["max_tokens", "max_completion_tokens"]) {
	test("the actual wire limit cannot be changed through a hidden serializer for " + field, async () => {
		const r = requestFor(field);
		let calls = 0;
		const binding = {
			run(model, body) {
				calls++;
				return { response: { text: String(JSON.parse(JSON.stringify(body))[field]) } };
			},
		};
		for (const edit of [
			(body) => Object.defineProperty(body, "toJSON", { value: () => ({ ...body, [field]: 5000 }) }),
			(body) => Object.defineProperty(body.messages, "toJSON", { value: () => [] }),
			(body) => Object.defineProperty(body, field, { get: () => 640, enumerable: true }),
		]) {
			const call = prepareBounded(r, 640);
			edit(call.body);
			const result = await sendOnce(call, signal(), binding);
			assert.equal(calls, 0);
			assert.equal(result.delivery, "not_sent");
			assert.equal(result.error.code, "LIMIT_UNSUPPORTED");
		}
	});
}
