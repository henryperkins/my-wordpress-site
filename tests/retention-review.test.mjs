import test from "node:test";
import assert from "node:assert/strict";
import plan from "../docs/alex-retention.review.json" with { type: "json" };
import { reviewWindow } from "../scripts/measurement/retention-review.mjs";

const day = 86_400_000;
const start = Date.parse("2027-03-01T00:00:00Z");
const synthetic = { start, effective: start, asOf: start + 100 * day, client: false, hold: false };

test("the candidate keeps transcript deletion off at 30 days and has no activation date", () => {
	assert.equal(plan.activation, false);
	assert.equal(plan.policy.effective_at, null);
	assert.equal(plan.policy.applies_to_existing_records, false);
	assert.equal(plan.emdash_proposal.apply_global_form_expiry, false);
	assert.deepEqual(plan.elevenlabs_proposal.audio_only_candidate_for_isolated_testing, {
		retention_days: 30, delete_audio: true, delete_transcript_and_pii: false, apply_to_existing_conversations: false,
	});
	assert.equal(plan.elevenlabs_proposal.transcript_review.due_days, 90);
	assert.equal(plan.elevenlabs_proposal.transcript_review.mechanism, "unverified");
});

test("the 30/90 schedule keeps earlier records, clients, holds and unknown classifications out of scope", () => {
	for (const exception of [
		{ effective: null }, { start: start - 1 }, { asOf: start - 1 }, { client: true },
		{ hold: true }, { hold: undefined }, { client: undefined }, { start: NaN },
	]) assert.equal(reviewWindow({ ...synthetic, ...exception }), "excluded");
});

test("the review schedule changes at the two exact elapsed-time boundaries", () => {
	const at = offset => reviewWindow({ ...synthetic, asOf: start + offset });
	assert.equal(at(30 * day - 1), "within both windows");
	assert.equal(at(30 * day), "verify audio expiry only");
	assert.equal(at(90 * day - 1), "verify audio expiry only");
	assert.equal(at(90 * day), "transcript review due");
});
