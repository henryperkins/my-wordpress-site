import { z } from "zod";
import { canonical } from "./json.mjs";
import { requireActor } from "./sdk-runtime.mjs";
import { connectionManager } from "./connections.mjs";
import { approvedModelRequest, bounded } from "./execution.mjs";
import { expired, fingerprint } from "./model-policy.mjs";
import { directTarget } from "./worker-target.mjs";
import { prepareBounded, verifyBounded } from "./workflow-generation.mjs";
import { checkMode } from "./workflow-evaluator.mjs";
import { validateValue, fail } from "./workflow-values.mjs";
import { maintenanceTTL } from "./workflow-transitions.mjs";

const positive = z.number().int().positive();
const text = z.string().trim().min(1).max(180);
const budgetSchema = z.strictObject({ maxCalls: positive.max(3), maxRequestedOutputTokens: positive });
const step = z.strictObject({
	id: text,
	ability: text,
	contractVersion: positive,
	maxOutputTokens: positive,
});
const grantSchema = z.strictObject({
	workflow: text,
	version: text,
	serviceId: z.literal("workers-ai"),
	modelId: text,
	steps: z.array(step).min(1).max(3),
	budget: budgetSchema,
});
const policySchema = z.strictObject({ revision: text, grants: z.array(grantSchema).min(1).max(128) });
const deny = () => fail("POLICY_CHANGED", 409);
export const isLive = (mode) => mode === "reviewed" || mode === "unattended";
export const healthy = (control, now) =>
	!!control?.heartbeat && now - control.heartbeat <= maintenanceTTL && control.heartbeat <= now + 60000;
export const disclosure = (state) =>
	state
		? {
				provider: state.service.name,
				model: state.model.id,
				transport: state.service.transport,
				gateway: state.service.effectiveOptions.gatewayId ?? null,
				processingNotice: state.service.processingNotice,
			}
		: null;

function checkBudget(budget, grant) {
	const parsed = budgetSchema.safeParse(budget);
	if (
		!parsed.success ||
		budget.maxCalls > grant.budget.maxCalls ||
		budget.maxRequestedOutputTokens > grant.budget.maxRequestedOutputTokens ||
		budget.maxCalls < grant.steps.length
	)
		fail("BUDGET_EXCEEDED", 409);
	let remaining = budget.maxRequestedOutputTokens;
	for (const step of grant.steps) {
		if (step.maxOutputTokens > remaining) fail("BUDGET_EXCEEDED", 409);
		remaining -= step.maxOutputTokens;
	}
}

export function modelRequest(state, ability, input, host) {
	const { model, service } = state;
	return {
		...approvedModelRequest(ability, model, input),
		ability: ability.name,
		maxOutputTokens: model.maxOutputTokens,
		transport: service.transport,
		serviceId: service.id,
		gatewayId: service.effectiveOptions.gatewayId,
		noRetries: host.noRetries,
	};
}

