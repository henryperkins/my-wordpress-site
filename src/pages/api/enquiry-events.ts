import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { pageMeasurement } from "../../lib/metric-runtime";
import { excluded, readCounts, writeCounts } from "../../lib/metric-store";

export const prerender = false;

const empty = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

export const POST: APIRoute = async ({ request, url, locals }) => {
	if (!pageMeasurement(url, !!locals.user)) return empty(404);
	if (excluded(request, !!locals.user)) return empty(204);
	const rows = await readCounts(request);
	if (!rows) return empty(400);
	await writeCounts(env.DB, rows);
	return empty(204);
};

export const ALL: APIRoute = () => empty(405);
