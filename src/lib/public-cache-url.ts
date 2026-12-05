const TRACKING = /^(?:utm_(?:source|medium|campaign|term|content|id|source_platform|creative_format|marketing_tactic)|gclid|dclid|fbclid|msclkid|gbraid|wbraid)$/i;

/** The gateway routes private requests straight to Astro. Only public page URLs lose tracking parameters. */
export function publicCacheUrl(request: Request): URL | null {
	if (request.method !== "GET" && request.method !== "HEAD") return null;
	if (request.headers.has("cookie") || request.headers.has("authorization") || request.headers.has("upgrade")) return null;
	const url = new URL(request.url);
	if (/^\/(?:_emdash|api|\.well-known)(?:\/|$)/.test(url.pathname)) return null;
	if (["enquiry", "enquiry_token", "_preview"].some((key) => url.searchParams.has(key))) return null;
	// Keep resource URLs intact, including signed URLs and image transformation parameters.
	if (!/^\/(?:_|cdn-cgi\/)/.test(url.pathname) && !url.pathname.split("/").at(-1)?.includes(".")) {
		for (const key of [...url.searchParams.keys()]) {
			if (TRACKING.test(key)) url.searchParams.delete(key);
		}
	}
	return url;
}
