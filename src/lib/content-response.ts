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

// The usual layout needs the same CMS that just failed. Keep the fallback usable
// without its menus, stylesheets or scripts. An empty href retries the current
// address, including its query, without putting request data into the markup.
function unavailablePage(home: boolean): string {
	return `<!doctype html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>Page unavailable</title>
	<style>
		body { margin: 0; min-height: 100svh; display: grid; place-items: center; background: #f7faf9; color: #082a3a; font: 1.125rem/1.55 "Source Sans 3", system-ui, sans-serif; }
		main { max-width: 36rem; padding: 2rem 5vw; overflow-wrap: anywhere; }
		img { display: block; max-width: 100%; height: auto; }
		h1 { margin: 2.5rem 0 1rem; font: 800 clamp(min(2.125rem, 16vw), 1.375rem + 2.6vw, 3.75rem)/1.08 Manrope, system-ui, sans-serif; letter-spacing: -.022em; text-wrap: balance; }
		p { margin: 0 0 1.75rem; }
		div { display: flex; flex-wrap: wrap; gap: .75rem 1.5rem; }
		a { display: grid; place-items: center; min-height: 3.25rem; text-align: center; font: 700 1rem/1.3 Manrope, system-ui, sans-serif; color: #075459; text-underline-offset: .2em; }
		a:first-child { padding-inline: 1.625rem; background: #f26b5b; color: #082a3a; border-radius: .5rem; text-decoration: none; }
		a:first-child:hover { background: #ee5e4d; }
		a:focus-visible { outline: 3px solid #278891; outline-offset: 4px; }
		@media (max-width: 30rem) { div { flex-direction: column; } }
		@media (forced-colors: active) { img { forced-color-adjust: none; background: white; } a:first-child { outline: 2px solid; } }
	</style>
</head>
<body>
	<main>
		<img src="/brand/lakefront-horizontal.svg" width="177" height="44" alt="Lakefront Digital">
		<h1>We couldn’t load this page.</h1>
		<p>Try again in a few minutes.</p>
		<div>
			<a href="">Reload page</a>
			${home ? "" : '<a href="/">Go to the homepage</a>'}
		</div>
	</main>
</body>
</html>`;
}

/** Give visitors a way back. Feed readers and other non-HTML clients keep the plain 503. */
export function contentUnavailable(Astro: Pick<AstroGlobal, "cache" | "request" | "url">, error: Error, format: "page" | "text" = "page"): Response {
	console.error("[content] Content lookup failed", error);
	if (Astro.cache?.enabled) Astro.cache.set(false);
	const html = format === "page" && Astro.request.headers.get("Accept")?.includes("text/html");
	return new Response(html ? unavailablePage(Astro.url.pathname === "/") : "This page is temporarily unavailable. Please try again.", {
		status: 503,
		headers: {
			"Cache-Control": "no-store",
			"Content-Type": html ? "text/html; charset=utf-8" : "text/plain; charset=utf-8",
			"Referrer-Policy": "strict-origin",
		},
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
