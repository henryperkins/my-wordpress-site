import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { runStoreConformance } from "emdash-studio/workflows/testing";
import { createMemoryStore } from "../examples/memory-workflows.mjs";
import { createRunStore } from "../workflow-store.mjs";
import { epoch, host, trial, admit, testStore, commit, ddl } from "./workflow-database.mjs";

test("published conformance cases exercise an independent store and actual D1", async (t) => {
	assert.equal(
		await runStoreConformance(createMemoryStore(), { generation: "enabled", policyGeneration: "unattended" }),
		true,
	);
	const { Miniflare, convertV4MiniflareOptions } = createRequire(import.meta.resolve("wrangler"))(
		"miniflare",
	);
	const mf = new Miniflare(
		convertV4MiniflareOptions({
			host: "127.0.0.1",
			d1Persist: false,
			workers: [
				{
					name: "local",
					script: "export default {}",
					modules: true,
					compatibilityDate: "2026-12-01",
					d1Databases: ["STUDIO_RUNS"],
				},
			],
		}),
	);
	t.after(() => mf.dispose());
	const db = await mf.getD1Database("STUDIO_RUNS", "local");
	await db.batch(
		ddl
			.split(/;(?=\s*(?:CREATE|--|$))/)
			.map((s) => s.trim())
			.filter(Boolean)
			.map((q) => db.prepare(q)),
	);
	const store = createRunStore(db, host);
	await store.provision();
	await store.configure(0, { generation: "enabled", policyGeneration: "unattended", heartbeat: Date.now() });
	assert.equal(
		await runStoreConformance(store, { generation: "enabled", policyGeneration: "unattended" }),
		true,
	);
	// Exercise D1's affected-row reporting for a retirement with a trigger,
	// including the pending grant after early owner deletion.
	const now = Date.now();
	const request = trial();
	request.now = now;
	request.draft.pin.grantKey = "specific-activation";
	const run = await admit(store, request);
	const invocationId = crypto.randomUUID();
	for (const change of [
		{ type: "begin" },
		{ type: "prepare", prepared: { id: "draft", input: { text: "synthetic" }, limit: 768, at: now } },
		{ type: "claim", invocationId },
		{ type: "intent" },
		{
			type: "settle",
			entry: {
				id: "draft",
				status: "failed",
				error: { code: "MODEL_RETIRED" },
				delivery: "responded",
				invocationId,
				input: { text: "synthetic" },
				usage: { outputTokens: 0 },
			},
		},
		{ type: "remove" },
	])
		assert.equal(await commit(store, run, change, now), "applied", change.type);
	assert.ok(await store.blocked("specific-activation"));
	assert.equal((await store.pending())[0].grantKey, "specific-activation");
	assert.equal(await store.blocked("future-activation"), false);
});

test("a single conditional admission survives competing IDs, a lost response, approval expiry and content deletion", async (t) => {
	const { store, db, d1 } = await testStore(t);
	const req = trial();
	const staged = await store.stage(req);
	assert.deepEqual(await store.stage({ ...req, now: epoch + 1000 }), staged);
	assert.doesNotMatch(JSON.stringify(db.prepare("SELECT * FROM ms_runs").all()), /SECRET/);
	const start = { ...req, admissionId: staged.admissionId };
	let lost = 0;
	d1.lose = (query) => /UPDATE ms_runs SET runId/.test(query) && lost++ === 0;
	const results = await Promise.allSettled([
		store.admit(start),
		store.admit({ ...start, requestId: crypto.randomUUID() }),
		store.admit(start),
	]);
	const run = results[0].value.run;
	assert.equal(results[1].reason.code, "START_CONFLICT");
	assert.equal(results[2].value.run.runId, run.runId);
	assert.ok(lost);
	assert.equal(db.prepare("SELECT COUNT(*) n FROM ms_runs").get().n, 1);
	assert.equal(await commit(store, run, { type: "cancel" }), "applied");
	assert.equal(await commit(store, run, { type: "remove" }), "applied");
	assert.equal(await store.read(run.runId, epoch), null);
	assert.equal((await store.admit({ ...start, now: epoch + 300001 })).run.runId, run.runId);
	assert.equal((await store.list(req.owner, undefined, epoch)).items.length, 0);
	assert.doesNotMatch(JSON.stringify(db.prepare("SELECT * FROM ms_runs").all()), /SECRET/);
	await assert.rejects(store.admit({ ...start, draft: { ...req.draft, input: { text: "B" } } }), {
		code: "START_CONFLICT",
	});
	const late = trial();
	await assert.rejects(store.admit({ ...late, ...(await store.stage(late)), now: epoch + 300000 }), {
		code: "START_CONFLICT",
	});
	assert.equal((await store.sweep(epoch + 86400000)).removed, 2);
});

