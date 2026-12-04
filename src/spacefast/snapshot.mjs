// Live Spacefast storage is MySQL. Preview storage is SQLite. Neither can run
// EmDash's SQLite migrations, so the Worker keeps sql.js and stores that file
// in one row. A new isolate loads the row instead of starting empty.
const CREATE_SNAPSHOT = `CREATE TABLE IF NOT EXISTS spacefast_emdash_snapshot (
	id INTEGER PRIMARY KEY,
	version INTEGER NOT NULL,
	snapshot LONGBLOB NOT NULL
)`;

export function createSnapshotStore(binding) {
	if (!binding || typeof binding.prepare !== "function") return null;
	let version = 0;
	let tableReady = false;

	async function run(sql, params = []) {
		let statement = binding.prepare(sql);
		if (params.length > 0) statement = statement.bind(...params);
		const result = await statement.run();
		if (result?.error) throw new Error(String(result.error));
		return result;
	}

	async function ensureTable() {
		if (tableReady) return;
		await run(CREATE_SNAPSHOT);
		tableReady = true;
	}

	async function read() {
		let statement = binding.prepare("SELECT version, snapshot FROM spacefast_emdash_snapshot WHERE id = 1");
		const row = typeof statement.first === "function" ? await statement.first() : (await statement.all())?.results?.[0] ?? null;
		if (row?.error) throw new Error(String(row.error));
		return row ?? null;
	}

	return {
		async load() {
			await ensureTable();
			const row = await read();
			const bytes = row ? normalizeBytes(row.snapshot) : null;
			if (!bytes) return null;
			version = Number(row.version) || 0;
			return bytes;
		},

		async save(bytes) {
			await ensureTable();
			if (version === 0) {
				try {
					await run("INSERT INTO spacefast_emdash_snapshot (id, version, snapshot) VALUES (1, 1, ?)", [bytes]);
					version = 1;
					return true;
				} catch (error) {
					const current = await read();
					version = Number(current?.version) || 0;
					console.error("[spacefast] snapshot insert conflict", error);
					if (version === 0) return false;
				}
			}
			const next = version + 1;
			const updated = await run(
				"UPDATE spacefast_emdash_snapshot SET version = ?, snapshot = ? WHERE id = 1 AND version = ?",
				[next, bytes, version],
			);
			if ((updated?.meta?.changes ?? 0) > 0) {
				version = next;
				return true;
			}
			const current = await read();
			const currentVersion = Number(current?.version) || version;
			const retry = await run(
				"UPDATE spacefast_emdash_snapshot SET version = ?, snapshot = ? WHERE id = 1 AND version = ?",
				[currentVersion + 1, bytes, currentVersion],
			);
			if ((retry?.meta?.changes ?? 0) > 0) {
				version = currentVersion + 1;
				console.warn("[spacefast] snapshot replaced a copy saved by another isolate");
				return true;
			}
			console.warn("[spacefast] snapshot was kept from another isolate");
			return false;
		},
	};
}

export function normalizeBytes(value) {
	if (value instanceof Uint8Array) return value;
	if (value instanceof ArrayBuffer) return new Uint8Array(value);
	if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
	if (Array.isArray(value)) return Uint8Array.from(value);
	if (typeof value === "string" && value.length > 0) {
		const binary = atob(value);
		const bytes = new Uint8Array(binary.length);
		for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
		return bytes;
	}
	return null;
}
