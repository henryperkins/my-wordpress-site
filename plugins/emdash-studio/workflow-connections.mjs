import { requireActor } from "./sdk-runtime.mjs";
import { fail } from "./workflow-values.mjs";
import { healthy, disclosure } from "./workflow-policy.mjs";

export const adapterVersion = "1";
const present = (s) => typeof s === "string" && s.trim() && s.length <= 200;
const status = (id, found, valid = found) => ({
	id,
	status: !found ? "missing" : valid ? "detected" : "incomplete",
});

function validHost(host) {
	return (
		[
			host?.site,
			host?.environment,
			host?.origin,
			host?.alias,
			host?.deployment,
			host?.runnerId,
			host?.storageId,
			host?.connectionRevision,
		].every(present) &&
		typeof host.storageNotice === "string" &&
		!!host.storageNotice.trim() &&
		new URL(host.origin).origin === host.origin
	);
}

// A runner outage must not remove the owner's way to stop work. The store
// still has to match this exact deployment, and every action resolves its actor.
export function canRecover({ env, host }) {
	try {
		return (
			validHost(host) &&
			typeof host.resolveOwner === "function" &&
			typeof env?.STUDIO_RUNS?.prepare === "function"
		);
	} catch {
		return false;
	}
}

export function inspectWorkflows({ env, host, catalog }) {
	try {
		if (host?.inspectWorkflows) {
			const report = host.inspectWorkflows();
			if (typeof report?.then === "function") {
				void Promise.resolve(report).catch(() => {});
				return { status: "unknown", services: [] };
			}
			if (report?.status !== "detected") {
				const status = ["incomplete", "unsupported", "missing"].includes(report?.status)
					? report.status
					: "unknown";
				return { status, services: [{ id: "host", status }] };
			}
		}
		const workflow = env?.STUDIO_WORKFLOWS,
			db = env?.STUDIO_RUNS;
		const services = [
			status(
				"workflows",
				workflow,
				typeof workflow?.get === "function" && typeof workflow?.create === "function",
			),
			status("store", db, typeof db?.prepare === "function"),
			status("maintenance", host?.maintenance === true),
			status("owner", typeof host?.resolveOwner === "function"),
			status("definitions", catalog?.workflows?.definitions?.length > 0),
			status("host", host, validHost(host)),
		];
		return { status: services.every((s) => s.status === "detected") ? "detected" : "incomplete", services };
	} catch {
		return { status: "unknown", services: [] };
	}
}

export const connectionActions = new Set(["connection", "activate", "test", "disable", "disconnect"]);
export function trustedRequest(ctx, host) {
	if (
		!ctx.request ||
		new URL(ctx.request.url).origin !== host.origin ||
		(ctx.request.headers.get("Origin") && ctx.request.headers.get("Origin") !== host.origin)
	)
		fail("ORIGIN_DENIED", 403);
	return requireActor(ctx.user, "plugins:manage");
}
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const conflict = () => fail("REVIEW_CHANGED", 409);
const probeIssue = () => fail("PROBE_FAILED", 503);
const evidence = (control, time) => !!control.testedAt && time >= control.testedAt && healthy(control, time);