test("owner summaries are paged and payload-free. Disabled generations cannot change or claim work", async (t) => {
	const { store, d1, sql } = await testStore(t);
	const run = await admit(store);
	for (let i = 1; i <= 21; i++) await admit(store, { ...trial(), now: epoch + i });
	const mark = sql.length;
	const page = await store.list("owner", undefined, epoch + 30);
	assert.equal(page.items.length, 20);
	assert.equal((await store.list("owner", page.cursor, epoch + 30)).items.length, 2);
	assert.equal(await store.summary("other", run.runId, epoch + 30), null);
	assert.equal((await store.summary("owner", run.runId, epoch + 30)).state, "starting");
	assert.ok(sql.slice(mark).every((q) => !/payload|SELECT \*/i.test(q)));
	const candidate = createRunStore(d1, { ...host, deployment: "candidate" });
	assert.equal(await candidate.control(), null);
	assert.equal(await candidate.configure(1, { generation: "spoof" }), false);
	assert.equal(await candidate.read(run.runId, epoch), null);
	assert.equal((await candidate.sweep(epoch + 86400000)).removed, 0);
	assert.equal(await store.configure(1, { generation: null }), true);
	assert.equal(await store.configure(1, { generation: "enabled" }), false);
	assert.equal(await commit(store, run, { type: "begin" }), "conflict");
	assert.equal(await commit(store, run, { type: "cancel" }), "applied");
	assert.equal((await store.summary("owner", run.runId, epoch)).state, "canceled");
});

test("intent, cancellation, stale claims and expiry are fenced by revision and time", async (t) => {
	const { store } = await testStore(t);
	for (const intent of [false, true]) {
		for (const cancel of [false, true]) {
			const run = await admit(store);
			await commit(store, run, { type: "begin" });
			await commit(store, run, {
				type: "prepare",
				prepared: { id: "draft", input: { text: "SECRET" }, limit: 768 },
			});
			const snapshot = await store.read(run.runId, epoch);
			const win = await Promise.all(
				[1, 2].map(() =>
					store.commit(run.runId, snapshot, { type: "claim", invocationId: crypto.randomUUID(), now: epoch }),
				),
			);
			assert.deepEqual(win.sort(), ["applied", "conflict"]);
			if (intent) assert.equal(await commit(store, run, { type: "intent" }), "applied");
			const old = await store.read(run.runId, epoch);
			assert.equal(old.reservedTokens, 768);
			assert.equal(old.reservedCalls, 1);
			if (cancel) assert.equal(await commit(store, run, { type: "cancel" }), "applied");
			else {
				assert.equal(await commit(store, run, { type: "recover" }, epoch + 89999), "conflict");
				assert.equal(await commit(store, run, { type: "recover" }, epoch + 90000), "applied");
			}
			assert.equal(await store.commit(run.runId, old, { type: "intent", now: epoch + 90001 }), "conflict");
			const state = await store.summary("owner", run.runId, epoch + 90002);
			assert.equal(state.state, intent ? "outcome_unknown" : cancel ? "canceled" : "failed");
			assert.equal(await store.read(run.runId, epoch + 86400000), null);
		}
	}
});

test("only the active deployment can erase a terminal run after a cutover", async (t) => {
	const { db, d1, store } = await testStore(t);
	const run = await admit(store);
	const starting = await store.read(run.runId, epoch);
	assert.equal(await commit(store, run, { type: "cancel" }), "applied");
	const ended = await store.read(run.runId, epoch);
	const replacement = createRunStore(d1, { ...host, deployment: "next" });
	db.prepare("UPDATE ms_control SET deployment=?").run("next");
	const erase = { type: "remove", now: epoch };
	assert.equal(await store.commit(run.runId, ended, erase), "conflict");
	assert.equal(await replacement.commit(run.runId, starting, { type: "begin", now: epoch }), "conflict");
	assert.equal(await replacement.commit(run.runId, starting, erase), "conflict");
	assert.equal(await replacement.commit(run.runId, ended, erase), "applied");
	assert.equal(await replacement.summary("owner", run.runId, epoch), null);
	assert.equal(db.prepare("SELECT payload FROM ms_runs WHERE runId=?").get(run.runId).payload, null);
});
test("D1 owner and stalled scans use the purpose-built indexes even on a sparse database", async (t) => {
	const { db, store, sql } = await testStore(t);
	await store.list("owner", undefined, epoch);
	await store.stalled(epoch);
	for (const index of ["ms_owner", "ms_progress"]) {
		const query = sql.find((q) => q.includes("INDEXED BY " + index));
		const plan = db
			.prepare("EXPLAIN QUERY PLAN " + query)
			.all(...Array(query.split("?").length - 1).fill("empty"));
		assert.match(plan.map((p) => p.detail).join(" "), new RegExp("USING INDEX " + index + " "));
	}
});
