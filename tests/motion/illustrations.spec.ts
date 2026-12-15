import { test, expect, type Page } from "@playwright/test";

const ids = ["cover-websites", "cover-wordpress", "cover-apps", "cover-growth"];

test.beforeEach(async ({ page, baseURL }) => {
	await page.route("**/*", route => {
		const req = route.request();
		return req.method() === "GET" && req.url().startsWith(baseURL + "/") ? route.continue() : route.abort();
	});
	page.on("pageerror", error => { throw error; });
});

async function settle(page: Page) {
	await page.evaluate(async () => {
		await document.fonts.ready;
		await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
	});
}

async function scroll(page: Page, y: number) {
	await page.evaluate(top => scrollTo({ top, behavior: "instant" }), y);
	await settle(page);
}

async function home(page: Page) {
	await page.goto("/");
	await expect(page.locator("[data-illustrations]")).toHaveCount(1);
	await expect(page.locator(".lake-switch")).toBeVisible();
	await settle(page);
}

for (const [width, height] of [[1440, 940], [390, 844]]) {
	test.describe(width + "px", () => {
		test.use({ viewport: { width, height }, hasTouch: width < 500 });
		test("scroll reverses the drawing independently of the light, entrance and CTA", async ({ page }) => {
			await home(page);
			const scene = page.locator(".lake-scene");
			const button = page.locator(".lake-switch");
			await expect(scene).not.toHaveAttribute("data-arriving");
			const action = page.locator(".lfw-hero__pair a").first();
			const atRest = await action.boundingBox();
			if (width < 500) await button.tap();
			else await button.press("Space");
			const boat = page.locator(".lake-voyage");
			const progress = () => boat.evaluate(el => getComputedStyle(el).translate);
			expect(await progress()).toBe("none");
			const y = width < 500 ? 90 : 220;
			await scroll(page, y);
			const mid = await progress();
			expect(mid).not.toBe("none");
			expect((await action.boundingBox())!.y + y).toBeCloseTo(atRest!.y, 0);
			await scroll(page, 3 * y);
			expect(await progress()).not.toBe(mid);
			await scroll(page, y);
			expect(await progress()).toBe(mid);
			await expect(scene).toHaveAttribute("data-night", "");
			await page.emulateMedia({ reducedMotion: "reduce" });
			await expect(boat).toHaveCSS("translate", "none");
			await expect(button).toHaveAccessibleName("Show day view of Chicago");
			await page.emulateMedia({ reducedMotion: "no-preference" });
			await expect.poll(progress).toBe(mid);
			await scroll(page, 0);
			expect(await progress()).toBe("none");
			expect(await action.boundingBox()).toEqual(atRest);
		});

		test("every layer is reversible, even after a fast scroll past it", async ({ page }) => {
			await home(page);
			for (const [box, child, style, distance] of [
				["#cover-websites .lfw-path__icon", ".window-back", "translate", 115],
				["#cover-wordpress .lfw-path__icon", ".orbit", "rotate", 125],
				["#cover-apps .lfw-path__icon", ".stack-base", "translate", 115],
				["#cover-growth .lfw-path__icon", ".growth-arrow", "translate", 140],
				[".harbor-light", ".harbor-sweep", "rotate", 325],
				[".harbor-light", ".harbor-glint", "translate", 325],
				[".lfw-closing__lines", "path", "stroke-dashoffset", 145],
			] as const) {
				const area = page.locator(box);
				const change = () => area.locator(child).first().evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), style);
				const y = await area.evaluate(el => Math.round(scrollY + el.getBoundingClientRect().top - innerHeight)) + distance;
				await scroll(page, y);
				const mid = await change();
				await scroll(page, y + height);
				expect(await change(), child).not.toBe(mid);
				await scroll(page, y);
				expect(await change(), child).toBe(mid);
			}
			await page.emulateMedia({ reducedMotion: "reduce" });
			await expect(page.locator(".lfw-closing__lines path").first()).toHaveCSS("stroke-dasharray", "none");
		});

		test("optional covers preserve CMS destinations, scroll, focus and history", async ({ page }) => {
			await home(page);
			const openers = page.locator(".cover-open");
			await expect(openers).toHaveCount(4);
			const deck = page.locator(".service-covers");
			for (const [i, id] of ids.entries()) {
				const button = openers.nth(i);
				await button.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
				await settle(page);
				const y = await page.evaluate(() => scrollY);
				const href = await page.locator(".lfw-path__go").nth(i).getAttribute("href");
				if (width < 500) await button.tap();
				else await button.press("Enter");
				const cover = deck.locator("article").nth(i);
				await expect(page).toHaveURL(new RegExp("#" + id + "$"));
				await expect(cover.locator("h2")).toBeFocused();
				await expect(cover.locator(".lf-btn")).toHaveAttribute("href", href!);
				await expect(cover.locator(".cover-shortcuts a")).toHaveCount(2);
				if (width < 500) await expect(cover).toHaveCSS("position", "relative");
				if (i % 2) await cover.locator(".cover-return").click();
				else await page.keyboard.press("Escape");
				await expect(deck).toBeHidden();
				await expect(button).toBeFocused();
				await expect.poll(() => page.evaluate(() => scrollY)).toBe(y);
			}
			await openers.first().click();
			await deck.locator(".cover-next").first().click();
			await expect(page).toHaveURL(/#cover-wordpress$/);
			await page.goBack();
			await expect(openers.first()).toBeFocused();
			await page.goForward();
			await expect(deck.locator("h2").nth(1)).toBeFocused();
			await page.emulateMedia({ reducedMotion: "reduce" });
			await expect(deck).not.toHaveAttribute("data-stack");
			await page.keyboard.press("Escape");
			await expect(openers.first()).toBeFocused();
			await page.goto("/#cover-growth");
			await expect(deck.locator("h2").last()).toBeInViewport();
			await page.keyboard.press("Escape");
			await expect(openers.last()).toBeFocused();
		});
	});
}

