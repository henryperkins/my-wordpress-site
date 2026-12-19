import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import type { ConditionalWriteResult, VersionedValue } from "emdash";
import type { Enquiry } from "../src/lib/enquiry-data.ts";
import { ENQUIRY_FORM_IDS, ENQUIRY_PLUGIN_ID } from "../src/lib/enquiry-forms.ts";
import {
	assessPublicEnquiryContent,
	claimPublicEnquirySlot,
	ENQUIRY_CONTENT_HOLD_SCORE,
	ENQUIRY_GUARD_COLLECTION,
	ENQUIRY_GUARD_RETENTION_MS,
	ENQUIRY_GUARD_WINDOW_MS,
	enquiryGuardKey,
	expireEnquiryGuards,
	type EnquiryGuard,
	type EnquiryGuardStorage,
} from "../src/lib/enquiry-spam.ts";

const baseEnquiry: Enquiry = {
	subject: "Project enquiry",
	name: "Jordan Reyes",
	email: "jordan@example.com",
	phone: "",
	website: "",
	timeline: "",
	platform: "",
	needs: [],
	notes: "",
	page: "/contact",
};

class MemoryGuards implements EnquiryGuardStorage {
	readonly rows = new Map<string, VersionedValue<EnquiryGuard>>();
	private revision = 0;
	beforeReadReturn?: (id: string, value: EnquiryGuard | undefined) => Promise<void>;
	beforeWrite?: (id: string, expectedRevision: string | null, value: EnquiryGuard) => void;

	seed(id: string, value: EnquiryGuard) {
		this.rows.set(id, { value: structuredClone(value), revision: `rev-${++this.revision}` });
	}

	async getVersioned(id: string) {
		const record = this.rows.get(id);
		await this.beforeReadReturn?.(id, record?.value);
		return record ? structuredClone(record) : null;
	}

	async compareAndSet(id: string, expectedRevision: string | null, value: EnquiryGuard): Promise<ConditionalWriteResult> {
		this.beforeWrite?.(id, expectedRevision, value);
		const current = this.rows.get(id);
		if (expectedRevision === null ? current !== undefined : current?.revision !== expectedRevision) {
			return { applied: false };
		}
		this.seed(id, value);
		return { applied: true, revision: this.rows.get(id)!.revision };
	}
}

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

test("content screen holds the synthetic observed spam shape, multiple URLs, and shouting with a URL", () => {
	const observed = assessPublicEnquiryContent({
		...baseEnquiry,
		notes: "READ THE NEWS AND XPRESS CONFIDENCE IN $50,000,000 PER MONTH https://example.invalid/promo",
	});
	assert.equal(observed.held, true);
	assert.ok(observed.score >= ENQUIRY_CONTENT_HOLD_SCORE);
	assert.deepEqual(observed.signals, ["link", "shouting", "money_promise"]);

	for (const notes of [
		"Check https://one.example.invalid/a and https://two.example.invalid/b",
		"Visit HTTP://ONE.EXAMPLE.INVALID/1 or www.two.example.invalid/2",
		"FREE SEO TRAFFIC BOOST NOW https://example.invalid/very-long-lowercase-promotional-landing-page-url",
		"WE ARE IN IT TO DO SO BY NOW https://example.invalid/promo",
		"ÜBER GROSSE CHANCE JETZT ANSEHEN https://example.invalid/de",
		"WE’RE—OPEN! CHECK—THIS—NOW!! https://example.invalid/offer",
	]) {
		const result = assessPublicEnquiryContent({ ...baseEnquiry, notes });
		assert.equal(result.held, true, `expected held for: ${notes}`);
		assert.ok(result.score >= ENQUIRY_CONTENT_HOLD_SCORE);
	}
});

