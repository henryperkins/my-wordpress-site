import { journey, projectOrigin } from "../../lib/enquiry-journey";
import { outcomeCounter } from "../../lib/metric-runtime";
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { deliverEnquiry } from "../../lib/enquiry-inbox";
import { openEnquiryInbox } from "../../lib/open-enquiry-inbox";
import { deleteEnquiryDraft, saveEnquiryDraft, ENQUIRY_DRAFT_COOKIE, ENQUIRY_DRAFT_TTL, ENQUIRY_TOKEN } from "../../lib/enquiry-draft";
import { parseEnquiry, ENQUIRY_FAILURE as FAILED, type Enquiry } from "../../lib/enquiry-data";

export const prerender = false;

// Saves Lakefront enquiries in the Forms inbox, then emails them via Cloudflare Email Sending.
// JavaScript clients ask for JSON; plain form posts are redirected back to the page with ?enquiry=<status>.
const ANCHOR = /^[a-z][a-z0-9_-]*$/;

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
	});

/** Only same-site paths are accepted as the return address. */
const localPath = (value: FormDataEntryValue | null): string => {
	const path = typeof value === "string" ? value.trim() : "";
	return /^\/(?![/\\])[^\s?#]*$/.test(path) ? path : "/";
};

export const POST: APIRoute = async ({ request, url, locals, cookies }) => {
	const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");

	let form: FormData;
	try {
		form = await request.formData();
	} catch {
		return wantsJson ? json({ ok: false, message: FAILED }, 400) : new Response("We couldn't read that form. Go back and try again.", { status: 400 });
	}

	const page = localPath(form.get("page"));
	const anchorValue = form.get("anchor");
	const anchor = typeof anchorValue === "string" && ANCHOR.test(anchorValue) ? anchorValue : "enquiry";
	const tokenValue = form.get("enquiry_token");
	const token = typeof tokenValue === "string" && ENQUIRY_TOKEN.test(tokenValue) ? tokenValue : crypto.randomUUID();
	const storage = (env as unknown as { SESSION?: KVNamespace }).SESSION;
	const previousDraft = cookies.get(ENQUIRY_DRAFT_COOKIE)?.value;
	const discardDraft = async () => {
		cookies.delete(ENQUIRY_DRAFT_COOKIE, { path: "/" });
		try { if (storage) await deleteEnquiryDraft(storage, previousDraft); }
		catch { console.error("[enquiry] draft cleanup unavailable"); }
	};
	const back = async (status: "sent" | "invalid" | "failed", values?: Enquiry, errors: Record<string, string> = {}) => {
		if (status !== "sent" && values) {
			try {
				if (!storage) throw new Error("Draft storage unavailable");
				const id = await saveEnquiryDraft(storage, { status, page, anchor, values, errors, token });
				cookies.set(ENQUIRY_DRAFT_COOKIE, id, { path: "/", httpOnly: true, sameSite: "lax", secure: url.protocol === "https:", maxAge: ENQUIRY_DRAFT_TTL });
				try { await deleteEnquiryDraft(storage, previousDraft); }
				catch { console.error("[enquiry] draft cleanup unavailable"); }
			} catch {
				// Delivery feedback must still work when draft storage is unavailable.
				await discardDraft();
				console.error("[enquiry] draft recovery unavailable");
			}
		}
		const destination = new URL(`${page}?enquiry=${status}#${anchor}`, url);
		// Keep only a recognized origin on ordinary redirects. The saved needs
		// (including an empty array) remain authoritative on a failed attempt.
		if (journey("problems") && /^\/contact\/?$/.test(page)) {
			const { service, context } = projectOrigin(url.searchParams);
			if (service) destination.searchParams.set("service", service);
			if (context) destination.searchParams.set("context", context);
		}
		// A no-JavaScript retry reuses this opaque key. It grants no read access to the saved enquiry.
		if (status === "failed") destination.searchParams.set("enquiry_token", token);
		return new Response(null, { status: 303, headers: { Location: destination.toString(), "Cache-Control": "private, no-store" } });
	};
	const success = async () => {
		await discardDraft();
		return wantsJson ? json({ ok: true }) : back("sent");
	};

	const parsed = parseEnquiry(form, page);
	if (!parsed.enquiry) return wantsJson ? json({ ok: false, errors: parsed.errors }, 422) : back("invalid", parsed.draft, parsed.errors);

	try {
		// This constant marker labels the route only. parseEnquiry never stores it in Forms or email.
		const source = form.get("lf_measure");
		const count = source === "form" || source === "review" ? outcomeCounter(request, !!locals.user) : undefined;
		// Browsers send Origin with every form post, even with JavaScript off. The December 2026 bots sent
		// none, so archive those like a honeypot hit. "null" is a browser's privacy setting, not a bot.
		const suspectedSpam = parsed.spam || !request.headers.has("origin");
		await deliverEnquiry(parsed.enquiry, token, await openEnquiryInbox(locals, url.origin), suspectedSpam, count, source === "review");
	} catch {
		console.error("[enquiry] send failed");
		return wantsJson ? json({ ok: false, message: FAILED }, 502) : back("failed", parsed.enquiry);
	}
	return success();
};

export const ALL: APIRoute = () => new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
