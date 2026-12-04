import { defineMiddleware } from "astro:middleware";
import { applySeed, getRequestContext, type SeedFile } from "emdash";

// EmDash's automatic seed writes schema, menus and settings only. Sample pages
// are applied by setup, which this host never runs. Each Spacefast isolate has
// its own empty database, so the pages have to be seeded before the first render.
type EmDashDb = Parameters<typeof applySeed>[0];

let contentSeed: Promise<void> | undefined;

function spacefastDatabase() {
	return (globalThis as { __SPACEFAST__?: boolean }).__SPACEFAST__ === true;
}

async function seedSampleContent(db: EmDashDb): Promise<void> {
	const loaded = (await import("../seed/seed.json", { with: { type: "json" } })) as { default: SeedFile };
	const result = await applySeed(db, loaded.default, {
		includeContent: true,
		onConflict: "skip",
		skipMediaDownload: true,
	});
	console.log(`[spacefast] sample content ready (created ${result.content.created}, skipped ${result.content.skipped})`);
}

export const onRequest = defineMiddleware(async (context, next) => {
	if (spacefastDatabase()) {
		if (!contentSeed) {
			const db = (getRequestContext()?.db ?? context.locals.emdash?.db) as EmDashDb | undefined;
			if (db) {
				contentSeed = seedSampleContent(db).catch((error: unknown) => {
					contentSeed = undefined;
					console.error("[spacefast] sample content seed failed", error);
				});
			}
		}
		if (contentSeed) await contentSeed;
	}
	return next();
});
