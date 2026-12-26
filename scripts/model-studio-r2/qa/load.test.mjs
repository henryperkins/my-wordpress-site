import assert from "node:assert/strict";
import test from "node:test";
import { localDB, host } from "../../../plugins/emdash-studio/tests/workflow-database.mjs";
import { stats, cell } from "./measure.mjs";

test("D1 measurement exercises real conditional writes and drops only benchmark rows", async (t) => {
	const { db, d1 } = localDB(t);
	const { load } = await import("./load.mjs");
	const request = (args) => load({ host, env: { STUDIO_RUNS: d1 } }, args);
	await assert.rejects(request({ operation: "open", id: "production" }));
	const result = await cell(request, 512, 2);
	assert.equal(result.lost, 0);
	assert.equal(result.conflicts, 2);
	assert.equal(result.duplicates, 0);
	assert.equal(result.backlog, 0);
	assert.equal(result.bytes, 524288);
	assert.equal(db.prepare("SELECT count(*) n FROM ms_runs").get().n, 0);
	assert.equal(db.prepare("SELECT count(*) n FROM ms_control").get().n, 0);
	assert.equal(stats([5, 7, 20]).p95, 20);
});
