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

test("enlarged desktop links remain visible with scripts disabled", async ({ browser, baseURL }) => {
	const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1081, height: 840 } });
	try {
		const page = await context.newPage();
		await page.goto(`${baseURL}/contact`);
		await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe("loaded");
		await page.evaluate(() => {
			const text = [...document.querySelectorAll<HTMLElement>(".lfw, header, header a, header .lf-btn__label")];
			const sizes = text.map((el) => parseFloat(getComputedStyle(el).fontSize));
			text.forEach((el, i) => { el.style.fontSize = sizes[i] * 2 + "px"; });
		});
		const header = page.getByRole("banner");
		await expect(header.getByRole("link", { name: "Request a consultation" })).toBeInViewport({ ratio: 1 });
		await expect(header.getByRole("link", { name: "Growth" })).toBeInViewport({ ratio: 1 });
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1081);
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
	const action = help.getByRole("link", { name: "Request a consultation" });
	await expect(action).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	const button = await action.boundingBox();
	const card = await help.boundingBox();
	expect(button!.x + button!.width).toBeLessThanOrEqual(card!.x + card!.width);
	expect(await action.evaluate((a) => a.scrollWidth <= a.clientWidth)).toBe(true);
});

test("the published actions and contact choices wrap at word boundaries with doubled text", async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 820 });
	for (const [path, selector] of [
		["/", ".lfw-cover .lf-btn__label, [data-alex-start] .lf-btn__label"],
		["/blog/on-page-optimization", ".lfw-help .lf-btn__label"],
		["/consultation", ".lfw-form__foot .lf-btn__label"],
		["/contact", ".lf-choice__label, .lf-choice__desc"],
	]) {
		await page.goto(path);
		await page.addStyleTag({ content: "html { font-size: 200% !important }" });
		await page.evaluate(() => document.fonts.ready);
		if (path === "/contact") await page.locator("#enquiry summary").press("Enter");
		const labels = page.locator(selector);
		await expect(labels.first()).toBeVisible();
		const split = await labels.evaluateAll((elements) => {
			const range = document.createRange();
			const words: string[] = [];
			for (const el of elements) {
				const text = el.firstChild!;
				for (const word of text.textContent!.matchAll(/[a-z]+/gi)) {
					range.setStart(text, word.index);
					range.setEnd(text, word.index + word[0].length);
					if (range.getClientRects().length > 1) words.push(word[0]);
				}
			}
			return words;
		});
		expect(split, path).toEqual([]);
	}
});