test("the static grid and all its links survive without JavaScript", async ({ browser, baseURL }) => {
	const p = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 320, height: 650 } });
	try {
		await p.goto(baseURL + "/#cover-wordpress");
		await expect(p.locator(".lfw-path__go")).toHaveCount(4);
		await expect(p.locator("#cover-wordpress")).toBeInViewport();
		await expect(p.locator(".cover-open, .service-covers")).toHaveCount(0);
		await expect(p.locator(".lake-print")).toBeVisible();
		await expect(p.locator(".lake-switch")).toBeHidden();
		await expect(p.locator(".harbor-light")).toBeVisible();
		await expect(p.locator(".lfw-closing__lines path").first()).toHaveCSS("stroke-dasharray", "none");
	} finally { await p.close(); }
});

test("the grid is the default and explicit destinations remain direct", async ({ page }) => {
	await home(page);
	await expect(page.locator(".service-cover")).toHaveCount(0);
	const links = page.locator(".lfw-path__go");
	await expect(links).toHaveCount(4);
	await expect(links.nth(1)).toHaveAttribute("href", "/contact?service=hosting#enquiry");
	await expect(links.last()).toHaveAttribute("href", "/services#growth");
	await page.locator(".cover-open").nth(1).click();
	await page.locator('[data-cover="cover-wordpress"] .lf-btn').click();
	await expect(page).toHaveURL(/\/contact\?service=hosting#enquiry$/);
	await expect(page.locator('#enquiry input[data-enquiry-preset="true"]')).toBeChecked();
	await expect(page.locator("[data-illustrations], .service-cover")).toHaveCount(0);
	await page.goBack();
	await expect(page.locator('[data-cover="cover-wordpress"]')).toBeInViewport();
	await page.keyboard.press("Escape");
	await expect(page.locator(".cover-open").nth(1)).toBeFocused();
	await links.last().click();
	await expect(page).toHaveURL(/\/services#growth$/);
	await expect(page.locator("#growth")).toBeInViewport();
});

test("the menu receives Escape first and All four restores keyboard focus", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await home(page);
	const open = page.locator(".cover-open").nth(2);
	await open.focus();
	await page.keyboard.press("Enter");
	const menu = page.locator("[data-menu-toggle]");
	await menu.click();
	await expect(menu).toHaveAttribute("aria-expanded", "true");
	await page.keyboard.press("Escape");
	await expect(menu).toHaveAttribute("aria-expanded", "false");
	await expect(page.locator(".service-covers")).toBeVisible();
	await page.locator(".cover-return").nth(2).click();
	await expect(open).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(page.locator(".lfw-path__go").nth(2)).toBeFocused();
});

test("reduced motion cancels an open transition and unpins long or enlarged covers", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 940 });
	await home(page);
	const open = page.locator(".cover-open").first();
	await open.click();
	const deck = page.locator(".service-covers");
	await expect(deck).toBeVisible();
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(deck.locator("article").first()).toHaveCSS("position", "relative");
	await expect.poll(() => deck.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
	await page.keyboard.press("Escape");
	await expect(open).toBeFocused();
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await open.click();
	await deck.locator("p").last().evaluate(node => { node.textContent = "A longer description from the CMS. ".repeat(90); });
	await expect(deck).not.toHaveAttribute("data-stack");
	await expect(deck.locator("article").first()).toHaveCSS("position", "relative");
	await page.setViewportSize({ width: 320, height: 568 });
	await page.addStyleTag({ content: "html {font-size: 200% !important}" });
	await settle(page);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
	await page.keyboard.press("Escape");
	await expect(open).toBeFocused();
	await expect(open).toBeInViewport();
});

