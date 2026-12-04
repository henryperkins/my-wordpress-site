import initSqlJs from "sql.js";
import wasm from "sql.js/dist/sql-wasm.wasm";
import { createD1Database } from "./sqlite-d1.mjs";

if (typeof globalThis.location === "undefined") {
	globalThis.location = { href: "https://space-2.space.fast/spacefast-entry.mjs" };
}

// EmDash talks to Cloudflare D1. This Space's Worker has no D1 database, so
// the Spacefast build serves a SQLite database through that same API. The
// database lives for the life of the isolate and is created on the first request.
let opening;

export function openDatabase() {
	opening ??= initSqlJs({ wasmBinary: wasm }).then((SQL) => createD1Database(new SQL.Database()));
	return opening;
}
