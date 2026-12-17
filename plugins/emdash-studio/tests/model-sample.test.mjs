import assert from "node:assert/strict";
import test from "node:test";
import { createPlugin } from "../index.mjs";
import { defaultModel, structuredInput } from "../ai-compat.mjs";
import { baseTheme } from "../theme.mjs";

const deepseek = "@cf/deepseek-ai/deepseek-v4.1-flash-1017";
const inkling = "@cf/thinkingmachines/inkling-2-small";
const gpt = "@cf/openai/gpt-oss-120b";
const efforts = {
	[deepseek]: ["max", "high", "low", "none"],
	[inkling]: ["max", "high", "medium", "low", "minimal", "none"],
	[gpt]: ["low", "medium", "high"],
};
const post = { title: "Library opening", excerpt: "Opening on Monday", body: "The library opens on Monday." };
const completion = (value, finish_reason = "stop") => ({
	choices: [{ finish_reason, message: { role: "assistant", content: JSON.stringify(value) } }],
});

function sample(respond, source = "binding", inspect = true) {
	const calls = [];
	const records = new Map();
	const ai = {
		source,
		models: async () =>
			[inkling, gpt, defaultModel, deepseek].map((name) => ({ name, task: { name: "Text Generation" } })),
		schema: inspect
			? async (name) => {
					const classic = name === defaultModel;
					return {
						input: {
							properties: {
								messages: { type: "array" },
								temperature: { type: "number", minimum: 0, maximum: 2 },
								top_p: { type: "number", minimum: 0, maximum: 1 },
								[classic ? "max_tokens" : "max_completion_tokens"]: { type: "integer" },
								response_format: { properties: { json_schema: classic ? {} : { required: ["name", "schema"] } } },
								...(!classic && {
									reasoning_effort: {
										anyOf: [{ type: "string", enum: efforts[name] }, { type: "null" }],
										default: name === gpt ? "medium" : "high",
									},
								}),
							},
						},
					};
				}
			: undefined,
		async run(model, input, options) {
			calls.push({ model, input, options });
			return respond(input);
		},
	};
	const routes = createPlugin({}, { getAI: () => ai }).routes;
	const route = routes["settings/ai/test"];
	return {
		calls,
		records,
		catalog: () => routes["settings/ai/models"].handler({ input: {} }),
		inspect: (name) => routes["settings/ai/model"].handler({ input: { name } }),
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

test("DeepSeek V4.1 Flash uses High by default and passes Maximum tokens above 2048 for each task", async () => {
	const listing = await sample().catalog();
	const model = listing.models.find((row) => row.name === deepseek);
	assert.equal(model.support, "test");
	assert.deepEqual(model.controls, []);
	assert.deepEqual((await sample().inspect(deepseek)).controls, [
		"temperature",
		"top_p",
		"max_tokens",
		"reasoning_effort",
	]);
	for (const [task, answer] of [
		["assistant", { view: "required" }],
		["post", post],
		["theme", baseTheme],
	]) {
		const s = sample(() => Response.json(completion(answer)));
		assert.equal((await s.run(deepseek, task)).passed, true);
		assert.equal(s.calls.length, 1);
		const { input } = s.calls[0];
		assert.equal(input.reasoning_effort, "high");
		assert.equal(input.max_completion_tokens, undefined);
		assert.equal(input.max_tokens, undefined);
		assert.equal(input.temperature, task === "assistant" ? 0 : undefined);
		const { name, strict, schema } = input.response_format.json_schema;
		assert.equal(name, "studio_" + task);
		assert.equal(strict, true);
		assert.equal(schema.additionalProperties, false);
		assert.deepEqual(schema.required.toSorted(), Object.keys(answer).sort());

		const parameters = { reasoning_effort: "max", max_tokens: 4096 };
		const check = await s.run(deepseek, task, parameters);
		assert.equal(check.passed, true);
		assert.deepEqual(check.parameters, parameters);
		assert.equal(s.calls.length, 2);
		assert.deepEqual(s.calls[1].input, {
			...input,
			reasoning_effort: "max",
			max_completion_tokens: 4096,
		});
	}
	const tuned = sample(() => completion({ view: "required" }), "rest");
	await tuned.run(deepseek, "assistant", { temperature: 0.2, top_p: 0.8, max_tokens: 36 });
	const { input } = tuned.calls[0];
	assert.equal(input.reasoning_effort, "high");
	assert.equal(input.max_completion_tokens, 36);
	assert.equal(input.temperature, 0.2);
	assert.equal(input.top_p, 0.8);
});

test("DeepSeek rejects aliases outside its advertised reasoning levels before inference", async () => {
	const s = sample(() => assert.fail("Unexpected inference"));
	const { reasoning } = (await s.inspect(deepseek)).capabilities;
	assert.deepEqual(reasoning.choices, ["none", "low", "high", "max"]);
	for (const reasoning_effort of ["minimal", "medium", "xhigh"]) {
		await assert.rejects(s.run(deepseek, "assistant", { reasoning_effort }), /supported reasoning level/);
	}
	assert.equal(s.calls.length, 0);
});

test("truncation identifies custom caps and samples honor values above 2048", async () => {
	for (const [task, parameters, expected] of [
		["assistant", {}, undefined],
		["assistant", { max_tokens: 48 }, 48],
		["assistant", { max_tokens: 4096 }, 4096],
		["post", { max_tokens: 512 }, 512],
		["post", { max_tokens: 2304 }, 2304],
		["theme", { max_tokens: 80 }, 80],
		["theme", { max_tokens: 4096 }, 4096],
	]) {
		const s = sample(() => completion({ view: "required" }, "length"));
		await assert.rejects(s.run(gpt, task, parameters), (error) => {
			assert.equal(error.status, 502);
			assert.match(error.message, /token limit/i);
			if (expected == null) assert.match(error.message, /model’s token limit/i);
			else assert.ok(error.message.includes(String(expected)));
			return true;
		});
		assert.equal(s.calls.length, 1);
		assert.equal(s.calls[0].input.max_completion_tokens, expected);
		assert.equal(s.records.get("ai-check:editor:" + task).passed, false);
	}
});

test("Llama classifies a specific field subset with low variability and honors explicit sampling controls", async () => {
	const answer = { view: "required" };
	for (const parameters of [{}, { temperature: 0.25 }, { top_p: 0.7 }]) {
		const s = sample(() => Response.json({ ...completion(answer), response: answer }));
		const check = await s.run(defaultModel, "assistant", parameters);
		assert.equal(check.passed, true);
		assert.deepEqual(check.parameters, parameters);
		assert.equal(s.calls.length, 1);
		const { input } = s.calls[0];
		assert.equal(input.temperature, parameters.top_p ? undefined : (parameters.temperature ?? 0));
		assert.equal(input.top_p, parameters.top_p);
		assert.equal(input.max_tokens, undefined);
		assert.match(input.messages[0].content, /"all" only/i);
		assert.match(input.messages[0].content, /"required".*must/i);
		assert.deepEqual(input.response_format.json_schema.properties.view.enum, [
			"all",
			"required",
			"optional",
			"mapped",
			"unsupported",
		]);
	}
});

test("a valid but wrong field selection fails the sample separately from a malformed reply", async () => {
	for (const view of ["all", "optional", "mapped", "unsupported"]) {
		const answer = { view };
		const s = sample(() => Response.json({ ...completion(answer), response: answer }));
		await assert.rejects(s.run(defaultModel, "assistant"), (error) => {
			assert.equal(error.status, 502);
			assert.match(error.message, /required fields/i);
			assert.doesNotMatch(error.message, /format|JSON mode/i);
			return true;
		});
		assert.equal(s.calls.length, 1);
		assert.equal(s.records.get("ai-check:editor:assistant").passed, false);
		assert.doesNotMatch(JSON.stringify([...s.records]), /"view"|Which fields/);
	}
	for (const response of [{ view: "private" }, { view: "required", arguments: "private" }, "private"]) {
		const s = sample(() => Response.json({ response }));
		await assert.rejects(
			s.run(defaultModel, "assistant"),
			(error) => error.status === 502 && /format/i.test(error.message) && !/private|JSON mode/i.test(error.message),
		);
		assert.equal(s.records.get("ai-check:editor:assistant").passed, false);
	}
});

test("Inkling allows reasoning before the strict field selection and rejects truncated answers", async () => {
	const s = sample((input) =>
		Response.json(
			completion({ view: "required" }, input.max_completion_tokens === 48 ? "length" : "stop"),
		),
	);
	const check = await s.run(inkling, "assistant");
	assert.equal(check.passed, true);
	assert.equal(s.calls.length, 1);
	const { input, options } = s.calls[0];
	assert.equal(options.returnRawResponse, true);
	assert.equal(input.response_format.json_schema.name, "studio_assistant");
	assert.equal(input.response_format.json_schema.strict, true);
	assert.deepEqual(input.response_format.json_schema.schema.required, ["view"]);
	assert.equal(input.max_completion_tokens, undefined);
	assert.equal(input.max_tokens, undefined);
	assert.equal(input.reasoning_effort, "high");
	await assert.rejects(s.run(inkling, "assistant", { max_tokens: 48 }), /your 48-token limit/);
	assert.equal(s.calls.length, 2);
	assert.equal(s.records.get("ai-check:editor:assistant").passed, false);
	const higher = await s.run(inkling, "assistant", { max_tokens: 4096 });
	assert.equal(higher.passed, true);
	assert.equal(s.calls[2].input.max_completion_tokens, 4096);
});

test("GPT-OSS uses a supported effort without overriding a smaller cap or guessing an effort offline", async () => {
	const s = sample(() => completion(post), "rest");
	await s.run(gpt, "post", { max_tokens: 128, temperature: 0.25 });
	const { input, options } = s.calls[0];
	assert.equal(input.reasoning_effort, "medium");
	assert.equal(input.max_completion_tokens, 128);
	assert.equal(input.temperature, 0.25);
	assert.equal(input.response_format.json_schema.name, "studio_post");
	assert.equal(options.returnRawResponse, undefined);
	assert.equal(structuredInput(gpt, "post", { max_tokens: 4096, response_format: {} }).reasoning_effort, undefined);
	const offline = sample(() => completion({ view: "required" }), "binding", false);
	await offline.run(inkling, "assistant");
	assert.equal(offline.calls[0].input.reasoning_effort, undefined);
	assert.equal(offline.calls[0].input.max_completion_tokens, undefined);
	await offline.run(inkling, "assistant", { max_tokens: 4096 });
	assert.equal(offline.calls[1].input.max_completion_tokens, 4096);
	assert.equal(
		structuredInput("@cf/google/gemma-4-26b-a4b-it", "post", { response_format: {} }).reasoning_effort,
		undefined,
	);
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

test("a valid theme with insufficient contrast reports the contrast requirement", async () => {
	const lowContrast = { ...baseTheme, ink: "#ffffff", link: "#eeeeee" };
	const s = sample(() => completion(lowContrast));
	await assert.rejects(s.run(defaultModel, "theme"), (error) => {
		assert.equal(error.status, 502);
		assert.match(error.message, /contrast/i);
		assert.match(error.message, /4\.5:1/);
		assert.doesNotMatch(error.message, /format|JSON mode/i);
		return true;
	});
	assert.equal(s.calls.length, 1);
	assert.equal(s.records.get("ai-check:editor:theme").passed, false);
});

test("structuredInput omits token fields when no max_tokens is supplied", () => {
	const input = structuredInput(defaultModel, "post", { response_format: {} });
	assert.equal("max_tokens" in input, false);
	assert.equal("max_completion_tokens" in input, false);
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
		await assert.rejects(
			s.run(),
			(e) => e.status === expected && reason.test(e.message) && !e.message.includes("private"),
		);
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
	assert.deepEqual(
		listing.models.map((model) => model.requiresPaidAccess),
		[true, false],
	);
	assert.equal(listing.models[0].support, "test");
});
