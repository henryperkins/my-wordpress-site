import { expect, test } from "@playwright/test";

test("homepage enquiries navigate directly without speculative Worker requests", async ({ page }) => {
	const prefetches: string[] = [];
	page.on("request", request => {
		if (request.headers()["sec-purpose"]?.includes("prefetch")) prefetches.push(request.url());
	});
	const response = await page.goto("/");
	// A missing or empty header allows the edge to inject a rule for every link.
	expect(await response!.headerValue("speculation-rules")).toBe('"/home-speculation.json"');
	const rules = await page.request.get("/home-speculation.json");
	expect(rules.status()).toBe(200);
	expect(rules.headers()["content-type"]).toMatch(/^application\/speculationrules\+json\b/);
	expect(await rules.json()).toEqual({ prefetch: [] });
	const project = page.locator('.lfw-cover a[href="/contact#enquiry"]');
	await project.hover();
	const navigation = page.waitForResponse(r => r.request().isNavigationRequest() && new URL(r.url()).pathname === "/contact");
	await project.click();
	expect((await navigation).status()).toBe(200);
	await expect(page.locator('#enquiry form input[name="name"]')).toBeVisible();
	expect(prefetches).toEqual([]);
});

test("header links, tabs, homepage prints and Services icons keep their distinct scales", async ({ page }) => {
	for (const route of ["/", "/services"]) {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto(route);
		const link = page.locator(".lfw-nav > a, .lfw-nav__btn").first();
		await expect(link).toHaveCSS("font-weight", "700");
		await expect(link).toHaveCSS("font-size", "15px");
		await expect(link).toHaveCSS("line-height", "15px");
		if (route === "/services") await expect(page.locator(".lfw-service-tabs .lf-tab").first()).toHaveCSS("font-weight", "600");
		const path = page.locator(".lfw-path").first();
		for (const width of [1440, 960, 760, 601, 600, 390, 320]) {
			await page.setViewportSize({ width, height: 900 });
			const print = width <= 600 ? Math.min(96, width * .21) : Math.max(80, Math.min(128, width * .1));
			const icon = width <= 760 ? 56 : width <= 960 ? 64 : 80;
			const gap = route === "/" ? (width <= 600 ? 12 : 20) : (width <= 960 ? 20 : 28);
			const art = await path.locator(".lfw-path__icon").boundingBox();
			expect(art!.width, route + " at " + width).toBeCloseTo(route === "/" ? print : icon, 1);
			await expect(path).toHaveCSS("column-gap", gap + "px");
			if (route === "/") await expect(path.locator(".lfw-path__copy")).toHaveCSS("padding-top", "0px");
		}
	}
});

test("the cover keeps a stable sky and window texture on repeat paints", async ({ browser, browserName, baseURL }) => {
	const context = await browser.newContext({
		viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce",
	});
	try {
		const page = await context.newPage();
		await page.goto(`${baseURL}/`);
		await page.evaluate(() => document.fonts.ready);
		const print = page.locator(".lake-print");
		await print.locator("img").evaluate((image: HTMLImageElement) => image.decode());
		const visible = browserName === "webkit" ? ".lake-sheet" : ".lake-tiles";
		const hidden = browserName === "webkit" ? ".lake-tiles" : ".lake-sheet";
		await expect(print.locator(visible + ":visible")).toHaveCount(4);
		await expect(print.locator(hidden + ":visible")).toHaveCount(0);
		const scene = page.locator(".lake-scene");
		const toggle = scene.getByRole("button");
		for (const next of ["night", "day"]) {
			await expect(toggle).toHaveAccessibleName(`Show ${next} view of Chicago`);
			const frame = await print.screenshot({ scale: "device" });
			for (let i = 0; i < 3; i++) {
				const repeat = await print.screenshot({ scale: "device" });
				expect(repeat.equals(frame), `Repeat ${i + 1} before switching to ${next}`).toBe(true);
			}
			await toggle.tap();
		}
		await expect(toggle).toHaveAccessibleName("Show night view of Chicago");
	} finally {
		await context.close();
	}
});

test("the illustrated cover keeps both direct enquiry links on a phone", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/");
	await page.evaluate(() => document.fonts.ready);
	const hero = page.locator(".lfw-cover");
	await expect(hero.locator(".lake-print")).toHaveAttribute("aria-hidden", "true");
	const water = hero.locator(".lake-print img");
	await expect.poll(() => water.evaluate((el: HTMLImageElement) =>
		el.naturalWidth > 0 && new URL(el.currentSrc).pathname.startsWith("/brand/lakefront-ripple-"),
	)).toBe(true);
	await expect(hero.getByRole("heading", { level: 1 })).toBeVisible();
	for (const [label, href] of [
		["Book a consultation", "/consultation#enquiry"],
		["Start a project", "/contact#enquiry"],
	]) {
		const link = hero.getByRole("link", { name: label });
		await expect(link).toHaveAttribute("href", href);
		await expect(link).toBeInViewport({ ratio: 1 });
	}
	// Short screens put the copy first. A full-width action remains available before scrolling.
	await page.setViewportSize({ width: 320, height: 568 });
	await expect(hero.getByRole("link", { name: "Book a consultation" })).toBeInViewport({ ratio: 1 });
	await expect(page.locator("#about .harbor-light")).toHaveAttribute("aria-hidden", "true");
});

