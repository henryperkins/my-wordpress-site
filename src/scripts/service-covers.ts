type Origin = { id: string; y: number; width: number; height: number; hash: string };

// Filenames match the stable home-motion fragments, independent of CMS order.
const prints = import.meta.glob<string>("../covers/cover-*.svg", { query: "?raw", import: "default", eager: true });

function drawPlate(plate: HTMLElement, id: string) {
	const source = prints["../covers/" + id + ".svg"];
	if (!source) return;
	const art = new DOMParser().parseFromString(source, "image/svg+xml").querySelector("svg");
	if (!art) return;
	// Keep the supplied paint order. Give the ticks their own SVG surface so
	// WebKit can turn them without repainting the disc, pointer or symbol.
	const disc = art.cloneNode(false) as SVGSVGElement;
	const dial = art.cloneNode(false) as SVGSVGElement;
	const circle = art.querySelector(":scope > circle");
	const ticks = art.querySelector(":scope > g");
	if (circle) {
		disc.appendChild(circle);
		plate.appendChild(disc);
	}
	if (ticks) {
		dial.appendChild(ticks);
		dial.classList.add("cover-dial");
		plate.appendChild(dial);
	}
	plate.appendChild(art);
}

export function enableCovers(pattern: HTMLTemplateElement) {
	const section = pattern.closest<HTMLElement>(".lfw-section--paths");
	const overview = section?.querySelector<HTMLElement>(".lfw-container");
	if (!section || !overview) return;

	const motion = matchMedia("screen and (prefers-reduced-motion: no-preference) and (forced-colors: none)");
	const roomy = matchMedia("(min-width: 1081px) and (min-height: 700px) and (hover: hover) and (pointer: fine)");
	const deck = document.createElement("div");
	deck.className = "service-covers";
	deck.hidden = true;
	const cards = Array.from(overview.querySelectorAll<HTMLElement>(".lfw-path[id]"));
	const choices = cards.map((card, i) => {
		const icon = card.querySelector<HTMLElement>(".lfw-path__icon")!;
		const art = icon.querySelector<HTMLElement>(".route-print")!;
		const title = card.querySelector("h3")!.textContent!.trim();
		const open = pattern.content.querySelector("button")!.cloneNode(true) as HTMLButtonElement;
		open.title = "Open cover · " + title;
		open.setAttribute("aria-label", open.title);
		icon.removeAttribute("aria-hidden");
		icon.appendChild(open);
		open.addEventListener("click", () => enter(i));
		return { card, open, art, title };
	});
	section.appendChild(deck);

	// Defer the four large SVGs and their links until the first request.
	function makePages() {
		return choices.map(({ card, open, art, title }, i) => {
			const page = pattern.content.querySelector("article")!.cloneNode(true) as HTMLElement;
			page.dataset.cover = card.id;
			const heading = page.querySelector("h2")!;
			heading.id = card.id + "-title";
			heading.textContent = title;
			page.setAttribute("aria-labelledby", heading.id);
			page.querySelector(".cover-index span")!.textContent = "0" + (i + 1) + " / 04";
			const description = card.querySelector("p");
			if (description) page.querySelector("p")!.textContent = description.textContent;
			else page.querySelector("p")!.remove();
			// A voice invitation has its own outline button. Its written fallback
			// takes the primary slot, just like an ordinary card destination.
			const written = card.querySelector<HTMLAnchorElement>(".lfw-path__go:not([data-alex-trigger]), [data-alex-fallback] > a");
			const voice = card.querySelector<HTMLAnchorElement>("[data-alex-trigger]");
			const primary = page.querySelector<HTMLAnchorElement>(".cover-actions a")!;
			const alex = page.querySelector<HTMLAnchorElement>("[data-alex-trigger]")!;
			if (written) {
				primary.setAttribute("href", written.getAttribute("href")!);
				primary.querySelector(".lf-btn__label")!.textContent = written.textContent!.trim();
			} else primary.remove();
			if (voice) {
				if (voice.dataset.service) alex.dataset.service = voice.dataset.service;
				alex.querySelector(".lf-btn__label")!.textContent = voice.textContent!.trim();
			} else alex.remove();
			const print = page.querySelector<HTMLElement>(".cover-plate")!;
			drawPlate(print, card.id);

			for (const [href, label] of [["/hosting", "Hosting"], ["/consultation#enquiry", "Consultation"]]) {
				if (!document.querySelector('a[href="' + href + '"]')) continue;
				const shortcut = document.createElement("a");
				shortcut.href = href;
				shortcut.textContent = label;
				page.querySelector(".cover-shortcuts")!.appendChild(shortcut);
			}
			page.querySelector(".cover-return")!.addEventListener("click", leave);
			for (const [selector, n] of [[".cover-prev", i - 1], [".cover-next", i + 1]] as const) {
				const button = page.querySelector<HTMLButtonElement>(selector)!;
				if (!cards[n]) {
					button.remove();
					continue;
				}
				const direction = n < i ? "Previous" : "Next";
				if (n > i || i === cards.length - 1) {
					page.querySelector(".cover-neighbor")!.textContent = direction + " · " + choices[n].title;
				}
				button.setAttribute("aria-label", direction + " service, " + choices[n].title);
				button.addEventListener("click", () => {
					history.replaceState(history.state, "", "#" + cards[n].id);
					jump(n, motion.matches ? "smooth" : "instant");
				});
			}
			deck.appendChild(page);
			return { card, open, art, page, heading, print };
		});
	}
	let items: ReturnType<typeof makePages> = [];

	// A pinned page's rect can be shared by the sheets behind it. Compute
	// destinations from the normal-flow container and actual sheet heights.
	const header = document.querySelector<HTMLElement>("[data-header]");
	const inset = () => header && getComputedStyle(header).position === "sticky" ? header.offsetHeight : 0;
	function position(index: number) {
		let y = deck.getBoundingClientRect().top + scrollY - inset();
		for (let i = 0; i < index; i++) y += items[i].page.offsetHeight;
		return y;
	}
	function fit() {
		const available = innerHeight - inset();
		const canStack = !deck.hidden && motion.matches && roomy.matches
			&& items.every(({ page }) => page.offsetHeight <= available + 1);
		deck.toggleAttribute("data-stack", canStack);
	}
	function jump(index: number, behavior: ScrollBehavior) {
		items[index].heading.focus({ preventScroll: true });
		scrollTo({ top: position(index), behavior });
	}

	// Carry the incoming print from the outgoing drawing's bounds. The page
	// and all targets are already at their final positions, including when
	// an animation is interrupted or unsupported.
	let flight: Animation | undefined;
	function carry(from: DOMRect | undefined, target: HTMLElement) {
		if (!motion.matches || !from?.width || from.bottom <= inset() || from.top >= innerHeight) return;
		const to = target.getBoundingClientRect();
		if (!to.width || to.bottom <= inset() || to.top >= innerHeight) return;
		const x = from.left - to.left + (from.width - to.width) / 2;
		const y = from.top - to.top + (from.height - to.height) / 2;
		flight = target.animate?.([
			{ transform: `translate(${x}px, ${y}px) scale(${from.width / to.width})` },
			{ transform: "none" },
		], { duration: 420, easing: "cubic-bezier(.22,.61,.36,1)" });
	}
	let origin: Origin | undefined;
	function enter(index: number) {
		const { card, art } = choices[index];
		const from = art.getBoundingClientRect();
		origin = { id: card.id, y: scrollY, width: innerWidth, height: innerHeight, hash: location.hash };
		history.pushState({ ...history.state, lakeCover: origin }, "", "#" + card.id);
		show(index);
		carry(from, items[index].print);
	}
	function show(index: number) {
		flight?.cancel();
		if (!items.length) {
			items = makePages();
			for (const { page } of items) sizes.observe(page);
		}
		overview!.hidden = true;
		deck.hidden = false;
		fit();
		jump(index, "instant");
		dispatchEvent(new Event("lakefront:sectionchange"));
	}
	function restore(destination?: HTMLElement | null) {
		flight?.cancel();
		const item = items.find(({ card }) => card.id === origin?.id) ?? items[0];
		const from = item.print.getBoundingClientRect();
		deck.hidden = true;
		overview!.hidden = false;
		if (destination) {
			destination.scrollIntoView({ behavior: "instant" });
			origin = undefined;
			return;
		}
		item.open.focus({ preventScroll: true });
		const sameSize = origin?.width === innerWidth && origin.height === innerHeight;
		if (sameSize && origin) scrollTo({ top: origin.y, behavior: "instant" });
		const rect = item.open.getBoundingClientRect();
		if (!sameSize || rect.bottom <= inset() || rect.top >= innerHeight)
			item.open.scrollIntoView({ block: "center", behavior: "instant" });
		carry(from, item.art);
		origin = undefined;
	}
	let returning = false;
	function leave() {
		if (deck.hidden || returning) return;
		// Opening pushes exactly one entry. Browsing within it replaces that
		// entry, so Back and Escape both return to the original choice.
		if (history.state?.lakeCover) {
			returning = true;
			history.back();
		} else {
			history.replaceState(history.state, "", "#" + (section!.id || "services"));
			restore();
		}
	}
	function sync() {
		returning = false;
		const index = choices.findIndex(({ card }) => "#" + card.id === location.hash);
		if (index >= 0) {
			origin = history.state?.lakeCover ?? { id: choices[index].card.id, y: 0, width: 0, height: 0, hash: "" };
			show(index);
		} else if (!deck.hidden) {
			// Resolve a followed section link against the shorter page.
			const destination = location.hash && location.hash !== origin?.hash
				? document.getElementById(location.hash.slice(1)) : null;
			restore(destination);
		}
	}

	const sizes = new ResizeObserver(fit);
	roomy.addEventListener("change", fit);
	motion.addEventListener("change", () => { flight?.cancel(); fit(); });
	document.addEventListener("keydown", event => {
		if (deck.hidden || event.key !== "Escape" || event.defaultPrevented || event.repeat) return;
		if (header?.inert || document.querySelector('[data-header] [aria-expanded="true"], :modal, #lfw-ai-search[open]')) return;
		event.preventDefault();
		leave();
	}, true);
	// Wait until the browser has restored its history scroll position.
	let pending = 0;
	function navigate() {
		cancelAnimationFrame(pending);
		pending = requestAnimationFrame(sync);
	}
	addEventListener("popstate", navigate);
	addEventListener("hashchange", navigate);
	// A deferred sibling can leave the first fragment navigation pending.
	// Chromium clears earlier focus when it resolves the fallback card.
	// Wait for the DOM, then let the normal navigation frame focus the title.
	if (location.hash) {
		if (document.readyState === "complete") navigate();
		else document.addEventListener("DOMContentLoaded", navigate, { once: true });
	}
}
