import { completionIssue, structuredResponse } from "./ai-compat.mjs";

// Only the error for this particular request can establish retirement. Never
// inspect shared lastRequest fields, exception text or generated data for codes.
const fail = (code, properties) => {
	throw { code, ...properties };
};
export function checkSignal(signal) {
	if (signal.aborted) fail(signal.reason?.name === "TimeoutError" ? "TIMEOUT" : "ABORTED");
}

function upstream(status, code, retryAfter) {
	if (status === 410 || Number(code) === 5028) fail("MODEL_RETIRED");
	if (status === 429) {
		const delay = typeof retryAfter === "string" && /^\d{1,8}$/.test(retryAfter) ? Number(retryAfter) : null;
		fail("RATE_LIMITED", delay === null ? {} : { retryAfterSeconds: delay });
	}
	if (status === 403) fail("POLICY_DENIED");
	if (status === 401 || status === 503) fail("PROVIDER_UNAVAILABLE");
	if (status === 408 || status === 504) fail("TIMEOUT");
	fail("PROVIDER_FAILED");
}

async function read(response, signal, limit) {
	const { body, status } = response;
	if (
		status === 410 ||
		(status >= 300 && status < 400) ||
		!body ||
		Number(response.headers.get("content-length")) > limit
	) {
		try {
			await body?.cancel();
		} catch {}
		if (!response.ok || !body) upstream(status, undefined, response.headers.get("retry-after"));
		fail("INVALID_OUTPUT");
	}
	const reader = body.getReader();
	const chunks = [];
	let size = 0;
	try {
		for (;;) {
			checkSignal(signal);
			const { done, value } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > limit) {
				await reader.cancel();
				if (!response.ok) upstream(status, undefined, response.headers.get("retry-after"));
				fail("INVALID_OUTPUT");
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}
	let data;
	try {
		data = JSON.parse(await new Blob(chunks).text());
	} catch {
		upstream(status, undefined, response.headers.get("retry-after"));
	}
	if (!response.ok || data?.success === false || data?.errors?.length || data?.error) {
		const code = data?.errors?.[0]?.code ?? data?.error?.code ?? data?.code;
		upstream(status, code, response.headers.get("retry-after"));
	}
	return data;
}

export async function invoke(operation, signal, { envelope = false, limit = 256 * 1024 } = {}) {
	checkSignal(signal);
	let value;
	try {
		value = await operation();
	} catch (error) {
		checkSignal(signal);
		if (error?.name === "AbortError") fail("ABORTED");
		if (error?.name === "TimeoutError") fail("TIMEOUT");
		upstream(Number(error?.status ?? error?.statusCode), error?.code ?? error?.errors?.[0]?.code);
	}
	checkSignal(signal);
	const data = value instanceof Response ? await read(value, signal, limit) : value;
	checkSignal(signal);
	if (data?.success === false || data?.errors?.length || data?.error)
		upstream(0, data?.errors?.[0]?.code ?? data?.error?.code ?? data?.code);
	if (envelope || data?.success === true) {
		if (data?.success !== true || !Object.hasOwn(data, "result")) fail("PROVIDER_FAILED");
		return data.result;
	}
	return data;
}

export function restTransport(accountId, apiToken, signal) {
	const base = "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(accountId) + "/ai/";
	const request = (path, body, limit) =>
		invoke(
			() =>
				fetch(base + path, {
					method: body ? "POST" : "GET",
					headers: {
						Accept: "application/json",
						Authorization: "Bearer " + apiToken,
						...(body && { "Content-Type": "application/json" }),
					},
					...(body && { body: JSON.stringify(body) }),
					signal,
					redirect: "manual",
					credentials: "omit",
				}),
			signal,
			{ envelope: true, limit },
		);
	return {
		source: "rest",
		models: ({ page, per_page }) =>
			request("models/search?page=" + page + "&per_page=" + per_page, undefined, 1024 * 1024),
		schema: (name) => request("models/schema?model=" + encodeURIComponent(name)),
		run: (name, body) => request("run/" + name.split("/").map(encodeURIComponent).join("/"), body),
	};
}

export function parseGeneration(result) {
	const issue = completionIssue(result);
	if (issue === "refusal" || result?.refusal) fail("REFUSED");
	if (issue || result?.status === "incomplete" || result?.incomplete_details) fail("INCOMPLETE");
	const value = structuredResponse(result);
	if (!value || typeof value !== "object" || Array.isArray(value)) fail("INVALID_OUTPUT");
	const usage = {};
	for (const [key, amount] of [
		["inputTokens", result?.usage?.prompt_tokens ?? result?.usage?.input_tokens],
		["outputTokens", result?.usage?.completion_tokens ?? result?.usage?.output_tokens],
	]) {
		if (Number.isSafeInteger(amount) && amount >= 0) usage[key] = amount;
	}
	return { value, ...(Object.keys(usage).length && { usage }) };
}
