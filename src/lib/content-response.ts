import type { AstroGlobal } from "astro";
import { pathTag } from "astro/cache/provider-utils";

/** EmDash 1.7 wraps InvalidCursorError in a generic collection error. Keep real storage failures on the 503 path. */
export function isInvalidCursor(error?: Error): boolean {
	return error?.name === "InvalidCursorError" || !!error?.message.startsWith("Failed to load collection: Invalid pagination cursor:");
}

/** An invalid archive link still renders the navigation back to the newest posts. */
export function invalidArchivePage(Astro: Pick<AstroGlobal, "cache" | "response">): void {
	Astro.response.status = 400;
	Astro.response.headers.set("Cache-Control", "no-store");
	if (Astro.cache?.enabled) Astro.cache.set(false);
}

export async function rewriteNotFound(Astro: AstroGlobal): Promise<Response> {
	// The adapter sees /404 after the rewrite. Redirect writes purge the originally requested path.
	if (!Astro.cache?.enabled) return Astro.rewrite("/404");
	const tag = pathTag(Astro.url.pathname);
	// Workers Cache separates tags with commas and limits each tag to 1024 characters.
	if (tag.includes(",") || tag.length > 1024) {
		const response = await Astro.rewrite("/404");
		Astro.cache.set(false);
		response.headers.set("Cache-Control", "no-store");
		return response;
	}
	Astro.cache.set({ tags: [tag] });
	return Astro.rewrite("/404");
}

// EmDash reports a failed query as `error` with an empty result instead of throwing. A page that renders the empty result
// anyway (no home page, no posts) would be cached and served to every visitor, so check `error` on every lookup.

/** The page's own content failed to load. Pages and endpoints share the `cache` API, so both can return this. */
export function contentUnavailable(Astro: Pick<AstroGlobal, "cache">, error: Error): Response {
	console.error("[content] Content lookup failed", error);
	if (Astro.cache?.enabled) Astro.cache.set(false);
	return new Response("This page is temporarily unavailable. Please try again.", {
		status: 503,
		headers: { "Cache-Control": "no-store" },
	});
}

/** Nothing is published as "home". Visitors get a holding page, which must not outlast the gap in any cache. */
export function homeUnpublished(Astro: Pick<AstroGlobal, "cache" | "response">): void {
	console.error("[content] No published page has the slug home");
	Astro.response.status = 503;
	Astro.response.headers.set("Cache-Control", "no-store");
	if (Astro.cache?.enabled) Astro.cache.set(false);
}

/**
 * Secondary content (related posts, the search page's browse list) failed to load: render the page without it, but keep
 * this copy out of shared caches. Call it instead of cachePage(), last, so no later Astro.cache.set() turns caching back on.
 */
export function keepOutOfCache(Astro: Pick<AstroGlobal, "cache" | "response">, error: Error): void {
	console.error("[content] Content lookup failed; serving this page uncached", error);
	if (Astro.cache?.enabled) Astro.cache.set(false);
	Astro.response.headers.set("Cache-Control", "no-store");
}
