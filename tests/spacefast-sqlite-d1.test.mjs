import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import initSqlJs from "sql.js";
import { createD1Database } from "../src/spacefast/sqlite-d1.mjs";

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
	const results = await db.batch([
		db.prepare("INSERT INTO pages (title) VALUES (?)").bind("kept-or-not"),
		db.prepare("INSERT INTO pages (title) VALUES (?)").bind(null),
	]);
	assert.equal(results[1].success, false);
	const remaining = await db.prepare("SELECT COUNT(*) AS count FROM pages").all();
	assert.equal(remaining.results[0].count, 0);
});