test("content screen allows ordinary near misses, budgets, short ALL-CAPS words, website URLs and max-length notes", () => {
	const nearMisses: Array<[string, Partial<Enquiry>, number]> = [
		["empty note", { notes: "" }, 0],
		["one ordinary URL in mixed-case prose", { notes: "Please look at https://example.invalid/about and quote a redesign." }, 1],
		["one https://www URL counts as a single link", { notes: "Our current site is https://www.example.invalid/store." }, 1],
		["budget with no URL", { notes: "Our budget is $5,000 per month for ongoing hosting and SEO." }, 1],
		["one URL plus a budget", { notes: "See https://example.invalid/site — our budget is $5,000 per month." }, 2],
		["one URL plus USD/week budget", { notes: "See www.example.invalid — budget is USD 1,500 /week." }, 2],
		["short ALL-CAPS word alone", { notes: "ASAP" }, 0],
		["short ALL-CAPS phrase under five words", { notes: "NEED HELP ASAP" }, 0],
		["short ALL-CAPS word in ordinary prose", { notes: "We need help moving our WordPress site ASAP." }, 0],
		["technical acronyms in mixed-case prose", { notes: "We use WordPress, AWS, CDN, SSL and PHP for our store." }, 0],
		["five ALL-CAPS words without URL or money promise", { notes: "PLEASE HELP WITH OUR WEBSITE" }, 2],
		["URLs only in the website field", {
			subject: "URGENT PROJECT ENQUIRY NOW PLEASE",
			name: "ALL CAPS NAME",
			website: "https://one.example.invalid https://two.example.invalid",
			notes: "Ordinary mixed-case message.",
		}, 0],
		["Unicode mixed-case prose with URL", { notes: "Café Müller wants WordPress hosting for https://example.invalid/menu" }, 1],
		["Caseless CJK text with URL", { notes: "ウェブサイト移行の相談 https://example.invalid/site" }, 1],
		["plain non-recurring project budget", { notes: "We have a $5,000 budget for a new site." }, 0],
		["bounded max-length mixed-case note with one URL", {
			notes: ("Please help manage our WordPress website. ".repeat(110) + "https://example.invalid/site").slice(0, 5000),
		}, 1],
	];

	for (const [label, fields, expectedScore] of nearMisses) {
		const result = assessPublicEnquiryContent({ ...baseEnquiry, ...fields });
		assert.equal(result.held, false, `unexpectedly held: ${label}`);
		assert.equal(result.score, expectedScore, `unexpected score for: ${label}`);
	}

	const maxLengthSpam = assessPublicEnquiryContent({
		...baseEnquiry,
		notes: ("BIG PROMO OFFER RIGHT NOW ".repeat(190) + "https://example.invalid/promo").slice(0, 5000),
	});
	assert.equal(maxLengthSpam.held, true);
});

test("guard keys normalize case and whitespace while preserving plus aliases, dots and form boundaries", async () => {
	const base = await enquiryGuardKey("jordan@example.com", ENQUIRY_FORM_IDS.project);
	assert.match(base, /^enquiry-guard:[a-f0-9]{64}$/);
	assert.ok(!base.includes("jordan"));
	assert.ok(!base.includes(ENQUIRY_FORM_IDS.project));

	assert.equal(await enquiryGuardKey("  JORDAN@Example.COM \t", ENQUIRY_FORM_IDS.project), base);
	assert.notEqual(await enquiryGuardKey("jordan+team@example.com", ENQUIRY_FORM_IDS.project), base);
	assert.notEqual(await enquiryGuardKey("j.ordan@example.com", ENQUIRY_FORM_IDS.project), base);
	assert.notEqual(await enquiryGuardKey("jordan@example.com", ENQUIRY_FORM_IDS.consultation), base);
});

test("burst quota allows first claim and same-id retry, holds repeats inside window, and expires on the boundary", async () => {
	const guards = new MemoryGuards();
	const key = await enquiryGuardKey("jordan@example.com", ENQUIRY_FORM_IDS.project);
	const t0 = Date.parse("2026-12-18T12:00:00Z");

	assert.equal(await claimPublicEnquirySlot(guards, { id: "enquiry-1", key, now: t0 }), "allow");
	assert.deepEqual(guards.rows.get(key)!.value.entries, [{ id: "enquiry-1", at: t0 }]);

	// Same submission id is allowed without appending a second entry.
	assert.equal(await claimPublicEnquirySlot(guards, { id: "enquiry-1", key, now: t0 + 1000 }), "allow");
	assert.deepEqual(guards.rows.get(key)!.value.entries, [{ id: "enquiry-1", at: t0 }]);

	// Different submission id inside the 10-minute window is held without appending.
	assert.equal(await claimPublicEnquirySlot(guards, { id: "enquiry-2", key, now: t0 + ENQUIRY_GUARD_WINDOW_MS - 1 }), "hold");
	assert.deepEqual(guards.rows.get(key)!.value.entries, [{ id: "enquiry-1", at: t0 }]);

	// At the exact window boundary the previous entry is pruned and the new claim succeeds.
	assert.equal(await claimPublicEnquirySlot(guards, { id: "enquiry-2", key, now: t0 + ENQUIRY_GUARD_WINDOW_MS }), "allow");
	assert.deepEqual(guards.rows.get(key)!.value.entries, [{ id: "enquiry-2", at: t0 + ENQUIRY_GUARD_WINDOW_MS }]);
});

