import { createKyselyAdapter } from "@emdash-cms/auth/adapters/kysely";
import { createSettingsAccess, OptionsRepository } from "emdash";
import { createRunStore } from "./workflow-store.mjs";
import { compileWorkflows } from "./workflows.mjs";
import { compileExtensions } from "./sdk-runtime.mjs";
import { createWorkflowEngine, progress } from "./workflow-engine.mjs";
import { connectionAction, connectionActions, inspectWorkflows } from "./workflow-connections.mjs";
import { fail } from "./workflow-values.mjs";
import { terminal } from "./workflow-transitions.mjs";

export { createRunStore, inspectWorkflows };

export function createEmDashWorkflowAccess(database) {
	return async (owner) => {
		const db = typeof database === "function" ? await database() : database;
		const [user, plugin] = await Promise.all([
			createKyselyAdapter(db).getUserById(owner),
			db
				.selectFrom("_plugin_state")
				.select("status")
				.where("plugin_id", "=", "model-studio")
				.executeTakeFirst(),
		]);
		if (!user || user.disabled || plugin?.status !== "active") fail("PERMISSION_DENIED", 403);
		return { user, settings: createSettingsAccess(new OptionsRepository(db), "model-studio") };
	};
}

const validRef = (id) =>
	typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
export function createWorkflowBinding(binding) {
	async function inspect({ runId }) {
		try {
			const { status } = await (await binding.get(runId)).status();
			if (["waiting", "paused", "waitingForPause"].includes(status)) return "waiting";
			if (["running", "queued"].includes(status)) return "active";
			if (["terminated", "complete"].includes(status)) return status;
			return status === "errored" ? "failed" : "unknown";
		} catch (error) {
			return error?.status === 404 || /instance.*(not found|does not exist)/i.test(String(error?.message))
				? "absent"
				: "unknown";
		}
	}
	return {
		inspect,
		async ensure({ runId }) {
			if (!validRef(runId)) fail("INVALID_INPUT");
			try {
				await binding.create({ id: runId, params: { runId } });
				return "accepted";
			} catch {
				return ["absent", "unknown"].includes(await inspect({ runId })) ? "unknown" : "accepted";
			}
		},
		async wake({ runId }, stepId) {
			await (await binding.get(runId)).sendEvent({ type: "resume-" + stepId, payload: {} });
		},
		async terminate({ runId }) {
			await (await binding.get(runId)).terminate();
		},
	};
}

function runtime(env, host, catalog, plans, now = Date.now) {
	const store = createRunStore(env.STUDIO_RUNS, host);
	const runner = createWorkflowBinding(env.STUDIO_WORKFLOWS);
	const options = {
		host,
		store,
		runner,
		now,
		services: catalog,
		plans: plans ?? compileWorkflows(catalog, compileExtensions(catalog.extensions)),
	};
	return { ...options, engine: createWorkflowEngine(options) };
}

export function createCloudflareRunner({ env, host }) {
	return {
		inspectWorkflows: (catalog) => inspectWorkflows({ env, host, catalog }),
		async handle(action, ctx, body, plans, catalog) {
			const inspection = inspectWorkflows({ env, host, catalog });
			if (inspection.status !== "detected") {
				if (action === "connection") return { ...inspection, ready: false };
				fail("DURABLE_UNAVAILABLE", 503);
			}
			const config = runtime(env, host, catalog, plans);
			if (connectionActions.has(action))
				return connectionAction(action, ctx, body, { ...config, inspection });
			return config.engine.handle(action, ctx, body);
		},
	};
}

const safe = { retries: { limit: 2, delay: "1 second", backoff: "exponential" }, timeout: "15 seconds" };
const paid = { retries: { limit: 0, delay: "1 second" }, timeout: "60 seconds" };
function checkpoint(step, name, work, config = safe) {
	return step.do(name, config, async () => {
		try {
			return await work();
		} catch {
			throw Error("Workflow checkpoint unavailable");
		}
	});
}

async function runProbe(step, store, id) {
	const ready = await checkpoint(step, "probe-checkpoint", async () => {
		const row = await store.control();
		if (row?.probeId !== id) return false;
		if (["waiting", "signaled"].includes(row.probeState)) return true;
		return row.probeState === "starting" && store.configure(row.revision, { probeState: "waiting" });
	});
	if (!ready) return { state: "inert" };
	try {
		await step.waitForEvent("probe-suspension", { type: "resume-probe", timeout: "1 minute" });
	} catch {
		return { state: "failed" };
	}
	return checkpoint(step, "probe-verify", async () => {
		const c = await store.control();
		if (c?.probeId !== id || c.probeState !== "signaled") return { state: "inert" };
		const ok = await store.configure(c.revision, { probeState: "passed" });
		return { state: ok ? "succeeded" : "failed" };
	});
}

