// Only untransformed layout boxes determine progress. Scroll reads one
// coordinate and never controls the page, the pointer or the light switch.
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const ease = (p: number) => p * p * (3 - 2 * p);

// The wave SVG stretches independently on each axis. Its non-scaling
// strokes, including dashes, are measured in *screen* pixels. Cache the
// curve segments once, then rescale only after a layout change.
function waveLength(path: SVGPathElement) {
	const length = path.getTotalLength();
	const points = Array.from({ length: 17 }, (_, i) => path.getPointAtLength(i * length / 16));
	return () => {
		const matrix = path.getScreenCTM();
		if (!matrix) return length;
		const scaled = points.map(point => point.matrixTransform(matrix));
		let total = 0;
		for (let i = 1; i < scaled.length; i++) {
			total += Math.hypot(scaled[i].x - scaled[i - 1].x, scaled[i].y - scaled[i - 1].y);
		}
		return Math.ceil(total) + 2;
	};
}

export function followIllustrations(home: HTMLElement) {
	const enabled = matchMedia("screen and (prefers-reduced-motion: no-preference) and (forced-colors: none)");
	const header = document.querySelector<HTMLElement>("[data-header]");
	const lake = home.querySelector<HTMLElement>(".lfw-cover .lake-print");
	const prints = home.querySelectorAll<HTMLElement>(".lfw-paths--prints .lfw-path__icon");
	const lights = home.querySelectorAll<SVGSVGElement>(".harbor-light");
	const waves = Array.from(home.querySelectorAll<SVGSVGElement>(".lfw-closing__lines"), svg => ({
		svg,
		lines: Array.from(svg.querySelectorAll("path"), path => ({ path, length: waveLength(path) })),
	}));
	type Paint = (y: number) => void;
	let paints: Paint[] = [];
	let dirty = true;
	let frame = 0;

	function measure() {
		const top = (el: Element) => el.getBoundingClientRect().top + scrollY;
		const height = innerHeight;
		const bottom = document.documentElement.scrollHeight - height;
		const inset = header && getComputedStyle(header).position === "sticky" ? header.offsetHeight : 0;
		paints = [];
		function track(from: number, distance: number, draw: Paint) {
			let last = -1;
			paints.push(y => {
				const p = clamp((y - from) / Math.max(1, distance));
				if (p === last) return;
				last = p;
				draw(p);
			});
		}

		if (lake) {
			// Short phones show the offer before the boat. Wait for the
			// print to reach the top, then cross while the hull is visible.
			const start = Math.max(0, top(lake) - inset - 60);
			track(start, lake.offsetHeight * .77 + 40, p => {
				if (p === 0) lake.style.removeProperty("--sail");
				else lake.style.setProperty("--sail", ease(p).toFixed(4));
			});
		}
		const deck = home.querySelector<HTMLElement>(".service-covers:not([hidden])");
		if (deck) {
			let start = top(deck) - inset;
			for (const page of deck.querySelectorAll<HTMLElement>(".service-cover")) {
				const dial = page.querySelector<SVGGElement>(".cover-dial")!;
				const span = height - inset;
				track(start - span, span * 2, p => {
					dial.style.setProperty("--turn", (72 * (p - .5)).toFixed(2) + "deg");
				});
				start += page.offsetHeight;
			}
		}
		for (const [index, icon] of prints.entries()) {
			if (!icon.offsetHeight) continue;
			const delay = innerWidth > 760 && index % 2 ? 36 : 0;
			track(top(icon) - height + delay, Math.min(235, height * .34), p => {
				if (p === 1) icon.style.removeProperty("--assembly");
				else icon.style.setProperty("--assembly", (1 - ease(p)).toFixed(4));
			});
		}
		for (const light of lights) {
			track(top(light) - height, height - inset + light.getBoundingClientRect().height, p => {
				light.style.setProperty("--sweep", Math.sin(2 * Math.PI * ease(p)).toFixed(4));
			});
		}
		for (const { svg, lines } of waves) {
			const waveHeight = svg.getBoundingClientRect().height;
			// The upper crest starts partway down the SVG. Give the end
			// of its stroke enough time to remain in the viewport.
			const start = top(svg) - height + Math.min(height * .12, waveHeight * .23);
			const travel = Math.min(height * .62, waveHeight + height * .19, bottom - start);
			for (const [i, { path, length }] of lines.entries()) {
				const d = length();
				track(start + travel * i * .035, travel * .7, p => {
					path.style.strokeDasharray = p === 1 ? "" : String(d);
					// Begin at the right edge, visible first as the band rises.
					path.style.strokeDashoffset = p === 1 ? "" : String(-d * (1 - ease(p)));
				});
			}
		}
	}

	function paint() {
		frame = 0;
		if (!enabled.matches) return;
		if (dirty) measure();
		dirty = false;
		const y = Math.max(0, scrollY);
		for (const draw of paints) draw(y);
	}
	function schedule() {
		if (!frame && enabled.matches) frame = requestAnimationFrame(paint);
	}
	function refresh() {
		dirty = true;
		schedule();
	}
	function preference() {
		if (enabled.matches) {
			addEventListener("scroll", schedule, { passive: true });
			refresh();
		} else {
			removeEventListener("scroll", schedule);
			lake?.style.removeProperty("--sail");
			for (const dial of home.querySelectorAll<SVGGElement>(".cover-dial")) dial.style.removeProperty("--turn");
			for (const icon of prints) icon.style.removeProperty("--assembly");
			for (const light of lights) light.style.removeProperty("--sweep");
			for (const { lines } of waves) for (const { path } of lines) {
				path.style.strokeDasharray = "";
				path.style.strokeDashoffset = "";
			}
		}
	}
	const sizes = new ResizeObserver(refresh);
	sizes.observe(document.body);
	for (const block of home.children) sizes.observe(block);
	addEventListener("resize", refresh);
	addEventListener("pageshow", refresh);
	enabled.addEventListener("change", preference);
	preference();
}
