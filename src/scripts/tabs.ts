// Tabs for the Service tabs and Specification tabs blocks. Every panel is rendered on the server and,
// without JavaScript, they simply stack. A panel's id doubles as its anchor: /services#seo, /hosting#e-commerce.
export {};

interface TabSet {
	list: HTMLElement;
	root: HTMLElement;
	panels: HTMLElement[];
	select(index: number): void;
}

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const sets: TabSet[] = [];

for (const root of document.querySelectorAll<HTMLElement>("[data-tabs]")) {
	const list = root.querySelector<HTMLElement>('[role="tablist"]');
	if (!list) continue;
	const tabs = [...list.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
	const panels = tabs.map((tab) => document.getElementById(tab.getAttribute("aria-controls") ?? ""));
	if (!tabs.length || panels.some((panel) => !panel || !root.contains(panel))) continue;
	const ink = list.querySelector<HTMLElement>(".lf-tabs__ink");
	const selector = root.querySelector("select[data-tab-select]") as HTMLSelectElement | null;
	const mobileLabel = selector?.closest("label");
	const sectionHead = list.closest(".lfw-sectop");

	const placeInk = () => {
		const tab = tabs.find((item) => item.getAttribute("aria-selected") === "true");
		if (!tab || !ink) return;
		ink.style.width = `${tab.offsetWidth}px`;
		ink.style.transform = `translateX(${tab.offsetLeft}px)`;
	};
	// A strip wider than its space scrolls sideways. Mark the clipped edges so the strip fades there (components.css).
	const markEdges = () => {
		const end = list.scrollWidth - list.clientWidth;
		list.classList.toggle("is-clipped-start", end > 1 && list.scrollLeft > 1);
		list.classList.toggle("is-clipped-end", end > 1 && list.scrollLeft < end - 1);
	};
	const layout = () => {
		// Native fragment navigation aligns the panel. Leave the same room that scrolling to the controls uses.
		const control = list.offsetHeight ? list : mobileLabel;
		if (control) {
			const gap = parseFloat(getComputedStyle(sectionHead ?? control).marginBottom);
			root.style.setProperty("--tab-controls-offset", `${control.offsetHeight + gap}px`);
		}
		placeInk();
		markEdges();
	};

	const select = (index: number, focus = false) => {
		tabs.forEach((tab, i) => {
			const on = i === index;
			tab.setAttribute("aria-selected", String(on));
			tab.tabIndex = on ? 0 : -1;
			panels[i]!.classList.toggle("is-active", on);
		});
		placeInk();
		const tab = tabs[index]!;
		if (selector) selector.value = panels[index]!.id;
		if (focus) tab.focus();
		// Keep the selected tab in view, clear of the 40px edge fades, when the strip scrolls sideways.
		const clearance = 48;
		const from = tab.offsetLeft - clearance;
		const to = tab.offsetLeft + tab.offsetWidth + clearance - list.clientWidth;
		const left = list.scrollLeft > from ? from : list.scrollLeft < to ? to : null;
		if (left !== null) list.scrollTo({ left: Math.max(0, left), behavior: reduced() ? "auto" : "smooth" });
	};
	// A visitor's switch lets the new panel enter (site.css); the panel shown on page load paints with the page.
	const choose = (index: number, focus = false) => {
		root.dataset.switched = "";
		select(index, focus);
		history.replaceState(null, "", `#${panels[index]!.id}`);
		// replaceState doesn't fire hashchange. Keep the header's section marker in sync.
		window.dispatchEvent(new Event("lakefront:sectionchange"));
	};
	selector?.addEventListener("change", () => {
		const index = panels.findIndex((panel) => panel!.id === selector.value);
		if (index >= 0) choose(index);
	});

	tabs.forEach((tab, i) => {
		tab.addEventListener("click", () => choose(i));
		tab.addEventListener("keydown", (event) => {
			const last = tabs.length - 1;
			const next =
				event.key === "ArrowRight" ? (i === last ? 0 : i + 1)
				: event.key === "ArrowLeft" ? (i === 0 ? last : i - 1)
				: event.key === "Home" ? 0
				: event.key === "End" ? last
				: -1;
			if (next < 0) return;
			event.preventDefault();
			choose(next, true);
		});
	});

	list.addEventListener("scroll", markEdges, { passive: true });
	const observer = new ResizeObserver(layout);
	observer.observe(list);
	if (mobileLabel) observer.observe(mobileLabel);
	root.dataset.tabsReady = "";
	// Wide screens already have these links in the tab strip. Keep the shortcuts
	// for the compact selector, stacked panels and any different editor links.
	const routes = root.previousElementSibling;
	const shortcuts = routes?.querySelectorAll<HTMLAnchorElement>(".lfw-shortcuts a");
	if (selector && routes && shortcuts?.length && [...shortcuts].every(link =>
		link.origin === location.origin && link.pathname === location.pathname.replace(/\/$/, "") && !link.search
		&& tabs.some((tab, i) => link.hash === "#" + panels[i]!.id && tab.textContent?.trim() === link.textContent?.trim())
	)) {
		routes.setAttribute("data-tab-shortcuts", "");
	}
	document.fonts?.ready.then(layout);
	layout();
	requestAnimationFrame(() => ink?.classList.add("is-animated"));
	sets.push({ list, root, panels: panels as HTMLElement[], select });
}

const openFromHash = (smooth: boolean) => {
	let id: string;
	try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
	if (!id) return;
	for (const set of sets) {
		const index = set.panels.findIndex((panel) => panel.id === id);
		if (index < 0) continue;
		if (smooth) set.root.dataset.switched = "";
		set.select(index);
		const anchor = set.list.getClientRects().length ? set.list : set.root;
		anchor.scrollIntoView({ block: "start", behavior: smooth && !reduced() ? "smooth" : "instant" });
		return;
	}
};

openFromHash(false);
window.addEventListener("hashchange", () => openFromHash(true));
