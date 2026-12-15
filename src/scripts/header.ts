import { followNavigation } from "./nav-ink";

// Responsive CMS navigation, section links and focus return when search closes.
const header = document.querySelector<HTMLElement>("[data-header]");
const inner = header?.querySelector<HTMLElement>(".lfw-header__in");
const toggle = header?.querySelector<HTMLButtonElement>("[data-menu-toggle]");
const panel = header?.querySelector<HTMLElement>("[data-mobile-nav]");
const groups = [...(header?.querySelectorAll<HTMLElement>("[data-navgroup]") ?? [])];

if (header && inner) {
	const primary = header.querySelector<HTMLElement>(".lfw-nav");
	const positionInk = primary ? followNavigation(primary) : undefined;
	// The server marks the current page. A matching section takes its place in each
	// layout until the visitor navigates to another part of the page.
	const path = (url: Location | HTMLAnchorElement) => url.pathname.replace(/\/+$/, "") || "/";
	for (const nav of header.querySelectorAll("nav")) {
		const links = [...nav.querySelectorAll<HTMLAnchorElement>("a[href]")].filter((link) => !link.closest(".lfw-mobile__actions"));
		const sections = links.filter((link) => link.hash && link.origin === location.origin && path(link) === path(location));
		if (!sections.length) continue;
		const pages = links.filter((link) => link.getAttribute("aria-current") === "page");
		const buttons = [...nav.querySelectorAll(".lfw-nav__btn")];
		const pageButtons = buttons.filter((button) => button.classList.contains("is-current"));
		const syncCurrent = () => {
			const section = sections.find((link) => link.hash === location.hash);
			for (const link of sections) {
				if (link === section) link.setAttribute("aria-current", "location");
				else link.removeAttribute("aria-current");
			}
			for (const link of pages) {
				if (section) link.removeAttribute("aria-current");
				else link.setAttribute("aria-current", "page");
			}
			for (const button of buttons) {
				const current = section ? button.closest("[data-navgroup]")?.contains(section) : pageButtons.includes(button);
				button.classList.toggle("is-current", !!current);
			}
			positionInk?.();
		};
		syncCurrent();
		window.addEventListener("hashchange", syncCurrent);
		window.addEventListener("pageshow", syncCurrent);
		window.addEventListener("lakefront:sectionchange", syncCurrent);
	}

	const isOpen = () => toggle?.getAttribute("aria-expanded") === "true";
	const syncDivider = () => header.classList.toggle("is-scrolled", window.scrollY > 8 || isOpen());
	syncDivider();
	window.addEventListener("scroll", syncDivider, { passive: true });
	const setOpen = (open: boolean) => {
		if (!toggle || !panel) return;
		toggle.setAttribute("aria-expanded", String(open));
		toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
		syncDivider();
		// A closing panel can still be painted briefly during a discrete display transition.
		panel.inert = !open;
		panel.hidden = !open;
		if (open) panel.scrollTop = 0;
	};
	const menuShown = () => !!toggle && getComputedStyle(toggle).display !== "none";

	// A display:none panel doesn't request its border until the first tap.
	// Let CSS choose the density and wait until the page's own images load.
	const prepareMenu = () => {
		if (!panel || !menuShown() || isOpen()) return;
		const edge = getComputedStyle(panel).borderImageSource.match(/^url\("([^"]+)"\)$/)?.[1];
		if (edge) {
			const image = new Image();
			image.fetchPriority = "low";
			image.src = edge;
		}
	};
	if (document.readyState === "complete") prepareMenu();
	else window.addEventListener("load", prepareMenu, { once: true });

	// Menu groups: the button toggles its panel; a click elsewhere, Escape or tabbing out closes it.
	const parts = (group: HTMLElement) => ({
		button: group.querySelector<HTMLButtonElement>(".lfw-nav__btn"),
		list: group.querySelector<HTMLElement>(".lfw-subnav"),
	});
	const setGroup = (group: HTMLElement, open: boolean) => {
		const { button, list } = parts(group);
		if (!button || !list) return;
		button.setAttribute("aria-expanded", String(open));
		list.hidden = !open;
	};
	const groupOpen = (group: HTMLElement) => parts(group).button?.getAttribute("aria-expanded") === "true";
	for (const group of groups) {
		parts(group).button?.addEventListener("click", () => {
			const open = !groupOpen(group);
			for (const other of groups) if (other !== group) setGroup(other, false);
			setGroup(group, open);
		});
		group.addEventListener("focusout", (event) => {
			if (!group.contains(event.relatedTarget as Node | null)) setGroup(group, false);
		});
	}
	// A tap outside the open mobile panel dismisses it without activating the page below.
	let dropClick = false;
	document.addEventListener("pointerdown", (event) => {
		const target = event.target as Node;
		for (const group of groups) if (groupOpen(group) && !group.contains(target)) setGroup(group, false);
		dropClick = isOpen() && menuShown() && !header.contains(target);
		if (dropClick) setOpen(false);
	});
	// A press that turns into a scroll ends without a click.
	document.addEventListener("pointercancel", () => {
		dropClick = false;
	});
	document.addEventListener(
		"click",
		(event) => {
			// A click from the keyboard (detail 0) never ends a press.
			if (!dropClick || event.detail === 0) return;
			dropClick = false;
			event.preventDefault();
			event.stopPropagation();
		},
		true,
	);
	// Focus leaving the header closes the menu too, so the open panel never covers the control that has focus.
	header.addEventListener("focusout", (event) => {
		const next = event.relatedTarget;
		if (isOpen() && menuShown() && next instanceof Node && !header.contains(next)) setOpen(false);
	});
	// So does the search dialog opening over the page (Ctrl/Cmd+K from anywhere), before any press in it.
	document.getElementById("lfw-ai-search")?.addEventListener("open", () => {
		if (isOpen()) setOpen(false);
	});

	toggle?.addEventListener("click", () => setOpen(!isOpen()));
	panel?.addEventListener("click", (event) => {
		if ((event.target as Element).closest("a")) setOpen(false);
	});
	document.addEventListener("keydown", (event) => {
		if (event.key !== "Escape") return;
		const openGroup = groups.find(groupOpen);
		if (openGroup) {
			setGroup(openGroup, false);
			parts(openGroup).button?.focus();
			return;
		}
		if (isOpen()) {
			setOpen(false);
			toggle?.focus();
		}
	});

	const mobile = matchMedia("(max-width: 1080px)");
	// Measure the actual CMS labels. A fixed-width bar can stay the same size
	// while text zoom or a change in letter spacing makes its links too wide.
	const controls = [...inner.children].filter((item) => item !== toggle);
	const measure = () => {
		const active = document.activeElement;
		const onBar = active instanceof HTMLElement && inner.contains(active) &&
			!!active.closest(".lfw-nav, .lfw-header__cta, .lfw-alex-trigger");
		let collapse = false;
		if (!mobile.matches) {
			const style = getComputedStyle(inner);
			const available = inner.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
			const links = controls.filter((item) => item.getClientRects().length > 0);
			const width = links.reduce((sum, item) => sum + item.getBoundingClientRect().width, 0);
			collapse = width + (links.length - 1) * parseFloat(style.columnGap) > available + 1;
		}
		const changed = header.hasAttribute("data-collapsed") !== collapse;
		header.toggleAttribute("data-collapsed", collapse);
		if (changed) positionInk?.();
		if (menuShown()) {
			if (onBar) toggle?.focus({ preventScroll: true });
		} else if (isOpen() || active === toggle) {
			setOpen(false);
			const current = primary?.querySelector<HTMLElement>(":scope > a[aria-current], .lfw-nav__btn.is-current");
			const first = primary?.querySelector<HTMLElement>(":scope > a, .lfw-nav__btn");
			(current ?? first ?? inner.querySelector<HTMLElement>(".lfw-logo-link"))?.focus({ preventScroll: true });
		}
	};

	const sizes = new ResizeObserver(measure);
	sizes.observe(inner);
	for (const control of controls) sizes.observe(control, { box: "border-box" });
	document.fonts.addEventListener("loadingdone", measure);
	mobile.addEventListener("change", measure);
}

