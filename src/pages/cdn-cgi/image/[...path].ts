import type { APIRoute } from "astro";

export const prerender = false;

// Bundled photos load through Cloudflare Image Transformations, /cdn-cgi/image/<options>/<file> (see lib/photos.ts),
// which Cloudflare intercepts before the Worker runs. On hosts without a resizer this route
// sends the browser to the original file instead.
const FILE = /^(?:images|brand)\/[\w.-]+$/;

export const GET: APIRoute = ({ params, url }) => {
	const file = (params.path ?? "").split("/").slice(1).join("/");
	if (!FILE.test(file)) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
	return new Response(null, { status: 302, headers: { Location: new URL(`/${file}`, url).toString(), "Cache-Control": "no-store" } });
};
