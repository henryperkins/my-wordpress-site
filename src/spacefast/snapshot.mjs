// The platform SQL binding refused a 1.6 MB blob parameter. Object storage
// accepts a file up to 5 MB, and a small pointer row records its id.
const CREATE_POINTER = `CREATE TABLE IF NOT EXISTS spacefast_emdash_pointer (
	id INTEGER PRIMARY KEY,
	version INTEGER NOT NULL,
	storage_id VARCHAR(32) NOT NULL
)`;

export function createSnapshotStore({ database, storage } = {}) {
	if (!database || typeof database.prepare !== "function" || !storage || typeof storage.upload !== "function") {
		return null;
	}
	let version = 0;
	let storageId = "";
	let tableReady = false;

	async function run(sql, params = []) {
		let statement = database.prepare(sql);
		if (params.length > 0) statement = statement.bind(...params);
		const result = await statement.run();
		if (result?.error) throw new Error(String(result.error));
		return result;
	}

	async function ensureTable() {
		if (tableReady) return;
		await run(CREATE_POINTER);
		tableReady = true;
	}

	async function read() {
		let statement = database.prepare("SELECT version, storage_id FROM spacefast_emdash_pointer WHERE id = 1");
		const row = typeof statement.first === "function" ? await statement.first() : (await statement.all())?.results?.[0] ?? null;
		if (row?.error) throw new Error(String(row.error));
		return row ?? null;
	}

	async function remember(nextVersion, nextId) {
		version = nextVersion;
		storageId = nextId;
	}

	return {
		async load() {
			await ensureTable();
			const row = await read();
			if (!row?.storage_id) return null;
			const response = await storage.get(String(row.storage_id));
			if (!response) return null;
			const bytes = new Uint8Array(await response.arrayBuffer());
			if (bytes.byteLength === 0) return null;
			await remember(Number(row.version) || 0, String(row.storage_id));
			return bytes;
		},

		async save(bytes) {
			await ensureTable();
			const file = new Blob([bytes], { type: "application/octet-stream" });
			const object = await storage.upload(file, { public: false });
			const nextId = String(object?.id ?? "");
			if (!/^[a-f0-9]{32}$/.test(nextId)) throw new Error("snapshot upload did not return an object id");
			const previousId = storageId;
			if (version === 0) {
				try {
					await run("INSERT INTO spacefast_emdash_pointer (id, version, storage_id) VALUES (1, 1, ?)", [nextId]);
					await remember(1, nextId);
					return true;
				} catch (error) {
					const current = await read();
					await remember(Number(current?.version) || 0, String(current?.storage_id ?? ""));
					console.error("[spacefast] snapshot pointer insert conflict", error);
					if (version === 0) {
						await storage.delete?.(nextId);
						return false;
					}
				}
			}
			const nextVersion = version + 1;
			const updated = await run(
				"UPDATE spacefast_emdash_pointer SET version = ?, storage_id = ? WHERE id = 1 AND version = ?",
				[nextVersion, nextId, version],
			);
			if ((updated?.meta?.changes ?? 0) > 0) {
				await remember(nextVersion, nextId);
				if (previousId && previousId !== nextId) await storage.delete?.(previousId).catch(() => {});
				return true;
			}
			await storage.delete?.(nextId).catch(() => {});
			console.warn("[spacefast] snapshot was kept from another isolate");
			return false;
		},
	};
}
