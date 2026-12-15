// One line bridges adjacent links. Page and section semantics always come from the
// real links, which also supply the static underline without JS or in high contrast.
export function followNavigation(nav: HTMLElement) {
	const motion = matchMedia("(prefers-reduced-motion: no-preference) and (forced-colors: none)");
	const links = [...nav.querySelectorAll<HTMLElement>(":scope > a, :scope > [data-navgroup] > button")];
	let hovered: HTMLElement | undefined;
	const position = () => {
		if (!motion.matches || !nav.offsetWidth || nav.closest("[data-collapsed]")) {
			hovered = undefined;
			delete nav.dataset.ink;
			return;
		}
		// Moving the line never changes the current page or section for assistive technology.
		const selected = hovered ?? links.find((link) => link.matches(":focus-visible"))
			?? links.find((link) => link.matches("[aria-current], .is-current"));
		if (selected) {
			const box = selected.getBoundingClientRect();
			// The compact desktop layout uses narrower insets. Match both the
			// illustration and the label, keeping the group chevron outside the bar.
			const inset = parseFloat(getComputedStyle(selected).paddingLeft);
			const edge = box.left - nav.getBoundingClientRect().left + inset;
			const width = box.width - inset - (selected.matches("button") ? 32 : inset);
			nav.style.setProperty("--ink-x", edge + "px");
			nav.style.setProperty("--ink-scale", String(Math.max(width, 1) / 64));
		}
		const starting = !nav.dataset.ink || nav.dataset.ink === "off";
		nav.dataset.ink = selected ? (starting ? "start" : "on") : "off";
	};
	for (const link of links) {
		link.addEventListener("pointerenter", (event) => {
			if (event.pointerType === "touch") return;
			hovered = link;
			position();
		});
	}
	const release = () => {
		hovered = undefined;
		position();
	};
	nav.addEventListener("pointerleave", release);
	nav.addEventListener("focusin", release);
	// Wait for the browser to finish moving focus before restoring the current link.
	nav.addEventListener("focusout", () => requestAnimationFrame(position));
	motion.addEventListener("change", position);
	new ResizeObserver(position).observe(nav);
	position();
	return position;
}
