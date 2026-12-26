import published from "review:published";
import { parseEnquiry } from "../../src/lib/enquiry-data.ts";

// Both Access and this Worker must accept the sign-in. No alternate hosts or preview aliases.
const b64 = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
const fromJWT = (segment) => b64(segment.replace(/-/g, "+").replace(/_/g, "/"));
const decoder = new TextDecoder();
const decode = (value) => JSON.parse(decoder.decode(fromJWT(value)));
let certificates;
async function signedIn(request, env, url) {
	if (
		url.protocol !== "https:" ||
		url.host !== env.REVIEW_HOST ||
		!env.ACCESS_AUD ||
		!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.ACCESS_ISSUER)
	)
		return false;
	const token = request.headers.get("Cf-Access-Jwt-Assertion");
	if (!token || token.length > 16000) return false;
	try {
		const parts = token.split(".");
		if (parts.length !== 3) return false;
		const { kid, alg } = decode(parts[0]);
		const { aud, iss, exp, nbf, email } = decode(parts[1]);
		const now = Date.now() / 1000;
		if (
			alg !== "RS256" ||
			!kid ||
			!email ||
			iss !== env.ACCESS_ISSUER ||
			!Number.isFinite(exp) ||
			exp <= now ||
			(nbf && nbf > now + 10) ||
			![aud].flat().includes(env.ACCESS_AUD)
		)
			return false;
		if (
			!certificates ||
			certificates.issuer !== iss ||
			certificates.until < now ||
			!certificates.keys.some((k) => k.kid === kid)
		) {
			// The only upstream request is to the configured Access tenant for public signing keys.
			const res = await fetch(env.ACCESS_ISSUER + "/cdn-cgi/access/certs", { redirect: "manual" });
			if (!res.ok) return false;
			const { keys } = await res.json();
			if (!Array.isArray(keys)) return false;
			certificates = { issuer: iss, until: now + 1800, keys };
		}
		const match = certificates.keys.find((k) => k.kid === kid && k.kty === "RSA");
		if (!match) return false;
		const key = await crypto.subtle.importKey("jwk", match, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, [
			"verify",
		]);
		return crypto.subtle.verify(
			"RSASSA-PKCS1-v1_5",
			key,
			fromJWT(parts[2]),
			new TextEncoder().encode(parts.slice(0, 2).join(".")),
		);
	} catch {
		return false;
	}
}
const common = {
	"Cache-Control": "private, no-store",
	"X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet, noimageindex",
	"X-Content-Type-Options": "nosniff",
	"X-Frame-Options": "DENY",
	"Referrer-Policy": "same-origin",
	"Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
	"Content-Security-Policy":
		"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
};
const respond = (data, type = "text/plain; charset=utf-8", status = 200, extra = {}) =>
	new Response(data, { status, headers: { ...common, "Content-Type": type, ...extra } });
const html = (data, status = 200) => respond(data, "text/html; charset=utf-8", status);
const json = (data, status = 200) => respond(JSON.stringify(data), "application/json; charset=utf-8", status);
const escape = (value) =>
	String(value).replace(
		/[&<>"']/g,
		(c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
	);
const fileAt = (path) => {
	if (!Object.hasOwn(published.files, path)) return;
	const item = published.files[path];
	return typeof item === "string" ? published.files[item] : item;
};
const body = (item) => {
	const bytes = b64(item[2]);
	return item[1] ? new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")) : bytes;
};
const pageAt = async (path) => new Response(body(fileAt(path))).text();

function formPage(source, url, draft, error) {
	if (url.searchParams.get("enquiry") === "sent" && !draft) {
		return source
			.replace(" hidden data-enquiry-done", " data-enquiry-done")
			.replace('<form class="lfw-form"', '<form hidden class="lfw-form"');
	}
	const key = (url.searchParams.get("service") || "").toLowerCase();
	const preset = Object.hasOwn(published.presets, key) ? published.presets[key] : "";
	// Reuse the built form. Only escaped values in known controls can be echoed, never markup.
	let result = source.replace(/<input [^>]*name="(name|email|phone|website|needs|platform)"[^>]*>/g, (input, field) => {
		if (field === "needs" || field === "platform") {
			const value = input.match(/ value="([^"]*)"/)?.[1];
			const selected = draft
				? field === "needs"
					? draft.needs.includes(value)
					: draft.platform === value
				: field === "needs" && value === preset;
			return selected ? input.slice(0, -1) + (draft ? " checked>" : ' checked data-enquiry-preset="true">') : input;
		}
		return draft ? input.replace(/ value(?:="")?(?=[ >])/, () => ' value="' + escape(draft[field]) + '"') : input;
	});
	if (!draft) return result;
	result = result.replace(
		/(<textarea [^>]*name="notes"[^>]*>)[\s\S]*?<\/textarea>/,
		(_, start) => start + escape(draft.notes) + "</textarea>",
	);
	if (draft.timeline) {
		result = result
			.replace(/<option value="([^"]*)"/g, (tag, v) => (v === draft.timeline ? tag + " selected" : tag))
			.replace('select class="lf-input is-placeholder"', 'select class="lf-input"');
	}
	return result
		.replace(" hidden data-enquiry-alert", " data-enquiry-alert")
		.replace(
			/<span data-enquiry-alert-text>[^<]*<\/span>/,
			() => "<span data-enquiry-alert-text>" + escape(error) + "</span>",
		);
}

