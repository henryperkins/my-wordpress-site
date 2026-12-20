import { pageOrigin, pageService, projectHref, serviceKey } from "../lib/enquiry-journey";

// A convenience for long reading stretches only. A scroll must never load the widget.
export function mobileEnquiry(bar: HTMLElement) {
	const intro = document.querySelector<HTMLElement>("#main :is(.lfw-intro, .lfw-hero, .lfw-article__head)");
	const write = bar.querySelector<HTMLAnchorElement>("[data-mobile-write]");
	const talk = bar.querySelector<HTMLAnchorElement>("[data-alex-trigger]");
	if (!intro || !write || !talk || document.querySelector("[data-enquiry]")) return;
	const header = document.querySelector("[data-header]");
	const menu = header?.querySelector("[data-menu-toggle]");
	const assistant = document.getElementById("talk-with-alex");
	const search = document.getElementById("lfw-ai-search");
	const media = matchMedia("screen and (max-width: 760px) and (min-height: 481px)");
	const viewport = window.visualViewport;
	const article = document.querySelector<HTMLElement>("[data-article-service]");
	const contextual = bar.hasAttribute("data-contextual");
	const identifySections = () => document.querySelectorAll(contextual
		? "#main :is(#growth, #hosting, #apps, #cover-apps, [data-cover], [data-tabs])"
		: "#main :is(#growth, #hosting, [data-tabs])");
	const identifyActions = () => document.querySelectorAll([
		"#main :is(.lfw-hero__ctas, .lfw-offer .lf-btn, .cover-copy .lf-btn, .lfw-invite, .lfw-help, .lfw-closing, form)",
		'#main :is(a[href^="/contact"], a[href^="/consultation#enquiry"], [data-alex-trigger])',
		"#talk-with-alex", "footer",
	].join(", "));
	let sections = identifySections();
	let actions = identifyActions();
	// Covers are created on first open. Their contact and consultation links
	// are absent from the initial NodeList. Refresh only when the section changes.
	if (contextual) window.addEventListener("lakefront:sectionchange", () => {
		sections = identifySections();
		actions = identifyActions();
	});
	let searchOpen = false;
	let frame = 0;

	const update = () => {
		frame = 0;
		const focus = document.activeElement;
		const keyboard = focus?.matches("input, textarea, select, [contenteditable]:not([contenteditable=false])");
		const zoomed = viewport && (viewport.scale > 1.01 || viewport.height < document.documentElement.clientHeight - 100);
		const blocked = !media.matches || searchOpen || keyboard || zoomed || document.hidden
			|| document.querySelector("dialog[open]") || menu?.getAttribute("aria-expanded") === "true"
			|| assistant?.matches("[data-alex-active], [data-text-active]") || bar.closest("[inert]");
		if (blocked) { bar.hidden = true; return; }
		const top = Math.max(0, header?.getBoundingClientRect().bottom ?? 0);
		const bottom = viewport?.height ?? innerHeight;
		const visible = (element: Element) => {
			const rect = element.getBoundingClientRect();
			return rect.height > 0 && rect.bottom > top && rect.top < bottom;
		};
		const visibleHeight = (element: Element) => {
			const rect = element.getBoundingClientRect();
			return Math.max(0, Math.min(rect.bottom, bottom) - Math.max(rect.top, top));
		};
		// A service panel below a visible overview section is the more specific context.
		const section = Array.from(sections).filter(visible).reduce<Element | undefined>(
			(best, item) => !best || visibleHeight(item) > visibleHeight(best) ? item : best,
			undefined,
		);
		const panel = section?.querySelector("[role=tabpanel].is-active");
		const selected = location.pathname.replace(/\/$/, "") !== "/services" || location.hash === "#" + panel?.id;
		const sectionKey = section?.getAttribute("data-cover") ?? section?.id;
		const origin = contextual ? pageOrigin(location.pathname, selected ? panel?.id : undefined, sectionKey)
			: { service: pageService(location.pathname, panel?.id, section?.id) };
		const service = serviceKey(article?.dataset.articleService) ?? origin.service;
		const href = projectHref(service, origin.context);
		if (talk.dataset.context !== origin.context) {
			if (origin.context) talk.dataset.context = origin.context;
			else delete talk.dataset.context;
		}
		if (write.getAttribute("href") !== href) write.setAttribute("href", href);
		if (talk.dataset.service !== service) {
			if (service) talk.dataset.service = service;
			else delete talk.dataset.service;
		}

		// Never pull a focused link away while tabbing. Suppress the bar when
		// keyboard navigation elsewhere could otherwise hide the current focus.
		if (focus && bar.contains(focus)) return;
		// Fragment navigation can focus an entire tabpanel taller than the screen.
		// Its descendants still receive individual protection on Tab.
		const focusingPage = focus?.matches(":focus-visible:not([role=tabpanel], main, section, body)") && visible(focus);
		bar.hidden = !!focusingPage || intro.getBoundingClientRect().bottom > top || Array.from(actions).some(visible);
		if (!bar.hidden && bar.offsetHeight > bottom / 4) bar.hidden = true;
	};
	const queue = () => { if (!frame) frame = requestAnimationFrame(update); };
	for (const name of ["scroll", "resize", "pageshow", "hashchange", "lakefront:sectionchange"]) {
		window.addEventListener(name, queue, { passive: true });
	}
	for (const name of ["focusin", "focusout", "visibilitychange"]) document.addEventListener(name, queue);
	viewport?.addEventListener("resize", queue);
	media.addEventListener("change", queue);
	search?.addEventListener("open", () => { searchOpen = true; queue(); });
	search?.addEventListener("close", () => { searchOpen = false; queue(); });
	const watch = new MutationObserver(queue);
	if (menu) watch.observe(menu, { attributes: true, attributeFilter: ["aria-expanded"] });
	if (assistant) watch.observe(assistant, { attributes: true, attributeFilter: ["data-alex-active", "data-text-active"] });
	const size = new ResizeObserver(queue);
	size.observe(intro);
	size.observe(document.body);
	update();
}
