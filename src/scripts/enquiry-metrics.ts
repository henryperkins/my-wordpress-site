import { isBrowserCount, maxBatch, pageGroup, placements, type BrowserAction, type BrowserCount, type Placement, type Route } from "../lib/enquiry-metrics";

const mode = document.documentElement.dataset.enquiryMetrics;
const markers = document.querySelectorAll<HTMLInputElement>('form input[name="lf_measure"]');
const excluded = navigator.doNotTrack === "1" || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl
	|| (navigator.webdriver && mode !== "verify") || new URLSearchParams(location.search).has("lf_qa");

if (excluded) {
	for (const marker of markers) marker.disabled = true;
} else if (mode) {
	startCounting();
}

function startCounting() {
	const page = pageGroup(location.pathname);
	const pending: BrowserCount[] = [];
	let timer = 0;
	function flush() {
		clearTimeout(timer);
		timer = 0;
		if (!pending.length) return;
		// No cookies, referrer, URL parameters, text, IDs, persisted queue or retry.
		// Use the default CORS mode with an absolute same-origin URL. In WebKit,
		// mode "same-origin" plus no-referrer sets Origin to null on this POST.
		void fetch(new URL("/api/enquiry-events", location.origin), {
			method: "POST", redirect: "error", credentials: "omit", referrerPolicy: "no-referrer",
			headers: { "Content-Type": "application/json" }, keepalive: true,
			body: JSON.stringify(pending.splice(0)),
		}).catch(() => {});
	}
	const deviceGroup = () => innerWidth <= 600 ? "mobile" : innerWidth <= 1080 ? "tablet" : "desktop";
	const count = (action: BrowserAction, placement: Placement, route: Route, device = deviceGroup()) => {
		const row = [action, page, placement, route, device];
		if (!isBrowserCount(row)) return;
		pending.push(row);
		if (pending.length >= maxBatch) flush();
		else if (!timer) timer = window.setTimeout(flush, 400);
	};
	window.addEventListener("pagehide", flush);

	// The widget may load long before a visitor actually asks to start a call.
	let source: Placement = "assistant";
	let opened = false;
	document.querySelector("elevenlabs-convai")?.addEventListener("lakefront:alex-stage", event => {
		count((event as CustomEvent<BrowserAction>).detail, source, "alex");
	});
	for (const marker of markers) {
		const form = marker.form;
		if (!form || (page !== "contact" && page !== "consultation")) continue;
		let started = false;
		const start = (event: Event) => {
			if (!event.isTrusted || started || (event.target as HTMLInputElement)?.name === "lf_check") return;
			started = true;
			count("form_started", "form", page === "contact" ? "write" : "meet");
		};
		form.addEventListener("input", start);
		form.addEventListener("submit", start, true);
		form.addEventListener("reset", () => { started = false; });
		form.addEventListener("formdata", e => {
			if (form.querySelector("[data-alex-review][data-filled]")) e.formData.set("lf_measure", "review");
		});
	}

	// Keep a selection in its impression's device group if the screen rotates.
	const seen = new WeakMap<Element, BrowserCount[4]>();
	const chosen = new WeakSet<Element>();
	const timers = new Map<Element, number>();
	const selector = 'a[href], button[data-alex-start]';
	function stop(el: Element) {
		clearTimeout(timers.get(el));
		timers.delete(el);
	}
	function markSeen(el: Element, route: Route, place: Placement) {
		if (seen.has(el)) return;
		seen.set(el, deviceGroup());
		stop(el);
		observer.unobserve(el);
		count("cta_seen", place, route);
	}
	const observer = new IntersectionObserver(entries => {
		for (const entry of entries) {
			const el = entry.target;
			stop(el);
			if (!entry.isIntersecting || entry.intersectionRatio < 0.5 || document.hidden || seen.has(el)) continue;
			timers.set(el, window.setTimeout(() => {
				timers.delete(el);
				const route = destination(el);
				if (route && !document.hidden && el.isConnected && el.getClientRects().length &&
					!el.closest("[hidden], [inert]") && getComputedStyle(el).visibility === "visible") {
					markSeen(el, route, placement(el));
				}
			}, 1000));
		}
	}, { threshold: 0.5 });
	const observe = (el: Element) => {
		if (!seen.has(el) && destination(el)) observer.observe(el);
	};
	const scan = () => document.querySelectorAll(selector).forEach(observe);
	scan();
	// Service covers are created on demand. Do not inspect text or form contents.
	const covers = document.querySelector("#services");
	if (covers) new MutationObserver(() => covers.querySelectorAll(".service-cover a").forEach(observe))
		.observe(covers, { childList: true, subtree: true });
	document.addEventListener("visibilitychange", () => {
		if (!document.hidden) return scan();
		observer.disconnect();
		timers.forEach(id => clearTimeout(id));
		timers.clear();
		flush();
	});

	document.addEventListener("click", event => {
		if (!event.isTrusted || !(event.target instanceof Element)) return;
		const el = event.target.closest(selector);
		if (!el) return;
		const route = destination(el);
		if (!route) return;
		const place = placement(el);
		if (route === "alex" && el.matches("[data-alex-trigger]")) source = place;
		if (chosen.has(el)) return;
		markSeen(el, route, place); // A quick click is also proof of visibility.
		chosen.add(el);
		count("cta_selected", place, route, seen.get(el));
		if (route === "alex" && !opened) {
			opened = true;
			source = place;
			count("alex_opened", place, route);
		}
	}, true);
}

function destination(el: Element): Route | undefined {
	if (el.matches("[data-alex-trigger], [data-alex-start]")) return "alex";
	if (!(el instanceof HTMLAnchorElement) || el.origin !== location.origin ||
		el.closest("[data-alex-action], [data-enquiry-again]")) return;
	if (el.hash && el.hash !== "#enquiry") return;
	const target = pageGroup(el.pathname);
	if (target === "contact") return "write";
	if (target === "consultation" && (el.hash === "#enquiry" || el.closest("[data-header]"))) return "meet";
}

function placement(el: Element): Placement {
	if (el.closest("[data-mobile-enquiry]")) return "mobile_bar";
	if (el.closest('[data-invite="unsure"]')) return "unsure";
	if (el.closest(".lfw-chooser")) return "chooser";
	if (el.closest("#growth")) return "growth";
	if (el.closest("#e-commerce")) return "ecommerce";
	if (el.closest("[data-mobile-nav]")) return "menu";
	if (el.closest("[data-header]")) return "header";
	if (el.closest(".lfw-hero")) return "hero";
	if (el.closest("#talk-with-alex")) return "assistant";
	if (el.closest(".lfw-help")) return "article";
	if (el.closest("[data-enquiry]")) return "form";
	if (el.closest(".lfw-closing, .lfw-band")) return "closing";
	// The move and app routes intentionally share the same form preset.
	// Use the fixed illustration anchors to keep the two invitations distinct.
	const path = el.closest<HTMLElement>(".lfw-path, .service-cover");
	if (path) {
		switch (path.dataset.cover ?? path.id) {
			case "cover-websites": return "new_site";
			case "cover-wordpress": return "site_move";
			case "cover-apps": return "apps";
			default: return "starting_points";
		}
	}
	if (el.closest("#apps")) return "apps";
	if (el.closest(".lfw-care") || (el.closest(".lfw-offer") && pageGroup(location.pathname) === "hosting")) return "hosting";
	const panel = el.closest(".lfw-panel, #hosting, #about, #consultation");
	if (panel) return placements.find(key => key === panel.id) ?? "service";
	if (el.closest(".lfw-offer, .lfw-route, .lf-card")) return "service";
	return "other";
}
