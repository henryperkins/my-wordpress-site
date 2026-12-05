import initSqlJs from "sql.js/dist/sql-asm.js";
import { createSnapshotStore } from "./snapshot.mjs";
import { createD1Database } from "./sqlite-d1.mjs";

// The wasm build of sql.js is rejected by this Worker runtime
// (`WebAssembly.instantiate(): Wasm code generation disallowed by embedder`).
// The asm.js build is plain JavaScript. It has no FTS5, so site search reports
// itself unavailable instead of indexing pages.
if (typeof globalThis.location === "undefined") {
	globalThis.location = { href: "https://space-2.space.fast/spacefast-entry.mjs" };
}

let sqlite;
let store;
let persistDepth = 0;
let persistDirty = false;
let persisting = false;
let waitUntilPersist = () => {};

export function onceRetryable(start) {
	let pending;
	return (...args) => {
		if (!pending) {
			pending = Promise.resolve()
				.then(() => start(...args))
				.catch((error) => {
					pending = undefined;
					throw error;
				});
		}
		return pending;
	};
}

async function openDatabaseNow(platform) {
	const SQL = await initSqlJs();
	store = createSnapshotStore({
		database: platform?.database,
		storage: platform?.storage,
	});
	if (!store) console.warn("[spacefast] snapshot storage is unavailable");
	let file = null;
	if (store) {
		try {
			file = await store.load();
		} catch (error) {
			console.error("[spacefast] snapshot load failed", error);
			store = null;
		}
	}
	sqlite = file ? new SQL.Database(file) : new SQL.Database();
	return createD1Database(sqlite, { onWrite: schedulePersist });
}

const open = onceRetryable(openDatabaseNow);

export function openDatabase(platformDb) {
	return open(platformDb);
}

export function setPersistWaitUntil(notify) {
	waitUntilPersist = typeof notify === "function" ? notify : () => {};
}

export function suspendPersist() {
	persistDepth++;
}

export function resumePersist() {
	persistDepth = Math.max(0, persistDepth - 1);
}

export async function saveSnapshot() {
	if (!sqlite || !store) return false;
	persistDirty = false;
	const bytes = sqlite.export();
	const saved = await store.save(bytes);
	console.log(`[spacefast] snapshot ${saved ? "saved" : "unchanged"} (${bytes.byteLength} bytes)`);
	return saved;
}

function schedulePersist() {
	if (persistDepth > 0 || !store || !sqlite) return;
	persistDirty = true;
	if (persisting) return;
	persisting = true;
	const task = flushPersist();
	waitUntilPersist(task);
}

async function flushPersist() {
	try {
		while (persistDirty) {
			persistDirty = false;
			await new Promise((resolve) => setTimeout(resolve, 20));
			if (persistDirty || persistDepth > 0) continue;
			try {
				await saveSnapshot();
			} catch (error) {
				console.error("[spacefast] snapshot save failed", error);
			}
		}
	} finally {
		persisting = false;
		if (persistDirty && persistDepth === 0) schedulePersist();
	}
}

// The Astro bundle and this module are separate copies after the Spacefast
// esbuild step. Setup code in the Astro bundle reaches this database through
// the global instead of importing this file a second time.
globalThis.__SPACEFAST_DB__ = {
	suspendPersist,
	resumePersist,
	saveSnapshot,
};
