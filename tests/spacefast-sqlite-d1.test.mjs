import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import initSqlJs from "sql.js";
import { createSnapshotStore } from "../src/spacefast/snapshot.mjs";
import { createD1Database, isReadStatement } from "../src/spacefast/sqlite-d1.mjs";
import { onceRetryable } from "../src/spacefast/sqlite-open.mjs";

const wasm = readFileSync(new URL("../node_modules/sql.js/dist/sql-wasm.wasm", import.meta.url));

async function database() {
	const SQL = await initSqlJs({ wasmBinary: wasm });
	return createD1Database(new SQL.Database());
}

test("sqlite d1 binding inserts and reads", async () => {
	const db = await database();
	const created = await db.prepare("CREATE TABLE pages (id INTEGER PRIMARY KEY, title TEXT)").run();
	assert.equal(created.success, true);
	const inserted = await db.prepare("INSERT INTO pages (title) VALUES (?)").bind("Lakefront").run();
	assert.equal(inserted.meta.changes, 1);
	assert.equal(inserted.meta.last_row_id, 1);
	const selected = await db.prepare("SELECT title FROM pages WHERE id = ?").bind(1).all();
	assert.deepEqual(selected.results, [{ title: "Lakefront" }]);
	assert.equal(selected.meta.changes, 0);
});

test("sqlite d1 binding answers pragma_table_info", async () => {
	const db = await database();
	await db.prepare("CREATE TABLE pages (id INTEGER PRIMARY KEY, title TEXT)").run();
	const info = await db.prepare("SELECT name FROM pragma_table_info('pages')").all();
	assert.deepEqual(
		info.results.map((row) => row.name),
		["id", "title"],
	);
});

test("sqlite d1 batch rolls back when a statement fails", async () => {
	const db = await database();
	await db.prepare("CREATE TABLE pages (id INTEGER PRIMARY KEY, title TEXT NOT NULL)").run();
	await db.prepare("CREATE TABLE log (id INTEGER)").run();
	const results = await db.batch([
		db.prepare("INSERT INTO pages (title) VALUES (?)").bind("kept-or-not"),
		db.prepare("INSERT INTO pages (title) VALUES (?)").bind(null),
		db.prepare("INSERT INTO log (id) VALUES (1)"),
	]);
	assert.equal(results[1].success, false);
	assert.equal(results.length, 2);
	const remaining = await db.prepare("SELECT COUNT(*) AS count FROM pages").all();
	assert.equal(remaining.results[0].count, 0);
	const logged = await db.prepare("SELECT COUNT(*) AS count FROM log").all();
	assert.equal(logged.results[0].count, 0);
});

test("returning writes keep their change count and later reads do not", async () => {
	const db = await database();
	await db.prepare("CREATE TABLE pages (id INTEGER PRIMARY KEY, title TEXT NOT NULL)").run();
	const inserted = await db.prepare("INSERT INTO pages (title) VALUES (?) RETURNING id, title").bind("Lakefront").all();
	assert.equal(inserted.meta.changes, 1);
	assert.deepEqual(inserted.results, [{ id: 1, title: "Lakefront" }]);
	const selected = await db.prepare("SELECT title FROM pages").all();
	assert.equal(selected.meta.changes, 0);
	assert.deepEqual(selected.results, [{ title: "Lakefront" }]);
});

test("read and write statements are classified from the sql text", () => {
	assert.equal(isReadStatement("SELECT 1"), true);
	assert.equal(isReadStatement("WITH rows AS (SELECT 1) SELECT * FROM rows"), true);
	assert.equal(isReadStatement("INSERT INTO pages (title) VALUES (?) RETURNING id"), false);
	assert.equal(isReadStatement("WITH rows AS (SELECT 1) INSERT INTO pages (title) VALUES ('a')"), false);
});

test("a failed database open can be retried", async () => {
	let attempts = 0;
	const open = onceRetryable(async () => {
		attempts++;
		if (attempts === 1) throw new Error("init failed");
		return "ready";
	});
	await assert.rejects(open(), /init failed/);
	assert.equal(await open(), "ready");
	assert.equal(await open(), "ready");
	assert.equal(attempts, 2);
});

test("a snapshot round-trips the sql.js file through object storage", async () => {
	const platform = await database();
	const objects = new Map();
	let sequence = 0;
	const storage = {
		async upload(blob) {
			const bytes = new Uint8Array(await blob.arrayBuffer());
			const id = `${String(sequence++).padStart(32, "a")}`.slice(0, 32);
			objects.set(id, bytes);
			return { id, public: false, contentType: blob.type, size: bytes.byteLength, url: "" };
		},
		async get(id) {
			const bytes = objects.get(id);
			return bytes ? new Response(bytes) : null;
		},
		async delete(id) {
			objects.delete(id);
		},
	};
	const store = createSnapshotStore({ database: platform, storage });
	assert.equal(await store.load(), null);
	const SQL = await initSqlJs({ wasmBinary: wasm });
	const original = new SQL.Database();
	original.run("CREATE TABLE pages (title TEXT)");
	original.run("INSERT INTO pages (title) VALUES ('Lakefront')");
	assert.equal(await store.save(original.export()), true);
	assert.equal(objects.size, 1);
	const restored = new SQL.Database(await createSnapshotStore({ database: platform, storage }).load());
	assert.deepEqual(restored.exec("SELECT title FROM pages")[0].values, [["Lakefront"]]);
	assert.equal(await store.save(original.export()), true);
	assert.equal(objects.size, 1);
});
