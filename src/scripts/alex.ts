import { alexTopic, journey, projectHref, projectQuery, topicOrigin, type ProjectOrigin } from "../lib/enquiry-journey";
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
const revisit = journey("problems");

// A visitor clearing a field is an edit, even before the first review. Keep
// provenance in memory and forget it when starting another request.
const edits = new WeakMap<object, { call: symbol; value: string; noteSource?: AlexFields } | null>();
for (const form of document.querySelectorAll<HTMLFormElement>("[data-enquiry] form")) {
	form.addEventListener("input", (event) => {
		const field = event.target;
		// The select emits input for a visitor selection. Alex dispatches
		// change only. Keep a value-free marker visible to the original tab.
		if (field instanceof HTMLElement && (event.isTrusted || (revisit && field.localName === "select"))) {
			edits.set(field, null);
			if (revisit) field.setAttribute("data-visitor-edit", "");
		}
	});
	form.addEventListener("reset", () => {
		for (const field of form.elements) {
			edits.delete(field);
			if (revisit) field.removeAttribute("data-visitor-edit");
		}
	});
}

// Only signal readiness. No contact data travels in a message, URL, storage or server request.
if (document.querySelector(formSelector)) window.opener?.postMessage(ready, location.origin);

// Only a click can apply a proposed correction. A restored or edited selection
// (including no selections) always wins, even in a different review tab.
function correctTopic(form: HTMLFormElement, origin: ProjectOrigin) {
	const root = form.closest<HTMLElement>("[data-project-copy]");
	const tab = form.ownerDocument.defaultView;
	if (!root || !tab) return;
	const choices = [...form.querySelectorAll<HTMLInputElement>('input[name="needs"]')];
	const selected = origin.service ? choices.find(input => input.dataset.serviceKey === origin.service) : undefined;
	if (!choices.length || (origin.service && !selected)) return "preserved";
	const changed = choices.some(input => input.checked !== (input === selected));
	if (choices.some(input => input.hasAttribute("data-visitor-edit") || input.checked !== input.defaultChecked)) {
		return changed || origin.context !== root.dataset.projectHint ? "preserved" : undefined;
	}
	const next = projectHref(origin.service, origin.context);
	tab.history.replaceState(tab.history.state, "", next);
	form.action = "/api/enquiry" + projectQuery(origin.service, origin.context);
	const again = root.querySelector<HTMLAnchorElement>("[data-enquiry-again]");
	if (again) again.href = next;
	if (origin.context) root.dataset.projectHint = origin.context;
	else delete root.dataset.projectHint;
	for (const input of choices) {
		input.checked = input.defaultChecked = input === selected;
		input.toggleAttribute("data-enquiry-preset", input === selected);
	}
	// The form owns the visible heading, lead and selection summary.
	(selected ?? choices[0]).dispatchEvent(new Event("change", { bubbles: true }));
	if (changed && selected) return "filled";
}