async function simulateMail(request, url) {
	let form;
	try {
		form = await request.formData();
	} catch {
		return json({ ok: false }, 400);
	}
	const path = form.get("page");
	if (path !== "/contact" && path !== "/consultation") return json({ ok: false }, 400);
	const parsed = parseEnquiry(form, path);
	const enhanced = (request.headers.get("accept") || "").includes("application/json");
	const failed = form.get("review_failure") === "yes";
	if (!parsed.spam && (failed || parsed.draft)) {
		const message = parsed.draft
			? Object.values(parsed.errors).join(" ")
			: "Test failure. Your details are still here. Send again to see the confirmation.";
		const status = parsed.draft ? 422 : 503;
		if (enhanced) return json({ ok: false, message, errors: parsed.errors }, status);
		// No persisted drafts or user identifiers. Render this one retry back to its own browser.
		return html(formPage(await pageAt(path), url, parsed.draft || parsed.enquiry, message), status);
	}
	if (enhanced) return json({ ok: true, simulation: true });
	return respond(null, "text/plain", 303, { Location: path + "?enquiry=sent#enquiry" });
}

function searchFor(value) {
	const terms =
		String(value || "")
			.toLowerCase()
			.slice(0, 200)
			.match(/[\p{L}\p{N}]+/gu) || [];
	if (!terms.length) return [];
	return published.search
		.map((p) => {
			const words = [p.title, p.keywords || "", p.summary || ""].map((s) => s.toLowerCase());
			return {
				...p,
				score: terms.reduce(
					(score, term) =>
						score +
						(words[0].includes(term) ? 8 : 0) +
						(words[1].includes(term) ? 3 : 0) +
						(words[2].includes(term) ? 1 : 0),
					0,
				),
			};
		})
		.filter((p) => p.score)
		.sort((a, b) => b.score - a.score);
}
function resultsPage(source, q) {
	const results = searchFor(q);
	const count = results.length + (results.length === 1 ? " result" : " results");
	const message =
		'<p role="status" class="lfw-results__meta">' + count + '<span class="lfw-vh"> for “' + escape(q) + '”</span></p>';
	const articles = results
		.map(
			(p) =>
				'<article class="lfw-result"><h2 class="lfw-result__heading"><a class="lfw-result__title" href="' +
				p.path +
				'">' +
				escape(p.title) +
				'</a></h2><p class="lfw-p">' +
				escape(p.summary || "") +
				"</p></article>",
		)
		.join("");
	return source
		.replace(/name="q" value(?:="")? /, () => 'name="q" value="' + escape(q) + '" ')
		.replace(
			/<div class="lfw-browse">[\s\S]*?<\/section>/,
			() =>
				'<div class="lfw-results">' +
				message +
				articles +
				'<p class="lfw-p"><a href="/search">Browse pages</a></p></div></section>',
		);
}
async function handle(request, env) {
	const url = new URL(request.url);
	if (!(await signedIn(request, env, url))) return respond("Sign in to view this private review.", undefined, 403);
	const path = url.pathname.replace(/\/+$/, "") || "/";
	if (request.method === "POST") {
		if (request.headers.get("Origin") !== url.origin) return respond("Use the preview form.", undefined, 403);
		if (Number(request.headers.get("Content-Length")) > 32768) return respond("Request too large.", undefined, 413);
		if (path === "/api/enquiry") return simulateMail(request, url);
		if (path === "/api/ai-search/search") {
			const q = await request.json().catch(() => ({}));
			const chunks = searchFor(q.query || q.q || q.messages?.at(-1)?.content).map((p) => ({
				id: p.path,
				item: { key: p.path, metadata: { title: p.title, description: p.summary } },
			}));
			return json({ success: true, result: { chunks } });
		}
		return respond("No service is connected.", undefined, 404);
	}
	if (!["GET", "HEAD"].includes(request.method)) return respond("Method not allowed.", undefined, 405);
	if (path === "/robots.txt") return respond("User-agent: *\nDisallow: /\n");
	if (path === "/home") return respond(null, "text/plain", 302, { Location: "/" });
	const item = fileAt(path);
	if (!item)
		return html(
			'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page unavailable</title><main><h1>Page outside this preview</h1><a href="/">Return to Lakefront Digital</a></main></html>',
			404,
		);
	if (request.method === "HEAD") return respond(null, item[0]);
	if (path === "/contact" || path === "/consultation") return html(formPage(await pageAt(path), url));
	const q = (url.searchParams.get("q") || "").trim().slice(0, 200);
	if (path === "/search" && q) return html(resultsPage(await pageAt(path), q));
	return respond(body(item), item[0]);
}
export default {
	async fetch(request, env) {
		try {
			return await handle(request, env);
		} catch {
			return respond("The private review could not load this page. Please try again.", undefined, 500);
		}
	},
};
