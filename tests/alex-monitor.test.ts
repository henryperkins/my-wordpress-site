import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import test from "node:test";
import { reviewQuery } from "../src/lib/alex-monitor.ts";

test("owner review counts only stale unresolved Alex records and exposes no contact details", () => {
	const db = new DatabaseSync(":memory:");
	db.exec("CREATE TABLE _plugin_storage(plugin_id TEXT, collection TEXT, data TEXT)");
	for (const [deliveryState, status, subject, minute] of [
		["failed", "new", "Website Consultation via Alex", "10"],
		["sending", "new", "Project enquiry via Alex", "11"],
		["sending", "new", "Follow-up requested via Alex", "59"],
		["sent", "new", "Project enquiry via Alex", "12"],
		["failed", "read", "Project enquiry via Alex", "10"],
		["failed", "new", "Other", "10"],
	]) db.prepare("INSERT INTO _plugin_storage VALUES ('emdash-forms','submissions',?)").run(
		JSON.stringify({ data: { subject }, status, deliveryState, createdAt: "2026-12-13T12:" + minute + ":00.000Z" }));
	const result = db.prepare(reviewQuery).get("2026-12-13T12:55:00.000Z");
	assert.deepEqual({ ...result }, { unresolved: 2 });
	db.close();
});