function prefill(form: HTMLFormElement, fields: AlexFields, call: symbol, topic?: ProjectOrigin) {
	const selection = topic && correctTopic(form, topic);
	let preserved = false;
	let filled = selection === "filled";
	const fill = (key: string, value?: string, clearPrevious = false, noteSource?: AlexFields) => {
		const field = form.elements.namedItem(key) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
		if (!field || typeof value !== "string") return;
		const previous = revisit && field.hasAttribute("data-visitor-edit") ? null : edits.get(field);
		if (!value && !(clearPrevious && previous?.call === call)) return;
		// The field may belong to the other tab. Reveal matches and conflicts too,
		// even if the visitor collapsed the section after a previous review.
		const details = field.closest("details");
		if (details) details.open = true;
		if (field.value === value) {
			if (previous?.call === call && previous.value === value) previous.noteSource = noteSource;
			return;
		}
		if (previous === null || (previous === undefined ? !!field.value : previous.call !== call || previous.value !== field.value)
			|| ("maxLength" in field && field.maxLength >= 0 && value.length > field.maxLength)) {
			preserved = true;
			return;
		}
		field.value = value;
		filled = true;
		const event = field.localName === "select" ? "change" : "input";
		field.dispatchEvent(new Event(event, { bubbles: true }));
		edits.set(field, { call, value, noteSource });
	};
	for (const key of ["name", "email", "phone", "website"] as const) fill(key, fields[key]);
	const timeline = form.elements.namedItem("timeline") as HTMLSelectElement | null;
	if (timeline && fields.timeline) {
		// A correction can move a date from the select into notes or back again.
		const matches = [...timeline.options].some((o) => o.value === fields.timeline);
		fill("timeline", matches ? fields.timeline : "", true);
	}
	// Corrections may contain only the intent and a date. Rebuild from the
	// answers behind these notes, never by stripping lines from free text.
	const notes = form.querySelector<HTMLTextAreaElement>("[name=notes]");
	if (notes) {
		const previous = edits.get(notes);
		const prior = previous?.call === call && previous.noteSource?.intent === fields.intent
			? previous.noteSource : undefined;
		// A declined timeline must not reappear as a line in the notes.
		const date = revisit && timeline?.hasAttribute("data-visitor-edit") && !timeline.value
			? undefined : fields.timeline ?? prior?.timeline;
		const source: AlexFields = {
			intent: fields.intent,
			preference: fields.preference ?? prior?.preference,
			phone: fields.intent !== "consultation" ? fields.phone ?? prior?.phone : undefined,
			website: fields.intent === "consultation" ? fields.website ?? prior?.website : undefined,
			timeline: timeline?.value === date ? undefined : date,
			notes: fields.notes ?? prior?.notes,
		};
		fill("notes", alexNotes(source, false), Boolean(prior && fields.timeline), source);
	}
	let status = form.querySelector<HTMLElement>("[data-alex-review]");
	if (!status) {
		status = form.ownerDocument.createElement("p");
		status.dataset.alexReview = "";
		status.setAttribute("role", "status");
		form.insertBefore(status, form.firstChild);
	}
	if (filled) status.dataset.filled = "";
	if (selection === "preserved") {
		status.textContent = "We kept your service choices. Check your selected services, contact details and notes before sending.";
	} else {
		status.textContent = preserved
			? "Some details were already filled in or couldn’t be updated. Check your contact details and notes before sending."
			: "Review your details before sending. Nothing has been submitted yet.";
	}
	const name = form.querySelector<HTMLInputElement>("input[name=name]");
	const focusName = () => {
		name?.focus({ preventScroll: true });
		// Use the same header clearance as a direct link. On short screens
		// scroll only as much further as needed to reveal the focused field.
		form.closest("[data-enquiry]")?.scrollIntoView({ block: "start", behavior: "instant" });
		name?.scrollIntoView({ block: "nearest", behavior: "instant" });
	};
	focusName();
	// In a new tab a slow sibling script can leave #enquiry navigation pending.
	// Restore focus if the browser cleared it, without interrupting a visitor edit.
	const doc = form.ownerDocument;
	if (doc.readyState !== "complete") {
		doc.addEventListener("DOMContentLoaded", () => {
			doc.defaultView?.requestAnimationFrame(() => {
				if (doc.activeElement === doc.body && !form.hidden) focusName();
			});
		}, { once: true });
	}
	return filled;
}

// Reuse just the existing, unsubmitted form from this call. A closed, reset,
// cross-origin or navigated tab must always fall back to a fresh review.
type ReviewTabs = Map<string, { form: WeakRef<HTMLFormElement>; search: string }>;
function openReview(tabs: ReviewTabs | undefined, link: HTMLAnchorElement) {
	const previous = tabs?.get(link.pathname);
	const form = previous?.form.deref();
	const tab = form?.ownerDocument.defaultView;
	if (!form || !tab || tab.closed || !form.isConnected || form.hidden || !form.querySelector("[data-alex-review]")) return;
	try {
		if (tab.document !== form.ownerDocument || tab.location.origin !== location.origin
			|| tab.location.pathname !== link.pathname || tab.location.search !== previous?.search) return;
		return { tab, form };
	} catch { return; }
}

