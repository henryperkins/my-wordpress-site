import { alexNotes, isAlexIntent, type AlexFields } from "../lib/alex-fields";

const pages = {
	services: ["/services", "Explore services"],
	hosting: ["/hosting", "Explore hosting"],
	growth: ["/services#growth", "Explore growth services"],
	about: ["/#about", "About Lakefront Digital"],
	consultation: ["/consultation", "About the first consultation"],
} as const;
const ready = "lakefront:enquiry-ready";
const formSelector = "[data-enquiry] form:not([hidden])";

// Only signal readiness. No contact data travels in a message, URL, storage or server request.
if (document.querySelector(formSelector)) window.opener?.postMessage(ready, location.origin);

// Keep provenance in memory, scoped to one call. Even a visitor clearing a
// field is an edit. Do not overwrite it on a later voice correction.
type PrefillState = WeakMap<object, string | null>;
function prefill(form: HTMLFormElement, fields: AlexFields, inserted: PrefillState) {
	let preserved = false;
	const fill = (key: string, value?: string) => {
		const field = form.elements.namedItem(key) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
		if (!field || typeof value !== "string" || !value || field.value === value) return;
		const previous = inserted.get(field);
		if (previous === null || (previous === undefined ? !!field.value : previous !== field.value)
			|| ("maxLength" in field && field.maxLength >= 0 && value.length > field.maxLength)) {
			preserved = true;
			return;
		}
		field.value = value;
		const event = field.localName === "select" ? "change" : "input";
		field.dispatchEvent(new Event(event, { bubbles: true }));
		if (!inserted.has(field)) {
			field.addEventListener(event, (e: Event) => {
				if (e.isTrusted) inserted.set(field, null);
			}, { once: false });
		}
		inserted.set(field, value);
	};
	for (const key of ["name", "email", "phone", "website"] as const) fill(key, fields[key]);
	const timeline = form.elements.namedItem("timeline") as HTMLSelectElement | null;
	if (timeline && fields.timeline && [...timeline.options].some((o) => o.value === fields.timeline)) {
		fill("timeline", fields.timeline);
	}
	fill("notes", alexNotes(fields, timeline?.value === fields.timeline));
	let status = form.querySelector<HTMLElement>("[data-alex-review]");
	if (!status) {
		status = form.ownerDocument.createElement("p");
		status.dataset.alexReview = "";
		status.setAttribute("role", "status");
		form.insertBefore(status, form.firstChild);
	}
	status.textContent = preserved
		? "Some details were already filled in or couldn’t be updated. Check your contact details and notes before sending."
		: "Review your details before sending. Nothing has been submitted yet.";
	const name = form.querySelector<HTMLInputElement>("input[name=name]");
	name?.focus({ preventScroll: true });
	name?.scrollIntoView({ block: "center", behavior: "instant" });
}

// Opening another page in the call tab would disconnect Alex. Wait for a real click and
// only write to the matching same-origin form, preserving typed or restored values.
function review(link: HTMLAnchorElement, fields: AlexFields, local: HTMLFormElement | null, inserted: PrefillState, signal: AbortSignal) {
	link.addEventListener("click", (event) => {
		if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
		if (local) {
			event.preventDefault();
			history.replaceState(history.state, "", link.href);
			prefill(local, fields, inserted);
			return;
		}
		const tab = window.open(link.href, "_blank");
		if (!tab) return; // Let the ordinary link work if scripted popups are blocked.
		event.preventDefault();
		const listener = new AbortController();
		signal.addEventListener("abort", () => listener.abort(), { once: true });
		window.setTimeout(() => listener.abort(), 15000);
		window.addEventListener("message", (message) => {
			if (message.source !== tab || message.origin !== location.origin || message.data !== ready) return;
			listener.abort();
			if (tab.closed || tab.location.pathname !== link.pathname) return;
			tab.opener = null;
			const form = tab.document.querySelector<HTMLFormElement>(formSelector);
			if (form) prefill(form, fields, inserted);
		}, { signal: listener.signal });
	}, { once: true });
}

type Tool = (args: Record<string, unknown>) => string;
type WidgetCall = CustomEvent<{ config: { clientTools?: Record<string, Tool> } }>;

export function registerAlexTools(widget: HTMLElement, output: HTMLElement) {
	let expiry = 0;
	let pending = new AbortController();
	const reset = () => {
		pending.abort();
		pending = new AbortController();
		window.clearTimeout(expiry);
		output.replaceChildren();
	};
	const showLink = (href: string, label: string, local = false) => {
		const link = document.createElement("a");
		link.href = href;
		link.textContent = label;
		if (!local) {
			link.target = "_blank";
			link.rel = "noopener";
			link.textContent += " (new tab)";
		}
		output.replaceChildren(link);
		expiry = window.setTimeout(reset, 5 * 60_000);
		return link;
	};
	window.addEventListener("pagehide", reset);
	widget.addEventListener("elevenlabs-convai:call", (event) => {
		const config = (event as WidgetCall).detail?.config;
		if (!config) return;
		reset();
		const inserted: PrefillState = new WeakMap();
		config.clientTools = {
			...config.clientTools,
			show_service_page({ page }) {
				reset();
				if (typeof page !== "string" || !Object.hasOwn(pages, page)) return "unavailable";
				const [href, label] = pages[page as keyof typeof pages];
				showLink(href, label);
				return "link_shown";
			},
			show_enquiry_form(args) {
				reset();
				if (!isAlexIntent(args.intent)) return "unavailable";
				const consultation = args.intent === "consultation";
				const path = consultation ? "/consultation" : "/contact";
				const local = location.pathname.replace(/\/$/, "") === path ? document.querySelector<HTMLFormElement>(formSelector) : null;
				const label = consultation ? "Review consultation request"
					: args.intent === "follow_up" ? "Review follow-up request" : "Review project enquiry";
				const link = showLink(local ? "#enquiry" : path + "#enquiry", label, !!local);
				review(link, { ...args, intent: args.intent }, local, inserted, pending.signal);
				return "link_shown";
			},
		};
	});
}