test("the Chicago print leaves both actions visible just above the short-screen breakpoint", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 741 });
	await page.goto("/");
	await page.evaluate(() => document.fonts.ready);
	const hero = page.locator(".lfw-cover");
	const project = hero.getByRole("link", { name: "Start a project" });
	for (const width of [320, 350, 360, 375, 390, 601, 768, 801, 820, 900]) {
		await page.setViewportSize({ width, height: 741 });
		await expect(project, String(width)).toBeInViewport({ ratio: 1 });
	}
	await page.setViewportSize({ width: 900, height: 740 });
	const art = hero.locator(".lfw-cover__art");
	expect((await art.boundingBox())!.y).toBeGreaterThan((await project.boundingBox())!.y);
	// Preserve the approved scale on taller screens.
	await page.setViewportSize({ width: 820, height: 1180 });
	expect((await art.boundingBox())!.width).toBe(360);
	await page.setViewportSize({ width: 390, height: 844 });
	expect((await art.boundingBox())?.width).toBeCloseTo(844 * 0.31, 0);
});

test("the Chicago cover keeps both actions in view with System sans on compact screens", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 741 });
	await page.goto("/");
	// Match the public typography on this page without writing any Studio setting.
	await page.evaluate(async () => {
		for (const name of ["--font-body", "--font-display"]) {
			document.documentElement.style.setProperty(name, "system-ui, sans-serif");
		}
		await document.fonts.ready;
	});
	const hero = page.locator(".lfw-cover");
	const art = hero.locator(".lfw-cover__art");
	const actions = hero.locator(".lfw-hero__pair a");
	await expect(actions).toHaveCount(2);
	for (const [width, height] of [[360, 741], [375, 741], [390, 741], [412, 741], [601, 741], [360, 844]]) {
		await page.setViewportSize({ width, height });
		for (const action of await actions.all()) {
			await expect(action, width + " × " + height).toBeInViewport({ ratio: 1 });
		}
		if (width === 360 && height === 741) expect((await art.boundingBox())!.width).toBeCloseTo(169, 0);
	}
	// The larger phone already has room for the original gaps.
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(art).toHaveCSS("margin-top", "16px");
	await expect(hero.locator(".lfw-hero__body")).toHaveCSS("row-gap", "16px");
});

test("the night hosting panel leads with the question and lists backup timing once", async ({ page }) => {
	await page.goto("/");
	const hosting = page.locator('#hosting[data-theme="night"]');
	await expect(hosting.locator(".lf-eyebrow")).toHaveCount(0);
	await expect(hosting.getByRole("heading", { name: "What does hosting include?" })).toHaveCSS("color", "rgb(247, 250, 249)");
	expect((await hosting.innerText()).match(/backups/gi)).toHaveLength(1);
	await expect(hosting.getByText("Daily", { exact: true })).toBeVisible();
});

