// EmDash refuses to start storage when the R2 binding is missing. Spacefast
// has no R2 bucket, and the public pages use the bundled photos, so an
// in-isolate bucket is enough for the binding to exist.
export function memoryBucket() {
	const records = new Map();

	function stored(key) {
		return records.get(key) ?? null;
	}

	return {
		async put(key, body, options) {
			const bytes = body instanceof Uint8Array ? body : new Uint8Array(await new Response(body).arrayBuffer());
			const record = {
				key,
				bytes,
				size: bytes.byteLength,
				uploaded: new Date(),
				httpMetadata: options?.httpMetadata ?? {},
				etag: String(bytes.byteLength),
			};
			records.set(key, record);
			return record;
		},
		async get(key) {
			const record = stored(key);
			if (!record) return null;
			return objectBody(record);
		},
		async head(key) {
			const record = stored(key);
			if (!record) return null;
			return { key, size: record.size, uploaded: record.uploaded, etag: record.etag, httpMetadata: record.httpMetadata };
		},
		async delete(key) {
			records.delete(key);
		},
		async list(options = {}) {
			const prefix = options.prefix ?? "";
			const objects = [...objectsMatching(prefix)].slice(0, options.limit ?? Number.POSITIVE_INFINITY);
			return { objects, truncated: false };
		},
	};

	function* objectsMatching(prefix) {
		for (const record of records.values()) {
			if (record.key.startsWith(prefix)) {
				yield { key: record.key, size: record.size, uploaded: record.uploaded, etag: record.etag };
			}
		}
	}
}

function objectBody(record) {
	return {
		key: record.key,
		size: record.size,
		uploaded: record.uploaded,
		etag: record.etag,
		httpMetadata: record.httpMetadata,
		body: new Response(record.bytes).body,
		arrayBuffer: async () => record.bytes.buffer.slice(record.bytes.byteOffset, record.bytes.byteOffset + record.bytes.byteLength),
		text: async () => new TextDecoder().decode(record.bytes),
	};
}
