import plan from "../../docs/alex-retention.review.json" with { type: "json" };

// An offline decision table for the proposed schedule. No API, identifiers,
// content, deletion path or production effective date. Dates are epoch ms.
export function reviewWindow({ start, asOf, effective, client, hold }) {
	if (plan.activation !== false || plan.status !== "review_only") throw new Error("Expected a review-only policy");
	if (![start, asOf, effective].every(Number.isSafeInteger) || start > asOf ||
		start < effective || client !== false || hold !== false) return "excluded";
	const ageDays = (asOf - start) / 86_400_000;
	if (ageDays >= plan.policy.identifiable_transcripts_days) return "transcript review due";
	if (ageDays >= plan.policy.raw_call_audio_days) return "verify audio expiry only";
	return "within both windows";
}
