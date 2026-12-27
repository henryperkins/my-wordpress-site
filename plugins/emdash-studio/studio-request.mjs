import { apiFetch } from "emdash/plugin-utils";
import { accessHold } from "./access-hold.mjs";

const base = "/_emdash/api/plugins/model-studio/";
export function clientError(code, message, details) {
	return Object.assign(new Error(message), { code, details });
}

// One for the page. Everything here that would send or change something asks it first.
export const hold = accessHold();

// These only read, and the server decides on every one of them who may.
const reads = ["list", "status", "detail", "describe"].map((action) => "workflows/" + action);

export async function studioRequest(path, body, signal, since) {
	if (body !== undefined && !reads.includes(path)) await hold.passed(since);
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
