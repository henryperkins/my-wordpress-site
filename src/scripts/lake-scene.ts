import { retireAfterAnimation } from "./one-shot";

// The scene is a normal day print until the view switch is ready. Night is
// local to the illustration and never changes the site's theme or the URL.
for (const scene of document.querySelectorAll<HTMLElement>("[data-lake-scene]")) {
	const button = scene.querySelector<HTMLButtonElement>(".lake-switch");
	const label = scene.querySelector<HTMLElement>(".lake-switch__label");
	const needle = scene.querySelector<SVGElement>(".lake-needle");
	const clouds = scene.querySelector<SVGElement>(".lake-clouds");
	const boat = scene.querySelector<SVGElement>(".lake-sloop");
	if (!button || !label || !needle || !clouds || !boat) continue;

	button.addEventListener("click", () => {
		const night = scene.toggleAttribute("data-night");
		const next = night ? "Day" : "Night";
		label.textContent = next + " view";
		button.setAttribute("aria-label", "Show " + next.toLowerCase() + " view of Chicago");
	});
	button.hidden = false;

	const motion = matchMedia("(prefers-reduced-motion: no-preference)");
	const wide = matchMedia("(min-width: 901px)");
	// Only the initial wide layout gets an entrance. Resizing a stacked print
	// back to desktop must not rewind the boat.
	if (!motion.matches || !wide.matches) delete scene.dataset.arriving;
	else retireAfterAnimation(scene, ".lake-voyage", "data-arriving");
	// Follow the shortest arc through north. Only a mouse or pen changes the
	// bearing. A finger can always pan the page or tap to switch views.
	let bearing = 0;
	let frame = 0;
	const point = (x: number, y: number) => {
		const angle = Math.hypot(x, y) < .12 ? 0 : Math.atan2(x, -y) * 180 / Math.PI;
		bearing += angle - bearing - 360 * Math.round((angle - bearing) / 360);
		needle.style.setProperty("--bearing", bearing + "deg");
		clouds.style.setProperty("--wind", -x * 16 + "px");
		boat.style.setProperty("--drift", x * 13 + "px");
	};
	const reset = () => {
		cancelAnimationFrame(frame);
		point(0, 0);
	};
	button.addEventListener("pointermove", (event) => {
		if (!motion.matches || event.pointerType === "touch") return;
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => {
			const box = button.getBoundingClientRect();
			point(2 * (event.clientX - box.left) / box.width - 1, 2 * (event.clientY - box.top) / box.height - 1);
		});
	});
	button.addEventListener("pointerleave", reset);
	button.addEventListener("pointercancel", reset);
	motion.addEventListener("change", () => {
		delete scene.dataset.arriving;
		reset();
	});
}
