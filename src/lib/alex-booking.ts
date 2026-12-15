import { recordOutcome, type CountOutcome } from "./metric-store.ts";
import type { StorageCollection } from "emdash";
import { alexAgentId } from "./elevenlabs.ts";
import { authenticated } from "./alex-enquiry.ts";

// Public event advertised on the consultation page. Never let a caller supply a destination.
export const consultationEvent = 8262557;
const duration = 30 * 60_000;
type Outcome = "busy" | "accepted" | "pending" | "unconfirmed" | "mismatch" | "conflict";
export interface Attempt {
	fingerprint: string;
	outcome: Outcome;
}
type Ledger = Pick<StorageCollection<Attempt>, "getVersioned" | "compareAndSet">;
interface Selection {
	name: string;
	email: string;
	timeZone: string;
	start: string;
	localTime: string;
}
type Json = Record<string, unknown>;
function object(value: unknown): value is Json {
	return !!value && typeof value === "object" && !Array.isArray(value);
}
function reply(status: string, code = 200, data?: object) {
	return Response.json({ status, data }, { status: code, headers: { "Cache-Control": "private, no-store" } });
}

function selection(body: Json, now: number): Selection | null {
	const { attendee, start, localTime } = body;
	if (!object(attendee) || body.eventTypeId !== consultationEvent || typeof start !== "string" ||
		!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::00(?:\.000)?)?Z$/.test(start) || typeof localTime !== "string") return null;
	const { name, email, timeZone } = attendee;
	if (typeof name !== "string" || !name.trim() || name.length > 120 || /[\r\n\0]/.test(name) ||
		typeof email !== "string" || email.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || /[<>,;:"\\]/.test(email) ||
		typeof timeZone !== "string" || !(timeZone === "UTC" || /^[A-Za-z_]+\/[A-Za-z_+/-]+$/.test(timeZone))) return null;
	const instant = Date.parse(start);
	if (!Number.isFinite(instant) || instant <= now) return null;
	// Map the UTC instant back to the agreed local date using the offset on that day.
	try {
		const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
			timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
		}).formatToParts(instant).map(p => [p.type, p.value]));
		if (localTime !== parts.year + "-" + parts.month + "-" + parts.day + "T" + parts.hour + ":" + parts.minute) return null;
	} catch { return null; }
	return { name: name.trim(), email, timeZone, start: new Date(instant).toISOString(), localTime };
}

async function digest(key: CryptoKey, fields: string[]) {
	const bytes = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(JSON.stringify(fields)));
	return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}

async function book(s: Selection, send: typeof fetch): Promise<Outcome> {
	const start = Date.parse(s.start);
	const query = new URLSearchParams({
		eventTypeId: String(consultationEvent), timeZone: s.timeZone,
		start: new Date(start - 60_000).toISOString(), end: new Date(start + duration).toISOString(),
	});
	// Our Workers compatibility date rejects redirect: "error". Manual mode
	// exposes 3xx to the !ok checks and keeps attendee data at the original host.
	const slots = await send("https://api.cal.com/v2/slots?" + query, {
		headers: { "cal-api-version": "2024-09-04" }, redirect: "manual", signal: AbortSignal.timeout(4500),
	});
	if (!slots.ok) return "unconfirmed";
	const available: unknown = await slots.json();
	if (!object(available) || available.status !== "success" || !object(available.data)) return "unconfirmed";
	const options = Object.values(available.data);
	if (!options.every(Array.isArray)) return "unconfirmed";
	if (!options.flat().some(o => object(o) && typeof o.start === "string" && Date.parse(o.start) === start)) return "conflict";
	const response = await send("https://api.cal.com/v2/bookings", {
		method: "POST", headers: { "cal-api-version": "2026-02-25", "Content-Type": "application/json" },
		redirect: "manual", signal: AbortSignal.timeout(10500),
		body: JSON.stringify({ eventTypeId: consultationEvent, start: s.start,
			attendee: { name: s.name, email: s.email, timeZone: s.timeZone } }),
	});
	// Some duplicate attempts are reported as 409. Require an explicit slot conflict.
	if (response.status === 409) {
		const message: unknown = await response.json().catch(() => null);
		if (object(message) && object(message.error) && message.error.code === "slot_unavailable") return "conflict";
		return "unconfirmed";
	}
	if (!response.ok) return "unconfirmed";
	const result: unknown = await response.json();
	if (!object(result) || result.status !== "success" || !object(result.data)) return "unconfirmed";
	const data = result.data;
	if (data.status === "pending" || data.status === "awaiting_host") return "pending";
	if (data.status !== "accepted") return "unconfirmed";
	if (data.eventTypeId !== consultationEvent || typeof data.start !== "string" || Date.parse(data.start) !== start ||
		typeof data.end !== "string" || Date.parse(data.end) !== start + duration ||
		!Array.isArray(data.attendees) || !data.attendees.some(a => object(a) &&
			typeof a.email === "string" && a.email.toLowerCase() === s.email.toLowerCase() && a.name === s.name)) return "mismatch";
	return "accepted";
}

