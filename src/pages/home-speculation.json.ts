import type { APIRoute } from "astro";

// The homepage links to dynamic pages that Cloudflare cannot prefetch.
export const GET: APIRoute = () =>
	new Response(JSON.stringify({ prefetch: [] }), {
		headers: {
			"Content-Type": "application/speculationrules+json",
			"Cache-Control": "public, max-age=3600",
		},
	});
