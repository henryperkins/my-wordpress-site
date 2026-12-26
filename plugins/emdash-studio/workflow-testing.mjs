import { canonical } from "./json.mjs";
import { runWorkflow } from "./workflows.mjs";

export function createClock(initial = 0) {
	let t = initial;
	return {
		now: () => t,
		advance(ms) {
			if (!Number.isSafeInteger(ms) || ms < 0) throw new TypeError("Invalid duration");
			t += ms;
		},
	};
}

export async function checkDeterminism(plan, input, options = {}) {
	const run = () => runWorkflow(plan, input, { ...options, now: () => 0 });
	const a = await run(),
		b = await run();
	if (!a.ok || canonical(a) !== canonical(b))
		throw new Error("Workflow must be deterministic and leave prior data unchanged.");
	return a;
}
function expect(condition, check) {
	if (!condition) throw Error("Workflow conformance failed at " + check);
}

// Run only on isolated stores. Destructive cleanup advances a synthetic clock.
export async function runStoreConformance(store, pin, now = Date.now()) {
	const owner = crypto.randomUUID();
	const draft = {
		name: "test/conformance",
		version: "1.0.0",
		input: { text: "synthetic" },
		mode: "unattended",
		pin,
		first: "skip",
		limits: { draft: 128 },
		budget: { maxCalls: 1, maxRequestedOutputTokens: 128 },
	};
	const request = { owner, draft, requestId: crypto.randomUUID(), now };
	const ticket = await store.stage(request);
	const admission = { ...request, admissionId: ticket.admissionId };
	const [a, b] = await Promise.all([store.admit(admission), store.admit(admission)]);
	const id = a.run.runId,
		load = () => store.read(id, now, owner);
	expect(id === b.run.runId && a.admitted !== b.admitted, "one admission");
	expect((await store.read(id, now, "other")) === null, "owner");
	const first = await load();
	const apply = async (change) =>
		expect((await store.commit(id, await load(), { now, ...change })) === "applied", change.type);
	await apply({ type: "begin" });
	expect((await store.commit(id, first, { type: "begin", now })) === "conflict", "stale CAS");
	await apply({ type: "advance", entry: { id: "skip", status: "skipped" }, nextStepId: "draft" });
	await apply({ type: "prepare", prepared: { id: "draft", input: { text: "synthetic" }, limit: 128 } });
	const snapshot = await load();
	const invocationId = crypto.randomUUID();
	await apply({ type: "claim", invocationId });
	expect(
		(await store.commit(id, snapshot, { type: "claim", invocationId: crypto.randomUUID(), now })) ===
			"conflict",
		"claim replay",
	);
	await apply({ type: "intent" });
	const intent = await load();
	expect(intent.reservedTokens === 128 && intent.reservedCalls === 1, "debit");
	const entry = {
		id: "draft",
		invocationId,
		status: "passed",
		delivery: "responded",
		reserved: 128,
		input: { text: "synthetic" },
		output: { ok: true },
	};
	await apply({ type: "settle", entry });
	expect(
		(await store.commit(id, intent, { type: "settle", entry, now })) === "conflict",
		"settlement replay",
	);
	await apply({ type: "succeed", result: { ok: true } });
	const end = await load();
	expect(
		end.state === "succeeded" &&
			end.payload.steps[0].status === "skipped" &&
			end.payload.result.ok &&
			end.attempts === 1,
		"conditional result",
	);
	expect((await store.commit(id, end, { type: "cancel", now })) === "conflict", "immutable terminal");
	const page = await store.list(owner, undefined, now);
	expect(page.items.length === 1 && !Object.hasOwn(page.items[0], "payload"), "summary");
	await apply({ type: "remove" });
	expect((await load()) === null && (await store.admit(admission)).run.runId === id, "tombstone");
	expect((await store.sweep(now + 86400000)).removed >= 1, "sweep");
	return true;
}

export async function runRunnerConformance(runner) {
	const ref = { runId: crypto.randomUUID() };
	expect((await runner.inspect(ref)) === "absent", "missing instance");
	expect((await runner.ensure(ref)) === "accepted", "start");
	expect((await runner.ensure(ref)) === "accepted", "idempotent start");
	expect(["active", "waiting"].includes(await runner.inspect(ref)), "progress");
	await runner.terminate(ref);
	expect((await runner.inspect(ref)) === "terminated", "stop");
	await runner.wake(ref, "draft").catch(() => {});
	expect((await runner.inspect(ref)) === "terminated", "terminal wake");
	return true;
}