// The AI search modal (Header.astro) has no button in the bar: it opens with Ctrl/Cmd+K from anywhere, and the
// footer and the 404 page link to /search. The modal leaves focus on the page body when it closes (Escape, the
// backdrop, a result), so hand it back to the element that had focus when the modal opened. If nothing had focus, or
// responsive navigation has since hidden that element, focus goes to a visible header control: the menu button while
// the menu is collapsed, otherwise the first control in the bar (the logo's home link).
const searchModal = document.getElementById("lfw-ai-search");
if (searchModal) {
	// After the first shortcut the native snippet handles subsequent shortcuts itself.
	let loading = false;
	const firstShortcut = async (event: KeyboardEvent) => {
		if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return;
		event.preventDefault();
		event.stopImmediatePropagation();
		if (loading) return;
		loading = true;
		try {
			await Promise.all([import("@cloudflare/ai-search-snippet/search"), import("./ai-search-compat")]);
			document.removeEventListener("keydown", firstShortcut, true);
			(searchModal as HTMLElement & { open(): void }).open();
		} catch {
			location.assign("/search");
		}
	};
	document.addEventListener("keydown", firstShortcut, true);
	const shown = (el: HTMLElement) => el.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible";
	let opener: HTMLElement | null = null;
	searchModal.addEventListener("open", () => {
		const active = document.activeElement;
		opener = active instanceof HTMLElement && active !== document.body ? active : null;
	});
	searchModal.addEventListener("close", () => {
		const controls = [toggle, ...(inner?.querySelectorAll<HTMLElement>("a[href], button") ?? [])];
		const fallback = controls.find((el): el is HTMLElement => !!el && shown(el));
		(opener && shown(opener) ? opener : fallback)?.focus();
		opener = null;
	});
}
