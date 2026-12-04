import { createDialect } from "@emdash-cms/cloudflare/db/d1";
import { defineMiddleware } from "astro:middleware";
import { applySeed, type SeedFile } from "emdash";
import { Kysely } from "kysely";

// EmDash's automatic seed writes schema, menus and settings only. Sample pages
// are applied by setup, which this host never runs. Public requests also have
// no request-scoped database here, so open the same DB binding the runtime uses.
let contentSeed: Promise<void> | undefined;

function onSpacefast() {
	return (globalThis as { __SPACEFAST__?: boolean }).__SPACEFAST__ === true;
}

async function seedSampleContent(): Promise<void> {
	const db = new Kysely({ dialect: createDialect({ binding: "DB", session: "disabled" }) });
	try {
		const loaded = (await import("../seed/seed.json", { with: { type: "json" } })) as { default: SeedFile };
		const result = await applySeed(db, loaded.default, {
			includeContent: true,
			onConflict: "skip",
			skipMediaDownload: true,
		});
		console.log(`[spacefast] sample content ready (created ${result.content.created}, skipped ${result.content.skipped})`);
	} finally {
		await db.destroy();
	}
}

export const onRequest = defineMiddleware(async (_context, next) => {
	if (onSpacefast()) {
		contentSeed ??= seedSampleContent().catch((error: unknown) => {
			contentSeed = undefined;
			console.error("[spacefast] sample content seed failed", error);
		});
		await contentSeed;
	}
	return next();
});
