import { canonical } from "../../plugins/emdash-studio/json.mjs";
import { buildBody } from "../../plugins/emdash-studio/workers-profile.mjs";
import { parseGeneration } from "../../plugins/emdash-studio/workers-transport.mjs";

const prepared = new WeakMap();
const unsupported = () => {
	throw Object.assign(Error("Unsupported output limit"), { code: "LIMIT_UNSUPPORTED" });
};
const positive = (n) => Number.isSafeInteger(n) && n > 0;

export function inspectBounded(request) {
	const {
		serviceId,
		transport,
		gatewayId,
		noRetries,
		executionProfile: profile,
		tuning,
		maxOutputTokens,
	} = request;
	if (serviceId !== "workers-ai" || transport !== "binding" || gatewayId != null || noRetries !== true)
		unsupported();
	const field = profile?.capabilities?.tokens;
	if (!["max_tokens", "max_completion_tokens"].includes(field) || !profile.controls?.includes("max_tokens"))
		unsupported();
	const [min, max] = profile.ranges?.max_tokens ?? [];
	const saved = tuning?.max_tokens ?? profile.capabilities.defaults?.max_tokens;
	const ceilings = [max, maxOutputTokens ?? max, saved ?? max];
	if (!positive(min) || !ceilings.every(positive) || Math.min(...ceilings) < min) unsupported();
	// Validate the original tuning too, before replacing its token count.
	try {
		buildBody(request);
	} catch {
		unsupported();
	}
	return { field, min, max: Math.min(...ceilings) };
}

export function prepareBounded(request, reserved) {
	const approved = structuredClone(request);
	const { field, min, max } = inspectBounded(approved);
	if (!positive(reserved) || reserved < min || reserved > max) unsupported();
	const body = buildBody({ ...approved, tuning: { ...approved.tuning, max_tokens: reserved } });
	const call = Object.freeze({ body });
	prepared.set(call, { model: approved.model, field, reserved, original: canonical(body) });
	verifyBounded(call, reserved);
	return call;
}

export function verifyBounded(call, reserved) {
	const proof = prepared.get(call);
	if (!proof || proof.reserved !== reserved || !positive(reserved)) unsupported();
	const alternate = proof.field === "max_tokens" ? "max_completion_tokens" : "max_tokens";
	if (
		call.body[proof.field] !== reserved ||
		Object.hasOwn(call.body, alternate) ||
		canonical(call.body) !== proof.original
	)
		unsupported();
}

function counters(raw) {
	const usage = {};
	for (const [key, n] of [
		["inputTokens", raw?.prompt_tokens ?? raw?.input_tokens],
		["outputTokens", raw?.completion_tokens ?? raw?.output_tokens],
	]) {
		if (Number.isSafeInteger(n) && n >= 0) usage[key] = n;
	}
	return Object.keys(usage).length ? { usage } : {};
}

function classify(status, error) {
	if (status === 410 || Number(error) === 5028) return "MODEL_RETIRED";
	if (status === 429) return "RATE_LIMITED";
	if (status === 403) return "POLICY_DENIED";
	if (status === 401 || status === 503) return "PROVIDER_UNAVAILABLE";
	if (status === 408 || status === 504) return "TIMEOUT";
	return "PROVIDER_FAILED";
}

async function readResult(response) {
	if (!response.body) return null;
	const reader = response.body.getReader();
	const pieces = [];
	let size = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > 256 * 1024) {
				await reader.cancel();
				return null;
			}
			pieces.push(value);
		}
	} finally {
		reader.releaseLock();
	}
	try {
		return JSON.parse(await new Blob(pieces).text());
	} catch {
		return null;
	}
}

function responded(status, data) {
	const result = data?.success === true ? data.result : data;
	const observed = { delivery: "responded", ...counters(result?.usage ?? data?.usage) };
	const error = (code) => ({ ...observed, ok: false, error: { code } });
	if (status < 200 || status >= 300 || data?.success === false || data?.error || data?.errors?.length)
		return error(classify(status, data?.errors?.[0]?.code ?? data?.error?.code ?? data?.code));
	try {
		const { value } = parseGeneration(result);
		return { ...observed, ok: true, value };
	} catch (e) {
		return error(["REFUSED", "INCOMPLETE"].includes(e.code) ? e.code : "INVALID_OUTPUT");
	}
}

export async function sendOnce(call, signal, binding) {
	const proof = prepared.get(call);
	const veto = (code) => ({ delivery: "not_sent", error: { code } });
	try {
		verifyBounded(call, proof?.reserved);
	} catch {
		return veto("LIMIT_UNSUPPORTED");
	}
	// Reuse of this object or a serialized copy can never grant a second invocation.
	prepared.delete(call);
	if (signal.aborted) return veto("ABORTED");
	if (typeof binding?.run !== "function") return veto("PROVIDER_UNAVAILABLE");
	try {
		const raw = await binding.run(proof.model, call.body, { returnRawResponse: true, signal });
		if (raw instanceof Response) return responded(raw.status, await readResult(raw));
		return responded(200, raw);
	} catch (e) {
		const code =
			e?.name === "TimeoutError"
				? "TIMEOUT"
				: e?.name === "AbortError"
					? "ABORTED"
					: classify(Number(e?.status ?? e?.statusCode), e?.code ?? e?.errors?.[0]?.code);
		return { delivery: "unknown", error: { code } };
	}
}
