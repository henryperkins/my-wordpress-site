import test from "node:test";
import { setTimeout as poll } from "node:timers/promises";
import assert from "node:assert/strict";
import { createStore, checkEnvelope } from "./store.mjs";
import { localRuns, draft, now, owner, startOne } from "./local-runs.mjs";

test("one receipt survives concurrent start and lost acknowledgement but cannot be rekeyed", async (t) => {
	const { store, db, host } = await localRuns(t);
	const requestId = crypto.randomUUID();
	const review = await store.review(owner, requestId, draft, now);
	assert.deepEqual(await store.review(owner, requestId, draft, now + 1), review);
	await assert.rejects(() => store.start(owner, review, draft, now), { code: "START_CONFLICT" });
	const receipt = { ...review, confirmed: true };
	const other = createStore(db, host);
	const results = await Promise.allSettled([
		store.start(owner, receipt, draft, now),
		other.start(owner, receipt, draft, now),
		other.start(owner, { ...receipt, requestId: crypto.randomUUID() }, draft, now),
	]);
	assert.deepEqual(
		results.map((v) => v.status),
		["fulfilled", "fulfilled", "rejected"],
	);
	assert.equal(results[2].reason.code, "START_CONFLICT");
	const { runId } = results[0].value;
	assert.ok(runId);
	assert.equal(results[1].value.runId, runId);
	assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM runs WHERE runId IS NOT NULL").first()).n, 1);
	assert.equal((await store.start(owner, receipt, draft, now + 310000)).runId, runId);
	for (const bad of [
		{ ...draft, input: { text: "edited" } },
		{ ...draft, policy: "other" },
		{ ...draft, budget: { ...draft.budget, maxCalls: 3 } },
	]) {
		await assert.rejects(() => store.start(owner, receipt, bad, now), { code: "START_CONFLICT" });
	}
	await assert.rejects(() => store.start("another", receipt, draft, now), { code: "START_CONFLICT" });
	assert.equal(await store.summary("another", runId, now), null);
	assert.equal(Object.hasOwn(await store.summary(owner, runId, now), "payload"), false);
	assert.equal(JSON.stringify(await store.summary(owner, runId, now)).includes(draft.input.text), false);
	await store.cancel(owner, runId, now);
	await store.remove(owner, runId, now);
	assert.equal(await store.read(runId, now), null);
	const tombstone = await store.start(owner, receipt, draft, now + 1);
	assert.equal(tombstone.runId, runId);
	assert.equal(tombstone.state, "canceled");
	assert.equal(
		(await db.prepare("SELECT payload FROM runs WHERE runId=?").bind(runId).first()).payload,
		null,
	);
});

test("pending and consumed deadlines are strict, stale hosts cannot mutate or clean", async (t) => {
	const { store, host, db } = await localRuns(t);
	const receipt = { ...(await store.review(owner, crypto.randomUUID(), draft, now)), confirmed: true };
	await assert.rejects(() => store.start(owner, receipt, draft, now - 1), { code: "START_CONFLICT" });
	await assert.rejects(() => store.start(owner, receipt, draft, now + 300000), { code: "START_CONFLICT" });
	const id = await startOne(store);
	const stale = createStore(db, { ...host, generation: "preview" });
	assert.equal(await stale.read(id, now), null);
	assert.equal(await stale.cancel(owner, id, now), false);
	await assert.rejects(() => stale.review(owner, crypto.randomUUID(), draft, now));
	assert.equal(await stale.sweep(now + 86400000), 0);
	assert.equal((await store.summary(owner, id, now)).state, "starting");
	assert.equal(await store.summary(owner, id, now + 86400000), null);
	assert.equal(await store.sweep(now + 86400000), 2);
	assert.equal(await db.prepare("SELECT COUNT(*) FROM runs").first("COUNT(*)"), 0);
	await assert.rejects(() => store.start(owner, receipt, draft, now + 86400000), { code: "START_CONFLICT" });
});

test("the wrapper and normalized input fit the exact wire limit", () => {
	const size = (x) => Buffer.byteLength(JSON.stringify(x));
	const value = { text: '🍏"\\\n' };
	value.text += "x".repeat(81920 - size(value));
	const body = { input: value, metadata: "" };
	body.metadata = "m".repeat(98304 - size(body));
	const raw = JSON.stringify(body);
	assert.equal(Buffer.byteLength(raw), 98304);
	assert.deepEqual(checkEnvelope(raw), value);
	for (const bad of [
		raw + " ",
		JSON.stringify({ ...body, input: {} }).replace("mmm", "mmmm"),
		JSON.stringify({ input: { text: value.text + "z" } }),
	]) {
		assert.throws(() => checkEnvelope(bad), { code: "TOO_LARGE" });
	}
});

