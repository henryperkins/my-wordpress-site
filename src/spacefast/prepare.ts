import { createDialect } from "@emdash-cms/cloudflare/db/d1";
import { applySeed, handleMediaUsageActivationAdvance, SchemaRegistry, type SeedFile } from "emdash";
import { createDirectMigrationExecutor, getCoreMigrationIdentity } from "emdash/migrations";
import { Kysely } from "kysely";

type EmDashDb = Parameters<typeof applySeed>[0];

type DatabaseControls = {
	suspendPersist(): void;
	resumePersist(): void;
	saveSnapshot(): Promise<boolean>;
};

let ready: Promise<void> | undefined;

function databaseControls(): DatabaseControls | undefined {
	return (globalThis as { __SPACEFAST_DB__?: DatabaseControls }).__SPACEFAST_DB__;
}

export function prepareSpacefast(): Promise<void> {
	ready ??= setup().catch((error: unknown) => {
		ready = undefined;
		throw error;
	});
	return ready;
}

async function setup(): Promise<void> {
	const controls = databaseControls();
	controls?.suspendPersist();
	try {
		const report = await applyMigrations();
		const seeded = await seedSampleContent();
		console.log(
			`[spacefast] ready (migrations ${report.executed.length}, content created ${seeded.content.created}, skipped ${seeded.content.skipped})`,
		);
	} finally {
		controls?.resumePersist();
	}
	try {
		await controls?.saveSnapshot();
	} catch (error) {
		console.error("[spacefast] snapshot save failed", error);
	}
}

async function applyMigrations() {
	const identity = await getCoreMigrationIdentity();
	const executor = createDirectMigrationExecutor({
		target: { kind: "spacefast", label: "Spacefast", fingerprint: identity.fingerprint },
		createDialect: () => createDialect({ binding: "DB", session: "disabled" }),
	});
	try {
		return await executor.execute({
			action: "apply",
			i18n: null,
			artifact: {
				emdashVersion: identity.emdashVersion,
				migrationSetFingerprint: identity.fingerprint,
			},
		});
	} finally {
		await executor.dispose?.();
	}
}

async function seedSampleContent() {
	const db = new Kysely({ dialect: createDialect({ binding: "DB", session: "disabled" }) }) as EmDashDb;
	try {
		// Match EmDash's fresh-site setup order. Activation advances one existing collection per
		// call, so creating both collections first would make the first runtime initialization fail.
		// Only an empty local schema behind the startup lock is known to have no writers.
		if ((await new SchemaRegistry(db).listCollections()).length === 0) {
			const activation = await handleMediaUsageActivationAdvance(db, { writersDrained: true });
			if (!activation.success || activation.data.outcome !== "active") {
				throw new Error("Unable to initialize media tracking on the empty Spacefast database");
			}
		}
		const loaded = (await import("../../seed/seed.json", { with: { type: "json" } })) as { default: SeedFile };
		return await applySeed(db, loaded.default, {
			includeContent: true,
			onConflict: "skip",
			skipMediaDownload: true,
		});
	} finally {
		await db.destroy();
	}
}