test("forced colors keep the actions and suppress all scroll effects", async ({ page, browserName }) => {
	test.skip(browserName !== "chromium", "Forced-colors emulation is checked in Chromium");
	await page.emulateMedia({ forcedColors: "active" });
	await home(page);
	await scroll(page, 210);
	await expect(page.locator(".lake-voyage")).toHaveCSS("translate", "none");
	await expect(page.locator(".lfw-closing__lines path").first()).toHaveCSS("stroke-dasharray", "none");
	const open = page.locator(".cover-open").first();
	await open.press("Enter");
	await expect(page.locator(".service-cover").first()).toHaveCSS("position", "relative");
	await expect(page.locator(".cover-return").first()).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(open).toBeFocused();
});

test("a cold cover link lands on the right drawing and its dial follows native scrolling", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 940 });
	await page.goto("/#cover-wordpress");
	const sheet = page.locator('[data-cover="cover-wordpress"]');
	await expect(sheet.locator("h2")).toBeFocused();
	await expect(sheet.locator(".lf-btn")).toBeInViewport();
	const dial = sheet.locator(".cover-dial");
	await expect(dial).toBeVisible();
	await settle(page);
	const y = await page.evaluate(() => scrollY);
	const turn = () => dial.evaluate(el => getComputedStyle(el).transform);
	const initial = await turn();
	await scroll(page, y + 330);
	expect(await turn()).not.toBe(initial);
	await scroll(page, y);
	expect(await turn()).toBe(initial);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect.poll(() => dial.evaluate(el => getComputedStyle(el).getPropertyValue("--turn"))).toBe("");
	const fixed = await turn();
	await scroll(page, y + 200);
	expect(await turn()).toBe(fixed);
	await page.keyboard.press("Escape");
	await expect(page.locator("#cover-wordpress .cover-open")).toBeFocused();
	await expect(page.locator("#cover-wordpress")).toBeInViewport();
});

test("each short-phone cover keeps its main service action in view at default text size", async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 568 });
	await home(page);
	const drawings = page.locator(".cover-open");
	for (const [index, id] of ids.entries()) {
		await drawings.nth(index).press("Enter");
		const cover = page.locator('[data-cover="' + id + '"]');
		await expect(cover.locator("h2")).toBeFocused();
		const action = cover.locator(".lf-btn");
		await expect(action).toBeInViewport({ ratio: 1 });
		// Use the layout height. Firefox can return 51.99997 for a 52px box.
		expect(await action.evaluate(el => (el as HTMLElement).offsetHeight)).toBeGreaterThanOrEqual(52);
		await page.keyboard.press("Escape");
		await expect(drawings.nth(index)).toBeFocused();
	}
});

test("a later module finishing cannot move focus off a directly linked cover", async ({ page }) => {
	// Resolve the covers module first. A delayed sibling keeps the native
	// fragment step pending even when an animation frame has already run.
	let release!: () => void;
	const held = new Promise<void>(resolve => { release = resolve; });
	let delayed = false;
	await page.route("**/_astro/HarborLight.*.js", async route => {
		delayed = true;
		await held;
		await route.fallback();
	});
	try {
		await page.goto("/#cover-growth", { waitUntil: "commit" });
		await expect(page.locator(".cover-open")).toHaveCount(4);
		await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
	} finally {
		release();
	}
	await page.waitForLoadState();
	expect(delayed).toBe(true);
	const pageFour = page.locator('[data-cover="cover-growth"]');
	await expect(pageFour.locator("h2")).toBeFocused();
	await expect(pageFour.locator(".lf-btn")).toBeInViewport();
	await page.keyboard.press("Escape");
	await expect(page.locator("#cover-growth .cover-open")).toBeFocused();
});
