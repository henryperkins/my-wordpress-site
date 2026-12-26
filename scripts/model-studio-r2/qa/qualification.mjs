// No test runner imports this file. These checks require an explicit,
// one-based authorization count for each synthetic request. Never retry.
import assert from "node:assert/strict";
import { trialModel } from "./gate.mjs";
import { museum, budget } from "./trial.mjs";
async function arm(api, attempt, purpose) {
	assert.ok(Number.isInteger(attempt) && attempt >= 1 && attempt <= 6);
	const before = await api.op("summary");
	assert.equal(before.calls.length, attempt - 1);
	assert.deepEqual(before.permit, { purpose: null, sealed: 0 });
	assert.equal((await api.op("permit", { purpose, attempt })).armed, true);
}
function assertRoute(target) {
	assert.equal(target.model, trialModel);
	assert.equal(target.transport, "binding");
	assert.equal(target.gateway, null);
}
export async function testModel(api, attempt) {
	const { call } = api;
	const state = await call("connections");
	assert.equal(state.candidate, trialModel);
	const receipt = await call("connections/review", { revision: state.revision });
	assertRoute(receipt);
	assert.deepEqual(receipt.input, {});
	const { reviewedAt, reviewKey } = receipt;
	await arm(api, attempt, "test");
	const result = await call("connections/test", {
		confirmed: true,
		reviewedAt,
		reviewKey,
		revision: state.revision,
	});
	assert.ok(result.canActivate && result.lastTest.passed);
	const live = await call("connections/activate", { revision: result.revision });
	assert.equal(live.activeModel, trialModel);
}
export async function confirmMuseum(api, runId, attempt) {
	const { view } = api;
	const { state, stepId, revision } = await view("status", runId);
	assert.equal(state, "waiting_review");
	assert.equal(stepId, "draft");
	const receipt = await view("review", runId, { stepId, revision });
	assertRoute(receipt);
	assert.deepEqual(receipt.input, { content: museum.text });
	assert.equal(receipt.ability, "writing/generate-faq");
	const { reviewedAt, reviewKey, input } = receipt;
	const confirm = () =>
		view("confirm", runId, { stepId, revision, reviewedAt, reviewKey, input, confirmed: true });
	await arm(api, attempt, "faq");
	// Deliberate same-receipt concurrency, never a second inference permit.
	const responses = await Promise.allSettled([confirm(), confirm()]);
	assert.ok(responses.some((r) => r.status === "fulfilled"));
	for (const r of responses) if (r.status === "rejected") assert.equal(r.reason.status, 409);
	return inspectCompleted(api, runId, attempt);
}
export async function unattendedMuseum(api, attempt) {
	const { approval, body } = await api.review("unattended");
	assertRoute(approval.target);
	assert.deepEqual(approval.input, museum);
	assert.deepEqual(approval.budget, budget);
	assert.equal(approval.calls.length, 1);
	assert.equal(approval.calls[0].limit, 768);
	await arm(api, attempt, "faq");
	return api.flow("start", body);
}
export async function inspectCompleted(api, runId, attempt) {
	const status = await api.wait(runId, ["succeeded"]);
	const d = await api.view("detail", runId);
	assert.equal(d.redacted, false);
	assert.equal(status.attempts, 1);
	assert.equal(d.steps[1].delivery, "responded");
	assert.equal(d.steps[1].attempts, 1);
	assert.deepEqual(d.steps[1].input, { content: museum.text });
	assert.equal(d.result.sourceWords, 9);
	assert.equal(d.result.faqs.items.length, 2);
	assert.ok(d.result.answerWords > 0);
	const ledger = await api.op("summary");
	assert.equal(ledger.calls.length, attempt);
	const last = ledger.calls.at(-1);
	assert.equal(last.field, "max_tokens");
	assert.equal(last.requested, 768);
	if (status.mode === "unattended") {
		assert.equal(status.reservedCalls, 1);
		assert.equal(status.reservedTokens, 768);
	}
	return {
		runId,
		mode: status.mode,
		state: status.state,
		attempts: status.attempts,
		usage: status.usage,
		counts: [d.result.sourceWords, d.result.faqs.items.length, d.result.answerWords],
		reservedTokens: status.reservedTokens,
		field: last.field,
		requested: last.requested,
		elapsed: d.updated - d.created,
	};
}
