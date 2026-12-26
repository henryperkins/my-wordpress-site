import { canonical } from "./json.mjs";
import { checkCapacity, workflowLimits } from "./workflow-values.mjs";

export const terminal = (state) =>
	["succeeded", "failed", "expired", "canceled", "outcome_unknown"].includes(state);
export const reviewTTL = 300000,
	runTTL = 86400000,
	claimTTL = 90000,
	maintenanceTTL = 1800000;

export function aggregateUsage(steps) {
	const attempts = steps.filter((s) => s.delivery === "responded" || s.delivery === "unknown");
	const report = {};
	for (const field of ["inputTokens", "outputTokens"]) {
		const values = attempts.map((s) => s.usage?.[field]).filter((n) => Number.isSafeInteger(n) && n >= 0);
		if (!values.length) continue;
		const sum = values.reduce((a, b) => a + b, 0);
		if (Number.isSafeInteger(sum)) report[field] = sum;
		if (values.length < attempts.length) report.partial = true;
	}
	return report;
}
const integer = (n) => Number.isSafeInteger(n) && n >= 0;

function validLedger(row) {
	const { draft, steps, prepared } = row.payload;
	const { budget, limits } = draft;
	if (!prepared || prepared.id !== row.stepId || row.intent || row.invocationId) return false;
	if (row.mode === "reviewed") return !budget && !row.reservedCalls && !row.reservedTokens;
	if (row.mode !== "unattended" || !budget) return false;
	const { maxCalls, maxRequestedOutputTokens } = budget;
	const charges = steps.filter((step) => step.invocationId);
	const used = charges.reduce((sum, s) => sum + s.reserved, 0);
	return (
		[row.reservedCalls, row.reservedTokens, maxCalls, maxRequestedOutputTokens, prepared.limit].every(
			integer,
		) &&
		maxCalls === row.maxCalls &&
		maxRequestedOutputTokens === row.maxTokens &&
		charges.length === row.reservedCalls &&
		used === row.reservedTokens &&
		charges.every((c) => limits[c.id] === c.reserved && c.reserved > 0) &&
		row.reservedCalls < maxCalls &&
		maxCalls <= 3 &&
		prepared.limit === limits[prepared.id] &&
		prepared.limit > 0 &&
		prepared.limit <= row.maxTokens - used
	);
}
export function canReserve(row) {
	return validLedger(row);
}

// A transition describes fixed columns only. Missing payload means the SQL
// writer must leave that column alone, including when recording send intent.
export function transition(row, change) {
	const { type, now } = change;
	if (!row || !row.payload || row.expires <= now || row.updated > now) return null;
	const { state, payload, mode } = row;
	if (terminal(state)) return type === "remove" ? { payload: null, deleted: 1 } : null;
	if (type === "cancel" || type === "recover") {
		if (type === "recover" && (state !== "dispatching" || row.claimedAt > now - claimTTL)) return null;
		if (state === "dispatching" && row.intent) {
			// Intent survived but no response was committed. Preserve the attempt
			// in the same journal as an uncertain provider reply, including usage gaps.
			const { input, limit, at = row.claimedAt } = payload.prepared;
			return settlement(row, {
				id: row.stepId,
				input,
				invocationId: row.invocationId,
				delivery: "unknown",
				status: "failed",
				error: { code: "OUTCOME_UNKNOWN" },
				attempts: 1,
				elapsed: Math.max(0, now - row.claimedAt),
				waited: Math.max(0, row.claimedAt - at),
				...(limit ? { reserved: limit } : {}),
			});
		}
		return type === "cancel"
			? { state: "canceled", code: "CANCELED" }
			: { state: "failed", code: "CLAIM_STRANDED" };
	}
	if (type === "fail" && state !== "dispatching") return { state: "failed", code: change.code };
	if (type === "begin" && state === "starting") return { state: "running" };
	if (type === "claim" && ["ready_to_send", "waiting_review"].includes(state)) {
		if (!validLedger(row) || !change.invocationId || (state === "waiting_review") !== (mode === "reviewed"))
			return null;
		return {
			state: "dispatching",
			claimedAt: now,
			invocationId: change.invocationId,
			reservedCalls: row.reservedCalls + Number(mode === "unattended"),
			reservedTokens: row.reservedTokens + (mode === "unattended" ? payload.prepared.limit : 0),
		};
	}
	if (type === "intent" && state === "dispatching" && !row.intent && row.claimedAt > now - claimTTL)
		return { intent: 1 };
	if (state === "running") {
		if (
			type === "prepare" &&
			change.prepared.id === row.stepId &&
			["reviewed", "unattended"].includes(mode)
		) {
			const next = { ...payload, prepared: change.prepared };
			checkCapacity(next, workflowLimits.output + 2048);
			return {
				state: mode === "unattended" ? "ready_to_send" : "waiting_review",
				payload: canonical(next),
				wake: null,
			};
		}
		if (
			type === "advance" &&
			change.entry.id === row.stepId &&
			["passed", "fixture", "skipped"].includes(change.entry.status)
		) {
			const next = { ...payload, steps: [...payload.steps, change.entry] };
			checkCapacity(next);
			return {
				cursor: row.cursor + 1,
				stepId: change.nextStepId ?? null,
				payload: canonical(next),
				wake: null,
			};
		}
		if (type === "succeed" && !row.stepId) {
			const next = { ...payload, result: change.result };
			checkCapacity(next);
			return { state: "succeeded", payload: canonical(next), wake: null };
		}
	}
	if (type !== "settle" || state !== "dispatching" || row.claimedAt <= now - claimTTL) return null;
	return settlement(row, change.entry, change.nextStepId);
}

function settlement(row, entry, nextStepId) {
	const { payload, mode } = row;
	const sent = entry.delivery !== "not_sent";
	if (entry.id !== row.stepId || entry.invocationId !== row.invocationId || (!row.intent && sent))
		return null;
	const success = entry.delivery === "responded" && entry.status === "passed";
	const steps = [...payload.steps, entry];
	const next = { draft: payload.draft, steps };
	checkCapacity(next);
	return {
		state: success ? "running" : entry.delivery === "unknown" ? "outcome_unknown" : "failed",
		code: success ? null : entry.delivery === "unknown" ? "OUTCOME_UNKNOWN" : entry.error.code,
		payload: canonical(next),
		attempts: row.attempts + Number(sent),
		usage: canonical(aggregateUsage(steps)),
		cursor: row.cursor + Number(success),
		stepId: success ? (nextStepId ?? null) : row.stepId,
		wake: success && mode === "reviewed" ? entry.id : null,
		claimedAt: null,
		invocationId: null,
		intent: 0,
	};
}