test("the claim debits exactly once, even with two store handles", async (t) => {
	const { db, host, store } = await localRuns(t);
	const id = await startOne(store);
	assert(await store.prepare(id, draft.input, now, await store.summary(owner, id, now)));
	const snap = await store.read(id, now);
	const stale = createStore(db, { ...host, generation: "preview" });
	assert.equal(await stale.claim(snap, now), null);
	const won = (await Promise.all([store.claim(snap, now), createStore(db, host).claim(snap, now)])).filter(
		Boolean,
	);
	assert.equal(won.length, 1);
	const state = await store.summary(owner, id, now);
	assert.equal(state.reservedCalls, 1);
	assert.equal(state.reservedTokens, 640);
	assert.equal(await store.intent(won[0], now), true);
	assert.equal(await store.intent(won[0], now), false);
	assert.equal(await store.cancel(owner, id, now), true);
	assert.equal((await store.summary(owner, id, now)).state, "outcome_unknown");
	assert.equal(await store.settle(won[0], { delivery: "responded", ok: true, value: {} }, now), false);
});

test("budgets are checked before admission and again inside the atomic claim", async (t) => {
	const { db, store } = await localRuns(t);
	for (const budget of [
		{ maxCalls: 1, maxRequestedOutputTokens: 1024 },
		{ maxCalls: 2, maxRequestedOutputTokens: 1023 },
		{ maxCalls: 3, maxRequestedOutputTokens: Number.MAX_SAFE_INTEGER + 1 },
	]) {
		await assert.rejects(() => store.review(owner, crypto.randomUUID(), { ...draft, budget }, now), {
			code: "BUDGET_EXCEEDED",
		});
	}
	const id = await startOne(store);
	assert(await store.prepare(id, draft.input, now, await store.summary(owner, id, now)));
	const snap = await store.read(id, now);
	await db.prepare("UPDATE runs SET reservedTokens=385 WHERE runId=?").bind(id).run();
	assert.equal(await store.claim(snap, now), null);
	assert.equal((await store.summary(owner, id, now)).reservedCalls, 0);
});

test("a lost D1 reply recovers the same run from a primary read", async (t) => {
	const { store, host, db } = await localRuns(t);
	const receipt = { ...(await store.review(owner, crypto.randomUUID(), draft, now)), confirmed: true };
	let committed = false;
	const faulty = createStore(
		{
			prepare(sql) {
				const stmt = db.prepare(sql);
				if (!sql.startsWith("UPDATE runs SET runId=")) return stmt;
				return {
					bind: (...args) => ({
						async run() {
							const result = await stmt.bind(...args).run();
							assert.equal(result.meta.changes, 1);
							committed = true;
							throw Error("lost acknowledgement");
						},
					}),
				};
			},
		},
		host,
	);
	const saved = await faulty.start(owner, receipt, draft, now);
	assert.equal(committed, true);
	assert.deepEqual(saved, await store.start(owner, receipt, draft, now + 1));
});

test("a reservation alone cannot commit a provider response or migrate into another generation", async (t) => {
	const { store, db } = await localRuns(t);
	const id = await startOne(store);
	assert(await store.prepare(id, draft.input, now, await store.summary(owner, id, now)));
	const claim = await store.claim(await store.read(id, now), now);
	assert.equal(
		await store.settle(claim, { delivery: "responded", ok: true, value: { text: "x" } }, now),
		false,
	);
	await db.prepare("UPDATE controls SET generation='next'").run();
	assert.equal(await store.intent(claim, now), false);
	assert.equal(await store.cancel(owner, id, now), false);
	assert.equal(await store.sweep(now + 86400000), 0);
});
test("review and confirmation enforce UUIDs and the actual compact wire envelope", async (t) => {
	const { db, store } = await localRuns(t);
	for (const bad of ["x".repeat(98305), "unbound-id", "", 4]) {
		await assert.rejects(() => store.review(owner, bad, draft, now));
	}
	const huge = { ...draft, workflow: "z".repeat(16385) };
	await assert.rejects(() => store.review(owner, crypto.randomUUID(), huge, now), { code: "TOO_LARGE" });
	assert.equal(await db.prepare("SELECT count(*) AS n FROM runs").first("n"), 0);
	const text = "🍏\n";
	const job = {
		...draft,
		input: { text: text + "a".repeat(81920 - Buffer.byteLength(JSON.stringify({ text }))) },
	};
	const receipt = await store.review(owner, crypto.randomUUID(), job, now);
	const confirmation = { ...receipt, confirmed: true };
	await assert.rejects(() => store.start(owner, { ...confirmation, extra: "b".repeat(16385) }, job, now));
	await assert.rejects(() => store.start(owner, { ...confirmation, admissionId: "invalid" }, job, now));
	assert.equal((await store.start(owner, confirmation, job, now)).state, "starting");
});

