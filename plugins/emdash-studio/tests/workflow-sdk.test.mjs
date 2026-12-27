import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { z } from "zod";
import { defineAbility, defineExtension } from "emdash-studio/sdk";
import { bytes } from "../json.mjs";

const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url)));
const api = pkg.exports["./workflows"] ? await import("emdash-studio/workflows") : {};
const { defineWorkflow, compileWorkflows, runWorkflow } = api;
test("the independent FAQ brief preserves both branches, and its fixture only substitutes the model reply", async () => {
	assert.equal(typeof defineWorkflow, "function");
	const { studio, museum, short, brief } = await import("./workflow-fixture.mjs");
	const plan = compileWorkflows(studio).get(brief.name);
	const original = globalThis.fetch;
	let requests = 0;
	globalThis.fetch = () => {
		requests++;
		throw Error("offline");
	};
	try {
		const trace = await runWorkflow(plan, museum, { mode: "mock" });
		assert.equal(trace.ok, true);
		assert.equal(trace.result.sourceWords, 9);
		assert.equal(trace.result.answerWords, 4);
		assert.equal(trace.result.faqs.items.length, 2);
		assert.deepEqual(
			trace.steps.map((s) => s.status),
			["passed", "fixture", "passed"],
		);
		assert.equal(trace.steps[1].fixture.id, "museum");
		trace.result.faqs.items[0].answer = "edited";
		assert.equal(trace.steps[1].output.items[0].answer, "At noon.");
		const skipped = await runWorkflow(plan, short);
		assert.deepEqual(skipped.result, { sourceWords: 4, answerWords: 0, faqs: null });
		assert.deepEqual(
			skipped.steps.map((s) => s.status),
			["passed", "skipped", "passed"],
		);
		assert.equal(skipped.steps[2].input.text, "");
		assert.equal(
			(await runWorkflow(plan, { text: "a b c d e f g h i j k" })).steps[1].input.content,
			"a b c d e f g h i j k",
		);
		assert.equal((await runWorkflow(plan, museum, { mode: "local" })).error.code, "INVALID_MODE");
		assert.equal((await runWorkflow(plan, museum, { mode: "live" })).error.code, "INVALID_MODE");
		assert.equal(requests, 0);
	} finally {
		globalThis.fetch = original;
	}
});

const schema = z.strictObject({ text: z.string() });
const header = {
	name: "briefs/echo",
	version: "1.0.0",
	label: "Echo",
	description: "Return a value.",
	input: schema,
	output: schema,
};
const echo = defineAbility({
	...header,
	name: "lab/echo",
	permission: "plugins:read",
	contractVersion: 1,
	execute: ({ input }) => input,
});
const map = ({ input }) => input;
function lab(a = echo) {
	return defineExtension({ id: "lab", name: "Lab", version: "1.0.0", abilities: [a] });
}
function compile(definition, a = echo) {
	return compileWorkflows({ extensions: [lab(a)], workflows: { definitions: [definition], pure: [a] } }).get(
		header.name,
	);
}
function planFor({
	ability = echo,
	mapper = map,
	finish = ({ steps }) => steps.one,
	settings = header,
} = {}) {
	return compile(defineWorkflow(settings).step("one", ability, { map: mapper }).finish(finish), ability);
}

test("compilation requires exact registered definitions, explicit kinds, valid fixtures and finite ordered plans", async () => {
	const { studio, brief, writing, countWords, faq } = await import("./workflow-fixture.mjs");
	const make = (patch) => compileWorkflows({ ...studio, workflows: { ...studio.workflows, ...patch } });
	assert.equal(compileWorkflows({}).size, 0);
	for (const patch of [
		{ definitions: [brief, brief] },
		{ pure: [{ ...countWords }] },
		{ models: [] },
		{ models: [countWords] },
		{ pure: [countWords, countWords] },
		{ pure: [faq] },
	])
		assert.throws(() => make(patch));
	assert.throws(() =>
		compileWorkflows({ ...studio, extensions: [{ ...writing, abilities: [{ ...countWords }, faq] }] }),
	);
	const builder = defineWorkflow(header);
	const one = builder.step("once", echo, { map });
	assert.equal(Object.isFrozen(one), true);
	assert.throws(() => compile(builder.finish(map)));
	assert.throws(() => compile(one.step("once", echo, { map }).finish(map)));
	for (const id of ["__proto__", "prototype", "constructor", "1", "A", "a".repeat(41), null])
		assert.throws(() => compile(builder.step(id, echo, { map }).finish(map)));
	for (const change of [{ label: " " }, { name: "echo" }, { version: "v1" }, { version: "01.1.0" }])
		assert.throws(() => planFor({ settings: { ...header, ...change } }));
	let long = builder;
	for (let i = 0; i < 12; i++) long = long.step("x" + i, echo, { map });
	assert.equal(compile(long.finish(map)).steps.length, 12);
	assert.throws(() => compile(long.step("extra", echo, { map }).finish(map)));
	const model = (n, fixture) => {
		let b = builder;
		for (let i = 0; i < n; i++) b = b.step("m" + i, faq, { map, fixture });
		return b.finish(map);
	};
	assert.throws(() => make({ definitions: [model(4, "museum")] }));
	assert.throws(() => make({ definitions: [model(1, "typo")] }));
	const missing = make({ definitions: [model(1)] }).get(header.name);
	assert.equal((await runWorkflow(missing, { text: "x" })).error.code, "MISSING_FIXTURE");
});

