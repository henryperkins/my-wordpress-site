import assert from "node:assert/strict";
import { setTimeout as pause } from "node:timers/promises";
import { trialText } from "./gate.mjs";

export const plan = { name: "briefs/faq-brief", version: "1.0.0", workflowProtocol: 1 };
export const museum = { text: trialText };
export const prefix = "/_emdash/api/plugins/model-studio/";
export const budget = { maxCalls: 1, maxRequestedOutputTokens: 768 };

export function client(env, send = fetch) {
	const origin = env.QA_ORIGIN;
	async function call(route, body, actor) {
		const headers = {
			Origin: origin,
			Authorization: "Bearer " + env.QA_OPERATOR,
			"X-EmDash-Request": "1",
			"Content-Type": "application/json",
		};
		if (actor) headers["X-QA-Actor"] = actor;
		const response = await send(origin + (route === "_qa" ? "/" : prefix) + route, {
			headers,
			method: body === undefined ? "GET" : "POST",
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
			redirect: "error",
			signal: AbortSignal.timeout(95000),
		});
		const content = await response.json().catch(() => ({}));
		if (!response.ok || content.success === false)
			throw Object.assign(Error(route + " " + response.status + " " + (content.error?.code ?? "unknown")), {
				code: content.error?.code,
				status: response.status,
			});
		return route === "_qa" ? content : content.data;
	}
	const op = (action, fields = {}) => call("_qa", { action, ...fields });
	const flow = (action, body, actor) =>
		call("workflows/" + action, body && { workflowProtocol: 1, ...body }, actor);
	const view = (action, runId, fields = {}, actor) => flow(action, { ...plan, runId, ...fields }, actor);
	async function control(action, scope = "durable") {
		const { revision } = await flow("connection");
		return flow(action, { scope, confirmed: true, revision });
	}
	async function wait(runId, until = ["succeeded", "waiting_review"]) {
		let r;
		for (let i = 0; i < 75; i++) {
			r = await view("status", runId);
			if (until.includes(r.state)) return r;
			if (["failed", "outcome_unknown", "canceled", "expired"].includes(r.state))
				throw Error("Stopped at " + r.state + " " + r.code);
			await pause(Math.min(1800, 80 + i * 65));
		}
		throw Error("Timed out at " + r?.state);
	}
	async function review(mode = "mock", input = museum) {
		const body = {
			...plan,
			mode,
			input,
			requestId: crypto.randomUUID(),
			...(mode === "unattended" ? { budget } : {}),
		};
		const approval = await flow("review-start", body);
		assert.equal(approval.requestId, body.requestId);
		assert.equal(approval.mode, mode);
		return { approval, body: { ...body, admissionId: approval.admissionId, confirmed: true } };
	}
	async function start(mode = "mock", input = museum) {
		const { body } = await review(mode, input);
		return flow("start", body);
	}
	return { call, flow, view, op, control, wait, review, start };
}

// Runs in local workerd and, after deliberate provisioning, on the isolated
// Worker. Does not approve, enable or invoke a model.
export async function checkOffline(api) {
	const { op, flow, view, control, review, wait } = api;
	const before = await op("summary");
	const { items } = await flow("catalog");
	assert.deepEqual(
		items.map((x) => x.name),
		[plan.name],
	);
	await assert.rejects(flow("catalog", undefined, "editor"), { status: 403 });
	const preview = await flow("preview", { ...plan, mode: "mock", input: museum });
	assert.equal(preview.result.sourceWords, 9);
	assert.equal(preview.result.answerWords, 4);
	assert.equal(preview.result.faqs.items.length, 2);
	const health = await flow("connection");
	assert.equal((await op("summary")).revision, before.revision);
	if (!health.ready) {
		assert.ok((await control("test")).testedAt);
		assert.ok((await control("activate")).ready);
	}
	const { body } = await review();
	const [a, b] = await Promise.all([flow("start", body), flow("start", body)]);
	assert.equal(a.runId, b.runId);
	await assert.rejects(flow("start", { ...body, requestId: crypto.randomUUID() }));
	const runId = a.runId;
	const row = await wait(runId, ["succeeded"]);
	const d = await view("detail", runId);
	assert.deepEqual(d.result, preview.result);
	assert.equal(row.attempts, 0);
	assert.ok(!Object.hasOwn(row, "steps"));
	await assert.rejects(view("detail", runId, {}, "other"), { status: 404 });
	assert.equal(
		(await flow("list", {}, "other")).items.some((r) => r.runId === runId),
		false,
	);
	const status = await op("summary");
	assert.deepEqual(status.calls, before.calls);
	return {
		runId,
		state: row.state,
		counts: [d.result.sourceWords, d.result.faqs.items.length, d.result.answerWords],
		elapsed: row.updated - row.created,
		attempts: row.attempts,
	};
}
