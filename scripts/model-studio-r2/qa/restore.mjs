// Rehearse a trusted *test* D1 export in an isolated, in-memory SQLite
// database. Never write to the source database or start a Workflow.
import { DatabaseSync, constants } from "node:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { createRunStore } from "emdash-studio/cloudflare/workflows";
import { ensureConfig } from "./isolation.mjs";
const base = process.argv[2];
const json = (path) => JSON.parse(readFileSync(join(base, path)));
const { vars } = ensureConfig(json("isolated/wrangler.json"), json("manifest.json"));
const db = new DatabaseSync(":memory:");
try {
	db.setAuthorizer((op) =>
		[constants.SQLITE_ATTACH, constants.SQLITE_DETACH].includes(op)
			? constants.SQLITE_DENY
			: constants.SQLITE_OK,
	);
	db.exec(readFileSync(join(base, "trial-restore.sql"), "utf8"));
	assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
	// Upgrade the isolated copy before testing the current adapter. A backup
	// from the previous preview predates the scan table and retirement trigger.
	db.exec(
		readFileSync(
			new URL("../../../plugins/emdash-studio/migrations/0001_studio_runs.sql", import.meta.url),
			"utf8",
		),
	);
	const d1 = {
		prepare(sql) {
			const s = db.prepare(sql);
			return {
				bind(...args) {
					return {
						first: async () => s.get(...args) ?? null,
						all: async () => ({ results: s.all(...args) }),
						run: async () => ({ meta: s.run(...args) }),
					};
				},
			};
		},
	};
	const scope = JSON.stringify([vars.QA_NAME, "synthetic", vars.QA_ORIGIN]);
	const old = db.prepare("SELECT * FROM ms_control WHERE scope=?").get(scope);
	assert.ok(old?.deployment && old.deployment !== vars.QA_GENERATION);
	const [v, runnerId, storageId, connectionRevision, storageNotice] = JSON.parse(old.identity);
	assert.equal(v, "studio-d1-1");
	assert.equal(storageId, vars.QA_NAME + "-runs");
	assert.equal(runnerId, vars.QA_NAME + "-flow");
	const source = {
		site: vars.QA_NAME,
		environment: "synthetic",
		origin: vars.QA_ORIGIN,
		deployment: old.deployment,
		runnerId,
		storageId,
		connectionRevision,
		storageNotice,
	};
	const history = db
		.prepare(
			"SELECT owner,runId,created FROM ms_runs WHERE scope=? AND state='succeeded' AND deleted=0 AND payload IS NOT NULL",
		)
		.all(scope);
	assert.ok(history.length);
	const { owner, runId, created } = history[0];
	const oldStore = createRunStore(d1, source);
	assert.equal((await oldStore.control()).revision, old.revision);
	const before = await oldStore.read(runId, created, owner);
	assert.equal(before.state, "succeeded");
	assert.equal(before.payload.result.sourceWords, 9);
	const data = () =>
		JSON.stringify(db.prepare("SELECT * FROM ms_control").all()) +
		JSON.stringify(db.prepare("SELECT * FROM ms_runs").all());
	const intact = data();
	const rotation = { deployment: vars.QA_GENERATION };
	for (const delta of [
		rotation,
		{ storageId: storageId + "-new" },
		{ runnerId: runnerId + "-new" },
		{ connectionRevision: connectionRevision + "-recovered" },
		{ environment: "other" },
	]) {
		const next = createRunStore(d1, { ...source, ...delta });
		assert.equal(await next.control(), null);
		assert.equal(await next.read(runId, created, owner), null);
		assert.equal(await next.configure(old.revision, { generation: "bad" }), false);
		assert.equal(await next.isActive(before, created), false);
		assert.equal(await next.commit(runId, before, { type: "remove", now: before.updated }), "conflict");
		assert.equal((await next.sweep(before.expires + 1)).removed, 0);
	}
	assert.equal(data(), intact);
	// Exercise the nonterminal quarantine branch with a copy in memory only.
	db.prepare("UPDATE ms_runs SET state='dispatching',intent=1,invocationId=? WHERE runId=?").run(
		crypto.randomUUID(),
		runId,
	);
	db.exec("BEGIN IMMEDIATE");
	const active = db
		.prepare(
			"UPDATE ms_control SET deployment=?,revision=revision+1,generation=NULL,policyGeneration=NULL,policyKey=NULL,heartbeat=NULL,quarter=NULL,lease=NULL,testedAt=NULL,probeId=NULL,probeState=NULL,probeTime=NULL WHERE scope=? AND deployment=? AND revision=?",
		)
		.run(rotation.deployment, scope, old.deployment, old.revision);
	assert.equal(active.changes, 1);
	const quarantine = db
		.prepare(
			"UPDATE ms_runs SET revision=revision+1,state=CASE WHEN intent=1 THEN 'outcome_unknown' ELSE 'canceled' END, code=CASE WHEN intent=1 THEN 'OUTCOME_UNKNOWN' ELSE 'CANCELED' END WHERE scope=? AND runId IS NOT NULL AND state NOT IN ('succeeded','failed','canceled','expired','outcome_unknown')",
		)
		.run(scope);
	assert.ok(quarantine.changes >= 1);
	db.exec("COMMIT");
	assert.equal(await oldStore.control(), null);
	const next = createRunStore(d1, { ...source, ...rotation });
	const state = await next.control();
	assert.equal(state.generation, null);
	assert.equal(state.heartbeat, null);
	assert.equal(state.policyGeneration, null);
	assert.equal(state.testedAt, null);
	assert.equal(await next.isActive(before, created), false);
	assert.equal((await next.summary(owner, runId, created)).state, "outcome_unknown");
	assert.equal(await next.summary(owner, runId, before.expires), null);
	console.log(
		"Recovered",
		history.length,
		"completed records. Five stale identities rejected. Simulated uncertain send quarantined, grants disabled, expiry enforced.",
	);
} finally {
	db.close();
}
