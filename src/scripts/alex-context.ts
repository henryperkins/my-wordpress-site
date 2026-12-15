import { pageService, projectHref, serviceKey, type Service } from "../lib/enquiry-journey";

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
	let service: Service | undefined;
	const source = (trigger?: HTMLElement) => {
		if (project) {
			const checked = document.querySelector<HTMLElement>("[data-enquiry] [data-service-key]:checked");
			return serviceKey(checked?.dataset.serviceKey);
		}
		// A blank mobile preset is deliberate when reading between service sections.
		if (trigger?.closest("[data-mobile-enquiry]")) return serviceKey(trigger.dataset.service);
		const panel = document.querySelector("[data-tabs] .is-active[role=tabpanel]");
		const article = document.querySelector<HTMLElement>("[data-article-service]");
		return serviceKey(trigger?.dataset.service) ?? serviceKey(article?.dataset.articleService)
			?? pageService(path, panel?.id, location.hash.slice(1));
	};
	const update = (trigger?: HTMLElement) => {
		if (section.matches("[data-alex-active], [data-text-active]")) return;
		service = source(trigger);
		if (written && !onForm) {
			written.href = projectHref(service);
			const denied = section.querySelector<HTMLAnchorElement>("[data-alex-status] a");
			if (denied) denied.href = written.href;
		}
		if (suggestion) suggestion.textContent = service ? questions[service] : "Do I need a new website or changes to this one?";
		if (takeover) takeover.hidden = service === "hosting";
	};
	update();
	window.addEventListener("lakefront:sectionchange", () => update());
	window.addEventListener("hashchange", () => {
		// Keep the context of the invitation that brought the visitor here.
		if (location.hash !== "#talk-with-alex") update();
	});
	document.querySelector("[data-enquiry] form")?.addEventListener("change", () => update());
	return { update, current: () => service };
}
