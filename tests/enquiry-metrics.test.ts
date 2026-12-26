import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { reportFor } from "../scripts/measurement/period.mjs";
import { isBrowserCount, pageGroup, type BrowserCount } from "../src/lib/enquiry-metrics.ts";
import { chicagoDay, excluded, measurementMode, readCounts, writeCounts } from "../src/lib/metric-store.ts";
import { GET as skipCounting } from "../src/pages/api/skip-counting.ts";

const home = "https://lakefrontdigital.io";
const url = new URL("/api/enquiry-events", home);
const click: BrowserCount = ["cta_selected", "home", "hero", "write", "desktop"];

function request(rows: unknown, headers: Record<string, string> = {}, path = url.href) {
	const body = JSON.stringify(rows);
	return new Request(path, {
		method: "POST", body, headers: {
			Origin: home, "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json",
			"Content-Length": String(Buffer.byteLength(body)), ...headers,
		},
	});
}

test("counters require a baseline build and an exact public origin, or a local verification build", () => {
	assert.equal(measurementMode(url, "baseline", false), "baseline");
	for (const value of [undefined, "off", "verify", "test", "true"]) assert.equal(measurementMode(url, value, false), undefined);
	for (const host of ["https://preview.example.org", "https://lakefrontdigital.io.example.com", "http://lakefrontdigital.io", "https://example.workers.dev"]) {
		assert.equal(measurementMode(new URL(host), "baseline", false), undefined);
	}
	const local = new URL("http://127.0.0.1:4332");
	assert.equal(measurementMode(local, "baseline", true), undefined);
	assert.equal(measurementMode(local, "verify", false), undefined);
	assert.equal(measurementMode(local, "verify", true), "verify");
});

test("QA, preview, signed-in, and privacy preferences are excluded on the server", () => {
	assert.equal(excluded(request([click]), false), false);
	assert.equal(excluded(request([click]), true), true);
	for (const [key, value] of [
		["Sec-GPC", "1"], ["DNT", "1"], ["Cookie", "other=a; astro-session=example"],
		["Cookie", "lf_qa=1"], ["Cookie", "emdash-edit-mode=true"], ["X-Lakefront-QA", "1"],
	]) {
		assert.equal(excluded(request([click], { [key]: value }), false), true);
	}
	for (const name of ["lf_qa", "_preview"]) assert.equal(excluded(request([click], {}, url.href+"?"+name+"=1"), false), true);
	const auth = request([click], { Authorization: "Bearer synthetic" });
	assert.ok(excluded(auth, false));
	assert.ok(excluded(request([click], { Authorization: "Bearer synthetic" }, home + "/api/alex/enquiry"), false));
});

test("the skip link's cookie excludes a browser and stays on HTTPS in production", async () => {
	const visit = async (path: string) => (await skipCounting({ url: new URL(path) } as Parameters<typeof skipCounting>[0]) as Response).headers.get("Set-Cookie")!;
	const cookie = await visit(home + "/api/skip-counting");
	assert.equal(excluded(request([click], { Cookie: cookie.split(";")[0] }), false), true);
	assert.match(cookie, /; Secure(?:;|$)/);
	// Safari refuses a Secure cookie from a plain HTTP local site.
	assert.doesNotMatch(await visit("http://127.0.0.1:4332/api/skip-counting"), /Secure/);
});

test("only fixed same-origin browser tuples pass, never URLs, values, extra keys, or server outcomes", async () => {
	assert.deepEqual(await readCounts(request([click])), [click]);
	for (const [key, value] of [
		["origin", "https://other.example"], ["origin", "null"], ["sec-fetch-site", "cross-site"],
		["Content-Type", "text/plain"], ["Content-Encoding", "gzip"], ["Content-Length", "2300"], ["Content-Length", "0"],
	]) assert.equal(await readCounts(request([click], { [key]: value })), null, key);
	assert.equal(await readCounts(request([click], {}, url.href+"?id=synthetic")), null);
	for (const value of [[], Array(13).fill(click), { action: click }, [[...click, "SAMPLE"]], [click, ["cta_seen"]],
		[["form_started","contact","form","alex","mobile"]], [["cta_seen","home","hero","write",11]],
		[["cta_seen","home","hero","write","email@example.com"]], [["alex_opened","contact","form","meet","mobile"]],
		[["review_opened","/private?token=value","assistant","alex","mobile"]], [["form_saved","contact","form","write","mobile"]],
		[["booking_confirmed","consultation","server","alex","unknown"]], [["voice_saved","consultation","form","alex","desktop"]],
	]) assert.equal(await readCounts(request(value)), null);
	assert.equal(isBrowserCount(["form_started", "consultation", "form", "meet", "tablet"]), true);
	assert.equal(isBrowserCount(["cta_selected", "contact", "chooser", "write", "desktop"]), true);
	assert.equal(isBrowserCount(["cta_selected", "contact", "chooser", "meet", "mobile"]), true);
	assert.equal(isBrowserCount(["alex_opened", "contact", "chooser", "alex", "desktop"]), true);
	assert.equal(isBrowserCount(["cta_selected", "hosting", "hosting", "write", "desktop"]), true);
	assert.equal(pageGroup("/blog/a-private-slug"), "article");
	assert.equal(pageGroup("/blog/category/seo"), "blog");
	assert.equal(pageGroup("/contact/"), "contact");
	assert.equal(pageGroup("/anything-else"), "other");
});

