export function createD1Database(sqlite) {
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
			const changes = sqlite.getRowsModified();
			return {
				results,
				success: true,
				meta: {
					changes: results.length > 0 ? 0 : changes,
					last_row_id: lastInsertId(),
					duration: 0,
					size_after: 0,
					rows_read: results.length,
					rows_written: results.length > 0 ? 0 : changes,
				},
			};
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
			const results = [];
			try {
				for (const statement of statements) results.push(await statement.all());
				const failed = results.find((result) => result.error);
				if (failed) {
					sqlite.run("ROLLBACK");
					return results;
				}
				sqlite.run("COMMIT");
				return results;
			} catch (error) {
				try {
					sqlite.run("ROLLBACK");
				} catch {
					// The failed statement may already have ended the transaction.
				}
				throw error;
			}
		},
		async exec(sql) {
			sqlite.run(sql);
		},
	};
}

function normalizeParameter(value) {
	if (typeof value === "bigint") return Number(value);
	if (value === undefined) return null;
	if (typeof value === "boolean") return value ? 1 : 0;
	if (value instanceof Date) return value.toISOString();
	return value;
}
