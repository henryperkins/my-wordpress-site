import { canonical } from "./json.mjs";
import { requireActor } from "./sdk-runtime.mjs";
import { evaluateBoundary, restoreSnapshot } from "./workflow-evaluator.mjs";
import { checkWorkflowEnvelope, fail, safeFailure, validateValue } from "./workflow-values.mjs";
import { terminal, claimTTL } from "./workflow-transitions.mjs";
import { createPolicy, disclosure } from "./workflow-policy.mjs";
import { createDispatcher } from "./workflow-dispatch.mjs";

const missing = () => fail("NOT_FOUND", 404);
const changed = () => fail("REVIEW_CHANGED", 409);
// This is the complete projection allowed in a Workflow checkpoint.
export const progress = (row) =>
	row
		? { state: row.state, cursor: row.cursor, stepId: row.stepId, expires: row.expires }
		: { state: "inert" };

export function createWorkflowEngine({
	plans,
	services,
	host,
	store,
	runner,
	now = Date.now,
	requireReady,
	installation,
}) {
	const policy = createPolicy({ plans, services, host, store, now, requireReady, installation });
	async function emit(row, entry) {
		if (!services.onWorkflowEvent) return;
		const { name, version, runId, mode, state, reservedCalls, reservedTokens } = row;
		const event = { name, version, runId, mode, state, reservedCalls, reservedTokens };
		for (const key of ["invocationId", "elapsed", "attempts", "usage"])
			if (entry?.[key] != null) event[key] = structuredClone(entry[key]);
		if (entry?.id) event.stepId = entry.id;
		if (row.code) event.code = row.code;
		try {
			await services.onWorkflowEvent(Object.freeze(event));
		} catch {
			/* Telemetry never changes progress. */
		}
	}
	const sender = createDispatcher({ host, store, services, policy, now, emit });
	async function dispatch(id, cursor) {
		await sender.dispatch(id, cursor);
		return progress(await store.read(id, now()));
	}
	async function advance(runId, cursor) {
		const row = await store.read(runId, now());
		if (!row || row.cursor !== cursor || !["starting", "running"].includes(row.state)) return progress(row);
		let change, entry;
		try {
			const { plan, actor, draft } = await policy.current(row);
			if (row.state === "starting") change = { type: "begin" };
			else {
				entry = await evaluateBoundary(
					plan,
					{ input: draft.input, steps: row.payload.steps },
					{ mode: row.mode, actor, recheck: true, now },
				);
				if (entry.status === "succeeded") change = { type: "succeed", result: entry.result };
				else if (entry.status === "prepared")
					change = {
						type: "prepare",
						prepared: { ...entry, at: now(), limit: draft.limits[entry.id] ?? null },
					};
				else change = { type: "advance", entry, nextStepId: plan.steps[row.cursor + 1]?.id ?? null };
			}
		} catch (error) {
			change = { type: "fail", code: safeFailure(error).code };
		}
		let committed;
		try {
			committed = await store.commit(runId, row, { ...change, now: now() });
		} catch (error) {
			if (error.code !== "STORAGE_LIMIT") throw error;
			committed = await store.commit(runId, row, { type: "fail", code: "STORAGE_LIMIT", now: now() });
		}
		const current = await store.read(runId, now());
		if (committed === "applied" && current) await emit(current, entry);
		return progress(current);
	}
	async function signal(row) {
		if (
			row?.state !== "running" ||
			!row.wake ||
			row.mode !== "reviewed" ||
			!(await store.isActive(row, now()))
		)
			return;
		try {
			await runner.wake({ runId: row.runId }, row.wake);
		} catch {
			/* Sync or a bounded timeout will inspect the stored result. */
		}
	}
	async function ensure(row) {
		if (row?.state !== "starting" || !(await store.isActive(row, now()))) return;
		try {
			await policy.current(row);
			await runner.ensure({ runId: row.runId });
		} catch {
			/* A committed start can be synchronized by the same ID. */
		}
	}
	async function sync(row) {
		const { runId } = row;
		if (row.state === "dispatching" && row.claimedAt <= now() - claimTTL) {
			await store.commit(runId, row, { type: "recover", now: now() });
			return;
		}
		if (terminal(row.state) || row.state === "dispatching") return;
		if (!(await store.isActive(row, now()))) {
			await store.commit(runId, row, { type: "fail", code: "POLICY_CHANGED", now: now() });
			return;
		}
		const state = await runner.inspect({ runId }).catch(() => "unknown");
		if (state === "absent" && row.state === "starting") return ensure(row);
		if (["failed", "terminated", "complete", "absent"].includes(state)) {
			await store.commit(runId, row, { type: "fail", code: "RUNNER_STOPPED", now: now() });
			return;
		}
		await signal(row);
	}
	async function detail(row, summary) {
		try {
			const plan = plans.get(row.name);
			if (
				!plan ||
				row.deployment !== host.deployment ||
				row.payload.draft.pin.plan !== (await policy.identity(plan))
			)
				fail("PLAN_CHANGED");
			const { actor } = await policy.resolve(row.owner, plan, false);
			const { draft, prepared, steps, result } = row.payload;
			const completed = steps.filter((s) => s.status !== "failed");
			const options = { actor, recheck: true, now, mode: row.mode };
			const snapshot = { input: draft.input, steps: completed };
			await restoreSnapshot(plan, snapshot, options);
			const pending = prepared ?? steps.find((s) => s.status === "failed");
			if (pending) {
				const check = await evaluateBoundary(plan, snapshot, options);
				if (
					check.status !== "prepared" ||
					check.id !== pending.id ||
					canonical(check.input) !== canonical(pending.input)
				)
					fail("PLAN_CHANGED");
			}
			if (row.state === "succeeded") {
				const checked = await evaluateBoundary(plan, snapshot, options);
				if (
					checked.status !== "succeeded" ||
					canonical(checked.result) !== canonical(validateValue(plan.output, result, true))
				)
					fail("PLAN_CHANGED");
			}
			if (now() >= row.expires) missing();
			const latest = await store.summary(row.owner, row.runId, now());
			if (!latest || latest.revision !== row.revision) return { ...(latest ?? summary), redacted: true };
			return {
				...latest,
				redacted: false,
				input: draft.input,
				// Only the server compares a previously consumed review.
				steps: steps.map(({ confirmation, ...entry }) => entry),
				...(prepared ? { prepared } : {}),
				...(row.state === "succeeded" ? { result } : {}),
			};
		} catch {
			return { ...summary, redacted: true };
		}
	}
	async function admit(action, owner, body) {
		const plan = plans.get(body.name);
		const { draft, modelState } = await policy.materialize(owner, plan, body, action === "review-start");
		const request = { owner, draft, requestId: body.requestId, now: now() };
		if (action === "review-start") {
			const calls = plan.steps
				.filter((s) => s.ability.kind === "model")
				.map((s) => ({
					stepId: s.id,
					ability: s.ability.name,
					instructions: s.ability.instructions,
					schema: s.info.output_schema,
					...(draft.limits[s.id] ? { limit: draft.limits[s.id] } : {}),
				}));
			checkWorkflowEnvelope({
				...body,
				input: draft.input,
				admissionId: crypto.randomUUID(),
				confirmed: true,
			});
			const ticket = await store.stage(request);
			return {
				name: plan.name,
				version: plan.version,
				...ticket,
				mode: draft.mode,
				input: draft.input,
				budget: draft.budget,
				target: disclosure(modelState),
				storageNotice: host.storageNotice,
				calls,
				quota: !!services.quota,
			};
		}
		if (body.confirmed !== true) changed();
		policy.requireReady();
		const { run, admitted } = await store.admit({ ...request, admissionId: body.admissionId });
		if (admitted) await ensure(await store.read(run.runId, now(), owner));
		return (await store.summary(owner, run.runId, now())) ?? run;
	}
	async function handle(action, ctx, body) {
		const owner = requireActor(ctx.user, "plugins:manage").id;
		if (
			!ctx.request ||
			new URL(ctx.request.url).origin !== host.origin ||
			(ctx.request.headers.get("Origin") && ctx.request.headers.get("Origin") !== host.origin)
		)
			fail("ORIGIN_DENIED", 403);
		if (body.workflowProtocol !== 1) fail("CLIENT_INCOMPATIBLE", 409);
		if (!(await store.control())) fail("DURABLE_UNAVAILABLE", 503);
		if (action === "start" || action === "review-start") return admit(action, owner, body);
		if (action === "list") {
			await policy.resolve(owner, null, false);
			return store.list(owner, body.cursor, now(), body);
		}
		const { runId } = body;
		const summary = await store.summary(owner, runId, now());
		if (!summary || summary.name !== body.name || summary.version !== body.version) missing();
		await policy.resolve(owner, null, false);
		if (action === "status") return summary;
		const row = await store.read(runId, now(), owner);
		if (!row || row.name !== summary.name || row.version !== summary.version) missing();
		if (action === "detail") return detail(row, summary);
		if (action === "review") return sender.review(row, body);
		if (action === "confirm") {
			if (!(await sender.confirmable(row, body))) return summary;
			await sender.dispatch(runId, row.cursor, { owner, receipt: body, signal: ctx.request.signal });
			await signal(await store.read(runId, now(), owner));
		} else if (action === "sync") await sync(row);
		else if (action === "cancel" || action === "delete") {
			if (body.revision !== row.revision) changed();
			const type = action === "cancel" ? "cancel" : "remove";
			if ((await store.commit(runId, row, { type, now: now() })) !== "applied") changed();
			if (type === "remove") return { ...summary, revision: row.revision + 1, deleted: true };
			await runner.terminate({ runId }).catch(() => {});
		} else missing();
		return (await store.summary(owner, runId, now())) ?? missing();
	}
	return { handle, advance, dispatch, sync, preflight: policy.preflight, resolve: policy.resolve };
}