function outcomeResponse(outcome: Outcome, s: Selection) {
	if (outcome === "accepted") return reply("success", 200, {
		status: "accepted", start: s.start, end: new Date(Date.parse(s.start) + duration).toISOString(), eventTypeId: consultationEvent,
	});
	if (outcome === "pending") return reply("success", 200, { status: "pending" });
	return reply(outcome);
}

export async function handleAlexBooking(request: Request, verifier: string, open: () => Promise<Ledger>, send: typeof fetch, now = Date.now(), count?: CountOutcome) {
	if (!await authenticated(request, verifier)) return reply("unauthorized", 401);
	if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return reply("invalid_format", 415);
	const raw = await request.text().catch(() => "");
	if (raw.length > 4096) return reply("too_large", 413);
	let body: unknown;
	try { body = JSON.parse(raw); } catch { return reply("invalid_request", 400); }
	if (!object(body) || body.agent_id !== alexAgentId || typeof body.conversation_id !== "string" ||
		!/^conv_[A-Za-z0-9_-]{8,120}$/.test(body.conversation_id)) return reply("invalid_context", 403);
	if (body.confirmed !== true) return reply("permission_required", 422);
	const s = selection(body, now);
	if (!s) return reply("invalid_fields");
	try {
		// The ledger stores only keyed hashes and outcomes. Nothing identifies the attendee in clear text.
		const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(request.headers.get("authorization")!),
			{ name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
		const callId = await digest(key, ["call", body.conversation_id]);
		const slotId = await digest(key, ["slot", s.email.toLowerCase(), s.start]);
		const fingerprint = await digest(key, ["request", body.conversation_id, s.name, s.email, s.timeZone, s.start]);
		const db = await open();
		const previous = await db.getVersioned(callId);
		if (previous && previous.value.outcome !== "conflict") {
			return previous.value.fingerprint === fingerprint ? outcomeResponse(previous.value.outcome, s) : reply("previous_attempt");
		}
		const claim: Attempt = { fingerprint, outcome: "busy" };
		if (!(await db.compareAndSet(callId, previous?.revision ?? null, claim)).applied) return reply("busy");
		const slot = await db.getVersioned(slotId);
		if (slot && slot.value.outcome !== "conflict") {
			console.warn("[alex] previous booking attempt needs review");
			return reply("previous_attempt");
		}
		if (!(await db.compareAndSet(slotId, slot?.revision ?? null, claim)).applied) return reply("busy");
		if (!previous) recordOutcome(count, ["booking_attempt", "consultation", "server", "alex", "unknown"]);
		const outcome = await book(s, send).catch(() => "unconfirmed" as const);
		for (const id of [slotId, callId]) {
			const row = await db.getVersioned(id);
			if (!row || row.value.fingerprint !== fingerprint ||
				!(await db.compareAndSet(id, row.revision, { fingerprint, outcome })).applied) throw new Error("Ledger conflict");
		}
		if (outcome === "accepted") recordOutcome(count, ["booking_confirmed", "consultation", "server", "alex", "unknown"]);
		if (outcome === "unconfirmed" || outcome === "mismatch") console.warn("[alex] booking requires review", outcome);
		return outcomeResponse(outcome, s);
	} catch {
		console.error("[alex] booking reconciliation required");
		return reply("unconfirmed");
	}
}