test("the local day follows Chicago even during daylight saving time", () => {
	assert.equal(chicagoDay(new Date("2026-12-01T05:59:59Z")), "2026-11-30");
	assert.equal(chicagoDay(new Date("2026-12-01T06:00:00Z")), "2026-12-01");
	assert.equal(chicagoDay(new Date("2026-07-01T05:00:00Z")), "2026-07-01");
});

test("daily increments aggregate without raw records and keep the next day separate", async () => {
	const db = new DatabaseSync(":memory:");
	const schema = readFileSync(new URL("../scripts/measurement/schema.sql", import.meta.url), "utf8");
	db.exec(schema);
	db.exec(schema);
	const d1 = {
		prepare: (sql: string) => ({ bind: (...args: string[]) => () => db.prepare(sql).run(...args) }),
		batch: async (items: Array<() => void>) => items.forEach(item => item()),
	} as unknown as D1Database;
	await writeCounts(d1, [click, click], new Date("2026-12-01T05:59:59Z"));
	await writeCounts(d1, [click], new Date("2026-12-01T06:00:00Z"));
	assert.deepEqual(db.prepare("SELECT * FROM lf_enquiry_daily ORDER BY day").all().map(row => Object.values(row)), [
		["2026-11-30", ...click, 2], ["2026-12-01", ...click, 1],
	]);
	db.close();
});

test("the report marks direct Alex outcomes as unmeasured and counts reviewed forms exactly once", () => {
	const db = new DatabaseSync(":memory:");
	const sql = (file: string) => readFileSync(new URL("../scripts/measurement/" + file + ".sql", import.meta.url), "utf8");
	db.exec(sql("schema"));
	const [outcomes, placements] = reportFor("2028-02-29", "2028-03-03").split(";");
	const summary = () => db.prepare(outcomes).get()!;
	assert.equal(summary().project_forms, null);
	const insert = db.prepare("INSERT INTO lf_enquiry_daily VALUES(?, ?, ?, ?, ?, ?, ?)");
	insert.run("2028-02-28", "form_saved", "contact", "server", "write", "unknown", 15);
	insert.run("2028-02-29", "form_saved", "contact", "server", "write", "unknown", 4);
	insert.run("2028-03-03", "review_saved", "contact", "server", "write", "unknown", 2);
	insert.run("2028-03-04", "review_saved", "contact", "server", "write", "unknown", 3);
	insert.run("2028-03-01", "review_saved", "consultation", "server", "meet", "unknown", 1);
	insert.run("2028-03-01", "alex_opened", "consultation", "assistant", "alex", "mobile", 1);
	for (const event of ["voice_saved", "booking_attempt", "booking_confirmed", "alert_failed"]) {
		assert.throws(() => insert.run("2028-03-02", event, "consultation", "server", "alex", "unknown", 1), /CHECK/);
	}
	// A report run against the earlier table layout must still ignore direct Alex records.
	db.exec("PRAGMA ignore_check_constraints = ON");
	insert.run("2028-03-02", "alert_failed", "consultation", "server", "alex", "unknown", 1);
	insert.run("2028-03-02", "voice_saved", "consultation", "server", "alex", "unknown", 1);
	db.exec("PRAGMA ignore_check_constraints = OFF");
	insert.run("2028-03-01", "cta_seen", "home", "hero", "write", "mobile", 17);
	insert.run("2028-03-01", "cta_selected", "home", "hero", "write", "mobile", 3);
	insert.run("2028-03-04", "cta_seen", "home", "hero", "write", "mobile", 7);
	const row = summary();
	assert.equal(row.project_forms, 6);
	assert.equal(row.email_consults, 1);
	assert.equal(row.reviewed_saves, 3);
	assert.equal(row.direct_voice_saves, null);
	assert.equal(row.accepted_bookings, null);
	assert.equal(row.booking_tried, null);
	assert.equal(row.first_alert_failures, 0);
	assert.equal(row.alex_opened, 1);
	assert.equal(row.days_with_activity, 3);
	assert.equal("conversions" in row, false);
	assert.deepEqual(db.prepare(placements).all().map(r => Object.values(r)), [["home", "hero", "write", "mobile", 17, 3]]);

	const [allOutcomes, allPlacements] = reportFor().split(";");
	assert.equal(reportFor(), sql("report"));
	const totals = db.prepare(allOutcomes).get()!;
	assert.equal(totals.project_forms, 24);
	assert.equal(totals.days_with_activity, 5);
	assert.equal(db.prepare(allPlacements).get()!.seen, 24);
	const [singleDay] = reportFor("2028-02-29", "2028-02-29").split(";");
	assert.equal(db.prepare(singleDay).get()!.project_forms, 4);
	db.close();
});
