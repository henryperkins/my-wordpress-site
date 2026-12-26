import { expect, test, type Locator } from "@playwright/test";
import { enableHeaderLinkTabbing } from "./fixtures/header-keyboard";

// Run with PUBLIC_LAKEFRONT_MOTION=current against the opt-out build to
// exercise the original one-shot sweep separately from the public default.
const timedSweep = process.env.PUBLIC_LAKEFRONT_MOTION === "current";

const atRest = (area: Locator) => expect.poll(() =>
	area.evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length),
).toBe(0);

test("the Chicago print handles pointer, keyboard and interrupted changes without moving the actions", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 948 });
	await page.goto("/");
	const scene = page.locator("[data-lake-scene]");
	const button = scene.getByRole("button");
	const book = page.locator(".lfw-cover").getByRole("link", { name: "Book a consultation" });
	await expect(button).toHaveAccessibleName("Show night view of Chicago");
	await scene.evaluate(async () => { await document.fonts.ready; });
	const before = await book.boundingBox();
	const target = await button.boundingBox();
	if (!target) throw new Error("Missing day/night control");
	await page.mouse.move(target.x + target.width * .85, target.y + target.height / 2);
	await expect.poll(() => scene.locator(".lake-needle").evaluate((el) =>
		parseFloat(getComputedStyle(el).getPropertyValue("--bearing")))).toBeCloseTo(90, 0);
	await button.click();
	await expect(button).toHaveAccessibleName("Show day view of Chicago");
	await button.press("Enter");
	await button.press("Space");
	await atRest(scene);
	await expect(scene.locator(".lake-moon")).toHaveCSS("opacity", "1");
	await expect(scene.locator(".lake-sun")).toHaveCSS("opacity", "0");
	await expect(scene.locator(".lake-windows").last()).toHaveCSS("opacity", "1");
	expect(await book.boundingBox()).toEqual(before);
	expect(await button.boundingBox()).toEqual(target);
	await button.press("Enter");
	await atRest(scene);
	await expect(button).toHaveAccessibleName("Show night view of Chicago");
	await expect(scene.locator(".lake-sun")).toHaveCSS("opacity", "1");
	await expect(scene.locator(".lake-stars")).toHaveCSS("opacity", "0");
	await expect(page).toHaveURL(/\/$/);
});

