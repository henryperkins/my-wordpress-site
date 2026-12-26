// Local Milestone 1 proof for a fixed plan of model steps. No Worker exports,
// public protocol, requests from a browser or production binding lookup.
import { bounded } from "../../plugins/emdash-studio/execution.mjs";
import { canonical } from "../../plugins/emdash-studio/json.mjs";
import { expired, fingerprint } from "../../plugins/emdash-studio/model-policy.mjs";
import { checkOutput, prepare } from "../../plugins/emdash-studio/sdk-runtime.mjs";
import { prepareBounded, verifyBounded, sendOnce } from "./provider.mjs";
import { matchesMapping } from "./store.mjs";

function requireAllowed(condition) {
	if (!condition) throw Error("Denied");
}
const denied = (code = "POLICY_DENIED") => ({ delivery: "not_sent", error: { code } });
const status = (row) => (row ? { state: row.state, cursor: row.cursor } : { state: "inert" });

// Derive the request from the fresh R1 settings and the compiled ability.
// This example grants one versioned ability at all named positions.
function request({ model, service }, { ability, policy }, input) {
	return {
		ability: ability.name,
		instructions: ability.instructions,
		schema: ability.info.output_schema,
		input,
		model: model.id,
		tuning: model.tuning,
		executionProfile: model.executionProfile,
		maxOutputTokens: model.maxOutputTokens,
		serviceId: service.id,
		transport: service.transport,
		gatewayId: service.effectiveOptions.gatewayId,
		noRetries: policy.noRetries,
	};
}
async function materialize(state, input, host) {
	const { ability, policy } = host;
	requireAllowed(!(await host.store.blocked(state.grantKey)));
	requireAllowed(
		policy.enabled === true &&
			policy.noRetries === true &&
			policy.revision &&
			policy.serviceId === state.service.id &&
			state.target?.matches(state.service, host.binding) &&
			!state.service.effectiveOptions.gatewayRequired &&
			policy.workflow === host.plan.workflow &&
			policy.version === host.plan.version &&
			canonical(policy.steps) === canonical(host.plan.steps) &&
			policy.contractVersion === ability.info.contractVersion &&
			ability.kind === "model" &&
			ability.name === policy.ability &&
			state.model.id === policy.model &&
			!expired(state.model),
	);
	const ids = new Set(policy.steps.map((s) => s.id));
	requireAllowed(ids.size === policy.steps.length && ids.size > 0 && ids.size <= 3);
	for (const { limit } of policy.steps) prepareBounded(request(state, host, {}), limit);
	const pin = await fingerprint({
		policy,
		source: state.source,
		target: state.target.key,
		grantKey: state.grantKey,
		ability: ability.info,
		instructions: ability.instructions,
	});
	return {
		mode: "unattended",
		workflow: policy.workflow,
		version: policy.version,
		policy: policy.revision,
		input,
		steps: policy.steps,
		budget: policy.budget,
		pin,
	};
}
export async function createJob(owner, input, host) {
	const state = await host.resolve(owner);
	requireAllowed(state.actor.id === owner);
	return structuredClone(await materialize(state, input, host));
}

async function authorize(row, host) {
	const { draft, prepared } = row.payload;
	requireAllowed(matchesMapping(row, prepared.input));
	const state = await host.resolve(row.owner);
	requireAllowed(state.actor.id === row.owner);
	const current = await materialize(state, draft.input, host);
	requireAllowed(canonical(draft) === canonical(current));
	// This proof has a linear list of paid positions. A reset or drift in a
	// summary counter must never create capacity that the journal already spent.
	const prior = draft.steps.slice(0, row.cursor);
	const paid = row.payload.history.filter((entry) => entry.invocation);
	requireAllowed(
		prior.length === paid.length && paid.every((entry, i) => entry.ok && entry.step === prior[i].id),
	);
	requireAllowed(
		row.reservedCalls === prior.length && row.reservedTokens === prior.reduce((n, step) => n + step.limit, 0),
	);
	const step = draft.steps[row.cursor];
	requireAllowed(step.id === prepared.id && step.limit === prepared.limit);
	const { input } = await prepare(host.ability, state.actor, prepared.input);
	requireAllowed(canonical(input) === canonical(prepared.input));
	return state;
}
async function checkQuota(host, state, token, signal) {
	if (!host.quota) return true;
	const args = {
		runId: token.invocation,
		actorId: state.actor.id,
		ability: host.ability.name,
		operation: "generate",
		surface: "playground",
		serviceId: state.service.id,
		destinationId: state.service.destinationId,
		model: state.model.id,
	};
	const decision = await bounded(signal, 5000, (s) => host.quota(Object.freeze({ ...args, signal: s })));
	return decision?.allow === true;
}

