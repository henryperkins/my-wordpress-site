import { isBrowserCount, maxBatch, type BrowserCount, type Count, type OutcomeCount } from "./enquiry-metrics.ts";

export type CountOutcome = (row: OutcomeCount) => void;

// Build opt-in is deliberately independent of the preview host. No test switch
// on a URL or request header can enable collection.
export function measurementMode(url: URL, mode: string | undefined, dev: boolean) {
	if (mode === "baseline" && ["https://lakefrontdigital.io", "https://www.lakefrontdigital.io"].includes(url.origin)) return mode;
	if (mode === "verify" && dev && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return mode;
}

export function excluded(request: Request, signedIn: boolean): boolean {
	const h = request.headers;
	if (signedIn || h.has("X-Lakefront-QA") || h.get("DNT") === "1" || h.get("Sec-GPC") === "1") return true;
	if (h.has("Authorization")) return true;
	if (/(?:^|;\s*)(?:astro-session|emdash-edit-mode|lf_qa)=/.test(h.get("Cookie") ?? "")) return true;
	const url = new URL(request.url);
	return ["_preview", "lf_qa"].some(key => url.searchParams.has(key));
}

const localDay = new Intl.DateTimeFormat("en-CA", {
	timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit",
});

export function chicagoDay(time: Date): string {
	const parts = Object.fromEntries(localDay.formatToParts(time).map(p => [p.type, p.value]));
	return `${parts.year}-${parts.month}-${parts.day}`;
}

// The table is optional. Keep expiring old totals after a pause, even with no new
// traffic. Calendar arithmetic on the reporting date handles 23- and 25-hour days.
export async function expireCounts(db: D1Database, scheduledTime: number) {
	try {
		const present = await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'lf_enquiry_daily'").first();
		if (!present) return;
		// Today plus the preceding 89 Chicago dates.
		await db.prepare("DELETE FROM lf_enquiry_daily WHERE day <= date(?, '-90 days')")
			.bind(chicagoDay(new Date(scheduledTime))).run();
	} catch {
		console.error("[enquiry metrics] retention cleanup unavailable");
	}
}

// The table is created separately before enablement. No raw event log or
// read endpoint. Concurrent requests increment the same daily row atomically.
export const increment = `INSERT INTO lf_enquiry_daily (day, event, page, placement, route, device, total)
VALUES (?, ?, ?, ?, ?, ?, 1)
ON CONFLICT (day, event, page, placement, route, device) DO UPDATE SET total = total + 1`;

export async function writeCounts(db: D1Database, rows: Count[], time = new Date()) {
	try {
		const day = chicagoDay(time);
		const stmt = db.prepare(increment);
		await db.batch(rows.map(row => stmt.bind(day, ...row)));
	} catch {
		// A diagnostic failure must never affect an enquiry or a booking.
		console.warn("[enquiry metrics] counters unavailable");
	}
}

// The public route accepts a short array of fixed tuples. An entire malformed
// batch is discarded. Neither a count nor a date can be supplied by the client.
export async function readCounts(request: Request): Promise<BrowserCount[] | null> {
	const url = new URL(request.url);
	const h = request.headers;
	if (url.search || h.get("origin") !== url.origin || (h.has("sec-fetch-site") && h.get("sec-fetch-site") !== "same-origin")
		|| h.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return null;
	const bytes = Number(h.get("content-length"));
	if (!Number.isInteger(bytes) || bytes < 1 || bytes > 2048 || h.has("content-encoding")) return null;
	try {
		const rows = await request.json();
		if (!Array.isArray(rows) || !rows.length || rows.length > maxBatch || !rows.every(isBrowserCount)) return null;
		return rows;
	} catch {
		return null;
	}
}

// Measurement is never a condition of a successful save or accepted appointment.
export function recordOutcome(count: CountOutcome | undefined, row: OutcomeCount) {
	try { count?.(row); }
	catch { console.warn("[enquiry metrics] counters unavailable"); }
}
