import { expect, test, type Page } from "@playwright/test";

async function expectTouchNavigation(page: Page) {
	const sizes = await page.locator(".lfw-tools .lf-iconbtn, .lfw-menu, .lfw-footer ul a, .lfw-footer__base a").evaluateAll((elements) =>
		elements.filter((element) => element.getClientRects().length > 0).map((element) => {
			const { width, height } = element.getBoundingClientRect();
			return { label: element.getAttribute("aria-label") || element.textContent, width, height };
		}),
	);
	expect(sizes.length).toBeGreaterThan(1);
	for (const target of sizes) {
		expect(target.width, `${target.label} hit-area width`).toBeGreaterThanOrEqual(44);
		expect(target.height, `${target.label} hit-area height`).toBeGreaterThanOrEqual(44);
	}
	const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
	expect(overflow, "navigation and page remain within the viewport").toBeLessThanOrEqual(1);
}

test("touch navigation fits phone and tablet orientations and wide touch screens", async ({ browser, baseURL }) => {
	const context = await browser.newContext({ hasTouch: true, viewport: { width: 320, height: 844 }, reducedMotion: "reduce" });
	try {
		const page = await context.newPage();
		await page.goto(`${baseURL}/`);
		await page.evaluate(() => document.fonts.ready);
		for (const viewport of [{ width: 320, height: 844 }, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1440, height: 900 }]) {
			await page.setViewportSize(viewport);
			await expectTouchNavigation(page);
		}
		// The added area below the text activates the link on touch too.
		const privacy = page.locator('.lfw-footer__base a[href="/privacy"]');
		const bounds = await privacy.boundingBox();
		await privacy.tap({ position: { x: 8, y: bounds!.height - 3 } });
		await expect(page).toHaveURL(/\/privacy$/);
	} finally {
		await context.close();
	}
});

test("narrow navigation retains usable touch links without JavaScript", async ({ browser, baseURL }) => {
	const context = await browser.newContext({ javaScriptEnabled: false, hasTouch: true, viewport: { width: 320, height: 844 }, reducedMotion: "reduce" });
	try {
		const page = await context.newPage();
		await page.goto(`${baseURL}/`);
		await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe("loaded");
		await expect(page.getByRole("navigation", { name: "Menu", exact: true })).toBeVisible();
		await expectTouchNavigation(page);
		const privacy = page.locator('.lfw-footer__base a[href="/privacy"]');
		const bounds = await privacy.boundingBox();
		await privacy.tap({ position: { x: 8, y: bounds!.height - 3 } });
		await expect(page).toHaveURL(/\/privacy$/);
	} finally {
		await context.close();
	}
});

test("at double text size the article help card and its consultation link fit the screen", async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 720 });
	await page.goto("/blog/on-page-optimization");
	await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
	await page.evaluate(() => document.fonts.ready);
	const help = page.getByRole("complementary", { name: "Get help" });
	const action = help.getByRole("link", { name: "Book a consultation" });
	await expect(action).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	const button = await action.boundingBox();
	const card = await help.boundingBox();
	expect(button!.x + button!.width).toBeLessThanOrEqual(card!.x + card!.width);
	expect(await action.evaluate((a) => a.scrollWidth <= a.clientWidth)).toBe(true);
});

test("enlarged menu labels keep the consultation wording and AI disclosure readable", async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await page.goto("/");
	await page.locator("[data-menu-toggle]").click();
	const panel = page.locator("[data-mobile-nav]");
	await panel.evaluate(async (nav) => {
		await document.fonts.ready;
		const rows = [nav, ...nav.querySelectorAll<HTMLElement>("a, span, div")];
		const sizes = rows.map((el) => parseFloat(getComputedStyle(el).fontSize));
		rows.forEach((el, i) => { el.style.fontSize = sizes[i] * 2 + "px"; });
	});
	const label = panel.locator(".lfw-mobile__consult > span:not(.lf-icon)").first();
	expect(await label.evaluate((el) => {
		const range = document.createRange();
		range.selectNodeContents(el);
		return range.getClientRects().length;
	})).toBeLessThanOrEqual(2);
	await expect(panel.getByRole("link", { name: "Talk with Alex" })).toHaveAccessibleDescription("AI assistant");
	expect(await panel.evaluate((nav) => nav.scrollWidth <= nav.clientWidth)).toBe(true);
});

