import { canonical } from "./json.mjs";
import { bounded, permit, providerError } from "./execution.mjs";
import { checkOutput } from "./sdk-runtime.mjs";
import { expired, fingerprint } from "./model-policy.mjs";
import { evaluateBoundary } from "./workflow-evaluator.mjs";
import {
	fail,
	safeFailure,
	checkWorkflowEnvelope,
	checkCapacity,
	workflowLimits,
} from "./workflow-values.mjs";
import { canReserve, reviewTTL } from "./workflow-transitions.mjs";
import { disclosure, modelRequest } from "./workflow-policy.mjs";
import { directTarget } from "./worker-target.mjs";
import { prepareBounded, verifyBounded, sendOnce, sendReviewed } from "./workflow-generation.mjs";

const stale = () => fail("REVIEW_CHANGED", 409);
const veto = (code) => ({ delivery: "not_sent", error: { code } });
const sig = ({ runId, stepId, revision, reviewKey, reviewedAt, input }) => ({
	runId,
	stepId,
	revision,
	reviewKey,
	reviewedAt,
	input,
});
const ageOK = (review, now) =>
	!review ||
	(Number.isSafeInteger(review.reviewedAt) &&
		now >= review.reviewedAt &&
		now - review.reviewedAt < reviewTTL);
const seenUsage = (usage) =>
	Object.fromEntries(
		["inputTokens", "outputTokens"]
			.filter((k) => Number.isSafeInteger(usage?.[k]) && usage[k] >= 0)
			.map((k) => [k, usage[k]]),
	);

