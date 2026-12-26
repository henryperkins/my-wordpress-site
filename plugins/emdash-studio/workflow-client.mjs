import { canonical } from "./json.mjs";
import { studioRequest, clientError } from "./studio-request.mjs";
import { freeze } from "./workflow-values.mjs";

const changed = () => clientError("REVIEW_CHANGED", "The draft or selected run changed. Review it again.");
const incompatible = () => clientError("CLIENT_INCOMPATIBLE", "Update the workflow client or definition.");
const allowed = [
	"catalog",
	"connection",
	"describe",
	"preview",
	"review-start",
	"start",
	"list",
	"status",
	"detail",
	"review",
	"confirm",
	"cancel",
	"sync",
	"delete",
	"test",
	"activate",
	"disable",
	"disconnect",
];
export async function workflowRequest(action, body, signal) {
	if (!allowed.includes(action)) throw incompatible();
	const payload = body === undefined ? undefined : { ...body, workflowProtocol: 1 };
	const result = await studioRequest("workflows/" + action, payload, signal);
	if (result?.workflowProtocol !== 1) throw incompatible();
	return result;
}

export function bindWorkflow(name, { workflowProtocol, version } = {}) {
	if (
		workflowProtocol !== 1 ||
		typeof version !== "string" ||
		!version ||
		typeof name !== "string" ||
		!/^[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*$/.test(name)
	)
		throw incompatible();
	let pending, controller, uncertain;
	function invalidate() {
		pending = undefined;
		uncertain = undefined;
		controller?.abort();
		controller = undefined;
	}
	async function send(action, fields = {}, signal) {
		const value = await workflowRequest(action, { ...fields, name, version }, signal);
		if (action !== "list" && (value.name !== name || value.version !== version)) throw incompatible();
		if (fields.runId && fields.runId !== value.runId) throw incompatible();
		return value;
	}
	async function review(action, body) {
		invalidate();
		const gate = new AbortController();
		controller = gate;
		const wire = canonical(body);
		let data;
		try {
			data = await send(action, JSON.parse(wire), gate.signal);
		} catch (error) {
			if (gate.signal.aborted) throw changed();
			throw error;
		}
		if (controller !== gate) throw changed();
		if (
			action === "review-start"
				? data.requestId !== body.requestId || !data.admissionId
				: body.stepId !== data.stepId || body.revision !== data.revision || !data.reviewKey
		)
			throw incompatible();
		pending = { action, data: freeze(data), wire: action === "review-start" ? wire : canonical(data.input) };
		return data;
	}
	function consume(action, value, now) {
		const saved = pending;
		pending = undefined;
		if (!saved || saved.action !== action || saved.data !== value) throw changed();
		try {
			if (canonical(now) === saved.wire) return JSON.parse(saved.wire);
		} catch {}
		throw changed();
	}
	async function start(receipt, currentDraft) {
		const { admissionId, requestId } = receipt ?? {};
		const draft = consume("review-start", receipt, { ...currentDraft, requestId });
		const body = { ...draft, admissionId, confirmed: true };
		return startOnce(body);
	}
	async function startOnce(body) {
		const gate = controller;
		uncertain = undefined;
		try {
			const run = await send("start", body, gate.signal);
			if (gate !== controller) throw changed();
			return run;
		} catch (error) {
			if (gate === controller && error.code === "NETWORK_ERROR") uncertain = body;
			throw error;
		}
	}
	return {
		invalidate,
		describe: (signal) => send("describe", {}, signal),
		preview: (input, { mode = "mock", signal } = {}) =>
			send("preview", { input: JSON.parse(canonical(input)), mode }, signal),
		reviewStart: (draft, requestId) => review("review-start", { ...draft, requestId }),
		start,
		async recoverStart(currentDraft) {
			if (!uncertain) throw changed();
			const { admissionId, requestId, confirmed, ...draft } = uncertain;
			if (canonical(draft) !== canonical(currentDraft)) {
				invalidate();
				throw changed();
			}
			return startOnce(uncertain);
		},
		review: (runId, stepId, revision) => review("review", { runId, stepId, revision }),
		async confirm(receipt, currentInput) {
			const input = consume("review", receipt, currentInput);
			const { runId, stepId, revision, reviewedAt, reviewKey } = receipt;
			// A status poll can see the dispatch claim before this POST returns.
			// It may invalidate an unused review, never the committed request.
			controller = undefined;
			return send("confirm", { runId, stepId, revision, reviewedAt, reviewKey, input, confirmed: true });
		},
		list: (cursor, signal) => send("list", cursor ? { cursor } : {}, signal),
		status: (runId, signal) => send("status", { runId }, signal),
		detail: (runId, signal) => send("detail", { runId }, signal),
		cancel: (runId, revision) => send("cancel", { runId, revision }),
		sync: (runId) => send("sync", { runId }),
		delete: (runId, revision) => send("delete", { runId, revision }),
	};
}