export function createPolicy({ plans, store, services, host, now, requireReady = () => {}, installation }) {
	const ids = new WeakMap();
	const identity = (plan) => {
		if (!ids.has(plan)) ids.set(plan, fingerprint(plan.identity));
		return ids.get(plan);
	};
	async function resolve(owner, plan, live, passive = false) {
		const ctx = await bounded(null, 5000, () => host.resolveOwner(owner));
		if (ctx?.user?.id !== owner || ctx.user.disabled) fail("PERMISSION_DENIED", 403);
		const actor = requireActor(ctx.user, "plugins:manage");
		for (const step of plan?.steps ?? []) requireActor(ctx.user, step.ability.permission);
		if (!live) return { actor, modelState: null };
		// HTTP knows the installation directly. A cold Worker has only the
		// host's explicit default and must use the same R1 settings lookup.
		const inherited = host.fullPluginModel;
		if (inherited !== undefined && (typeof inherited !== "string" || !inherited.trim())) deny();
		if (installation?.kind === "full" && (!inherited || inherited !== installation.model)) deny();
		if (installation?.kind === "platform" && inherited !== undefined) deny();
		const legacy = inherited ? { model: inherited } : undefined;
		const state = await connectionManager(services, legacy).resolve(ctx, "active", undefined, passive);
		const { service, choice, source, model } = state;
		const grantKey = await fingerprint({ source, grant: choice.grant, selection: choice.key });
		if (expired(model) || (await store.blocked(grantKey))) fail("MODEL_RETIRED", 410);
		const provider = services.provider;
		const binding = directTarget(provider);
		return {
			actor,
			modelState: {
				service,
				source,
				grantKey,
				model,
				revoke: state.revoke,
				provider,
				binding,
				method: binding?.run,
			},
		};
	}

	async function inspectPolicy(state) {
		const result = policySchema.safeParse(host.unattended);
		if (
			!result.success ||
			!state.binding ||
			host.noRetries !== true ||
			state.service.effectiveOptions.gatewayRequired
		)
			deny();
		const policy = result.data;
		const seen = new Set(),
			identities = [];
		for (const grant of policy.grants) {
			const plan = plans.get(grant.workflow);
			if (
				!plan ||
				seen.has(grant.workflow) ||
				plan.version !== grant.version ||
				state.service.id !== grant.serviceId ||
				state.model.id !== grant.modelId
			)
				deny();
			seen.add(grant.workflow);
			const models = plan.steps.filter((s) => s.ability.kind === "model");
			if (models.length !== grant.steps.length) deny();
			for (const [i, step] of models.entries()) {
				const spec = grant.steps[i],
					ability = step.ability;
				if (
					step.id !== spec.id ||
					ability.name !== spec.ability ||
					ability.contractVersion !== spec.contractVersion
				)
					deny();
				try {
					const proof = prepareBounded(modelRequest(state, ability, {}, host), spec.maxOutputTokens);
					verifyBounded(proof, spec.maxOutputTokens, true);
				} catch {
					fail("LIMIT_UNSUPPORTED", 409);
				}
			}
			checkBudget(grant.budget, grant);
			identities.push(await identity(plan));
		}
		const key = await fingerprint({
			policy,
			identities,
			approval: state.grantKey,
			deployment: host.deployment,
		});
		return { key, policy };
	}
	async function preflight(owner, passive = false) {
		const { modelState } = await resolve(owner, null, true, passive);
		return inspectPolicy(modelState);
	}
	async function materialize(owner, plan, body, passive = false) {
		requireReady();
		if (!plan || body.version !== plan.version) fail("PLAN_CHANGED", 409);
		const mode = body.mode;
		checkMode(plan, mode, true);
		const input = validateValue(plan.input, body.input);
		const control = await store.control();
		if (!control?.generation || !healthy(control, now())) fail("DURABLE_UNAVAILABLE", 503);
		const { actor, modelState } = await resolve(owner, plan, isLive(mode), passive);
		const pin = {
			generation: control.generation,
			policyGeneration: null,
			plan: await identity(plan),
			deployment: host.deployment,
			grantKey: modelState?.grantKey ?? null,
			fullPluginModel: isLive(mode) ? (host.fullPluginModel ?? null) : null,
			policyKey: null,
		};
		let limits = {},
			budget = null;
		if (mode === "unattended") {
			if (!control.policyGeneration) deny();
			const { key, policy } = await inspectPolicy(modelState);
			const grant = policy.grants.find((g) => g.workflow === plan.name);
			if (!grant || key !== control.policyKey) deny();
			checkBudget(body.budget, grant);
			limits = Object.fromEntries(grant.steps.map((s) => [s.id, s.maxOutputTokens]));
			budget = structuredClone(body.budget);
			pin.policyGeneration = control.policyGeneration;
			pin.policyKey = key;
		} else if (body.budget != null) fail("INVALID_MODE");
		const draft = {
			name: plan.name,
			version: plan.version,
			input,
			mode,
			first: plan.steps[0].id,
			limits,
			budget,
			pin,
		};
		return { draft, actor, modelState, plan };
	}
	async function current(row, passive = false) {
		const { draft } = row.payload;
		const plan = plans.get(row.name);
		if (
			!plan ||
			row.deployment !== host.deployment ||
			row.version !== plan.version ||
			draft.pin.plan !== (await identity(plan)) ||
			row.mode !== draft.mode ||
			row.cursor !== row.payload.steps.length ||
			row.stepId !== (plan.steps[row.cursor]?.id ?? null)
		)
			fail("PLAN_CHANGED", 409);
		const actual = await materialize(row.owner, plan, draft, passive);
		if (
			canonical(actual.draft) !== canonical(draft) ||
			row.generation !== draft.pin.generation ||
			row.policyGeneration !== draft.pin.policyGeneration
		)
			deny();
		return actual;
	}
	return { preflight, resolve, materialize, current, identity, requireReady };
}