// The probe's only retained data is a random ID and a fixed state. Delete
// both before accepting the test. A buffered event is never authorization.
async function testConnection({ store, runner, now }, c) {
	if (!healthy(c, now())) fail("MAINTENANCE_STALE", 409);
	if (c.probeId && now() - c.probeTime < 60000) fail("PROBE_BUSY", 409);
	const runId = crypto.randomUUID();
	if (!(await store.configure(c.revision, { probeId: runId, probeState: "starting", probeTime: now() })))
		conflict();
	const ref = { runId };
	let sent = false;
	try {
		await runner.ensure(ref);
		for (let attempt = 0; attempt < 60; attempt++) {
			const row = await store.control();
			if (!row || row.probeId !== runId) probeIssue();
			if (row.probeState === "waiting" && !sent) {
				if (!(await store.configure(row.revision, { probeState: "signaled" }))) conflict();
				await runner.wake(ref, "probe");
				sent = true;
			}
			if (row.probeState === "passed" && sent) {
				if (
					!healthy(row, now()) ||
					!(await store.configure(row.revision, {
						probeId: null,
						probeState: null,
						probeTime: null,
						testedAt: now(),
					}))
				)
					probeIssue();
				const result = await store.control();
				if (!result || result.probeId || !result.testedAt) probeIssue();
				return;
			}
			await pause(Math.min(350, 40 + attempt * 25));
		}
		probeIssue();
	} catch {
		const row = await store.control();
		if (row?.probeId === runId) {
			await store.configure(row.revision, {
				probeId: null,
				probeTime: null,
				probeState: "failed",
				testedAt: null,
				generation: null,
				policyGeneration: null,
				policyKey: null,
			});
			await runner.terminate(ref).catch(() => {});
		}
		probeIssue();
	}
}

export async function connectionAction(action, ctx, body, options) {
	const { host, store, runner, engine, now, inspection } = options;
	const actor = trustedRequest(ctx, host);
	const unavailable = { ...inspection, ready: false, adapterVersion };
	const degraded = inspection.status !== "detected";
	if (degraded && !["connection", "disable", "disconnect"].includes(action)) {
		fail("DURABLE_UNAVAILABLE", 503);
	}
	let c;
	try {
		c = await store.control();
	} catch {
		if (action === "connection") return { ...unavailable, status: "incomplete", reason: "migration" };
		fail("DURABLE_UNAVAILABLE", 503);
	}
	if (!c) {
		if (action === "connection") return { ...unavailable, status: "incomplete", reason: "deployment" };
		fail("DURABLE_UNAVAILABLE", 503);
	}
	await engine.resolve(actor.id, null, false);
	if (action !== "connection") {
		if (c.revision !== body.revision || body.confirmed !== true) conflict();
		if (action === "test") await testConnection({ store, runner, now }, c);
		else {
			let patch;
			if (action === "activate") {
				if (!evidence(c, now())) fail("TEST_REQUIRED", 409);
				if (body.scope === "unattended") {
					if (!c.generation) fail("DURABLE_UNAVAILABLE", 409);
					const { key } = await engine.preflight(actor.id);
					patch = { policyGeneration: crypto.randomUUID(), policyKey: key };
				} else {
					if (c.generation) conflict();
					patch = { generation: crypto.randomUUID(), policyGeneration: null, policyKey: null };
				}
			} else if (action === "disable" && body.scope === "unattended")
				patch = { policyGeneration: null, policyKey: null };
			else
				patch = {
					generation: null,
					policyGeneration: null,
					policyKey: null,
					...(action === "disconnect"
						? { testedAt: null, probeId: null, probeState: null, probeTime: null }
						: {}),
				};
			if (!(await store.configure(c.revision, patch))) conflict();
		}
		c = await store.control();
		if (!c) conflict();
	}
	if (degraded)
		return { ...unavailable, revision: c.revision, enabled: !!c.generation, testedAt: c.testedAt };
	let target = null,
		policy = null;
	try {
		target = disclosure((await engine.resolve(actor.id, null, true, true)).modelState);
	} catch {}
	if (target && host.unattended) {
		try {
			const result = await engine.preflight(actor.id, true);
			policy = {
				...result.policy,
				active: !!c.policyGeneration && c.policyKey === result.key,
				eligible: true,
			};
		} catch {
			policy = { eligible: false, active: false };
		}
	}
	const ready = !!c.generation && evidence(c, now());
	return {
		...inspection,
		alias: host.alias,
		environment: host.environment,
		adapterVersion,
		storageNotice: host.storageNotice,
		revision: c.revision,
		ready,
		enabled: !!c.generation,
		maintenanceHealthy: healthy(c, now()),
		heartbeat: c.heartbeat,
		backlog: !!c.backlog,
		testedAt: c.testedAt,
		probeFailed: c.probeState === "failed",
		target,
		policy,
		unattended: !!(ready && policy?.active),
	};
}