test("concurrent guard claims resolve CAS conflicts cleanly for both distinct and identical submission ids", async () => {
	const key = await enquiryGuardKey("jordan@example.com", ENQUIRY_FORM_IDS.project);
	const now = Date.parse("2026-12-18T12:00:00Z");

	// Two distinct ids reading the same empty snapshot -> one allow, one hold.
	const distinctGuards = new MemoryGuards();
	let bothReadDistinct!: () => void;
	const waitDistinct = new Promise<void>((resolve) => { bothReadDistinct = resolve; });
	let emptyReads = 0;
	distinctGuards.beforeReadReturn = async (_id, value) => {
		if (value !== undefined) return;
		if (++emptyReads === 2) bothReadDistinct();
		await waitDistinct;
	};
	const distinctOutcomes = await Promise.all([
		claimPublicEnquirySlot(distinctGuards, { id: "enquiry-a", key, now }),
		claimPublicEnquirySlot(distinctGuards, { id: "enquiry-b", key, now }),
	]);
	assert.deepEqual(distinctOutcomes.sort(), ["allow", "hold"]);
	assert.equal(distinctGuards.rows.get(key)!.value.entries.length, 1);

	// Two concurrent retries of the same id -> both allow, one stored entry.
	const sameGuards = new MemoryGuards();
	let bothReadSame!: () => void;
	const waitSame = new Promise<void>((resolve) => { bothReadSame = resolve; });
	let sameEmptyReads = 0;
	sameGuards.beforeReadReturn = async (_id, value) => {
		if (value !== undefined) return;
		if (++sameEmptyReads === 2) bothReadSame();
		await waitSame;
	};
	const sameOutcomes = await Promise.all([
		claimPublicEnquirySlot(sameGuards, { id: "enquiry-same", key, now }),
		claimPublicEnquirySlot(sameGuards, { id: "enquiry-same", key, now }),
	]);
	assert.deepEqual(sameOutcomes, ["allow", "allow"]);
	assert.deepEqual(sameGuards.rows.get(key)!.value.entries, [{ id: "enquiry-same", at: now }]);
});

test("guard claims fail open as unavailable on missing storage, exceptions, or exhausted conflicts, and cap stored entries", async () => {
	const key = await enquiryGuardKey("jordan@example.com", ENQUIRY_FORM_IDS.project);
	const now = Date.parse("2026-12-18T12:00:00Z");

	assert.equal(await claimPublicEnquirySlot(undefined, { id: "enquiry-1", key, now }), "unavailable");

	const brokenRead: EnquiryGuardStorage = {
		getVersioned: async () => { throw new Error("sensitive db error"); },
		compareAndSet: async () => ({ applied: true }),
	};
	assert.equal(await claimPublicEnquirySlot(brokenRead, { id: "enquiry-1", key, now }), "unavailable");

	const brokenWrite: EnquiryGuardStorage = {
		getVersioned: async () => null,
		compareAndSet: async () => { throw new Error("sensitive db error"); },
	};
	assert.equal(await claimPublicEnquirySlot(brokenWrite, { id: "enquiry-1", key, now }), "unavailable");

	let attempts = 0;
	const alwaysConflict: EnquiryGuardStorage = {
		getVersioned: async () => null,
		compareAndSet: async () => { attempts++; return { applied: false }; },
	};
	assert.equal(await claimPublicEnquirySlot(alwaysConflict, { id: "enquiry-1", key, now }), "unavailable");
	assert.equal(attempts, 5);

	// Defensive cap keeps at most 20 stored entries even with a higher maxPerSender.
	const capped = new MemoryGuards();
	capped.seed(key, {
		entries: Array.from({ length: 22 }, (_, i) => ({ id: `old-${i}`, at: now - 1000 + i })),
	});
	assert.equal(await claimPublicEnquirySlot(capped, { id: "enquiry-new", key, now, maxPerSender: 30 }), "allow");
	assert.equal(capped.rows.get(key)!.value.entries.length, 20);
	assert.equal(capped.rows.get(key)!.value.entries.at(-1)!.id, "enquiry-new");
});

