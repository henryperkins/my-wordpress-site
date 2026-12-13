import assert from "node:assert/strict";
import test from "node:test";
import { createPlugin } from "../index.mjs";
import { structuredInput } from "../ai-compat.mjs";

const inkling = "@cf/thinkingmachines/inkling-2-small";
const gpt = "@cf/openai/gpt-oss-120b";
const post = { title: "Library opening", excerpt: "Opening on Monday", body: "The library opens on Monday." };
const completion = (value, finish_reason = "stop") => ({
	choices: [{ finish_reason, message: { role: "assistant", content: JSON.stringify(value) } }],
});

function sample(respond, source = "binding") {
	const calls = [];
	const records = new Map();
	const ai = {
		source,
		models: async () => [inkling, gpt].map((name) => ({ name, task: { name: "Text Generation" } })),
		async run(model, input, options) {
			calls.push({ model, input, options });
			return respond(input);
		},
	};
	const route = createPlugin({}, { getAI: () => ai }).routes["settings/ai/test"];
	return {
		calls,
		records,
		run(model = gpt, task = "post", parameters = {}) {
			return route.handler({
				user: { id: "editor", role: 50 },
				input: route.input.parse({ model, task, parameters, confirmed: true }),
				kv: {
					getVersioned: async () => null,
					compareAndSet: async () => ({ applied: true }),
					set: async (key, value) => records.set(key, value),
				},
			});
		},
	};
}

test("Inkling uses a named strict chat schema and no reasoning for the short field check", async () => {
	const s = sample(() => Response.json(completion({ view: "required" })));
	const check = await s.run(inkling, "assistant");
	assert.equal(check.passed, true);
	assert.equal(s.calls.length, 1);
	const { input, options } = s.calls[0];
	assert.equal(options.returnRawResponse, true);
	assert.equal(input.response_format.json_schema.name, "studio_assistant");
	assert.equal(input.response_format.json_schema.strict, true);
	assert.deepEqual(input.response_format.json_schema.schema.required, ["view"]);
	assert.equal(input.max_completion_tokens, 48);
	assert.equal(input.max_tokens, undefined);
	assert.equal(input.reasoning_effort, "none");
});

test("GPT-OSS uses low reasoning in the sample and normal requests without overriding a smaller cap", async () => {
	const s = sample(() => completion(post), "rest");
	await s.run(gpt, "post", { max_tokens: 128, temperature: 0.25 });
	const { input, options } = s.calls[0];
	assert.equal(input.reasoning_effort, "low");
	assert.equal(input.max_completion_tokens, 128);
	assert.equal(input.temperature, 0.25);
	assert.equal(input.response_format.json_schema.name, "studio_post");
	assert.equal(options.returnRawResponse, undefined);
	assert.equal(structuredInput(gpt, "post", { max_tokens: 2304, response_format: {} }).reasoning_effort, "low");
	assert.equal(structuredInput("@cf/google/gemma-4-26b-a4b-it", "post", { response_format: {} }).reasoning_effort, undefined);
});

test("a truncated, refused or invalid answer never validates a model or leaks sample data", async () => {
	for (const [answer, reason] of [
		[completion(post, "length"), /token limit/i],
		[{ choices: [{ message: { refusal: "private", content: JSON.stringify(post) } }] }, /refused/i],
		[completion({ extra: "private" }), /post.*format/i],
		[{ choices: [{ message: { content: "private" } }] }, /post.*format/i],
	]) {
		const s = sample(() => answer);
		await assert.rejects(s.run(), (e) => e.status === 502 && reason.test(e.message) && !e.message.includes("private"));
		assert.equal(s.calls.length, 1);
		assert.equal(s.records.get("ai-check:editor:post").passed, false);
		assert.doesNotMatch(JSON.stringify([...s.records]), /private|Library opening/);
	}
});

test("native HTTP errors retain the cause without exposing provider text or retrying", async () => {
	for (const [status, expected, reason] of [
		[400, 502, /rejected.*request/i],
		[402, 403, /paid|billing/i],
		[403, 403, /denied/i],
		[429, 429, /quota/i],
		[503, 502, /unavailable/i],
	]) {
		const s = sample(() => new Response("private provider message", { status }));
		await assert.rejects(s.run(), (e) => e.status === expected && reason.test(e.message) && !e.message.includes("private"));
		assert.equal(s.calls.length, 1);
		assert.equal(s.records.get("ai-check:editor:post").passed, false);
	}
});

test("catalog reports the paid-access requirement separately from structured output support", async () => {
	const ai = {
		models: async () =>
			[inkling, gpt].map((name) => ({
				name,
				task: { name: "Text Generation" },
				properties: [{ property_id: "require_workers_paid", value: String(name === inkling) }],
			})),
	};
	const listing = await createPlugin({}, { getAI: () => ai }).routes["settings/ai/models"].handler({ input: {} });
	assert.deepEqual(listing.models.map((model) => model.requiresPaidAccess), [true, false]);
	assert.equal(listing.models[0].support, "test");
});
