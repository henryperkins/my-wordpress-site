import { alexTopic, pageOrigin, pageService, projectHint, projectHref, serviceKey, type ProjectOrigin, type Service } from "../lib/enquiry-journey";

const questions: Record<Service, string> = {
	wordpress: "What would it take to build my website?",
	hosting: "Can you take over my existing website?",
	performance: "Why is my website slow?",
	seo: "How can more local customers find me?",
	content: "Which pages would be most useful to my customers?",
	analytics: "How do I know if my website is working?",
	social: "How can I connect my website to my social accounts?",
	consulting: "What should I ask before changing my website?",
	marketing: "How can my website bring in more customers?",
};

// Capture a finite service preset before navigating away from the active tab.
// The question is a suggestion for the visitor. No message is sent on their behalf.
export function alexContext(section: HTMLElement) {
	const written = section.querySelector<HTMLAnchorElement>("#lfw-alex-notice a");
	const suggestion = section.querySelector<HTMLElement>("[data-alex-question]");
	const example = section.querySelector<HTMLElement>("[data-alex-example]");
	const share = section.querySelector<HTMLInputElement>("[data-alex-share]");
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
		if (anchor === "talk-with-alex") return origin;
		// An initial tab is visible before the visitor chooses anything. A
		// service invitation above, a deep link or a tab choice is specific.
		if (path === "/services" && anchor !== "growth") {
			const selected = document.getElementById(anchor);
			return { service: selected?.matches("[data-tabs] [role=tabpanel]") ? serviceKey(anchor) : undefined };
		}
		return pageOrigin(path, panel?.id, anchor);
	};
	const update = (trigger?: HTMLElement) => {
		if (section.matches("[data-alex-active], [data-text-active]")) return;
		const next = source(trigger);
		if (share && alexTopic(next) !== alexTopic(origin)) share.checked = false;
		origin = next;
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
		if (example && suggestion) {
			const question = (context && suggestions?.[context]) ?? (service && questions[service]);
			suggestion.textContent = question ?? "";
			example.hidden = !question;
		}
	};
	const setActive = (active: boolean) => {
		if (!share) return;
		share.disabled = active;
		if (!active) {
			share.checked = false;
			update();
		}
	};
	update();
	window.addEventListener("pageshow", () => { if (share) share.checked = false; });
	window.addEventListener("lakefront:sectionchange", () => update());
	window.addEventListener("hashchange", () => {
		// Keep the context of the invitation that brought the visitor here.
		if (location.hash !== "#talk-with-alex") update();
	});
	document.querySelector("[data-enquiry] form")?.addEventListener("change", () => update());
	return { update, current: () => origin, setActive, shared: () => share?.checked && !example?.hidden ? origin : undefined };
}
