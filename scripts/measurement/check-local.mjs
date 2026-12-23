import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { alexAgentId } from "../../src/lib/elevenlabs.ts";

const syntheticSpamNotes = "READ THE NEWS AND XPRESS CONFIDENCE IN $50,000,000 PER MONTH https://example.invalid/promo";

// Only called from the disposable seeded test. Read back D1 through its
// temporary SQLite file rather than adding a public endpoint for reporting.
export async function checkLocalCounters(dir, origin, alexToken) {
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

		const request = { name: "Synthetic", email: "first@example.invalid", page: "/contact", lf_measure: "form", enquiry_token: crypto.randomUUID() };
		const save = (fields, headers) => post("/api/enquiry", headers, new URLSearchParams({ ...request, ...fields }));
		const json = { Accept: "application/json" };
		assert.equal((await save({ name: "" }, json)).status, 422);
		// Clean contact enquiry + same-token replay.
		assert.equal((await save({}, json)).status, 200);
		assert.equal((await save({}, json)).status, 200);
		// Same-sender new-token repeat inside the burst window: archived/suppressed, never counted even with review marker.
		assert.equal((await save({ email: "  FIRST@EXAMPLE.INVALID ", timeline: "Just exploring", lf_measure: "review", enquiry_token: crypto.randomUUID() }, json)).status, 200);
		// Content-spam enquiry consumes the sender's quota, so a clean follow-up from the same sender is also held.
		assert.equal((await save({ email: "promo@example.invalid", notes: syntheticSpamNotes, enquiry_token: crypto.randomUUID() }, json)).status, 200);
		assert.equal((await save({ email: "promo@example.invalid", notes: "", timeline: "In 1–3 months", enquiry_token: crypto.randomUUID() }, json)).status, 200);
		// Honeypot hit stays archived/suppressed and uncounted.
		assert.equal((await save({ email: "trap@example.invalid", lf_check: "held", enquiry_token: crypto.randomUUID() }, json)).status, 200);
		// The December 2026 bots copied the form's hidden fields and posted them without the Origin
		// header browsers send. Archive those, but deliver a browser whose privacy settings blank it.
		assert.equal((await fetch(origin + "/api/enquiry", {
			method: "POST", redirect: "manual",
			body: new URLSearchParams({ ...request, email: "copied@example.invalid", enquiry_token: crypto.randomUUID() }),
		})).status, 303);
		assert.equal((await save({ email: "blanked@example.invalid", enquiry_token: crypto.randomUUID() }, { Origin: "null" })).status, 303);
		// Same sender can still submit the separate consultation form.
		assert.equal((await save({ page: "/consultation", enquiry_token: crypto.randomUUID() })).status, 303);
		// Genuine reviewed contact save counts once as review_saved.
		assert.equal((await save({ email: "review@example.invalid", lf_measure: "review", enquiry_token: crypto.randomUUID() }, json)).status, 200);
		// QA and privacy signals suppress metrics even if an enabled form marker is posted.
		// Delivery still succeeds for both enhanced and ordinary HTML forms.
		assert.equal((await save({ email: "qa@example.invalid", enquiry_token: crypto.randomUUID() }, { ...json, "X-Lakefront-QA": "1" })).status, 200);
		for (const [email, headers] of [["gpc@example.invalid", { "Sec-GPC": "1" }], ["dnt@example.invalid", { DNT: "1" }]]) {
			assert.equal((await save({ email, lf_measure: "review", enquiry_token: crypto.randomUUID() }, { ...json, ...headers })).status, 200);
			assert.equal((await save({ email, page: "/consultation", enquiry_token: crypto.randomUUID() }, headers)).status, 303);
		}

		// Direct Alex tool calls bypass content screening and burst quota and remain unmeasured.
		const alexCall = (body, auth) => fetch(origin + "/api/alex/enquiry", {
			method: "POST",
			redirect: "manual",
			headers: { "Content-Type": "application/json", ...(auth ? { Authorization: "Bearer " + auth } : {}) },
			body: JSON.stringify(body),
		});
		const alexBase = {
			agent_id: alexAgentId,
			confirmed: true,
			name: "Robin Lee",
			email: "alex@example.invalid",
		};
		assert.equal((await alexCall({ ...alexBase, intent: "project", conversation_id: "conv_local_unauth_01" })).status, 401);
		assert.ok(alexToken, "local measurement runner must supply an ephemeral Alex bearer token");
		const alexOrdinary = await alexCall({
			...alexBase,
			intent: "project",
			conversation_id: "conv_local_check_01",
			notes: "Discuss managed WordPress hosting.",
		}, alexToken);
		assert.equal(alexOrdinary.status, 200);
		assert.deepEqual(await alexOrdinary.json(), { status: "submitted" });
		const alexSpamShaped = await alexCall({
			...alexBase,
			intent: "consultation",
			conversation_id: "conv_local_check_02",
			notes: syntheticSpamNotes,
		}, alexToken);
		assert.equal(alexSpamShaped.status, 200);
		assert.deepEqual(await alexSpamShaped.json(), { status: "submitted" });

		const totals = db.prepare("SELECT event, page, sum(total) total FROM lf_enquiry_daily GROUP BY event, page ORDER BY event, page");
		// The Worker registers server outcomes with waitUntil, outside the form response.
		for (let n = 0; n < 50 && totals.all().length < 4; n++) await delay(50);
		await delay(100);
		assert.deepEqual(totals.all().map(row => Object.values(row)), [
			["cta_seen", "home", 2], ["form_saved", "consultation", 1],
			["form_saved", "contact", 2], ["review_saved", "contact", 1],
		]);

		const states = db.prepare(`SELECT
			json_extract(data, '$.status') AS status,
			json_extract(data, '$.deliveryState') AS delivery,
			json_extract(data, '$.data.email_notification') AS notification,
			count(*) AS n
			FROM _plugin_storage
			WHERE plugin_id = 'emdash-forms' AND collection = 'submissions'
			GROUP BY status, delivery, notification
			ORDER BY status, delivery`).all().map(row => Object.values(row));
		assert.deepEqual(states, [
			["archived", "suppressed", "Suppressed (spam check)", 5], // burst repeat, content spam, follow-up burst, honeypot, no Origin
			["new", "sent", "Sent", 11], // 4 counted, 1 QA, 4 opted-out, 2 direct Alex (ordinary + spam-shaped)
		]);

		const guards = db.prepare(`SELECT id, data FROM _plugin_storage
			WHERE plugin_id = 'emdash-forms' AND collection = 'enquiry_guards'`).all();
		assert.equal(guards.length, 10);
		for (const row of guards) {
			assert.match(String(row.id), /^enquiry-guard:[a-f0-9]{64}$/);
			assert.doesNotMatch(String(row.data), /@|example\.invalid/);
		}
		console.log("Verified local counters, spam safeguards, Alex bypass and Forms inboxes with simulated email delivery.");
	} finally {
		db.close();
	}
}