test("the October consultation heading retains its two lines at 430px", async ({ page }) => {
	await page.setViewportSize({ width: 430, height: 832 });
	await page.goto("/");
	const heading = page.locator("#consultation h2");
	await expect(heading).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	const lines = await heading.evaluate((el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
	expect(lines).toBeCloseTo(2, 1);
});

test("the phone handoff keeps the closing lines and the full footer in their frames", async ({ page, browserName }) => {
	await page.setViewportSize({ width: 430, height: 512 });
	await page.goto("/");
	await page.evaluate(() => document.fonts.ready);
	const closing = page.locator(".lfw-closing");
	await expect(closing.locator("h2")).toHaveCSS("font-family", /Manrope/);
	await expect(closing.locator(".lfw-closing__text")).toHaveCSS("font-family", /Source Sans 3/);
	const lines = await closing.locator(".lfw-closing__text").evaluate((p) => {
		const text = p.firstChild!;
		const rows = new Map<number, string[]>();
		const range = document.createRange();
		for (const word of text.textContent!.matchAll(/\S+/g)) {
			range.setStart(text, word.index);
			range.setEnd(text, word.index + word[0].length);
			const y = Math.round(range.getBoundingClientRect().top);
			if (!rows.has(y)) rows.set(y, []);
			rows.get(y)!.push(word[0]);
		}
		return [...rows.values()].map((row) => row.at(-1));
	});
	expect(lines).toEqual(["through,", "what", "email."]);
	// Firefox preserves 2 × 32.4px and 3 × 27.9px exactly. The October
	// engines quantize the line boxes first and round the section to 512px.
	const height = (await closing.boundingBox())!.height;
	if (browserName === "firefox") expect(height).toBeCloseTo(512.5, 2);
	else expect(Math.round(height)).toBe(512);
	await page.setViewportSize({ width: 430, height: 382 });
	const footer = page.locator("footer.lfw-footer");
	expect(Math.round((await footer.boundingBox())!.height)).toBe(382);
	const links = await footer.getByRole("link").evaluateAll((items) => items.map((a) => a.getBoundingClientRect().toJSON()));
	for (const [index, a] of links.entries()) {
		expect(Math.min(a.width, a.height)).toBeGreaterThanOrEqual(44);
		for (const b of links.slice(index + 1)) {
			expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
		}
	}
});

test("illustrated starting points remain direct links without scripts", async ({ browser, baseURL }) => {
	const context = await browser.newContext({ javaScriptEnabled: false, reducedMotion: "reduce", viewport: { width: 320, height: 720 } });
	try {
		const page = await context.newPage();
		await page.goto(`${baseURL}/`);
		await expect(page.locator(".lake-print")).toBeVisible();
		await expect(page.locator(".lake-switch")).toBeHidden();
		const choices = page.locator(".lfw-paths--prints");
		await expect(choices.getByRole("link")).toHaveCount(4);
		await expect(choices.locator(".route-print[aria-hidden=true]")).toHaveCount(4);
		await expect(choices.getByRole("link", { name: "See growth services" })).toHaveAttribute("href", "/growth");
		const move = choices.getByRole("link", { name: "Move your site to us" });
		await move.focus();
		await expect(move).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(page).toHaveURL(/\/contact\?service=hosting#enquiry$/);
		await expect(page.locator('#enquiry input[data-enquiry-preset="true"]')).toBeChecked();
		await expect(page.locator("#enquiry details")).not.toHaveAttribute("open");
		await expect(page.locator("[data-enquiry-selection]")).toContainText("Your topic (change in project details)");
		await expect(page.locator("[data-enquiry-labels]")).toHaveText("Hosting and care");
	} finally {
		await context.close();
	}
});

test("illustrated topics keep the current position and next destination available to keyboard users", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	const titles = await page.locator(".lfw-paths--prints h3").allTextContents();
	const open = page.getByRole("button", { name: "Show more · " + titles[0].trim(), exact: true });
	await open.press("Enter");
	const topics = page.locator(".service-cover");
	await expect(topics).toHaveCount(4);
	await expect(topics.first().locator("h2")).toBeFocused();
	await expect(topics.first().locator("h2")).toHaveAccessibleDescription("Topic 1 of 4");
	await topics.first().getByRole("button", { name: "Next · " + titles[1].trim(), exact: true }).press("Enter");
	const next = topics.nth(1);
	await expect(next.locator("h2")).toBeFocused();
	await expect(next.locator("h2")).toHaveAccessibleDescription("Topic 2 of 4");
	await expect(next.locator(".cover-prev")).toHaveAccessibleName("Previous · " + titles[0].trim());
	await next.getByRole("button", { name: "All topics" }).press("Enter");
	await expect(open).toBeFocused();
});

test("every illustrated starting point leads to the promised service", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	for (const [name, service, expected] of [
		["Plan a new site", "wordpress", "WordPress Design"],
		["Move your site to us", "hosting", "Hosting"],
		["Talk about your app", "hosting", "Hosting"],
	] as const) {
		await page.goto("/");
		await page.locator(".lfw-paths--prints").getByRole("link", { name }).click();
		await expect(page).toHaveURL(new RegExp("/contact\\?service=" + service + "#enquiry$"));
		await expect(page.locator('#enquiry input[name="needs"]:checked')).toHaveCount(1);
		await expect(page.locator('#enquiry input[name="needs"]:checked')).toHaveValue(expected);
		await expect(page.locator("#enquiry details")).not.toHaveAttribute("open");
		await expect(page.locator("[data-enquiry-labels]")).toHaveText(service === "wordpress" ? "New website or store" : "Hosting and care");
		await expect(page.locator("[data-enquiry-labels]")).toBeInViewport();
		await expect(page.locator("[data-enquiry-context]")).toBeEmpty();
		if (name === "Talk about your app") {
			await page.locator("#enquiry summary").press("Enter");
			await page.locator('#enquiry label').filter({ hasText: /^No$/ }).click();
			await expect(page.locator('#enquiry input[name="platform"]:checked')).toHaveValue("No");
			await expect(page.locator('#enquiry textarea[name="notes"]')).toBeEditable();
		}
	}
	await page.goto("/");
	await page.locator(".lfw-paths--prints").getByRole("link", { name: "See growth services" }).click();
	await expect(page).toHaveURL(/\/growth$/);
	await page.evaluate(() => document.fonts.ready);
	await expect(page.locator("main h1")).toBeInViewport();
	await page.getByRole("link", { name: "Ask about SEO", exact: true }).click();
	await expect(page).toHaveURL(/\/contact\?service=seo#enquiry$/);
	await expect(page.locator('[data-service-key="seo"]')).toBeChecked();
});