test("guard cleanup is a no-op without _plugin_storage, removes only expired guard rows, and sanitizes failures", async (t) => {
	const empty = new DatabaseSync(":memory:");
	await expireEnquiryGuards(localDB(empty), Date.parse("2026-12-18T12:00:00Z"));
	assert.deepEqual(empty.prepare("SELECT name FROM sqlite_master WHERE type='table'").all(), []);
	empty.close();

	const db = new DatabaseSync(":memory:");
	db.exec(`CREATE TABLE _plugin_storage (
		plugin_id TEXT NOT NULL,
		collection TEXT NOT NULL,
		id TEXT NOT NULL,
		data TEXT NOT NULL,
		created_at TEXT,
		updated_at TEXT
	)`);
	const scheduledTime = Date.parse("2026-12-18T12:00:00.000Z");
	const cutoff = new Date(scheduledTime - ENQUIRY_GUARD_RETENTION_MS).toISOString();
	const fresh = new Date(scheduledTime - ENQUIRY_GUARD_RETENTION_MS + 1).toISOString();
	const older = new Date(scheduledTime - ENQUIRY_GUARD_RETENTION_MS - 60_000).toISOString();
	const insert = db.prepare("INSERT INTO _plugin_storage VALUES (?, ?, ?, ?, ?, ?)");

	insert.run(ENQUIRY_PLUGIN_ID, ENQUIRY_GUARD_COLLECTION, "guard-boundary", '{"entries":[]}', older, cutoff);
	insert.run(ENQUIRY_PLUGIN_ID, ENQUIRY_GUARD_COLLECTION, "guard-old", '{"entries":[]}', older, older);
	insert.run(ENQUIRY_PLUGIN_ID, ENQUIRY_GUARD_COLLECTION, "guard-space-old", '{"entries":[]}', "2026-12-17 11:59:59", "2026-12-17 11:59:59");
	insert.run(ENQUIRY_PLUGIN_ID, ENQUIRY_GUARD_COLLECTION, "guard-created-fallback", '{"entries":[]}', older, null);
	insert.run(ENQUIRY_PLUGIN_ID, ENQUIRY_GUARD_COLLECTION, "guard-fresh", '{"entries":[]}', older, fresh);
	insert.run(ENQUIRY_PLUGIN_ID, ENQUIRY_GUARD_COLLECTION, "guard-space-fresh", '{"entries":[]}', "2026-12-17 12:00:01", "2026-12-17 12:00:01");
	insert.run(ENQUIRY_PLUGIN_ID, "forms", ENQUIRY_FORM_IDS.project, "{}", older, older);
	insert.run(ENQUIRY_PLUGIN_ID, "submissions", "enquiry-1", "{}", older, older);
	insert.run("other-plugin", ENQUIRY_GUARD_COLLECTION, "guard-other", "{}", older, older);

	await expireEnquiryGuards(localDB(db), scheduledTime);

	const remaining = db.prepare("SELECT plugin_id, collection, id FROM _plugin_storage ORDER BY plugin_id, collection, id")
		.all()
		.map((row) => [row.plugin_id, row.collection, row.id]);
	assert.deepEqual(remaining, [
		[ENQUIRY_PLUGIN_ID, ENQUIRY_GUARD_COLLECTION, "guard-fresh"],
		[ENQUIRY_PLUGIN_ID, ENQUIRY_GUARD_COLLECTION, "guard-space-fresh"],
		[ENQUIRY_PLUGIN_ID, "forms", ENQUIRY_FORM_IDS.project],
		[ENQUIRY_PLUGIN_ID, "submissions", "enquiry-1"],
		["other-plugin", ENQUIRY_GUARD_COLLECTION, "guard-other"],
	]);
	db.close();

	const log = t.mock.method(console, "error", () => {});
	const broken = { prepare() { throw new Error("sensitive db detail"); } } as unknown as D1Database;
	await expireEnquiryGuards(broken, scheduledTime);
	assert.deepEqual(log.mock.calls.map((c) => c.arguments), [["[enquiry] guard cleanup unavailable"]]);
});
