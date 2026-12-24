import { alexAgentId } from "./elevenlabs.ts";
import { alexNotes, isAlexIntent, type AlexFields } from "./alex-fields.ts";
import { parseEnquiry } from "./enquiry-data.ts";
import { AlexRequestChanged, deliverEnquiry, enquirySubmissionId, type EnquiryInbox } from "./enquiry-inbox.ts";

const reply = (status: string, code = 200, fields?: string[]) =>
	Response.json({ status, fields }, { status: code, headers: { "Cache-Control": "private, no-store" } });

export async function authenticated(request: Request, verifier: string): Promise<boolean> {
	const match = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get("authorization") ?? "");
	if (!match) return false;
	const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(match[1]));
	return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("") === verifier;
}

const limits = { name: 120, email: 200, phone: 40, website: 200, timeline: 80, notes: 4000 };
const subjects = {
	consultation: "Website Consultation via Alex",
	project: "Project enquiry via Alex",
	follow_up: "Follow-up requested via Alex",
};

// Alex reads a number back to the caller, who may not be in the US, so the web form's area code rule doesn't apply.
const callerPhone = (phone: string) => phone.replace(/\D/g, "").length >= 7;

/** Server-to-server only. No visitor cookie, email destination, return URL or HTML in the tool contract. */
export async function handleAlexEnquiry(request: Request, verifier: string, openInbox: () => Promise<EnquiryInbox>): Promise<Response> {
	if (!await authenticated(request, verifier)) return reply("unauthorized", 401);
	if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return reply("invalid_format", 415);
	const raw = await request.text().catch(() => "");
	if (raw.length > 16384) return reply("too_large", 413);
	let body: Record<string, unknown>;
	try {
		body = JSON.parse(raw);
	} catch {
		return reply("invalid_request", 400);
	}
	if (!body || body.agent_id !== alexAgentId || typeof body.conversation_id !== "string" ||
		!/^conv_[A-Za-z0-9_-]{8,120}$/.test(body.conversation_id)) return reply("invalid_context", 403);
	if (body.confirmed !== true) return reply("permission_required", 422);
	if (!isAlexIntent(body.intent)) return reply("invalid_fields", 422, ["intent"]);
	const fields: AlexFields = { intent: body.intent };
	const form = new FormData();
	for (const [key, limit] of Object.entries(limits)) {
		const value = body[key];
		if (value == null) continue;
		if (typeof value !== "string" || value.length > limit || (key !== "notes" && /[\r\n\0]/.test(value))) {
			return reply("invalid_fields", 422, [key]);
		}
		fields[key as keyof typeof limits] = value.trim();
		form.set(key, value.trim());
	}
	if (body.preference) {
		if (body.preference !== "phone" && body.preference !== "email") return reply("invalid_fields", 422, ["preference"]);
		if (body.preference === "phone" && !fields.phone) return reply("invalid_fields", 422, ["phone"]);
		fields.preference = body.preference;
	}
	if (fields.phone && (!/^\+?[0-9(). -]+$/.test(fields.phone) || fields.phone.replace(/\D/g, "").length > 15)) return reply("invalid_fields", 422, ["phone"]);
	if (fields.website && /@|[?#]|:\/\/[^/]*:/.test(fields.website)) return reply("invalid_fields", 422, ["website"]);
	if (fields.email && /[<>,;:"\\]/.test(fields.email)) return reply("invalid_fields", 422, ["email"]);
	form.set("subject", subjects[fields.intent]);
	form.set("notes", alexNotes(fields));
	const { enquiry, errors } = parseEnquiry(form, fields.intent === "consultation" ? "/consultation" : "/contact", callerPhone);
	if (!enquiry) return reply("invalid_fields", 422, Object.keys(errors));

	const key = { alexConversationId: body.conversation_id };
	try {
		const inbox = await openInbox();
		try {
			await deliverEnquiry(enquiry, key, inbox);
			return reply("submitted");
		} catch (error) {
			if (error instanceof AlexRequestChanged) return reply("previous_request_unchanged");
			// The inbox may already hold the request even if email failed or is still sending.
			const saved = await inbox.submissions.getVersioned(await enquirySubmissionId(key, enquiry));
			if (saved) {
				console.warn("[alex] saved_notification_unconfirmed");
				return reply("saved_notification_unconfirmed");
			}
		}
	} catch {
		// Never log the payload, authorization header or provider exceptions with visitor data.
	}
	console.error("[alex] Could not confirm inbox delivery");
	return reply("unconfirmed", 503);
}
