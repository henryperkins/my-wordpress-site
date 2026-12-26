// Create only disposable synthetic EmDash state, including the owner. Export
// the newly created database as SQL for the dedicated test CMS D1. No input
// database or site settings are accepted.
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { createKyselyAdapter } from "@emdash-cms/auth/adapters/kysely";
import { Kysely } from "kysely";
import { createDirectMigrationExecutor, getCoreMigrationIdentity } from "emdash/migrations";
import { createDialect } from "emdash/db/sqlite";

const dir = mkdtempSync(join(tmpdir(), "studio-empty-"));
const file = join(dir, "cms.db");
const open = () => createDialect({ url: file });
const { emdashVersion, fingerprint } = await getCoreMigrationIdentity();
const exec = createDirectMigrationExecutor({
	target: { kind: "sqlite", label: "qa", fingerprint: "synthetic" },
	createDialect: open,
});
const report = await exec.execute({
	action: "apply",
	i18n: null,
	artifact: { emdashVersion, migrationSetFingerprint: fingerprint },
});
await exec.dispose?.();
if (report.pending.length) throw Error("Migration incomplete");
const db = new Kysely({ dialect: open() });
const auth = createKyselyAdapter(db);
const owner = await auth.createUser({ email: "trial@example.invalid", role: 50 });
const other = await auth.createUser({ email: "second@example.invalid", role: 50 });
const editor = await auth.createUser({ email: "editor@example.invalid", role: 40 });
await db
	.insertInto("_plugin_state")
	.values([
		{ plugin_id: "model-studio", version: "0.1.0", status: "active" },
		{ plugin_id: "faq-briefs", version: "1.0.0", status: "active" },
	])
	.execute();
await db.destroy();
const sqlite = new DatabaseSync(file, { readOnly: true });
const schema = sqlite
	.prepare(
		"SELECT name,sql,type FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid",
	)
	.all();
const hidden = new Set(
	sqlite
		.prepare("PRAGMA table_list")
		.all()
		.filter((row) => row.type === "shadow")
		.map((r) => r.name),
);
const tables = schema.filter((r) => r.type === "table" && !hidden.has(r.name));
const sql = ["PRAGMA defer_foreign_keys = ON", ...tables.map((r) => r.sql)];
const ident = (name) => '"' + name.replaceAll('"', '""') + '"';
for (const { name } of tables) {
	const cols = sqlite
		.prepare("PRAGMA table_info(" + ident(name) + ")")
		.all()
		.map((col) => ident(col.name));
	const rows = sqlite
		.prepare("SELECT " + cols.map((k) => "quote(" + k + ") AS " + k).join(",") + " FROM " + ident(name))
		.all();
	for (const row of rows)
		sql.push(
			"INSERT INTO " +
				ident(name) +
				" (" +
				cols.join(",") +
				") VALUES (" +
				Object.values(row).join(",") +
				")",
		);
}
sql.push(...schema.filter((r) => r.type !== "table" && !hidden.has(r.name)).map((r) => r.sql));
sql.push(
	"CREATE TABLE qa_actors(id INTEGER PRIMARY KEY,owner TEXT,other TEXT,editor TEXT)",
	"INSERT INTO qa_actors VALUES (1,'" + owner.id + "','" + other.id + "','" + editor.id + "')",
);
const content = sql.join(";\n") + ";\n";
const check = new DatabaseSync(":memory:");
check.exec(content);
if (check.prepare("PRAGMA foreign_key_check").all().length) throw Error("CMS foreign key violation");
check.close();
sqlite.close();
rmSync(dir, { recursive: true });
writeFileSync(process.argv[2], content, { mode: 0o600, flag: "wx" });
writeFileSync(process.argv[2] + ".json", JSON.stringify(sql), { mode: 0o600, flag: "wx" });
console.log("Fresh synthetic EmDash", emdashVersion, tables.length, "tables");