test("only the side-by-side print has an entrance, and all three parts finish within one tide", async ({ page }) => {
	await page.addInitScript(() => {
		document.addEventListener("animationstart", (event) => {
			const el = event.target;
			if (!(el instanceof SVGElement) || !el.matches(".lake-bearings, .lake-voyage, .lake-wake")) return;
			el.dataset.started = event.animationName;
			el.dataset.duration = getComputedStyle(el).animationDuration;
		});
	});
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/");
	const print = page.locator("[data-lake-scene]");
	// Observe the actual starts, including on a slow page where the one-shot
	// CSS has already been retired by the time navigation completes.
	const started = () => print.evaluate((el) => [".lake-bearings", ".lake-voyage", ".lake-wake"].map((selector) => {
		const { started, duration } = el.querySelector<SVGElement>(selector)!.dataset;
		return started && [started, duration];
	}));
	const entrance = () => print.evaluate((el) => [".lake-bearings", ".lake-voyage", ".lake-wake"].map((selector) => {
		const style = getComputedStyle(el.querySelector(selector)!);
		return [style.animationName, style.animationDuration];
	}));
	const still = [["none", "0s"], ["none", "0s"], ["none", "0s"]];
	expect(await entrance()).toEqual(still);
	expect((await started()).filter(Boolean)).toHaveLength(0);
	await print.getByRole("button").click();
	await expect(print).toHaveAttribute("data-night", "");
	await page.setViewportSize({ width: 900, height: 900 });
	expect(await entrance()).toEqual(still);
	await page.setViewportSize({ width: 901, height: 900 });
	await page.reload();
	await expect.poll(started).toEqual([["align-chart", "0.36s"], ["sail-in", "0.64s"], ["trace-wake", "0.48s"]]);
	await page.emulateMedia({ reducedMotion: "reduce" });
	// The global reduced-motion fallback sets durations to 1ms even without an animation.
	expect((await entrance()).map(([name]) => name)).toEqual(["none", "none", "none"]);
	expect(await print.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test("the desktop line follows pointer and keyboard focus without changing the current section", async ({ page, browserName }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/services#growth");
	await enableHeaderLinkTabbing(page, browserName);
	const nav = page.locator(".lfw-nav");
	const current = nav.locator("a[aria-current]");
	const hosting = nav.getByRole("link", { name: "Hosting" });
	const lineAt = async (link: Locator) => {
		await expect.poll(() => link.evaluate((el) => {
			const bar = el.closest("nav")!;
			const line = getComputedStyle(bar, "::before");
			const position = new DOMMatrixReadOnly(line.transform);
			const box = el.getBoundingClientRect();
			const x = bar.getBoundingClientRect().left + position.m41;
			return line.opacity === "1" && Math.abs(x + position.a * parseFloat(line.width) / 2 - box.left - box.width / 2) < 1;
		})).toBe(true);
	};
	await expect(current).toHaveText("Growth");
	await lineAt(current);
	await hosting.hover();
	await lineAt(hosting);
	await page.mouse.move(2, 2);
	await lineAt(current);
	await current.focus();
	await page.keyboard.press("Shift+Tab");
	await expect(hosting).toBeFocused();
	await expect(hosting).toHaveCSS("outline-style", "solid");
	await expect(hosting).toHaveCSS("outline-width", "2px");
	await atRest(nav);
	await lineAt(hosting);
	await expect(current).toHaveText("Growth");
	await expect(current).toHaveAttribute("aria-current", "location");
	await nav.getByRole("link", { name: "About" }).hover();
	await lineAt(nav.getByRole("link", { name: "About" }));
	await page.mouse.move(2, 2);
	await lineAt(hosting);
	await page.keyboard.press("Shift+Tab");
	await lineAt(nav.getByRole("link", { name: "Services" }));
	await page.keyboard.press("Shift+Tab");
	await expect(page.locator("[data-header] .lfw-logo-link")).toBeFocused();
	await lineAt(current);
	await page.keyboard.press("Tab");
	await page.keyboard.press("Tab");
	await lineAt(hosting);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(nav).not.toHaveAttribute("data-ink");
	await expect(hosting).toBeFocused();
	await expect.poll(() => current.evaluate((el) => getComputedStyle(el, "::after").height)).toBe("2px");
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await lineAt(hosting);
});

test("reversing the menu during dismissal keeps focus and links usable", async ({ page, browserName }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/");
	await enableHeaderLinkTabbing(page, browserName);
	const toggle = page.locator("[data-menu-toggle]");
	const menu = page.locator("[data-mobile-nav]");
	await expect(toggle.locator(".lfw-menu__face")).toHaveCSS("transition-property", /background-color.*border-color/);
	await toggle.click();
	await expect(menu).toBeVisible();
	await expect(menu).toHaveCSS("transition-duration", "0.22s, 0.22s");
	expect(await menu.locator(":scope > *").evaluateAll((rows) =>
		rows.every((row) => getComputedStyle(row).animationName === "none"))).toBe(true);
	// Reverse within one frame. A pending exit must never hide a newly opened menu.
	const inert = await toggle.evaluate((el) => {
		const panel = document.querySelector<HTMLElement>("[data-mobile-nav]")!;
		el.click();
		const closing = panel.inert;
		el.click();
		return [closing, panel.inert];
	});
	expect(inert).toEqual([true, false]);
	await atRest(menu);
	await expect(toggle).toHaveAccessibleName("Close menu");
	await toggle.focus();
	await page.keyboard.press("Tab");
	await expect(menu.getByRole("link").first()).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(toggle).toBeFocused();
	await expect(menu).toBeHidden();
	await toggle.press("Enter");
	await menu.getByRole("link", { name: "Growth" }).click();
	await expect(page).toHaveURL(/\/services#growth$/);
});

test("each service drawing responds to keyboard focus without starting a timed sweep", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/");
	const cards = page.locator(".lfw-paths--prints .lfw-path--go");
	const light = page.locator(".harbor-light");
	await expect(light).not.toHaveAttribute("data-lit");
	for (const [index, layer] of [".window-back", ".orbit", ".stack-base", ".growth-arrow"].entries()) {
		const card = cards.nth(index);
		await card.getByRole("link").focus();
		await expect(card.locator(layer)).not.toHaveCSS("transform", "none");
	}
	await expect(light).not.toHaveAttribute("data-lit");
});

if (timedSweep) test("the original lighthouse sweeps only once", async ({ page }) => {
	await page.goto("/");
	const light = page.locator(".harbor-light");
	await light.scrollIntoViewIfNeeded();
	await expect(light).toHaveAttribute("data-lit", "");
	await atRest(light);
	await expect(light).not.toHaveAttribute("data-sweeping");
	await page.locator(".lake-scene").scrollIntoViewIfNeeded();
	await light.scrollIntoViewIfNeeded();
	await expect(light).toHaveAttribute("data-lit", "");
	expect(await light.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
});

if (!timedSweep) test("the lighthouse beam and reflection follow scrolling in both directions", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/");
	const light = page.locator("[data-illustrations] .harbor-light");
	await light.evaluate(async () => { await document.fonts.ready; });
	const beam = light.locator(".harbor-sweep");
	const glint = light.locator(".harbor-glint");
	const position = async (top: number) => {
		await light.evaluate((el, y) => {
			scrollTo({ top: scrollY + el.getBoundingClientRect().top - y, behavior: "instant" });
		}, top);
	};
	await position(500);
	await expect(beam).toHaveCSS("rotate", /^[1-9]/);
	await expect(glint).toHaveCSS("translate", /^-/);
	const angle = await beam.evaluate(el => getComputedStyle(el).rotate);
	await position(100);
	await expect(beam).toHaveCSS("rotate", /^-/);
	await expect(glint).toHaveCSS("translate", /^[1-9]/);
	await position(500);
	await expect(beam).toHaveCSS("rotate", angle);
	await expect(light).not.toHaveAttribute("data-lit");
	await expect(light).not.toHaveAttribute("data-sweeping");
	expect(await light.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test("reduced motion preserves immediate states without movement or stagger", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/");
	const scene = page.locator(".lake-scene");
	const button = scene.getByRole("button");
	await button.click();
	await expect(button).toHaveAccessibleName("Show day view of Chicago");
	await expect(scene.locator(".lake-moon")).toHaveCSS("opacity", "1");
	await expect(scene.locator(".lake-sloop")).toHaveCSS("transform", "none");
	await expect(scene.locator(".lake-needle")).toHaveCSS("transform", "none");
	expect(await scene.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
	await page.getByRole("button", { name: "Open menu" }).click();
	const menu = page.locator("[data-mobile-nav]");
	await expect(menu.getByRole("link").last()).toBeVisible();
	expect(await menu.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
	await page.keyboard.press("Escape");
	await expect(menu).toBeHidden();
	await expect(button).toHaveAccessibleName("Show day view of Chicago");
});

test("enabling reduced motion mid-sunset immediately settles the selected view", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto("/");
	const scene = page.locator(".lake-scene");
	await expect(scene.getByRole("button")).toBeVisible();
	// Hold the transition partway through so even a busy browser tests the change in flight.
	const moving = await scene.evaluate((el) => {
		el.querySelector("button")!.click();
		const moon = el.querySelector(".lake-moon")!;
		const transition = moon.getAnimations().find((a) => a instanceof CSSTransition && a.transitionProperty === "transform");
		if (!transition) return false;
		transition.pause();
		transition.currentTime = 300;
		return getComputedStyle(moon).transform !== "none";
	});
	expect(moving).toBe(true);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(scene.locator(".lake-moon")).toHaveCSS("transform", "none");
	await expect(scene.locator(".lake-moon")).toHaveCSS("opacity", "1");
	await expect(scene.getByRole("button")).toHaveAccessibleName("Show day view of Chicago");
	expect(await scene.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test("returning to a wide screen or re-enabling motion cannot restart a finished entrance", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 940 });
	await page.goto("/");
	const scene = page.locator(".lake-scene");
	await atRest(scene);
	await expect(scene).not.toHaveAttribute("data-arriving");
	await page.setViewportSize({ width: 900, height: 940 });
	await expect(scene.locator(".lake-voyage")).toHaveCSS("animation-name", "none");
	await page.setViewportSize({ width: 901, height: 940 });
	expect(await scene.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);

	const tower = page.locator(".harbor-light");
	await tower.scrollIntoViewIfNeeded();
	const beam = tower.locator(".harbor-sweep");
	if (timedSweep) await expect(tower).toHaveAttribute("data-lit", "");
	else await expect(beam).not.toHaveCSS("rotate", "none");
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(beam).toHaveCSS("rotate", "none");
	await expect.poll(() => tower.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
	expect(await tower.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
	await expect(tower).not.toHaveAttribute("data-sweeping");
	if (!timedSweep) await expect(beam).not.toHaveCSS("rotate", "none");
});

if (timedSweep) test("a cancelled lighthouse sweep retires even before a preference change reaches its listener", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto("/");
	// Hold the first frame so the test always interrupts the sweep, even on a busy runner.
	await page.addStyleTag({ content: ".harbor-light * { animation-play-state: paused !important }" });
	const tower = page.locator(".harbor-light");
	await tower.scrollIntoViewIfNeeded();
	await expect(tower).toHaveAttribute("data-lit", "");
	const sweep = await tower.evaluate(el => {
		const active = el.getAnimations({ subtree: true }).filter(a => a instanceof CSSAnimation);
		for (const animation of active) animation.cancel();
		return active.length;
	});
	expect(sweep).toBe(3);
	await expect(tower).not.toHaveAttribute("data-sweeping");
	// A style recalculation after cancellation must not revive the animation.
	await expect(tower.locator(".harbor-sweep")).toHaveCSS("animation-name", "none");
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.emulateMedia({ reducedMotion: "no-preference" });
	expect(await tower.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
});

// A ring that fades trails behind a fast Tab. Report whether one is drawn, which parts of it are still animating as
// focus arrives, and whether it has gone as focus leaves.
const focusRing = (control: Locator, drawnOn?: string) => control.evaluate((el: HTMLElement, selector) => {
	const target = selector ? el.closest(selector) ?? el.parentElement!.querySelector(selector)! : el;
	const ring = () => {
		const { boxShadow, outlineStyle, outlineColor } = getComputedStyle(target);
		// An outline that isn't drawn still reports a colour, which follows the text.
		return outlineStyle === "none" ? boxShadow : `${boxShadow} ${outlineColor}`;
	};
	const rest = ring();
	el.focus({ preventScroll: true });
	const arriving = target.getAnimations().map((animation) => (animation as CSSTransition).transitionProperty)
		.filter((property) => /^(box-shadow|outline|border)/.test(property));
	for (const animation of target.getAnimations()) animation.finish();
	const focused = ring();
	el.blur();
	return { drawn: focused !== rest, arriving, gone: ring() === rest };
}, drawnOn);
const atOnce = { drawn: true, arriving: [], gone: true };

for (const [name, path, control, drawnOn] of [
	["a button", "/contact", '[data-enquiry] button[type="submit"]'],
	["a field", "/contact", '[data-enquiry] [name="name"]'],
	["a checkbox", "/contact", '[data-enquiry] [name="needs"]', ".lf-choice__box"],
	["an icon button", "/contact", "[data-menu-toggle]"],
	["a tag", "/search", "main a.lf-tag"],
	["a linked card", "/blog", "main a.lf-card--interactive"],
	["a card's action", "/services", "main .lf-card--interactive .lfw-card-go", ".lf-card--interactive"],
] as const) {
	test(`the focus ring on ${name} is drawn and cleared at once`, async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(path);
		await page.locator("main details").evaluateAll((all) => all.forEach((details) => details.setAttribute("open", "")));
		expect(await focusRing(page.locator(control).first(), drawnOn)).toEqual(atOnce);
	});
}

test("focus rings in the search window are drawn and cleared at once", async ({ page }) => {
	let working = true;
	await page.route("**/api/ai-search/search", (route) => working
		? route.fulfill({ json: { success: true, result: { chunks: [{ id: "hosting", item: { key: "/hosting", metadata: { title: "Hosting" } } }] } } })
		: route.fulfill({ status: 503, json: { success: false } }));
	await page.goto("/");
	await page.keyboard.press("Control+k");
	const dialog = page.getByRole("dialog", { name: "Search", exact: true });
	const input = dialog.getByRole("combobox", { name: "Search", exact: true });
	const rings: Record<string, unknown> = {};
	rings.close = await focusRing(dialog.getByRole("button", { name: "Close search" }));
	rings.popular = await focusRing(dialog.getByRole("region", { name: "Popular searches" }).getByRole("link").first());
	await input.fill("hosting");
	const grid = dialog.getByRole("grid");
	rings.result = await focusRing(grid.locator("a.modal-result-item"));
	rings.favourite = await focusRing(grid.getByRole("button"));
	working = false;
	await input.fill("failure");
	rings.retry = await focusRing(dialog.getByRole("button", { name: "Try again" }));
	expect(rings).toEqual({ close: atOnce, popular: atOnce, result: atOnce, favourite: atOnce, retry: atOnce });
});

// Where hovering a target moves the target itself or something inside it.
const hoverMoves = [
	["/blog", ".lf-card--interactive", [":scope", ".lf-card__media img"]],
	["/blog/category/content-strategy", ".lfw-featured--wide", [".lfw-featured__media img"]],
	["/services", ".lf-card--interactive", [":scope", ".lf-btn__icon-r"]],
	["/", ".lfw-path--go", [".route-print", ".lfw-go__arrow"]],
] as const;
const settledMoves = (target: Locator, parts: readonly string[]) => target.evaluate((el, selectors) => {
	const moving = selectors.map((selector) => selector === ":scope" ? el : el.querySelector(selector)!);
	for (const animation of el.getAnimations({ subtree: true })) if (animation instanceof CSSTransition) animation.finish();
	return moving.map((part) => getComputedStyle(part).transform);
}, parts);

test("a mouse lifts cards, zooms photos and moves drawings and arrows", async ({ page }) => {
	for (const [path, target, parts] of hoverMoves) {
		await page.goto(path);
		const el = page.locator("main " + target).first();
		expect(await settledMoves(el, parts), path).toEqual(parts.map(() => "none"));
		await el.hover();
		expect(await settledMoves(el, parts), path).not.toContain("none");
	}
});

test("a tap leaves cards, photos, drawings and arrows where they were", async ({ browser, baseURL }) => {
	const context = await browser.newContext({ baseURL, hasTouch: true, viewport: { width: 390, height: 844 } });
	try {
		const page = await context.newPage();
		// Keep the tapped page open, as a visitor finds it on the way back.
		await page.addInitScript(() => addEventListener("click", (event) => event.preventDefault(), true));
		for (const [path, target, parts] of hoverMoves) {
			await page.goto(path);
			const el = page.locator("main " + target).first();
			await el.tap();
			await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
			expect(await settledMoves(el, parts), path).toEqual(parts.map(() => "none"));
		}
	} finally {
		await context.close();
	}
});

// Route rows, the phone menu and the search window move on hover too. Read the rules this browser would apply.
test("no hover movement applies on a touch screen", async ({ browser, baseURL }) => {
	const context = await browser.newContext({ baseURL, hasTouch: true, viewport: { width: 390, height: 844 } });
	try {
		const page = await context.newPage();
		await page.goto("/");
		await page.keyboard.press("Control+k");
		await expect(page.getByRole("dialog", { name: "Search", exact: true })).toBeVisible();
		const active = await page.evaluate(() => {
			const found: string[] = [];
			const walk = (rules: CSSRuleList, hovered = false) => {
				for (const rule of rules) {
					if (rule instanceof CSSMediaRule && !matchMedia(rule.conditionText).matches) continue;
					const onHover = hovered || (rule instanceof CSSStyleRule && rule.selectorText.includes(":hover"));
					if (onHover && rule instanceof CSSStyleRule && ["transform", "translate", "scale", "rotate"]
						.some((property) => !["", "none"].includes(rule.style.getPropertyValue(property)))) found.push(rule.selectorText);
					if ("cssRules" in rule) walk(rule.cssRules as CSSRuleList, onHover);
				}
			};
			const search = document.getElementById("lfw-ai-search")!.shadowRoot!;
			for (const sheet of [...document.styleSheets, ...search.adoptedStyleSheets]) walk(sheet.cssRules);
			return found;
		});
		expect(active).toEqual([]);
	} finally {
		await context.close();
	}
});

// Each job has one pace: 140ms for colours and chevrons, 220ms for arrows and whatever opens over the page, 80ms for a
// press. The browser reports how long a change ran as it ends, so a slow machine can't skew the reading.
const paces = async (target: Locator, change: () => Promise<unknown>, expected: Record<string, number>) => {
	const log = await target.evaluateHandle((el) => {
		const took: Record<string, number> = {};
		const note = (event: Event) => {
			if (event.target !== el) return;
			const { propertyName, elapsedTime } = event as TransitionEvent;
			took[propertyName?.replace(/^border-\w+-color$/, "border-color") ?? "entrance"] = Math.round(elapsedTime * 1000);
		};
		el.addEventListener("transitionend", note);
		el.addEventListener("animationend", note);
		return took;
	});
	await change();
	await expect.poll(() => log.jsonValue()).toEqual(expected);
};
const colours = { "background-color": 140, color: 140 };

test("the project details label and chevron change over 140ms", async ({ page }) => {
	await page.goto("/contact");
	const summary = page.locator("[data-enquiry] .lfw-details summary");
	await paces(summary, () => summary.hover(), { color: 140 });
	await paces(summary.locator(".lf-icon"), () => summary.click(), { transform: 140 });
});

test("the round buttons on the home drawings and their covers change colour over 140ms", async ({ page }) => {
	await page.goto("/");
	const drawing = page.locator(".cover-open").nth(1);
	await paces(drawing.locator("svg"), () => drawing.hover(), colours);
	await drawing.click();
	const cover = page.locator(".service-cover").nth(1);
	const previous = cover.locator(".cover-prev");
	await paces(previous, () => previous.hover(), colours);
	// Only its fill changes. The arrow is already light.
	const next = cover.locator(".cover-next");
	await paces(next, () => next.hover(), { "background-color": 140 });
});

test("the day and night button changes colour over 140ms and answers a press in 80ms", async ({ page }) => {
	await page.goto("/");
	const button = page.locator(".lake-switch");
	const badge = button.locator(".lake-switch__badge");
	await paces(badge, () => button.hover(), { "background-color": 140, "border-color": 140 });
	await paces(badge, () => page.mouse.down(), { transform: 80 });
	// The label and icon cross with their fill. A gold moon would otherwise show on the white button first.
	await paces(badge, () => page.mouse.up(), { ...colours, "border-color": 140, transform: 80 });
	await button.press("Enter");
	await atRest(button);
	await paces(badge.locator("svg"), () => button.press("Enter"), { color: 140, transform: 360 });
});

test("search opens at a dropdown's pace", async ({ page }) => {
	await page.goto("/");
	const panel = page.locator("#lfw-ai-search .modal-container");
	// The first use loads the window, so time the second.
	await page.keyboard.press("Control+k");
	await expect(panel.getByRole("combobox")).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(panel).toBeHidden();
	await paces(panel, () => page.keyboard.press("Control+k"), { entrance: 220 });
});

// The window stays in the page between uses, so only a second opening has a hidden field to reveal.
test("search opens with a cursor every time under reduced motion", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	const panel = page.locator("#lfw-ai-search .modal-container");
	for (const opening of ["first", "second", "third"]) {
		await page.keyboard.press("Control+k");
		await expect(panel.getByRole("combobox"), `the ${opening} opening`).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(panel).toBeHidden();
	}
});

test("an arrow in the search window moves at the pace of the site's others", async ({ page }) => {
	await page.route("**/api/ai-search/search", (route) => route.fulfill({ json: { success: true, result: { chunks: [] } } }));
	await page.goto("/");
	await page.keyboard.press("Control+k");
	const panel = page.locator("#lfw-ai-search .modal-container");
	await panel.getByRole("combobox").fill("nothing");
	const link = panel.getByRole("link", { name: "Send Henry a message" });
	await paces(link.locator(".lf-icon"), () => link.hover(), { transform: 220 });
});

// The snippet empties its results as it closes, so a panel that fades shows the popular searches in their place.
// Below 601px the panel hides the whole scrim, which would flash if it stayed behind.
for (const [width, scrim] of [[1280, { opacity: 140, visibility: 140 }], [390, {}]] as const) {
	test(`closing search takes the panel away at once at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await page.route("**/api/ai-search/search", (route) => route.fulfill({ json: {
			success: true, result: { chunks: [{ id: "hosting", item: { key: "/hosting", metadata: { title: "Hosting" } } }] },
		} }));
		await page.goto("/");
		await page.keyboard.press("Control+k");
		const panel = page.locator("#lfw-ai-search .modal-container");
		await panel.getByRole("combobox").fill("hosting");
		await expect(panel.locator("a.modal-result-item")).toBeVisible();
		await atRest(page.locator("#lfw-ai-search .modal-backdrop"));
		expect(await panel.evaluate((el) => {
			const backdrop = (el.getRootNode() as ShadowRoot).querySelector(".modal-backdrop")!;
			el.querySelector<HTMLElement>(".lfw-search-close")!.click();
			return {
				panel: getComputedStyle(el).visibility,
				scrim: Object.fromEntries(backdrop.getAnimations().map((animation) =>
					[(animation as CSSTransition).transitionProperty, animation.effect!.getTiming().duration])),
			};
		})).toEqual({ panel: "hidden", scrim });
	});
}
