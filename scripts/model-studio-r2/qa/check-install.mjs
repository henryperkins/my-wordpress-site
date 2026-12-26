import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({
	resolve(id, ctx, next) {
		if (id.startsWith("cloudflare:")) throw Error("Nonportable import");
		return next(id, ctx);
	},
});
globalThis.fetch = () => {
	throw Error("Outbound network disabled");
};
const { compileWorkflows, runWorkflow } = await import("emdash-studio/workflows");
const { createStudio } = await import("emdash-studio/platform");
const { catalog } = await import("./src/runtime.mjs");
const blank = createStudio();
const ctx = { user: { id: "operator", role: 50 } };
assert.deepEqual((await blank.routes["workflows/catalog"].handler(ctx)).items, []);
const plan = compileWorkflows(catalog).get("briefs/faq-brief");
for (const [text, words, answers] of [
	["The museum opens at noon. Entry costs five dollars.", 9, 4],
	["Open by appointment only.", 4, 0],
]) {
	const value = await runWorkflow(plan, { text }, { mode: "mock", actor: ctx.user });
	assert.ok(value.ok, JSON.stringify(value.error));
	assert.deepEqual([value.result.sourceWords, value.result.answerWords], [words, answers]);
	assert.equal(value.result.faqs?.items.length ?? 0, answers ? 2 : 0);
}
console.error("Verified offline, blank installation and 9/2/4, 4/null/0 projections.");