export function createDispatcher({ host, store, services, policy, now, emit }) {
	async function check(row, signal, passive = false) {
		const { plan, actor, modelState, draft } = await policy.current(row, passive);
		const { steps, prepared } = row.payload;
		const step = plan.steps[row.cursor];
		if (!prepared || !modelState || step?.ability.kind !== "model" || prepared.id !== step.id)
			fail("PLAN_CHANGED", 409);
		const mapped = await evaluateBoundary(
			plan,
			{ input: draft.input, steps },
			{ mode: row.mode, actor, now, signal, recheck: true },
		);
		if (
			mapped.status !== "prepared" ||
			canonical(mapped.input) !== canonical(prepared.input) ||
			(draft.limits[step.id] ?? null) !== prepared.limit
		)
			fail("PLAN_CHANGED", 409);
		if (expired(modelState.model)) fail("MODEL_RETIRED", 410);
		return { modelState, actor, step, plan, input: mapped.input };
	}

	async function review(row, body, passive = true) {
		if (
			row.mode !== "reviewed" ||
			row.state !== "waiting_review" ||
			body.stepId !== row.stepId ||
			body.revision !== row.revision
		)
			stale();
		const { step, modelState, input } = await check(row, undefined, passive);
		const reviewedAt = body.reviewedAt ?? now();
		const display = {
			name: row.name,
			version: row.version,
			runId: row.runId,
			revision: row.revision,
			stepId: step.id,
			ability: step.ability.name,
			instructions: step.ability.instructions,
			schema: step.info.output_schema,
			...disclosure(modelState),
			input,
			reviewedAt,
			quota: !!services.quota,
		};
		const reviewKey = await fingerprint({
			owner: row.owner,
			pin: row.payload.draft.pin,
			origin: host.origin,
			display,
		});
		checkWorkflowEnvelope({
			...sig({ ...display, reviewKey }),
			confirmed: true,
			workflowProtocol: 1,
			name: row.name,
			version: row.version,
		});
		return { ...display, reviewKey };
	}

	async function confirmable(row, receipt) {
		if (receipt.confirmed !== true) stale();
		if (row.state !== "waiting_review" || row.revision !== receipt.revision) {
			const key = await fingerprint(sig(receipt));
			if (row.payload.steps.some((s) => s.confirmation === key)) return false;
			stale();
		}
		if (!ageOK(receipt, now())) stale();
		const expected = await review(row, receipt, false);
		if (canonical(sig(receipt)) !== canonical(sig(expected))) stale();
		return true;
	}

	async function dispatch(runId, cursor, interactive) {
		const row = await store.read(runId, now(), interactive?.owner);
		if (
			!row ||
			row.cursor !== cursor ||
			row.state !== (interactive ? "waiting_review" : "ready_to_send") ||
			row.mode !== (interactive ? "reviewed" : "unattended")
		)
			return;
		const receipt = interactive?.receipt;
		if (receipt && !(await confirmable(row, receipt))) return;
		const limit = row.payload.prepared?.limit;
		let initial, approved, call;
		try {
			initial = await check(row, interactive?.signal);
			if (!canReserve(row)) fail("BUDGET_EXCEEDED", 409);
			checkCapacity(row.payload, workflowLimits.output + 2048);
			approved = modelRequest(initial.modelState, initial.step.ability, initial.input, host);
			if (!interactive) {
				try {
					call = prepareBounded(approved, limit);
					verifyBounded(call, limit, true);
				} catch {
					fail("LIMIT_UNSUPPORTED", 409);
				}
			}
		} catch (error) {
			await store.commit(runId, row, { type: "fail", code: safeFailure(error).code, now: now() });
			return;
		}
		if (!ageOK(receipt, now())) stale();
		const invocationId = crypto.randomUUID();
		// No read-back can turn a lost claim acknowledgement into dispatch authority.
		const won = await store.commit(runId, row, { type: "claim", invocationId, now: now() });
		if (won !== "applied") return;
		const started = now();
		const { step, actor, modelState, plan } = initial;
		const { provider, model, service, binding, method } = modelState;
		const invocation = Object.freeze({
			invocationId,
			runId,
			stepId: step.id,
			limit,
			generation: row.generation,
		});
		const claimed = await store.read(runId, now());
		if (
			claimed?.state !== "dispatching" ||
			claimed.invocationId !== invocation.invocationId ||
			claimed.intent
		)
			return;
		let attempted = false,
			uncertainWrite = false,
			holder = claimed;
		async function recheck(signal) {
			const fresh = await check(holder, signal);
			if (!ageOK(receipt, now())) stale();
			if (
				fresh.modelState.provider !== provider ||
				fresh.modelState.binding !== binding ||
				fresh.modelState.method !== method ||
				directTarget(provider) !== binding ||
				binding?.run !== method ||
				signal.aborted
			)
				fail("POLICY_CHANGED", 409);
			if (call)
				try {
					verifyBounded(call, invocation.limit, true);
				} catch {
					fail("LIMIT_UNSUPPORTED", 409);
				}
		}
		let outcome;
		try {
			outcome = await bounded(interactive?.signal, 45000, async (signal) => {
				await permit(
					services,
					{
						runId: invocation.invocationId,
						actorId: actor.id,
						ability: step.ability.name,
						operation: "generate",
						surface: "playground",
						serviceId: service.id,
						destinationId: service.destinationId,
						model: model.id,
					},
					signal,
				);
				await recheck(signal);
				uncertainWrite = true;
				const intent = await store.commit(runId, claimed, { type: "intent", now: now() });
				if (intent !== "applied") {
					uncertainWrite = false;
					return veto("POLICY_CHANGED");
				}
				holder = { ...claimed, intent: 1, revision: claimed.revision + 1 };
				uncertainWrite = false;
				await recheck(signal);
				if (
					!(await store.holdsIntent(holder, now())) ||
					signal.aborted ||
					expired(model) ||
					!ageOK(receipt, now())
				)
					return veto("POLICY_CHANGED");
				if (provider !== services.provider || directTarget(provider) !== binding || binding?.run !== method)
					return veto("POLICY_CHANGED");
				policy.requireReady();
				attempted = true;
				if (call) return sendOnce(call, signal, binding, method);
				if (binding) return sendReviewed(approved, signal, binding, method);
				// Other R1 providers may be interactively reviewed. Without a raw
				// transport response, a thrown failure cannot prove non-delivery.
				try {
					const response = await provider.generateObject({
						...structuredClone(approved),
						extensionVersion: step.info.extensionVersion,
						runId: invocationId,
						signal,
					});
					return { delivery: "responded", ok: true, value: response.value, usage: seenUsage(response.usage) };
				} catch (error) {
					return { delivery: "unknown", error: { code: providerError(error).code } };
				}
			});
		} catch (error) {
			if (uncertainWrite) return;
			outcome = { delivery: attempted ? "unknown" : "not_sent", error: safeFailure(error) };
		}
		const reported = seenUsage(outcome.usage);
		const entry = {
			id: step.id,
			input: initial.input,
			invocationId,
			delivery: outcome.delivery,
			attempts: Number(outcome.delivery !== "not_sent"),
			elapsed: Math.max(0, now() - started),
			waited: Math.max(0, started - row.payload.prepared.at),
			...(limit ? { reserved: limit } : {}),
			...(receipt ? { confirmation: await fingerprint(sig(receipt)) } : {}),
			...(Object.keys(reported).length ? { usage: reported } : {}),
		};
		if (outcome.delivery === "responded" && outcome.ok) {
			try {
				entry.output = checkOutput(step.ability, outcome.value);
				entry.status = "passed";
			} catch (error) {
				entry.error = safeFailure(error);
				entry.status = "failed";
			}
		} else {
			entry.error = { code: outcome.delivery === "unknown" ? "OUTCOME_UNKNOWN" : outcome.error.code };
			entry.status = "failed";
		}
		try {
			await store.commit(runId, holder, {
				type: "settle",
				entry,
				nextStepId: plan.steps[row.cursor + 1]?.id ?? null,
				now: now(),
			});
		} catch {
			/* Resolve uncertain acknowledgement by invocation. Never send again. */
		}
		const saved = await store.read(runId, now());
		if (outcome.error?.code === "MODEL_RETIRED") {
			// D1 commits the revocation marker with a settled retirement. If a
			// cancellation won the CAS, still block only this deployment's grant.
			const key = modelState.grantKey;
			try {
				if (!(await store.control())) return;
				if (!(await store.blocked(key))) await store.blockGrant(key);
				if (await store.blocked(key)) {
					await bounded(null, 3000, () => modelState.revoke());
					await store.resolved(key);
				}
			} catch {
				/* Maintenance reconciles the durable marker for this grant. */
			}
		}
		if (saved?.payload.steps.some((s) => s.invocationId === invocationId)) await emit(saved, entry);
	}
	return { dispatch, review, confirmable, check };
}