test("consultation summary, legal date and footer reflow with enlarged text", async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 844 });
	for (const path of ["/consultation", "/privacy"]) {
		await page.goto(path);
		await page.evaluate(() => document.fonts.ready);
		// A controlled text-size stress check, distinct from browser page zoom.
		await page.evaluate(() => {
			const elements = new Set<HTMLElement>();
			for (const region of document.querySelectorAll<HTMLElement>(".lfw-product__summary, .lfw-legal-meta, .lfw-footer")) {
				elements.add(region);
				for (const element of region.querySelectorAll<HTMLElement>("*")) if (!element.closest("svg")) elements.add(element);
			}
			const originalSizes = [...elements].map((element) => ({ element, size: parseFloat(getComputedStyle(element).fontSize) }));
			for (const { element, size } of originalSizes) element.style.fontSize = `${size * 2}px`;
		});
		const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
		expect(overflow, `${path} remains readable without horizontal scrolling`).toBeLessThanOrEqual(1);
		const regions = await page.locator(".lfw-product__summary, .lfw-legal-meta .lf-badge, .lfw-footer ul a, .lfw-footer__base a").evaluateAll((elements) => elements.map((element) => {
			const { left, right } = element.getBoundingClientRect();
			return { text: element.textContent, left, right };
		}));
		for (const region of regions) {
			expect(region.left, `${region.text} left edge`).toBeGreaterThanOrEqual(0);
			expect(region.right, `${region.text} right edge`).toBeLessThanOrEqual(320);
		}
	}
});

test.describe("legal pages at 200% text size", () => {
	test.use({ viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true });

	for (const path of ["/privacy", "/terms"]) {
		test(`${path} keeps the contact email within the reading column`, async ({ page }) => {
			await page.goto(path);
			await page.evaluate(() => document.fonts.ready);
			const email = page.locator('.lfw-legal__body a[href^="mailto:"]').last();
			await expect(email).toBeVisible();
			const originalSize = await email.evaluate((link) => parseFloat(getComputedStyle(link).fontSize));
			await page.addStyleTag({ content: "html { font-size: 200% !important; }" });

			const metrics = await email.evaluate((link) => {
				const column = link.closest(".lfw-legal__body")!.getBoundingClientRect();
				const range = document.createRange();
				range.selectNodeContents(link);
				return {
					fontSize: parseFloat(getComputedStyle(link).fontSize),
					viewportWidth: document.documentElement.clientWidth,
					pageWidth: document.documentElement.scrollWidth,
					textFits: [...range.getClientRects()].every(({ left, right }) => left >= column.left && right <= column.right),
				};
			});

			expect(metrics.fontSize).toBe(originalSize * 2);
			expect(metrics.viewportWidth).toBe(320);
			expect(metrics.pageWidth, "the page needs no sideways scrolling").toBe(320);
			expect(metrics.textFits, "the complete email stays inside the article").toBe(true);
		});
	}
});

test("the home page reflows with enlarged text", async ({ page }) => {
	for (const width of [320, 390]) {
		await page.setViewportSize({ width, height: 844 });
		await page.goto("/");
		await page.evaluate(() => document.fonts.ready);
		// The same text-size stress check as above, over the whole page: highlighted heading words and step numbers
		// must wrap or grow instead of running off the side.
		await page.evaluate(() => {
			const elements = [...document.querySelectorAll<HTMLElement>("main *")].filter((element) => !element.closest("svg"));
			const originalSizes = elements.map((element) => ({ element, size: parseFloat(getComputedStyle(element).fontSize) }));
			for (const { element, size } of originalSizes) element.style.fontSize = `${size * 2}px`;
		});
		const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
		expect(overflow, `the home page at ${width}px with text at 200% needs no horizontal scrolling`).toBeLessThanOrEqual(1);
		const collisions = await page.locator(".lfw-stepsplit__step").evaluateAll((steps) => steps.flatMap((step) => {
			const number = step.querySelector(".lfw-stepsplit__n")?.getBoundingClientRect();
			const title = step.querySelector(".lfw-stepsplit__title")?.getBoundingClientRect();
			return number && title && number.right > title.left ? [step.textContent?.trim().slice(0, 30)] : [];
		}));
		expect(collisions, "step numbers stay clear of their titles").toEqual([]);
	}
});
