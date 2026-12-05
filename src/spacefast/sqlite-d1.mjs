export function createD1Database(sqlite, options = {}) {
	const onWrite = options.onWrite;
	let inBatch = false;
	function lastInsertId() {
		const rows = sqlite.exec("SELECT last_insert_rowid() AS id");
		const value = rows[0]?.values[0]?.[0];
		return typeof value === "number" ? value : 0;
	}

	function execute(sql, parameters) {
		const values = parameters.map(normalizeParameter);
		const statement = sqlite.prepare(sql);
		try {
			if (values.length > 0) statement.bind(values);
			const results = [];
			while (statement.step()) results.push(statement.getAsObject());
			const modified = sqlite.getRowsModified();
			const read = isReadStatement(sql);
			const changes = read ? 0 : modified;
			const outcome = {
				results,
				success: true,
				meta: {
					changes,
					last_row_id: lastInsertId(),
					duration: 0,
					size_after: 0,
					rows_read: results.length,
					rows_written: read ? 0 : changes,
				},
			};
			if (!inBatch && !read && changes > 0) onWrite?.();
			return outcome;
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			return {
				results: [],
				success: false,
				error: message,
				meta: { changes: 0, last_row_id: 0, duration: 0, size_after: 0, rows_read: 0, rows_written: 0 },
			};
		} finally {
			statement.free();
		}
	}

	function statementFor(sql) {
		const statement = {
			bind(...parameters) {
				statement.parameters = parameters;
				return statement;
			},
			all() {
				return Promise.resolve(execute(sql, statement.parameters));
			},
			run() {
				return statement.all();
			},
			async first() {
				const result = await statement.all();
				if (result.error) throw new Error(result.error);
				return result.results[0] ?? null;
			},
			async raw() {
				const result = await statement.all();
				if (result.error) throw new Error(result.error);
				return result.results.map((row) => Object.values(row));
			},
			parameters: [],
		};
		return statement;
	}

	return {
		prepare(sql) {
			return statementFor(sql);
		},
		async batch(statements) {
			sqlite.run("BEGIN");
			inBatch = true;
			const results = [];
			try {
				for (const statement of statements) {
					const result = await statement.all();
					results.push(result);
					if (result.error) {
						sqlite.run("ROLLBACK");
						return results;
					}
				}
				sqlite.run("COMMIT");
				if (results.some((result) => (result.meta?.changes ?? 0) > 0)) onWrite?.();
				return results;
			} catch (error) {
				try {
					sqlite.run("ROLLBACK");
				} catch {
					// The failed statement may already have ended the transaction.
				}
				throw error;
			} finally {
				inBatch = false;
			}
		},
		async exec(sql) {
			sqlite.run(sql);
			if (!inBatch && !isReadStatement(sql)) onWrite?.();
		},
	};
}

export function isReadStatement(sql) {
	const stripped = String(sql).replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ").trim();
	const head = stripped.match(/^[A-Za-z]+/)?.[0]?.toLowerCase() ?? "";
	if (head === "select" || head === "pragma" || head === "explain" || head === "values") return true;
	if (head === "insert" || head === "update" || head === "delete" || head === "replace") return false;
	if (head === "with") return !hasTopLevelWrite(stripped);
	return false;
}

function hasTopLevelWrite(sql) {
	const lower = sql.toLowerCase();
	let depth = 0;
	for (let index = 0; index < lower.length; index++) {
		const char = lower[index];
		if (char === "'") {
			index++;
			while (index < lower.length && lower[index] !== "'") index++;
			continue;
		}
		if (char === "(") {
			depth++;
			continue;
		}
		if (char === ")") {
			depth--;
			continue;
		}
		if (depth !== 0 || !/[a-z]/.test(char)) continue;
		const word = lower.slice(index).match(/^[a-z]+/)?.[0] ?? "";
		if (word === "insert" || word === "update" || word === "delete" || word === "replace") return true;
		index += Math.max(word.length - 1, 0);
	}
	return false;
}

function normalizeParameter(value) {
	if (typeof value === "bigint") return Number(value);
	if (value === undefined) return null;
	if (typeof value === "boolean") return value ? 1 : 0;
	if (value instanceof Date) return value.toISOString();
	return value;
}
