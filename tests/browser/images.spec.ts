import { expect, test, type Locator } from "@playwright/test";

async function expectSuitableSource(image: Locator) {
	await image.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
	const metrics = await image.evaluate(async (element: HTMLImageElement) => {
		// Local Workers can spend several seconds encoding a cold AVIF. Wait
		// for the requested image itself, bounded by the enclosing test.
		await element.decode();
		const { width, height } = element.getBoundingClientRect();
		const originalWidth = Number(element.getAttribute("width"));
		const originalHeight = Number(element.getAttribute("height"));
		// A cover crop may need more pixels than the panel's visible width.
		const required = Math.min(originalWidth, Math.max(width, height * originalWidth / originalHeight) * devicePixelRatio);
		const candidates = element.srcset.split(", ").map((candidate) => Number(candidate.match(/ (\d+)w$/)?.[1])).filter(Boolean).sort((a, b) => a - b);
		// The responsive element reports a density-adjusted naturalWidth. Decode
		// its selected resource alone to measure actual pixels for both the
		// static Chicago print and Cloudflare's negotiated photo variants.
		const selected = new Image();
		selected.src = element.currentSrc;
		await selected.decode();
		return {
			loaded: element.complete && element.naturalWidth > 0,
			width, height, required,
			selected: selected.naturalWidth,
			budget: candidates.find((candidate) => candidate >= required - 1) ?? originalWidth,
		};
	});
	expect(metrics.loaded).toBe(true);
	expect(metrics.width).toBeGreaterThan(0);
	// Browser selection can trade a little density for bandwidth or choose the
	// next candidate. Bound that discretion without assuming an exact UA choice.
	expect(metrics.selected, `source preserves detail in ${metrics.width} × ${metrics.height} panel`).toBeGreaterThanOrEqual(metrics.required * 0.9 - 1);
	expect(metrics.selected, "source stays within the responsive image budget").toBeLessThanOrEqual(metrics.budget * 1.35);
}

for (const [width, density] of [[390, 1], [700, 1], [930, 1], [1440, 1], [930, 2], [1440, 2]] as const) {
	test(`photos preserve crop detail without oversized sources at ${width}px and ${density}x`, async ({ browser, baseURL }) => {
		for (const [path, selectors] of [
			// The home concept has one photo, the hero's; its other sections are photo-free variants.
			["/", [".lfw-hero img"]],
			["/services#wordpress", [".lfw-panel.is-active .lfw-panel__media img"]],
			["/consultation", [".lfw-product__media img"]],
			["/contact", [".lfw-aside__img img"]],
			["/blog", [".lfw-featured__media img", ".lfw-postcard .lf-card__media img"]],
		] as const) {
			// Isolate the HTTP cache: another layout can need a wider copy of the same photo.
			const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: density, reducedMotion: "reduce" });
			try {
				const page = await context.newPage();
				await page.goto(`${baseURL}${path}`);
				await page.evaluate(() => document.fonts.ready);
				for (const selector of selectors) await expectSuitableSource(page.locator(selector).first());
				if (path === "/blog") {
					// A CTA band is optional CMS content on the listing.
					const band = page.locator(".lfw-band img").first();
					if (await band.count()) await expectSuitableSource(band);
					const article = await page.locator(".lfw-featured").getAttribute("href");
					await page.goto(`${baseURL}${article}`);
					await expectSuitableSource(page.locator(".lfw-article__hero img"));
				}
			} finally {
				await context.close();
			}
		}
	});
}


for (const javaScriptEnabled of [true, false]) {
	test(`footer logo renders ${javaScriptEnabled ? "with" : "without"} JavaScript`, async ({ browser, baseURL }) => {
		// The light footer uses the colour artwork, the same files the header loads first.
		const context = await browser.newContext({ javaScriptEnabled, viewport: { width: 390, height: 844 } });
		try {
			const page = await context.newPage();
			await page.goto(`${baseURL}/`);
			// With page scripts disabled Firefox can report the loaded status
			// but never resolve document.fonts.ready in the page context.
			await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe("loaded");
			const footer = page.locator(".lfw-footer__brand");
			expect(await footer.evaluate((element) => element.getBoundingClientRect().top)).toBeGreaterThan(3 * 844);
			await footer.evaluate((element) => element.scrollIntoView({ behavior: "instant" }));
			const images = await footer.locator("img").all();
			expect(images).toHaveLength(2);
			for (const image of images) {
				await expect(image).toHaveAttribute("src", /^\/brand\/lakefront-(crest|wordmark)\.svg$/);
				await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
			}
			await expect.poll(() => images[0].evaluate((image: HTMLImageElement) => image.currentSrc)).toMatch(/\/brand\/lakefront-crest-44(?:-2x)?\.webp$/);
			await expect(footer.getByRole("link", { name: /home/ })).toBeVisible();
		} finally {
			await context.close();
		}
	});
}

test("decorative hero and thumbnail images have empty alt text", async ({ page }) => {
	await page.goto("/");
	await expect(page.locator(".lfw-hero--wave img")).toHaveAttribute("alt", "");

	await page.goto("/blog");
	await expect(page.locator(".lfw-postcard img").first()).toHaveAttribute("alt", "");
	await expect(page.locator(".lfw-featured__media img")).toHaveAttribute("alt", "");

	await page.goto("/missing-visual-test-page");
	await expect(page.locator(".lfw-404__img")).toHaveAttribute("alt", "");
});

test("the on-page optimization guide shares and renders its worked example", async ({ page }) => {
	await page.goto("/blog/on-page-optimization");
	const cover = page.getByRole("img", { name: /The title tag says Bike repair in Chicago/ });
	await expect(cover).toBeVisible();
	await expectSuitableSource(cover);
	await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/images\/on-page-example\.webp$/);
});
