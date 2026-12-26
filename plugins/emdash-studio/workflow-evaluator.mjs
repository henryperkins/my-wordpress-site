import { canonical } from "./json.mjs";
import {
	fail,
	freeze,
	validateValue,
	safeFailure,
	checkCapacity,
	workflowLimits,
} from "./workflow-values.mjs";

function checkAbort(signal) {
	if (signal?.aborted) fail("ABORTED", 409);
}

function synchronous(fn, ctx, code) {
	try {
		const result = fn(ctx);
		if (typeof result?.then !== "function") return result;
		void Promise.resolve(result).catch(() => {});
	} catch {
		/* Never forward an exception from extension code. */
	}
	fail(code);
}

function context(input, results) {
	const steps = new Proxy(freeze(results), {
		get(target, key) {
			if (typeof key === "string" && !Object.hasOwn(target, key) && key !== "then")
				throw new Error("Unknown step");
			return Reflect.get(target, key);
		},
	});
	return Object.freeze({ input: freeze(input), steps });
}

async function withTimeout(action, signal, limit) {
	checkAbort(signal);
	let timer, abort;
	try {
		return await Promise.race([
			Promise.resolve().then(action),
			new Promise((_, reject) => {
				timer = setTimeout(() => reject(Error("timeout")), limit);
				abort = () => reject(Error("aborted"));
				signal?.addEventListener("abort", abort, { once: true });
			}),
		]);
	} finally {
		clearTimeout(timer);
		signal?.removeEventListener("abort", abort);
	}
}

export async function authorizeInput(ability, input, options) {
	const { actor, signal } = options;
	checkAbort(signal);
	if (options.authorize) await options.authorize(ability, input);
	if (!ability.canExecute) return;
	try {
		const allowed = await withTimeout(
			() => ability.canExecute({ actor: { ...actor }, input: structuredClone(input) }),
			signal,
			5000,
		);
		if (allowed === true) return;
	} catch {
		checkAbort(signal);
	}
	fail("PERMISSION_DENIED", 403);
}

function mapStep(step, ctx) {
	if (step.conditional) {
		const decision = synchronous(step.predicate, ctx, "INVALID_PREDICATE");
		if (typeof decision !== "boolean") fail("INVALID_PREDICATE");
		if (!decision) return null;
	}
	return validateValue(step.ability.input, synchronous(step.map, ctx, "MAPPING_FAILED"));
}

// Rebuild the view from validated committed values. Re-evaluating pure mappings
// also prevents using a prepared value left by a stale cursor.
export async function restoreSnapshot(plan, snapshot, options = {}) {
	const input = validateValue(plan.input, snapshot.input);
	const results = Object.create(null);
	if (!Array.isArray(snapshot.steps) || snapshot.steps.length > plan.steps.length) fail("PLAN_CHANGED", 409);
	for (const [i, record] of snapshot.steps.entries()) {
		const step = plan.steps[i];
		if (record.id !== step.id) fail("PLAN_CHANGED", 409);
		const mapped = mapStep(step, context(input, { ...results }));
		if (mapped === null) {
			if (record.status !== "skipped" || record.input !== undefined || record.output !== undefined)
				fail("PLAN_CHANGED", 409);
			results[step.id] = { status: "skipped" };
			continue;
		}
		if (!["passed", "fixture"].includes(record.status) || canonical(mapped) !== canonical(record.input))
			fail("PLAN_CHANGED", 409);
		if (options.recheck) await authorizeInput(step.ability, mapped, options);
		const output = validateValue(step.ability.output, record.output, true);
		if (canonical(output) !== canonical(record.output)) fail("INVALID_OUTPUT", 409);
		if (
			record.status === "fixture" &&
			(!step.fixture || canonical(output) !== canonical(step.fixture.output))
		)
			fail("PLAN_CHANGED", 409);
		results[step.id] = step.conditional ? { status: "done", value: output } : output;
	}
	return context(input, results);
}

export function checkMode(plan, mode, durable = false) {
	if (mode === "mock" && plan.manifest.missingFixtures.length) fail("MISSING_FIXTURE");
	if (
		mode === "mock" ||
		(mode === "local" && !plan.manifest.maxCalls) ||
		(durable && ["reviewed", "unattended"].includes(mode) && plan.manifest.maxCalls)
	)
		return;
	fail("INVALID_MODE");
}

export async function evaluateBoundary(plan, snapshot, options = {}) {
	const { mode = "mock", actor = { id: "local", role: 0 }, signal, now = Date.now } = options;
	checkAbort(signal);
	checkMode(plan, mode, true);
	const start = now();
	const ctx = await restoreSnapshot(plan, snapshot, options);
	const step = plan.steps[snapshot.steps.length];
	const elapsed = () => Math.max(0, now() - start);
	if (!step) {
		const result = validateValue(plan.output, synchronous(plan.project, ctx, "PROJECTION_FAILED"), true);
		checkCapacity({ ...snapshot, result });
		return { status: "succeeded", result, elapsed: elapsed() };
	}
	const { ability, id, fixture } = step;
	const input = mapStep(step, ctx);
	if (input === null) return { id, status: "skipped", elapsed: elapsed(), attempts: 0 };
	await authorizeInput(ability, input, options);
	checkAbort(signal);
	const record = { id, input, attempts: 1 };
	if (ability.kind === "model" && mode !== "mock") {
		checkCapacity({ ...snapshot, prepared: record }, workflowLimits.output + 1024);
		return { ...record, status: "prepared", attempts: 0, elapsed: elapsed() };
	}
	let value;
	if (ability.kind === "local") {
		try {
			const request = {
				actor: { ...actor },
				input: structuredClone(input),
				signal: signal ?? new AbortController().signal,
			};
			value = await withTimeout(() => ability.execute(request), signal, 10000);
		} catch {
			checkAbort(signal);
			fail("EXTENSION_FAILED", 500);
		}
	} else {
		value = fixture.output;
		record.fixture = { id: fixture.id, label: fixture.label, ability: ability.name };
	}
	checkAbort(signal);
	const output = validateValue(ability.output, value, true);
	const result = { ...record, status: record.fixture ? "fixture" : "passed", output, elapsed: elapsed() };
	checkCapacity({ input: snapshot.input, steps: [...snapshot.steps, result] });
	return result;
}

export async function runWorkflow(plan, value, options = {}) {
	const { mode = plan.manifest.maxCalls ? "mock" : "local", now = Date.now } = options;
	const start = now(),
		steps = [];
	const elapsed = () => Math.max(0, now() - start);
	let input;
	try {
		checkMode(plan, mode);
		input = validateValue(plan.input, value);
		while (steps.length <= plan.steps.length) {
			const entry = await evaluateBoundary(plan, { input, steps }, { ...options, mode });
			if (entry.status === "succeeded")
				return {
					ok: true,
					state: "succeeded",
					mode,
					input,
					steps,
					result: entry.result,
					elapsed: elapsed(),
					attempts: 0,
				};
			steps.push(entry);
		}
		fail("PLAN_CHANGED", 409);
	} catch (error) {
		const issue = safeFailure(error);
		const step = plan.steps[steps.length];
		if (input && step) steps.push({ id: step.id, status: "failed", error: issue });
		return { ok: false, state: "failed", mode, steps, error: issue, elapsed: elapsed(), attempts: 0 };
	}
}
