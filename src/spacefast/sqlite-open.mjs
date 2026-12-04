import initSqlJs from "sql.js/dist/sql-asm.js";
import { createD1Database } from "./sqlite-d1.mjs";

// The wasm build of sql.js is rejected by this Worker runtime
// (`WebAssembly.instantiate(): Wasm code generation disallowed by embedder`).
// The asm.js build is plain JavaScript and implements the same API.
if (typeof globalThis.location === "undefined") {
	globalThis.location = { href: "https://space-2.space.fast/spacefast-entry.mjs" };
}

let opening;

export function openDatabase() {
	opening ??= initSqlJs().then((SQL) => createD1Database(new SQL.Database()));
	return opening;
}
