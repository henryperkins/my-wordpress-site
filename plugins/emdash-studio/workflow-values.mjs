import { StudioError } from "./sdk.mjs";
import { bytes, canonical } from "./json.mjs";

export const workflowLimits = Object.freeze({
	input: 81920,
	wrapper: 16384,
	envelope: 98304,
	output: 65536,
	retained: 524288,
});
export function fail(code, status = 400, path = []) {
	throw new StudioError(code, "The workflow could not continue.", status, { path });
}

export function freeze(value) {
	if (value && typeof value === "object" && !Object.isFrozen(value)) {
		for (const item of Object.values(value)) freeze(item);
		Object.freeze(value);
	}
	return value;
}

const encoder = new TextEncoder();
function jsonCopy(value, limit, overflow) {
	const json = canonical(value);
	if (encoder.encode(json).length > limit) fail(overflow, 413);
	return JSON.parse(json);
}

export function validateValue(type, value, output = false) {
	const code = output ? "INVALID_OUTPUT" : "INVALID_INPUT";
	const limit = output ? workflowLimits.output : workflowLimits.input;
	const overflow = output ? code : "TOO_LARGE";
	try {
		const parsed = type.safeParse(jsonCopy(value, limit, overflow));
		if (!parsed.success) fail(code, output ? 502 : 400, parsed.error.issues[0]?.path ?? []);
		return jsonCopy(parsed.data, limit, overflow);
	} catch (error) {
		if (error instanceof StudioError) throw error;
		fail(code, output ? 502 : 400);
	}
}

// Count both the wire and canonical representation. All variable wrappers,
// including approval IDs and punctuation, share one fixed allowance.
export function checkWorkflowEnvelope(body, raw) {
	const size = bytes(body);
	const length = typeof raw === "string" ? encoder.encode(raw).length : size;
	const input = Object.hasOwn(body, "input") ? bytes(body.input) : 0;
	if (
		input > workflowLimits.input ||
		Math.max(size, length) > workflowLimits.envelope ||
		Math.max(size, length) - input > workflowLimits.wrapper
	)
		fail("TOO_LARGE", 413, ["input"]);
}

export function safeFailure(error) {
	if (error instanceof StudioError) return { code: error.code, path: error.details?.path ?? [] };
	return { code: "WORKFLOW_FAILED", path: [] };
}
export const clone = (value) => JSON.parse(canonical(value));
export function checkCapacity(payload, reserve = 0) {
	if (bytes(payload) + reserve > workflowLimits.retained) fail("STORAGE_LIMIT", 413);
}
