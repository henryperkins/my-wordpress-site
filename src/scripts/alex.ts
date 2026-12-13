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

function prefill(form: HTMLFormElement, fields: AlexFields) {
	const fill = (key: string, value?: string) => {
		const field = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${key}"]`);
		if (field && !field.value && typeof value === "string" && value.length <= field.maxLength) {
			field.value = value;
			field.dispatchEvent(new Event("input", { bubbles: true }));
		}
	};
	for (const key of ["name", "email", "phone", "website"] as const) fill(key, fields[key]);
	const timeline = form.elements.namedItem("timeline") as HTMLSelectElement | null;
	if (timeline && !timeline.value && fields.timeline && [...timeline.options].some((o) => o.value === fields.timeline)) {
		timeline.value = fields.timeline;
		timeline.dispatchEvent(new Event("change", { bubbles: true }));
	}
	fill("notes", alexNotes(fields, timeline?.value === fields.timeline));
	const name = form.querySelector<HTMLInputElement>("input[name=name]");
	name?.focus({ preventScroll: true });
	name?.scrollIntoView({ block: "center", behavior: "instant" });
}

// Opening another page in the call tab would disconnect Alex. Wait for a real click and
// only write to the matching same-origin form, preserving typed or restored values.
function review(link: HTMLAnchorElement, fields: AlexFields, local: HTMLFormElement | null) {
	link.addEventListener("click", (event) => {
		if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
		if (local) {
			event.preventDefault();
			history.replaceState(history.state, "", link.href);
			prefill(local, fields);
			return;
		}
		const tab = window.open(link.href, "_blank");
		if (!tab) return; // Let the ordinary link work if scripted popups are blocked.
		event.preventDefault();
		const listener = new AbortController();
		window.setTimeout(() => listener.abort(), 15000);
		window.addEventListener("message", (message) => {
			if (message.source !== tab || message.origin !== location.origin || message.data !== ready) return;
			listener.abort();
			if (tab.closed || tab.location.pathname !== link.pathname) return;
			tab.opener = null;
			const form = tab.document.querySelector<HTMLFormElement>(formSelector);
			if (form) prefill(form, fields);
		}, { signal: listener.signal });
	}, { once: true });
}

type Tool = (args: Record<string, unknown>) => string;
type WidgetCall = CustomEvent<{ config: { clientTools?: Record<string, Tool> } }>;

export function registerAlexTools(widget: HTMLElement, output: HTMLElement) {
	let expiry = 0;
	const reset = () => {
		window.clearTimeout(expiry);
		output.replaceChildren();
	};
	const showLink = (href: string, label: string, local = false) => {
		reset();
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
		config.clientTools = {
			...config.clientTools,
			show_service_page({ page }) {
				if (typeof page !== "string" || !Object.hasOwn(pages, page)) return "unavailable";
				const [href, label] = pages[page as keyof typeof pages];
				showLink(href, label);
				return "link_shown";
			},
			show_enquiry_form(args) {
				if (!isAlexIntent(args.intent)) return "unavailable";
				const consultation = args.intent === "consultation";
				const path = consultation ? "/consultation" : "/contact";
				const local = location.pathname.replace(/\/$/, "") === path ? document.querySelector<HTMLFormElement>(formSelector) : null;
				const label = consultation ? "Review consultation request"
					: args.intent === "follow_up" ? "Review follow-up request" : "Review project enquiry";
				const link = showLink(local ? "#enquiry" : path + "#enquiry", label, !!local);
				review(link, { ...args, intent: args.intent }, local);
				return "link_shown";
			},
		};
	});
}
