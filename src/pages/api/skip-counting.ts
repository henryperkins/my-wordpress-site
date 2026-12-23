import type { APIRoute } from "astro";

export const prerender = false;

// Open once in each browser the owner uses. The counters already skip visits and enquiries that carry
// the lf_qa cookie (metric-store.ts). The server sets it because Safari deletes script-written cookies
// after seven days, which is shorter than a reporting period.
export const GET: APIRoute = ({ url }) => new Response(
	`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Visits not counted</title>
<p>Visits from this browser are no longer counted. To count them again, clear this site’s cookies.</p>
</html>`,
	{
		headers: {
			"Content-Type": "text/html; charset=utf-8",
			"Cache-Control": "no-store",
			"X-Robots-Tag": "noindex",
			"Set-Cookie": `lf_qa=1; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${url.protocol === "https:" ? "; Secure" : ""}`,
		},
	},
);
