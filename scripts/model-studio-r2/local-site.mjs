// This helper owns its database. It never takes a site path or reads site credentials.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDirectMigrationExecutor, getCoreMigrationIdentity } from "emdash/migrations";
import { createDialect } from "emdash/db/sqlite";
import { OptionsRepository, createSettingsAccess } from "emdash";
import { createKyselyAdapter } from "@emdash-cms/auth/adapters/kysely";
import { Kysely } from "kysely";
import { fake, fixture } from "../../plugins/emdash-studio/tests/sdk-fixture.mjs";

export async function disposableSite(t, services = { provider: fake() }) {
	const temp = await mkdtemp(join(tmpdir(), "studio-r2-"));
	const open = () => createDialect({ url: join(temp, "test.sqlite") });
	let db;
	t.after(async () => {
		await db?.destroy();
		await rm(temp, { recursive: true, force: true });
	});
	const { emdashVersion, fingerprint } = await getCoreMigrationIdentity();
	const migrator = createDirectMigrationExecutor({
		target: { kind: "sqlite", label: "temporary", fingerprint: "proof" },
		createDialect: open,
	});
	try {
		const report = await migrator.execute({
			action: "apply",
			i18n: null,
			artifact: { emdashVersion, migrationSetFingerprint: fingerprint },
		});
		if (report.pending.length) throw Error("Incomplete test migrations");
	} finally {
		await migrator.dispose?.();
	}
	db = new Kysely({ dialect: open() });
	const auth = createKyselyAdapter(db);
	const owner = await auth.createUser({ email: "admin@example.invalid", role: 50 });
	await db
		.insertInto("_plugin_state")
		.values({ plugin_id: "model-studio", version: "0.1.0", status: "active" })
		.execute();
	const site = fixture(services, createSettingsAccess(new OptionsRepository(db), "model-studio"));
	await site.activate(services.defaultModel);
	return { db, auth, owner, services, site };
}