// Only IDs, cursor, timing and state cross checkpoint boundaries. Every
// callback reopens its own store state. Cached results never confer authority.
export async function runStudioWorkflow({ event, step, env, host, catalog }) {
	const runId = event?.payload?.runId;
	if (
		!validRef(runId) ||
		event.instanceId !== runId ||
		(event.workflowName && event.workflowName !== host.runnerId)
	)
		return { state: "inert" };
	const { store, engine } = runtime(env, host, catalog);
	async function observe() {
		const row = await store.read(runId);
		if (!row || row.deployment !== host.deployment) return { state: "inert" };
		return { ...progress(row), remaining: Math.min(3600000, Math.max(1, row.expires - Date.now())) };
	}
	let status = await checkpoint(step, "inspect", async () => {
		const c = await store.control();
		if (!c) return { state: "inert" };
		if (c.probeId === runId) return { state: "probe" };
		return observe();
	});
	if (status.state === "probe") return runProbe(step, store, runId);
	let rounds = 0;
	const waits = new Map();
	while (rounds++ < 132) {
		const { state, cursor, stepId } = status;
		if (terminal(state) || state === "inert") return { state };
		if (state === "ready_to_send") {
			status = await checkpoint(step, "dispatch-" + cursor, async () => engine.dispatch(runId, cursor), paid);
			continue;
		}
		if (state === "waiting_review" || state === "dispatching") {
			const count = (waits.get(cursor) ?? 0) + 1;
			waits.set(cursor, count);
			const label = cursor + "-" + count;
			if (count > 32) {
				return checkpoint(step, "wait-exhausted-" + cursor, async () => {
					const row = await store.read(runId);
					if (row?.state === "waiting_review" && row.cursor === cursor)
						await store.commit(runId, row, { type: "fail", now: Date.now(), code: "WAIT_EXHAUSTED" });
					return { state: (await observe()).state };
				});
			}
			const remaining =
				status.remaining ??
				(await checkpoint(step, "deadline-" + label, async () => (await observe()).remaining ?? 1));
			const seconds = Math.max(
				1,
				Math.floor(Math.min(remaining, state === "dispatching" ? 90000 : 3600000) / 1000),
			);
			try {
				await step.waitForEvent("wait-" + label, { type: "resume-" + stepId, timeout: seconds + " seconds" });
			} catch {
				/* An event or a timeout only asks us to check the authoritative row. */
			}
			status = await checkpoint(step, "resume-" + label, async () => {
				const row = await store.read(runId);
				if (row?.state === "dispatching")
					await store.commit(runId, row, { type: "recover", now: Date.now() });
				return observe();
			});
			continue;
		}
		if (state !== "starting" && state !== "running") return { state: "inert" };
		status = await checkpoint(step, state + "-" + cursor + "-" + rounds, async () =>
			engine.advance(runId, cursor),
		);
	}
	return { state: "failed" };
}

export async function maintainStudioRuns({
	env,
	host,
	catalog = {},
	scheduledTime = Date.now(),
	now = Date.now,
}) {
	if (!host.maintenance || new Date(scheduledTime).getUTCMinutes() % 15) return { status: "skipped" };
	const { store, runner, engine } = runtime(env, host, catalog);
	const c = await store.control();
	if (!c) return { status: "inert" };
	const quarter = Math.floor(scheduledTime / 900000);
	const time = now();
	if ((c.quarter ?? -1) >= quarter || c.lease > time) return { status: "duplicate" };
	if (!(await store.configure(c.revision, { lease: time + 120000 }))) return { status: "duplicate" };
	const stop = async (runId) => {
		const ref = { runId };
		if (["active", "waiting"].includes(await runner.inspect(ref))) await runner.terminate(ref);
	};
	try {
		const result = await store.sweep(time, stop);
		for (const ref of await store.stalled(time)) {
			const row = await store.read(ref.runId, time);
			if (!row) continue;
			if (
				row.generation !== c.generation ||
				(row.policyGeneration && row.policyGeneration !== c.policyGeneration)
			) {
				await store.commit(row.runId, row, { type: "fail", code: "POLICY_CHANGED", now: now() });
				await stop(row.runId);
			} else if (["failed", "terminated", "complete", "absent"].includes(await runner.inspect(ref))) {
				if (row.state !== "starting" || catalog.workflows) await engine.sync(row);
			}
		}
		if (host.reconcileGrant)
			for (const { grantKey } of await store.pending()) {
				if (await host.reconcileGrant(grantKey)) await store.resolved(grantKey);
			}
		const latest = await store.control();
		const complete =
			latest?.lease === time + 120000 &&
			(await store.configure(latest.revision, {
				lease: null,
				quarter,
				backlog: Number(result.backlog),
				...(result.backlog ? {} : { heartbeat: now() }),
			}));
		if (!complete) fail("SWEEP_CONFLICT", 409);
		return { status: "complete", ...result };
	} catch {
		const row = await store.control();
		if (row?.lease === time + 120000) await store.configure(row.revision, { lease: null });
		fail("MAINTENANCE_FAILED", 503);
	}
}