test("schemas preserve omitted false and zero defaults, validate every boundary and stop on failure", async () => {
	const nested = z.strictObject({
		flags: z.strictObject({ on: z.boolean().default(false), n: z.number().default(0) }),
	});
	const plan = planFor({
		settings: { ...header, input: nested },
		mapper: ({ input }) => ({ text: JSON.stringify(input.flags) }),
	});
	assert.equal(plan.manifest.input_schema.properties.flags.required?.length ?? 0, 0);
	assert.deepEqual(JSON.parse((await runWorkflow(plan, { flags: {} })).result.text), { on: false, n: 0 });
	const failure = await runWorkflow(plan, { flags: { n: "0" } });
	assert.equal(failure.error.code, "INVALID_INPUT");
	assert.deepEqual(failure.error.path, ["flags", "n"]);
	assert.equal((await runWorkflow(plan, { flags: { extra: true } })).ok, false);
	for (const mapper of [
		async () => ({ text: "x" }),
		() => ({ text: undefined }),
		() => ({ text: 8 }),
		() => ({ text: "s", extra: true }),
		({ input }) => {
			input.text = "corrupt";
			return input;
		},
		({ steps }) => steps.future ?? { text: "oops" },
	]) {
		const t = await runWorkflow(planFor({ mapper }), { text: "x" });
		assert.equal(t.ok, false);
		assert.equal(t.steps.at(-1).status, "failed");
	}
	for (const invalid of [() => 0, () => Promise.reject(Error("SECRET")), () => undefined]) {
		let mapped = false;
		const def = defineWorkflow(header)
			.when("a", echo, {
				if: invalid,
				map() {
					mapped = true;
				},
			})
			.finish(map);
		const r = await runWorkflow(compile(def), { text: "x" });
		assert.equal(r.error.code, "INVALID_PREDICATE");
		assert.equal(mapped, false);
		assert.doesNotMatch(JSON.stringify(r), /SECRET/);
	}
	let later = 0;
	const bad = { ...echo, execute: () => ({ text: null }) };
	const fail = await runWorkflow(
		compile(
			defineWorkflow(header)
				.step("a", bad, { map })
				.step("b", bad, {
					map() {
						later++;
					},
				})
				.finish(map),
			bad,
		),
		{ text: "ok" },
	);
	assert.equal(fail.error.code, "INVALID_OUTPUT");
	assert.equal(later, 0);
	assert.equal(
		(await runWorkflow(planFor({ finish: () => ({ text: 1 }) }), { text: "x" })).error.code,
		"INVALID_OUTPUT",
	);
	const guarded = { ...echo, canExecute: () => false };
	assert.equal(
		(await runWorkflow(planFor({ ability: guarded }), { text: "x" })).error.code,
		"PERMISSION_DENIED",
	);
	assert.equal(
		(await runWorkflow(planFor(), { text: "x" }, { signal: AbortSignal.abort() })).error.code,
		"ABORTED",
	);
});