type ReviewStep = "review_shown" | "review_opened" | "draft_filled";

// Opening another page in the call tab would disconnect Alex. Wait for a real click and
// only write to the matching same-origin form, preserving typed or restored values.
function review(link: HTMLAnchorElement, fields: AlexFields, local: HTMLFormElement | null, call: symbol, signal: AbortSignal,
	stage: (step: ReviewStep) => void, tabs?: ReviewTabs, topic?: ProjectOrigin,
) {
	const fillReview = (form: HTMLFormElement) => {
		if (prefill(form, fields, call, topic)) stage("draft_filled");
		if (!local) tabs?.set(link.pathname, { form: new WeakRef(form), search: form.ownerDocument.location.search });
	};
	link.addEventListener("click", (event) => {
		stage("review_opened");
		if (signal.aborted || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
		if (local) {
			event.preventDefault();
			history.replaceState(history.state, "", link.href);
			if (!local.hidden) fillReview(local);
			return;
		}
		const existing = openReview(tabs, link);
		if (existing) {
			event.preventDefault();
			existing.tab.focus();
			fillReview(existing.form);
			return;
		}
		const tab = window.open(link.href, "_blank");
		if (!tab) return; // Let the ordinary link work if scripted popups are blocked.
		event.preventDefault();
		const listener = new AbortController();
		let timeout = 0;
		const stop = () => {
			window.clearTimeout(timeout);
			signal.removeEventListener("abort", stop);
			listener.abort();
		};
		timeout = window.setTimeout(stop, 15000);
		signal.addEventListener("abort", stop, { once: true });
		window.addEventListener("message", (message) => {
			if (message.source !== tab || message.origin !== location.origin || message.data !== ready) return;
			stop();
			if (tab.closed || tab.location.pathname !== link.pathname || tab.location.search !== link.search) return;
			tab.opener = null;
			const form = tab.document.querySelector<HTMLFormElement>(formSelector);
			if (!form) return;
			fillReview(form);
		}, { signal: listener.signal });
	});
}

type Tool = (args: Record<string, unknown>) => string;
type WidgetCall = CustomEvent<{ config: {
	clientTools?: Record<string, Tool>;
	dynamicVariables?: Record<string, unknown>;
	onConnect?: (detail: unknown) => void;
} }>;

// Voice and optional text use the same allowlisted, click-to-review handoff.
// Each new conversation invalidates the previous tool callbacks and their drafts.
function handoffs(output: HTMLElement, currentOrigin?: () => ProjectOrigin) {
	let session: symbol | undefined;
	const tabs: ReviewTabs | undefined = revisit && typeof WeakRef !== "undefined" ? new Map() : undefined;
	let draftExpiry = 0;
	let pageExpiry = 0;
	let pageLink: HTMLAnchorElement | undefined;
	let draftLink: HTMLAnchorElement | undefined;
	let clear: HTMLButtonElement | undefined;
	let correction: ProjectOrigin | undefined;
	let pending = new AbortController();
	const removeDraft = () => {
		pending.abort();
		pending = new AbortController();
		window.clearTimeout(draftExpiry);
		draftLink?.remove();
		clear?.remove();
		draftLink = clear = undefined;
	};
	const discard = () => {
		removeDraft();
		correction = undefined;
		tabs?.clear();
	};
	const removePage = () => {
		window.clearTimeout(pageExpiry);
		pageLink?.remove();
		pageLink = undefined;
	};
	const reset = () => { discard(); removePage(); };
	const showLink = (href: string, label: string, local = false) => {
		const link = document.createElement("a");
		link.href = href;
		link.textContent = label;
		if (!local) {
			link.target = "_blank";
			link.rel = "noopener";
			link.textContent += " (new tab)";
		}
		output.appendChild(link);
		return link;
	};
	const close = () => { session = undefined; reset(); };
	window.addEventListener("pagehide", close);
	const begin = (stage: (step: ReviewStep) => void): Record<string, Tool> => {
		reset();
		const call = session = Symbol();
		const origin = currentOrigin?.();
		return {
			show_service_page({ page }) {
				if (session !== call) return "unavailable";
				removePage();
				if (typeof page !== "string" || !Object.hasOwn(pages, page)) {
					if (!revisit) discard();
					return "unavailable";
				}
				const [href, label] = pages[page as keyof typeof pages];
				pageLink = showLink(href, label);
				pageExpiry = window.setTimeout(removePage, 5 * 60_000);
				return "link_shown";
			},
			show_enquiry_form(args) {
				if (session !== call) return "unavailable";
				if (!isAlexIntent(args.intent)) {
					discard();
					if (!revisit) removePage();
					return "unavailable";
				}
				const project = args.intent === "project";
				if (project && args.topic !== undefined) {
					const requested = topicOrigin(args.topic);
					if (!requested) {
						discard();
						return "unavailable";
					}
					correction = requested;
				}
				removeDraft();
				const consultation = args.intent === "consultation";
				const path = consultation ? "/consultation" : "/contact";
				const local = location.pathname.replace(/\/$/, "") === path ? document.querySelector<HTMLFormElement>(formSelector) : null;
				const label = consultation ? "Review consultation request"
					: args.intent === "follow_up" ? "Review follow-up request" : "Review project enquiry";
				const preset = correction ?? origin;
				const href = project ? projectHref(preset?.service, preset?.context) : path + "#enquiry";
				const link = draftLink = showLink(local ? "#enquiry" : href, label, !!local);
				if (!local && openReview(tabs, link)) link.textContent = label + " (review tab)";
				review(link, { ...args, intent: args.intent }, local, call, pending.signal, stage, tabs, project ? correction : undefined);
				clear = document.createElement("button");
				clear.type = "button";
				clear.textContent = "Clear draft";
				clear.setAttribute("aria-description", "Removes the review link. Details in an open form stay there.");
				clear.addEventListener("click", () => {
					discard();
					(pageLink ?? output.closest<HTMLElement>("#talk-with-alex"))?.focus({ preventScroll: true });
				}, { signal: pending.signal });
				output.appendChild(clear);
				draftExpiry = window.setTimeout(discard, 5 * 60_000);
				stage("review_shown");
				return "link_shown";
			},
		};
	};
	return { begin, close };
}

export function registerAlexTools(widget: HTMLElement, output: HTMLElement, currentOrigin?: () => ProjectOrigin, sharedOrigin?: () => ProjectOrigin | undefined) {
	const voice = handoffs(output, currentOrigin);
	widget.addEventListener("elevenlabs-convai:call", event => {
		const config = (event as WidgetCall).detail?.config;
		if (!config) return;
		// The vendor clones its config at Start voice call. A page context
		// stays local until the visitor explicitly opts into sharing a topic.
		config.dynamicVariables = { visitor_topic: alexTopic(sharedOrigin?.()) };
		// Only a finite stage name leaves this closure. Do not pass the vendor
		// event, connection details, action link or proposed answers to analytics.
		const stages = new Set<string>();
		const stage = (step: ReviewStep | "call_started" | "call_connected") => {
			if (!document.documentElement.dataset.enquiryMetrics || stages.has(step)) return;
			stages.add(step);
			widget.dispatchEvent(new CustomEvent("lakefront:alex-stage", { detail: step }));
		};
		if (document.documentElement.dataset.enquiryMetrics) {
			stage("call_started");
			const original = config.onConnect;
			config.onConnect = function (detail) {
				stage("call_connected");
				original?.call(this, detail);
			};
		}
		config.clientTools = { ...config.clientTools, ...voice.begin(stage) };
	});
	return voice.close;
}

export function textHandoffs(output: HTMLElement, currentOrigin?: () => ProjectOrigin) {
	const chat = handoffs(output, currentOrigin);
	// Keep a separate source and never report a text interaction as a voice call.
	return { begin: () => chat.begin(() => {}), close: chat.close };
}