test("only an active generation can wake a waiting runner after a reviewed commit", async (t) => {
	const { db, store, host, emulator } = await localRuns(t, {
		script: `import {WorkflowEntrypoint} from "cloudflare:workers";
   export class Wait extends WorkflowEntrypoint {
    async run(event,step){
     if(event.instanceId!==event.payload.runId)return {state:"inert"};
     await step.do("before review",async()=>"ready");
     await step.waitForEvent("wait for draft",{type:"resume-draft",timeout:"5 minutes"});
     return step.do("read committed cursor",async()=>{
      const info=await this.env.STUDIO_RUNS.prepare("SELECT cursor FROM runs JOIN controls USING(scope,generation) WHERE runId=? AND state='running' AND enabled=1").bind(event.instanceId).first();
      return {cursor:info?.cursor??null};
     });
    }
   }
   export default {}`,
		workflows: { TEST: { name: "waiting", className: "Wait" } },
	});
	const other = createStore(db, { ...host, generation: "preview" });
	const reviewed = { ...draft, mode: "reviewed" };
	const runId = await startOne(store, reviewed);
	const events = [];
	const env = await emulator.getBindings("local");
	const instance = await env.TEST.create({ id: runId, params: { runId } });
	async function reached(status) {
		let info;
		for (let i = 0; i < 150; i++) {
			info = await instance.status();
			// This Miniflare build can report running throughout waitForEvent.
			// Use its local checkpoint output to observe the actual wait boundary.
			if (
				info.status === status ||
				(status === "waiting" && info.status === "running" && info.__LOCAL_DEV_STEP_OUTPUTS?.[0] === "ready")
			)
				return info;
			if (info.status === "errored") assert.fail(JSON.stringify(info.error));
			await poll(40);
		}
		assert.fail("Expected " + status + ", got " + info.status);
	}
	const notify = async (ref, signal) => {
		events.push({ ref, signal });
		await (await env.TEST.get(ref)).sendEvent(signal);
	};
	const wake = (adapter, user = owner, step = "draft") => adapter.wake(user, runId, step, now, notify);
	// Simulate the split boundary. The CF instance is waiting for a hint
	// while the interactive result is committed in D1 by the reviewed route.
	await db.prepare("UPDATE runs SET state='waiting_review' WHERE runId=?").bind(runId).run();
	await reached("waiting");
	assert.equal(await wake(store), false);
	assert.equal(await wake(other), false);
	const payload = {
		draft: reviewed,
		history: [
			{
				step: "draft",
				ok: true,
				delivery: "responded",
				invocation: crypto.randomUUID(),
				value: { text: "private result" },
			},
		],
	};
	await db
		.prepare("UPDATE runs SET state='running',cursor=1,revision=revision+1,payload=? WHERE runId=?")
		.bind(JSON.stringify(payload), runId)
		.run();
	const before = await store.read(runId, now);
	assert.equal(await wake(other), false);
	assert.equal(await wake(store, "other"), false);
	assert.equal(await wake(store, owner, "verify"), false);
	assert.equal(events.length, 0);
	assert.deepEqual((await reached("waiting")).__LOCAL_DEV_STEP_OUTPUTS, ["ready"]);
	assert.equal(await wake(store), true);
	assert.deepEqual((await reached("complete")).output, { cursor: 1 });
	assert.deepEqual(events, [{ ref: runId, signal: { type: "resume-draft", payload: {} } }]);
	assert.deepEqual(await store.read(runId, now), before);
	await db.prepare("UPDATE controls SET generation='preview'").run();
	assert.equal(await wake(store), false);
	assert.equal(await wake(other), false);
	assert.equal(events.length, 1);
});