test("count UTF-8 JSON bytes including escaped strings, parsed defaults and outputs", async () => {
	const at = (n) => ({ text: '📝"\n' + "x".repeat(n - bytes({ text: '📝"\n' })) });
	const pass = planFor({ ability: { ...echo, execute: () => ({ text: "small" }) } });
	assert.equal((await runWorkflow(pass, at(81920))).ok, true);
	assert.equal((await runWorkflow(pass, at(81921))).error.code, "TOO_LARGE");
	assert.equal((await runWorkflow(planFor(), at(65536))).ok, true);
	assert.equal((await runWorkflow(planFor(), at(65537))).error.code, "INVALID_OUTPUT");
	const huge = z.strictObject({ text: z.string().default(at(81921).text) });
	assert.equal(
		(await runWorkflow(planFor({ settings: { ...header, input: huge } }), {})).error.code,
		"TOO_LARGE",
	);
	assert.equal(
		(await runWorkflow(planFor({ mapper: () => at(81921) }), { text: "x" })).error.code,
		"TOO_LARGE",
	);
});

test("the test harness detects a mutable closure without running callbacks at registration", async () => {
	const { checkDeterminism, createClock } = await import("emdash-studio/workflows/testing");
	let count = 0;
	const plan = planFor({ mapper: () => ({ text: String(++count) }) });
	assert.equal(count, 0);
	await assert.rejects(() => checkDeterminism(plan, { text: "X" }), /deterministic/);
	const clock = createClock(10);
	clock.advance(5);
	assert.equal(clock.now(), 15);
	await checkDeterminism(planFor(), { text: "Y" }, { now: clock.now });
});

test("actual Workflow SDK type-checks section 04 and rejects mutation, forward references, unhandled skips and invalid mappings", () => {
	const ts = createRequire(createRequire(import.meta.url).resolve("@astrojs/check"))("typescript");
	const file = fileURLToPath(new URL("./workflow-types.mts", import.meta.url));
	const opts = {
		strict: true,
		noEmit: true,
		skipLibCheck: true,
		target: ts.ScriptTarget.ES2022,
		module: ts.ModuleKind.NodeNext,
		types: [],
	};
	const errors = ts.getPreEmitDiagnostics(ts.createProgram([file], opts));
	assert.deepEqual(
		errors.map((e) => ts.flattenDiagnosticMessageText(e.messageText, "\n")),
		[],
	);
});

test("optional workflow words reach the manifest, and leave every other workflow's identity alone", async () => {
	const { brief, studio } = await import("./workflow-fixture.mjs");
	const { fingerprint } = await import("../model-policy.mjs");
	const [count] = studio.workflows.pure;
	const header = {
		name: "notes/words",
		version: "1.0.0",
		label: "Words",
		description: "Counts.",
		input: count.input,
		output: count.output,
	};
	const make = (extra, one, two) =>
		defineWorkflow({ ...header, ...extra })
			.step("one", count, { map: ({ input }) => input, ...one })
			.when("two", count, { if: () => false, map: ({ input }) => input, ...two })
			.finish(({ steps }) => steps.one);
	const plan = (definition) =>
		compileWorkflows({
			extensions: studio.extensions,
			workflows: { definitions: [definition], pure: [count] },
		}).get("notes/words");

	// Stored runs are tied to this value, which comes from the SDK before these words existed.
	const plain = plan(make());
	assert.equal(await fingerprint(plain.identity), "4eb5138617065267b811c7d3859074849a5d729fb23a8535fd7ff175eb9d154e");
	assert.ok(!["whenToUse", "outcome"].some((key) => key in plain.manifest));
	assert.ok(!plain.manifest.steps.some((step) => "summary" in step || "skipReason" in step));

	const words = { whenToUse: "You have a page.", outcome: "A word count." };
	const { manifest } = plan(make(words, { summary: "Count them." }, { skipReason: "Once was enough." }));
	assert.deepEqual([manifest.whenToUse, manifest.outcome], [words.whenToUse, words.outcome]);
	assert.deepEqual(
		manifest.steps.map(({ summary, skipReason }) => [summary, skipReason]),
		[["Count them.", undefined], [undefined, "Once was enough."]],
	);
	for (const [extra, one, two] of [
		[{ whenToUse: " " }],
		[{ outcome: 4 }],
		[{ outcome: "x".repeat(301) }],
		[{}, { summary: "" }],
		[{}, {}, { skipReason: {} }],
		// Only a conditional step can be skipped.
		[{}, { skipReason: "Never skipped." }],
	])
		assert.throws(() => make(extra, one, two), /Invalid workflow/);

	// The installable example shows developers all four.
	const example = compileWorkflows(studio).get(brief.name).manifest;
	assert.ok(example.whenToUse && example.outcome && example.steps.every((step) => step.summary));
	assert.ok(example.steps.every((step) => step.conditional === !!step.skipReason));
});