function validate(ability, outcome) {
	if (!outcome.ok) return outcome;
	try {
		return { ...outcome, value: checkOutput(ability, outcome.value) };
	} catch {
		return {
			delivery: "responded",
			ok: false,
			error: { code: "INVALID_OUTPUT" },
			...(outcome.usage && { usage: outcome.usage }),
		};
	}
}

// The cursor is the position compiled into this checkpoint. Only runId is
// read from the Workflow event. A claim never crosses a step boundary.
export async function dispatchStep({ runId, cursor }, host) {
	const { store, now, binding } = host;
	const run = binding?.run;
	const verifyBinding = () =>
		requireAllowed(binding === host.binding && typeof run === "function" && run === binding.run);
	const read = () => store.read(runId, now());
	const row = await read();
	if (!row || row.cursor !== cursor) return status(row);
	if (row.state === "dispatching") {
		await store.recover(runId, now());
		return status(await read());
	}
	if (row.state !== "ready_to_send") return status(row);
	const { limit, input } = row.payload.prepared;
	let claim,
		retirement,
		invoking = false,
		writingIntent = false;
	async function execute(signal) {
		const state = await authorize(row, host);
		verifyBinding();
		const call = prepareBounded(request(state, host, input), limit);
		signal.throwIfAborted();
		claim = await store.claim(row, now());
		if (!claim) {
			// Insufficient balance fails only this revision. A concurrent winner
			// has already moved past it and cannot be overwritten.
			await store.failReady(row, now());
			return;
		}
		signal.throwIfAborted();
		if (!(await checkQuota(host, state, claim, signal))) return denied("RATE_LIMITED");
		await authorize(row, host);
		verifyBinding();
		verifyBounded(call, limit);
		signal.throwIfAborted();
		writingIntent = true;
		const acknowledged = await store.intent(claim, now());
		writingIntent = false;
		if (!acknowledged) return;
		const active = await authorize(row, host);
		if (!(await store.liveIntent(claim, now()))) return;
		signal.throwIfAborted();
		requireAllowed(!expired(active.model));
		verifyBinding();
		verifyBounded(call, limit);
		invoking = true;
		const outcome = await sendOnce(call, signal, binding);
		if (outcome.error?.code !== "MODEL_RETIRED") return validate(host.ability, outcome);
		// Capture the known delivery and counters before touching either database.
		// A failure of the separate R1 grant cleanup cannot change a received reply.
		retirement = { ...outcome, revocation: "pending" };
		// A cutover removes the old executor's right to affect EmDash settings.
		if (!(await store.blockGrant(active.grantKey))) return retirement;
		await active.revoke();
		return { ...outcome, revocation: "complete" };
	}
	let outcome;
	try {
		outcome = await bounded(undefined, 45000, execute);
	} catch (error) {
		const code = error?.code === "TIMEOUT" ? "TIMEOUT" : "POLICY_DENIED";
		if (retirement) outcome = retirement;
		else if (!claim) await store.failReady(row, now());
		else if (invoking) outcome = { delivery: "unknown", error: { code } };
		else if (!writingIntent) outcome = denied(code);
	}
	if (claim && outcome) {
		try {
			await store.settle(claim, outcome, now());
		} catch {
			// Never infer a failed write from a missing acknowledgement. The
			// primary's result wins. Unresolved intent stays fenced for recovery.
		}
	}
	return status(await read());
}