test("the closed timeline fits at narrow widths and with user text spacing", async ({ page }) => {
	await page.goto("/contact");
	await page.locator("#enquiry summary").press("Enter");
	for (const [width, css] of [
		[320, "html { font-size: 200% !important }"],
		[961, "body, body * { letter-spacing: .12em !important; word-spacing: .16em !important; line-height: 1.5 !important }"],
	] as const) {
		await page.setViewportSize({ width, height: 820 });
		const override = await page.addStyleTag({ content: css });
		await page.evaluate(() => document.fonts.ready);
		const fits = await page.locator('select[name="timeline"]').evaluate((select: HTMLSelectElement) => {
			const style = getComputedStyle(select);
			const space = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
			const canvas = document.createElement("canvas").getContext("2d")!;
			canvas.font = style.font;
			canvas.letterSpacing = style.letterSpacing;
			canvas.wordSpacing = style.wordSpacing;
			return Array.from(select.options).every((item) => canvas.measureText(item.text).width <= space);
		});
		expect(fits, String(width)).toBe(true);
		await override.evaluate((el) => el.remove());
	}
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

test("a long search and its recovery links fit at 320px with doubled text", async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	const query = "z".repeat(200);
	await page.goto("/search?q=" + query);
	await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
	await expect(page.getByRole("searchbox")).toHaveValue(query);
	await expect(page.locator(".lfw-empty h2")).toHaveAccessibleName(`No results for “${query}”`);
	await expect(page.locator(".lfw-empty a[href='/contact#enquiry']")).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("all page text follows a doubled browser font size at 390px", async ({ page, browserName }) => {
	test.skip(browserName !== "chromium", "Changing the browser default font size requires CDP.");
	await page.setViewportSize({ width: 390, height: 844 });
	const session = await page.context().newCDPSession(page);
	const textSizes = () => page.evaluate(() => {
		const sizes: { text: string; size: number }[] = [];
		const text = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
		while (text.nextNode()) {
			const element = text.currentNode.parentElement!;
			const label = text.currentNode.textContent!.trim();
			if (label && !element.closest("script, style, template, noscript") && element.checkVisibility({ checkVisibilityCSS: true })) {
				sizes.push({ text: label.slice(0, 40), size: parseFloat(getComputedStyle(element).fontSize) });
			}
		}
		return sizes;
	});
	for (const path of ["/", "/services", "/hosting", "/search"]) {
		await session.send("Page.setFontSizes", { fontSizes: { standard: 16 } });
		await page.goto(path);
		const usual = await textSizes();
		await session.send("Page.setFontSizes", { fontSizes: { standard: 32 } });
		await page.reload();
		await expect(page.locator("html")).toHaveCSS("font-size", "32px");
		const doubled = await textSizes();
		expect(doubled.map(({ text }) => text)).toEqual(usual.map(({ text }) => text));
		// Fluid headings stop short of double, where the viewport sets part of their size. Fixed text doesn't grow at all.
		const left = usual.filter(({ size }, i) => doubled[i].size < size * 1.5);
		expect(left, `text on ${path} that ignores the browser font size`).toEqual([]);
		expect(await page.evaluate(() => document.documentElement.scrollWidth), `${path} fits`).toBeLessThanOrEqual(390);
	}
});

test("a long web address in an article breaks instead of widening a phone's page", async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 844 });
	await page.goto("/blog/on-page-optimization");
	await page.evaluate(() => {
		document.querySelector(".lfw-prose")!.insertAdjacentHTML("beforeend", "<p>https://docs.example.com/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgVE2upms/edit</p>");
	});
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

for (const path of ["/blog/on-page-optimization", "/privacy", "/terms", "/consultation", "/services", "/search?q=hosting"]) {
	test(`no line of running text passes 85 characters on ${path}`, async ({ page }) => {
		// Only text is measured, and photos are slow through the local image resizer.
		await page.route("**/cdn-cgi/image/**", (route) => route.abort());
		await page.goto(path);
		await page.evaluate(async () => {
			// The sample article and consultation intro are short, so give each a full paragraph to measure.
			const paragraph = "Say what the page offers and which area you serve. ".repeat(12);
			document.querySelector(".lfw-prose")?.insertAdjacentHTML("beforeend", `<p>${paragraph}</p>`);
			document.querySelector(".lfw-product__summary")?.insertAdjacentHTML("beforeend", `<p class="lfw-lead">${paragraph}</p>`);
			await document.fonts.ready;
		});
		for (const width of [768, 1280]) {
			await page.setViewportSize({ width, height: 900 });
			const long = await page.evaluate(() => {
				const range = document.createRange();
				return [...document.querySelectorAll("main p, main li, .lfw-alex p")].filter((block) => block.textContent!.length > 85 && block.getClientRects().length > 0).flatMap((block) => {
					const lines = new Map<number, number>();
					const text = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
					while (text.nextNode()) {
						for (let i = 0; i < text.currentNode.textContent!.length; i++) {
							range.setStart(text.currentNode, i);
							range.setEnd(text.currentNode, i + 1);
							const { bottom, height } = range.getBoundingClientRect();
							if (height > 0) lines.set(Math.round(bottom), (lines.get(Math.round(bottom)) ?? 0) + 1);
						}
					}
					const longest = Math.max(0, ...lines.values());
					return longest > 85 ? [`${longest} characters in "${block.textContent!.trim().slice(0, 40)}"`] : [];
				});
			});
			expect(long, `at ${width}px`).toEqual([]);
		}
	});
}

for (const [width, section] of [[1280, 96], [390, 64]] as const) {
	test(`the blog keeps single gaps above posts and article text, and padding inside coloured bands, at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto("/blog");
		const list = await page.evaluate(() => {
			// An editor can put a night section straight after the posts. Its content must stay clear of its edge there too.
			document.querySelector(".lfw-bloglist-sec")!.insertAdjacentHTML("afterend", '<div class="lfw-blocks"><section class="lfw-section" data-theme="night"><div>Night</div></section></div>');
			const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
			return {
				filtersToPosts: Math.round(box(".lfw-featured").top - box(".lfw-chips").bottom),
				nightEdgeToContent: Math.round(box(".lfw-bloglist-sec + .lfw-blocks section > div").top - box(".lfw-bloglist-sec + .lfw-blocks section").top),
			};
		});
		await page.goto("/blog/on-page-optimization");
		const article = await page.evaluate(() => {
			const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
			return {
				photoToText: Math.round(box(".lfw-prose").top - box(".lfw-article__hero").bottom),
				relatedEdgeToHeading: Math.round(box(".lfw-related .lfw-sechead").top - box(".lfw-related").top),
				cardsToRelatedEdge: Math.round(box(".lfw-related").bottom - box(".lfw-related .lfw-postgrid").bottom),
			};
		});
		expect({ ...list, ...article }).toEqual({
			filtersToPosts: 48,
			nightEdgeToContent: section,
			photoToText: 56,
			relatedEdgeToHeading: section,
			cardsToRelatedEdge: section,
		});
	});
}

for (const [path, width, selector] of [
	["/", 390, ".lfw-go:not(.lfw-go--stretch)"],
	["/blog", 390, ".lfw-chips a"],
	["/search?q=hosting", 390, ".lfw-result__title"],
	["/search?q=zzzz", 390, ".lfw-empty a"],
	["/contact", 390, ".lfw-contact-list a"],
	["/privacy", 1180, ".lfw-toc li a"],
] as const) {
	test(`touch targets for ${selector} on ${path} are at least 44px at ${width}px`, async ({ browser, baseURL }) => {
		const context = await browser.newContext({ baseURL, hasTouch: true, isMobile: true, reducedMotion: "reduce", viewport: { width, height: 844 } });
		try {
			const page = await context.newPage();
			await page.goto(path);
			await page.evaluate(() => document.fonts.ready);
			const links = page.locator(selector).filter({ visible: true });
			await expect(links.first()).toBeVisible();
			// Step out from the centre until something else answers. This measures the real target, not the link's box.
			const small = await links.evaluateAll((elements) => elements.flatMap((link) => {
				link.scrollIntoView({ block: "center", behavior: "instant" });
				const box = link.getBoundingClientRect();
				const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
				const reach = (dx: number, dy: number) => {
					let step = 0;
					while (step < 60 && link.contains(document.elementFromPoint(x + dx * (step + .5), y + dy * (step + .5)))) step += .5;
					return step;
				};
				const [width, height] = [reach(-1, 0) + reach(1, 0), reach(0, -1) + reach(0, 1)];
				return width < 43.5 || height < 43.5 ? [`${link.textContent?.trim()} ${width} × ${height}`] : [];
			}));
			expect(small).toEqual([]);
			expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
		} finally {
			await context.close();
		}
	});
}
