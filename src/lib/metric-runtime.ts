import { env, waitUntil } from "cloudflare:workers";
import { excluded, measurementMode, writeCounts, type CountOutcome } from "./metric-store";

// Only vary the markup by build, host and requests already excluded from
// shared caching. Individual privacy signals are checked again on every POST.
export function pageMeasurement(url: URL, signedIn: boolean, cookie?: string | null) {
	if (signedIn || url.searchParams.has("_preview") || url.searchParams.has("lf_qa")) return;
	if (cookie && /(?:^|;\s*)lf_qa=/.test(cookie)) return;
	return measurementMode(url, import.meta.env.PUBLIC_LAKEFRONT_METRICS, import.meta.env.DEV);
}

export function outcomeCounter(request: Request, signedIn: boolean): CountOutcome | undefined {
	const url = new URL(request.url);
	if (!/^\/api\/enquiry\/?$/.test(url.pathname) || !pageMeasurement(url, signedIn) || excluded(request, signedIn)) return;
	return row => waitUntil(writeCounts(env.DB, [row]));
}
