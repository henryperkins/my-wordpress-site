import { apiFetch } from "emdash/plugin-utils";

const base = "/_emdash/api/plugins/model-studio/";
export function clientError(code, message, details) {
	return Object.assign(new Error(message), { code, details });
}

// While Model Studio checks who's signed in, anything that would send or change something waits for the
// answer. `check` resolves to true only for the account that was here before. After any other answer, nothing
// goes out until a later check succeeds, or Model Studio starts again and calls this with null.
let checking = null;
export function holdFor(check) {
	checking = check;
	check?.then((same) => {
		if (same && checking === check) checking = null;
	});
}
export async function accessChecked() {
	while (checking)
		if (!(await checking))
			throw clientError("ACCESS_UNCHECKED", "Your access couldn’t be checked, so nothing was sent. Try again.");
}

// These only read, and the server decides on every one of them who may.
const reads = ["list", "status", "detail", "describe"].map((action) => "workflows/" + action);

export async function studioRequest(path, body, signal) {
	if (body !== undefined && !reads.includes(path)) await accessChecked();
	let response, payload;
	try {
		response = await apiFetch(base + path, {
			credentials: "same-origin",
			mode: "same-origin",
			redirect: "error",
			cache: "no-store",
			signal,
			...(body !== undefined && {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			}),
		});
		payload = await response.json();
	} catch {
		if (signal?.aborted) throw clientError("ABORTED", "Request canceled. Usage may still be billed.");
		throw clientError(
			"NETWORK_ERROR",
			"Studio could not be reached. Check the site connection and sign in again.",
		);
	}
	if (!response.ok || payload?.success !== true) {
		const error = payload?.error;
		if (
			!signal?.aborted &&
			typeof window !== "undefined" &&
			(response.status === 401 || (response.status === 403 && error?.code !== "POLICY_DENIED"))
		) {
			window.dispatchEvent(
				new CustomEvent("model-studio:access-lost", { detail: { status: response.status, path } }),
			);
		}
		throw Object.assign(
			clientError(
				error?.code ?? "REQUEST_FAILED",
				typeof error?.message === "string"
					? error.message
					: response.status === 403
						? "You need permission to do this."
						: "Studio could not complete this request.",
				error?.details,
			),
			{ status: response.status },
		);
	}
	return payload.data;
}
