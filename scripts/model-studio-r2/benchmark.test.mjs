import test from "node:test";
import assert from "node:assert/strict";
import { localRuns } from "./local-runs.mjs";
import { measure } from "./benchmark.mjs";

test("the load probe verifies a full-sized retained result, competing claims and cleanup", async (t) => {
	const runtime = await localRuns(t);
	const report = await measure(runtime, 512, 2, 1);
	assert.equal(report.completed, 2);
	assert.equal(report.conflicts, 2);
	assert.equal(report.deleted, 1);
	assert.equal(report.retainedBytes, 524288);
	assert.equal(report.polls, 4);
	assert.ok(report.read > 0 && report.written > 0);
	assert.equal(report.backlog, 0);
});
