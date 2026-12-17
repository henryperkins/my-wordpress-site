import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";

// Only called from the disposable seeded test. Read back D1 through its
// temporary SQLite file rather than adding a public endpoint for reporting.
export async function checkLocalCounters(dir, origin) {
	assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
	const files = globSync(join(dir, ".wrangler/state/v3/d1/*/*.sqlite")).filter(file => basename(file) !== "metadata.sqlite");
	assert.equal(files.length, 1);
	const db = new DatabaseSync(files[0]);
	try {
		db.exec(readFileSync(new URL("schema.sql", import.meta.url), "utf8"));
		const post = async (path, headers, body) => fetch(origin + path, { method: "POST", redirect: "manual", headers: { Origin: origin, ...headers }, body });
		const seen = ["cta_seen", "home", "hero", "write", "desktop"];
		const event = (rows, headers = {}) => post("/api/enquiry-events", { "Content-Type": "application/json", ...headers }, JSON.stringify(rows));
		assert.equal((await event([seen, seen])).status, 204);
		assert.equal((await event([seen], { "X-Lakefront-QA": "1" })).status, 204);
		assert.equal((await event([seen], { "Sec-GPC": "1" })).status, 204);
		assert.equal((await event([seen], { DNT: "1" })).status, 204);
		assert.equal((await event([["booking_confirmed", "consultation", "server", "alex", "unknown"]])).status, 400);

		const request = { name: "Synthetic", email: "local@example.invalid", page: "/contact", lf_measure: "form", enquiry_token: crypto.randomUUID() };
		const save = (fields, headers) => post("/api/enquiry", headers, new URLSearchParams({ ...request, ...fields }));
		const json = { Accept: "application/json" };
		assert.equal((await save({ name: "" }, json)).status, 422);
		assert.equal((await save({}, json)).status, 200);
		assert.equal((await save({}, json)).status, 200); // replay
		assert.equal((await save({ page: "/consultation", enquiry_token: crypto.randomUUID() })).status, 303);
		assert.equal((await save({ lf_measure: "review", enquiry_token: crypto.randomUUID() }, json)).status, 200);
		assert.equal((await save({ lf_check: "held", enquiry_token: crypto.randomUUID() }, json)).status, 200);
		assert.equal((await save({ enquiry_token: crypto.randomUUID() }, { ...json, "X-Lakefront-QA": "1" })).status, 200);
		// Privacy signals suppress metrics even if an enabled form marker is posted.
		// Delivery still succeeds for both enhanced and ordinary HTML forms.
		for (const headers of [{ "Sec-GPC": "1" }, { DNT: "1" }]) {
			assert.equal((await save({ lf_measure: "review", enquiry_token: crypto.randomUUID() }, { ...json, ...headers })).status, 200);
			assert.equal((await save({ page: "/consultation", enquiry_token: crypto.randomUUID() }, headers)).status, 303);
		}

		const totals = db.prepare("SELECT event, page, sum(total) total FROM lf_enquiry_daily GROUP BY event, page ORDER BY event, page");
		// The Worker registers server outcomes with waitUntil, outside the form response.
		for (let n = 0; n < 50 && totals.all().length < 4; n++) await delay(50);
		assert.deepEqual(totals.all().map(row => Object.values(row)), [
			["cta_seen", "home", 2], ["form_saved", "consultation", 1],
			["form_saved", "contact", 1], ["review_saved", "contact", 1],
		]);
		const records = db.prepare(`SELECT collection, count(*) AS n FROM _plugin_storage
			WHERE plugin_id = 'emdash-forms' AND collection = 'submissions' GROUP BY collection`).get();
		assert.equal(records.n, 9); // three eligible, one archived, one QA and four opted out
		console.log("Verified local counters against both Forms inboxes and simulated email delivery.");
	} finally {
		db.close();
	}
}
