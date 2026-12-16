import { pageOrigin, pageService, projectHint, projectHref, serviceKey, type ProjectOrigin, type Service } from "../lib/enquiry-journey";

const questions: Record<Service, string> = {
	wordpress: "What would it take to build my website or online store?",
	hosting: "Can you take over a website someone else built?",
	performance: "What could be slowing down my site?",
	seo: "How can more local customers find my site?",
	content: "Which pages would be most useful to my customers?",
	analytics: "How can I tell which pages lead to enquiries?",
	social: "How can I connect my website to my social accounts?",
	consulting: "What should I ask before changing my website?",
	marketing: "How can my website bring in more customers?",
};

// Capture a finite service preset before navigating away from the active tab.
// The question is a suggestion for the visitor. No message is sent on their behalf.
export function alexContext(section: HTMLElement) {
	const written = section.querySelector<HTMLAnchorElement>("#lfw-alex-notice a");
	const suggestion = section.querySelector<HTMLElement>("[data-alex-question]");
	const takeover = section.querySelector<HTMLElement>("[data-alex-takeover]");
	const path = location.pathname.replace(/\/$/, "");
	const project = path === "/contact";
	const onForm = project || path === "/consultation";
	const invitations: Record<string, string> | undefined = section.dataset.invitations && JSON.parse(section.dataset.invitations);
	const suggestions: Record<string, string> | undefined = section.dataset.questions && JSON.parse(section.dataset.questions);
	const startLabel = section.querySelector<HTMLElement>("[data-alex-start] .lf-btn__label");
	const initial = startLabel?.textContent;
	let origin: ProjectOrigin = {};
	const source = (trigger?: HTMLElement): ProjectOrigin => {
		if (project) {
			const checked = document.querySelectorAll<HTMLElement>("[data-enquiry] [data-service-key]:checked");
			const service = !invitations || checked.length === 1 ? serviceKey(checked[0]?.dataset.serviceKey) : undefined;
			const hint = document.querySelector<HTMLElement>("[data-enquiry]")?.dataset.projectHint;
			return { service, context: projectHint(service, hint) };
		}
		// A blank mobile preset is deliberate when reading between service sections.
		if (trigger?.closest("[data-mobile-enquiry]")) {
			const service = serviceKey(trigger.dataset.service);
			return { service, context: projectHint(service, trigger.dataset.context) };
		}
		const panel = document.querySelector("[data-tabs] .is-active[role=tabpanel]");
		const article = document.querySelector<HTMLElement>("[data-article-service]");
		const anchor = location.hash.slice(1);
		const service = serviceKey(trigger?.dataset.service) ?? serviceKey(article?.dataset.articleService);
		if (service || !invitations) return { service: service ?? pageService(path, panel?.id, anchor) };
		// Retain the previous launcher's exact context when it moves focus
		// to the assistant and the page no longer has its service fragment.
		if (anchor === "talk-with-alex" && trigger) return origin;
		return pageOrigin(path, panel?.id, anchor);
	};
	const update = (trigger?: HTMLElement) => {
		if (section.matches("[data-alex-active], [data-text-active]")) return;
		origin = source(trigger);
		const { service, context } = origin;
		if (written && !onForm) {
			const href = projectHref(service, context);
			written.href = href;
			const alternatives = section.querySelectorAll<HTMLAnchorElement>("[data-alex-status] a, [data-alex-written]");
			for (const link of alternatives) link.href = href;
		}
		if (startLabel && invitations && initial) {
			const topic = service === "wordpress" || service === "hosting" ? service : undefined;
			startLabel.textContent = topic && !context ? invitations[topic] : initial;
		}
		if (suggestion) suggestion.textContent = (context && suggestions?.[context])
			?? (service ? questions[service] : "Do I need a new website or changes to this one?");
		if (takeover) takeover.hidden = service === "hosting" && !context;
	};
	update();
	window.addEventListener("lakefront:sectionchange", () => update());
	window.addEventListener("hashchange", () => {
		// Keep the context of the invitation that brought the visitor here.
		if (location.hash !== "#talk-with-alex") update();
	});
	document.querySelector("[data-enquiry] form")?.addEventListener("change", () => update());
	return { update, current: () => origin };
}
