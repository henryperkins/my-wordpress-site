import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { ENQUIRY_PLUGIN_ID } from "../src/lib/enquiry-forms.ts";
import { ENQUIRY_GUARD_COLLECTION, ENQUIRY_GUARD_RETENTION_MS, expireEnquiryGuards } from "../src/lib/enquiry-spam.ts";
import { expireCounts } from "../src/lib/metric-store.ts";

const schema = readFileSync(new URL("../scripts/measurement/schema.sql", import.meta.url), "utf8");

// Let SQLite evaluate the same schema lookup, indexed comparison and date math as D1.
function localDB(db: DatabaseSync) {
	return {
		prepare(sql: string) {
			const stmt = db.prepare(sql);
			return {
				first: async () => stmt.get() ?? null,
				bind: (...args: string[]) => ({ run: async () => stmt.run(...args) }),
			};
		},
	} as unknown as D1Database;
}

test("maintenance is a no-op before activation and never provisions the optional table", async () => {
	const db = new DatabaseSync(":memory:");
	const d1 = localDB(db);
	await expireCounts(d1, Date.parse("2026-12-15T12:00:00Z"));
	assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all(), []);
	db.close();
});

test("retention keeps today and 89 preceding Chicago dates, even across daylight saving and leap day", async () => {
	for (const [midnight, lastExpired] of [
		["2027-03-15T05:00:00Z", "2026-12-15"],
		["2027-11-08T06:00:00Z", "2027-08-10"],
		["2028-03-01T06:00:00Z", "2027-12-02"],
	]) {
		const db = new DatabaseSync(":memory:");
		db.exec(schema);
		db.exec("CREATE TABLE _plugin_storage (day TEXT); INSERT INTO _plugin_storage VALUES ('2024-01-01')");
		const d1 = localDB(db);
		const days = () => db.prepare("SELECT day FROM lf_enquiry_daily ORDER BY day").all().map(row => row.day);
		for (let i = -8; i <= 89; i++) {
			db.prepare("INSERT INTO lf_enquiry_daily VALUES(date(?, ?), 'cta_seen', 'home', 'hero', 'write', 'mobile', 2)")
				.run(lastExpired, i + " days");
		}
		const now = Date.parse(midnight);
		await expireCounts(d1, now - 1);
		assert.equal(days().length, 90);
		assert.equal(days()[0], lastExpired);
		await expireCounts(d1, now);
		await expireCounts(d1, now + 3600000);
		assert.equal(days().length, 89);
		assert.ok(days().every(day => String(day) > lastExpired));
		await expireCounts(d1, now + 91 * 86400000);
		assert.deepEqual(days(), []);
		assert.equal(db.prepare("SELECT day FROM _plugin_storage").get()?.day, "2024-01-01");
		db.close();
	}
});

test("a failed purge is reported without leaking database details or blocking maintenance", async t => {
	const log = t.mock.method(console, "error", () => {});
	const broken = { prepare() { throw new Error("sensitive input"); } } as unknown as D1Database;
	await expireCounts(broken, Date.now());
	await expireEnquiryGuards(broken, Date.now());
	assert.deepEqual(log.mock.calls.map(c => c.arguments), [
		["[enquiry metrics] retention cleanup unavailable"],
		["[enquiry] guard cleanup unavailable"],
	]);
});

test("hourly guard cleanup removes only expired enquiry_guards rows while keeping daily totals and Forms records", async () => {
	const db = new DatabaseSync(":memory:");
	db.exec(schema);
	db.exec(`CREATE TABLE _plugin_storage (
		plugin_id TEXT NOT NULL,
		collection TEXT NOT NULL,
		id TEXT NOT NULL,
		data TEXT NOT NULL,
		created_at TEXT,
		updated_at TEXT
	)`);
	const d1 = localDB(db);
	const now = Date.parse("2026-12-18T12:00:00.000Z");
	const expired = new Date(now - ENQUIRY_GUARD_RETENTION_MS).toISOString();
	const active = new Date(now - ENQUIRY_GUARD_RETENTION_MS + 1).toISOString();
	db.prepare("INSERT INTO lf_enquiry_daily VALUES('2026-12-18', 'form_saved', 'contact', 'server', 'write', 'unknown', 1)").run();
	const insert = db.prepare("INSERT INTO _plugin_storage VALUES (?, ?, ?, ?, ?, ?)");
	insert.run(ENQUIRY_PLUGIN_ID, ENQUIRY_GUARD_COLLECTION, "enquiry-guard:expired", '{"entries":[]}', expired, expired);
	insert.run(ENQUIRY_PLUGIN_ID, ENQUIRY_GUARD_COLLECTION, "enquiry-guard:active", '{"entries":[]}', expired, active);
	insert.run(ENQUIRY_PLUGIN_ID, "submissions", "enquiry-1", "{}", expired, expired);

	await expireCounts(d1, now);
	await expireEnquiryGuards(d1, now);

	assert.equal(db.prepare("SELECT count(*) AS n FROM lf_enquiry_daily").get()?.n, 1);
	assert.deepEqual(
		db.prepare("SELECT collection, id FROM _plugin_storage ORDER BY collection, id").all().map((row) => [row.collection, row.id]),
		[
			[ENQUIRY_GUARD_COLLECTION, "enquiry-guard:active"],
			["submissions", "enquiry-1"],
		],
	);
	db.close();
});
