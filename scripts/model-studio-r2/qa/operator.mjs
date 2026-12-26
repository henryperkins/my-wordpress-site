import { load } from "./load.mjs";
import { maintainStudioRuns, runStudioWorkflow } from "emdash-studio/cloudflare/workflows";

export async function operator(request, scope) {
	const { env, store } = scope;
	const { action, runId, purpose, attempt, stepId, admissionId, bench } = await request.json();
	const clock = Math.floor(Date.now() / 900000) * 900000;
	const respond = (value) => Response.json(value);
	const inactive = () => respond({ state: "inert" });
	const db = env.STUDIO_RUNS;
	const control = await store.control();
	// Explicit bootstrap is allowed solely on the first generation.
	if (action === "provision" && env.QA_GENERATION === "v1" && !control) {
		if (!(await store.provision())) return inactive();
		return respond(await maintainStudioRuns({ ...scope, scheduledTime: clock }));
	}
	if (action === "maintenance") return respond(await maintainStudioRuns({ ...scope, scheduledTime: clock }));
	if (action === "fence" && !control && runId) {
		// Exercise actual callbacks with cached values absent. A candidate must
		// neither resume nor modify the waiting instance belonging to v1.
		const step = {
			do: (label, config, fn) => fn(),
			waitForEvent() {
				throw Error("Inert deployment attempted a wait");
			},
		};
		return respond(
			await runStudioWorkflow({ ...scope, step, event: { instanceId: runId, payload: { runId } } }),
		);
	}
	if (!control) return inactive();
	if (action === "bench" && (import.meta.env.DEV || env.QA_GENERATION === "v3"))
		return respond(await load(scope, bench));
	if (action === "summary") {
		const { results: calls } = await db.prepare("SELECT * FROM qa_calls ORDER BY attempt").all();
		const permit = await db.prepare("SELECT purpose,sealed FROM qa_permits").first();
		return respond({
			revision: control.revision,
			healthy: Date.now() - control.heartbeat < 1800000,
			heartbeat: control.heartbeat,
			enabled: !!control.generation,
			unattended: !!control.policyGeneration,
			permit,
			calls,
		});
	}
	if (
		action === "permit" &&
		["test", "faq"].includes(purpose) &&
		Number.isInteger(attempt) &&
		attempt > 0 &&
		attempt <= 6
	) {
		const update = await db
			.prepare(
				"UPDATE qa_permits SET purpose=? WHERE purpose IS NULL AND sealed=0 AND (SELECT COUNT(*) FROM qa_calls)=?",
			)
			.bind(purpose, attempt - 1)
			.run();
		return respond({ armed: update.meta.changes === 1 });
	}
	if (
		action === "pair" &&
		env.QA_GENERATION === "v3" &&
		Number.isInteger(attempt) &&
		attempt > 0 &&
		attempt <= 5
	) {
		const pair = await db
			.prepare(
				"INSERT INTO qa_chain(id,admissionId,firstSlot) SELECT 1,?,? WHERE (SELECT COUNT(*) FROM qa_calls)=? AND EXISTS(SELECT 1 FROM ms_runs WHERE admissionId=? AND state='pending' AND deployment=? AND expires>?) AND EXISTS(SELECT 1 FROM qa_permits WHERE purpose IS NULL AND sealed=0) ON CONFLICT DO NOTHING RETURNING id",
			)
			.bind(admissionId, attempt, attempt - 1, admissionId, env.QA_GENERATION, Date.now())
			.first();
		return respond({ armed: pair?.id === 1 });
	}
	if (action === "seal") {
		await db.prepare("UPDATE qa_permits SET purpose=NULL,sealed=1 WHERE id=1").run();
		if (env.QA_GENERATION === "v3") await db.prepare("DELETE FROM qa_chain WHERE id=1").run();
		return respond({ sealed: true });
	}
	if (!/^[a-f\d-]{36}$/.test(runId)) return inactive();
	const row = await store.read(runId);
	if (!row || row.deployment !== scope.host.deployment) return inactive();
	const instance = await env.STUDIO_WORKFLOWS.get(runId);
	if (action === "inspect") {
		const info = await instance.status();
		return respond({
			state: info.status,
			output: info.output,
			kind: info.error?.name,
			revision: row.revision,
			attempts: row.attempts,
		});
	}
	if (action === "signal" && ["draft", "forged"].includes(stepId)) {
		await instance.sendEvent({ type: "resume-" + stepId, payload: {} });
		return respond({ sent: true });
	}
	return inactive();
}
