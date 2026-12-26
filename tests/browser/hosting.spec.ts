import { expect, test } from "@playwright/test";

function relativeLuminance(rgb: string) {
	const [red, green, blue] = rgb.match(/[\d.]+/g)!.map((value) => {
		const channel = Number(value) / 255;
		return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

test("managed hosting explains ongoing care and opens a written hosting enquiry without scripts", async ({ browser, baseURL }) => {
	const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
	try {
		await page.goto(baseURL + "/hosting");
		const intro = page.locator("#managed-hosting");
		await expect(page.locator("main h1")).toHaveText("Who looks after my site after launch?");
		await expect(intro.locator(".lfw-lead")).toContainText("Henry looks after your WordPress site");
		await expect(intro.locator("h2")).toHaveText(["WordPress updates", "Daily backups", "24/7 monitoring"]);
		await expect(intro.locator("li p")).toHaveText([/security fixes/, /Jetpack .*restore/, /New Relic alerts us/]);
		await expect(intro.locator(".harbor-light")).toHaveAttribute("aria-hidden", "true");
		await expect(page.locator("#apps .lfw-offer")).toBeVisible();
		await expect(page.locator("#apps a")).toHaveText("Tell us about your app");
		await expect(page.locator(".lfw-offer .lfw-card-benefit")).toHaveCount(0);
		await expect(page.locator("#hosting")).toContainText("99.9% of the time");
		await expect(page.locator("#hosting")).not.toContainText(/CDN|DDoS|SSL|reverse proxy/);
		await expect(page.locator("#management")).toBeVisible();
		const action = intro.getByRole("link", { name: "Discuss my hosting" });
		await expect(action).toHaveAttribute("href", "/contact?service=hosting#enquiry");
		await action.click();
		await expect(page.locator("[data-service-key=hosting]")).toBeChecked();
	} finally {
		await page.close();
	}
});

test("the hosting light stacks above the copy on phones and the action reflows at double text", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/hosting");
	const intro = page.locator("#managed-hosting");
	await expect(intro.locator(".harbor-sweep")).toHaveCSS("animation-name", "none");
	await intro.evaluate(() => document.fonts.ready);
	const action = intro.getByRole("link");
	for (const width of [1280, 761, 760, 390, 320]) {
		await page.setViewportSize({ width, height: 844 });
		const light = (await intro.locator(".harbor-light").boundingBox())!;
		const title = (await intro.locator("h1").boundingBox())!;
		if (width <= 760) expect(light.y + light.height).toBeLessThan(title.y);
		else expect(light.x + light.width).toBeLessThan(title.x);
		if (width === 390) await expect(action).toBeInViewport({ ratio: 1 });
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
	}
	await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
	await action.focus();
	await expect(action).toBeFocused();
	await expect(action).toBeInViewport({ ratio: 1 });
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
	expect(await action.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
});

test("hosting offers keep the copy, whole button and arrow inside the card", async ({ page }) => {
	for (const width of [320, 390]) {
		await page.setViewportSize({ width, height: 844 });
		await page.goto("/hosting");
		await page.evaluate(() => document.fonts.ready);
		const offers = page.locator("main .lfw-offer");
		expect(await offers.count()).toBeGreaterThan(0);
		// Keep testing older, longer labels on existing CMS pages.
		await offers.first().locator(".lf-btn__label").evaluate((label) => { label.textContent = "Request an app assessment"; });
		for (const scale of [1, 2]) {
			if (scale === 2) {
				await offers.evaluateAll((items) => {
					const elements = items.flatMap((item) => [...item.querySelectorAll<HTMLElement>("*")].filter((e) => !e.closest("svg")));
					const sizes = elements.map((e) => parseFloat(getComputedStyle(e).fontSize));
					elements.forEach((e, index) => { e.style.fontSize = (sizes[index] * 2) + "px"; });
				});
			}
			const failures = await offers.evaluateAll((items) => items.flatMap((item) => {
				const column = item.getBoundingClientRect();
				const link = item.querySelector("a.lf-btn")!;
				const button = link.getBoundingClientRect();
				const arrow = link.querySelector(".lf-btn__icon-r")!.getBoundingClientRect();
				const failures: string[] = [];
				if (button.left < column.left - 1 || button.right > column.right + 1) failures.push("button extends past its column");
				for (const e of item.querySelectorAll("h2, p, .lf-btn__label")) {
					const range = document.createRange();
					range.selectNodeContents(e);
					for (const rect of range.getClientRects()) {
						if (rect.left < column.left - 1 || rect.right > column.right + 1) failures.push(e.textContent || "copy");
						if (link.contains(e) && (rect.top < button.top - 1 || rect.bottom > button.bottom + 1 || rect.right > arrow.left)) {
							failures.push("button label overlaps the arrow or escapes vertically");
						}
					}
				}
				if (arrow.right > button.right || arrow.bottom > button.bottom) failures.push("arrow extends past button");
				return failures;
			}));
			expect(failures, "hosting offers at " + width + "px and " + scale * 100 + "% text").toEqual([]);
			const wordLines = await offers.first().locator(".lf-btn__label").evaluate((label) => {
				const text = label.firstChild!;
				const start = text.textContent!.indexOf("assessment");
				const word = document.createRange();
				word.setStart(text, start);
				word.setEnd(text, start + "assessment".length);
				return word.getClientRects().length;
			});
			expect(wordLines, "the enlarged label can wrap between whole words").toBe(1);
		}
	}
});

test("desktop offer paragraphs keep a comfortable reading width", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/hosting");
	await page.evaluate(() => document.fonts.ready);
	const paragraphs = page.locator(".lfw-offer__copy > .lfw-p");
	expect(await paragraphs.count()).toBeGreaterThan(0);
	const widths = await paragraphs.evaluateAll((items) => items.map((item) => {
		const style = getComputedStyle(item);
		const canvas = document.createElement("canvas").getContext("2d")!;
		canvas.font = [style.fontWeight, style.fontSize, style.fontFamily].join(" ");
		return item.getBoundingClientRect().width / canvas.measureText("0").width;
	}));
	for (const width of widths) expect(width).toBeLessThanOrEqual(65.1);
});

test("a failed tab module leaves every specification visible and the header operable", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	let blocked = 0;
	await page.route(/\/(?:SpecTabs\.astro|tabs\.(?:ts|[^/]+\.js))(?:[._?]|$)/, async (route) => {
		if (route.request().resourceType() !== "script") return route.continue();
		blocked++;
		await route.abort("failed");
	});
	await page.goto("/hosting#e-commerce");
	expect(blocked).toBeGreaterThan(0);
	const groups = page.locator(".lfw-specs");
	expect(await groups.count()).toBeGreaterThan(1);
	for (const group of await groups.all()) {
		await expect(group.locator(".lfw-specs__group")).toBeVisible();
		const cardCount = await group.locator(".lfw-card-title").count();
		expect(cardCount).toBeGreaterThan(0);
		await expect(group.locator(".lfw-card-title:visible")).toHaveCount(cardCount);
	}
	await expect(page.locator("[data-tabs] [role=tablist]")).toBeHidden();
	const menu = page.locator(".lfw-menu");
	await menu.click();
	await expect(menu).toHaveAttribute("aria-expanded", "true");
});

test("fresh and same-page fragments leave the entire tab strip below the header", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }, { width: 844, height: 390 }]) {
		await page.setViewportSize(viewport);
		await page.goto("about:blank");
		await page.goto("/hosting#e-commerce");
		await page.evaluate(() => document.fonts.ready);
		for (const id of ["e-commerce", "management"]) {
			if (id === "management") await page.evaluate(() => { location.hash = "management"; });
			await expect(page.getByRole("tab", { selected: true })).toHaveAttribute("aria-controls", id);
			const clearance = await page.getByRole("tablist").evaluate((list) => {
				const header = document.querySelector("[data-header]")!;
				const covered = getComputedStyle(header).position === "sticky" ? header.getBoundingClientRect().bottom : 0;
				return list.getBoundingClientRect().top - covered;
			});
			expect(clearance).toBeGreaterThanOrEqual(12);
			expect(clearance).toBeLessThanOrEqual(20);
		}
	}
});

test("reduced-motion navigation lands below the header during a viewport change", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/hosting");
	await page.evaluate(() => document.fonts.ready);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.evaluate(() => { location.hash = "e-commerce"; });
	await expect(page.getByRole("tab", { selected: true })).toHaveAttribute("aria-controls", "e-commerce");
	const strip = page.getByRole("tablist");
	await expect(strip).toHaveCSS("transition-duration", "0s");
	const clearance = await strip.evaluate(async (list) => {
		// Read after the resized layout has painted, when an early scroll adjustment would be lost.
		await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
		return list.getBoundingClientRect().top - document.querySelector("[data-header]")!.getBoundingClientRect().bottom;
	});
	expect(clearance).toBeGreaterThanOrEqual(12);
	expect(clearance).toBeLessThanOrEqual(20);
});

test("the selected tab stays marked when keyboard focus moves into the panel", async ({ page }) => {
	await page.goto("/hosting");
	const selected = page.getByRole("tab", { selected: true });
	await selected.focus();
	await page.keyboard.press("ArrowRight");
	await expect(selected).toHaveText("Management");
	await page.keyboard.press("Tab");
	await expect(page.getByRole("tabpanel")).toBeFocused();
	await expect(selected).toHaveCSS("text-decoration-line", "underline");
	await expect(selected).toHaveCSS("text-decoration-thickness", "2px");
	await expect(page.getByRole("tab", { selected: false }).first()).toHaveCSS("text-decoration-line", "none");
	for (const theme of ["light", "night"]) {
		await selected.evaluate((tab, theme) => { tab.closest("[data-tabs]")!.setAttribute("data-theme", theme); }, theme);
		await expect.poll(async () => {
			const colors = await selected.evaluate((tab) => {
				const tray = tab.closest("[role=tablist]")!;
				return {
					marker: getComputedStyle(tab).textDecorationColor,
					fill: getComputedStyle(tray.querySelector(".lf-tabs__ink")!).backgroundColor,
					tray: getComputedStyle(tray).backgroundColor,
				};
			});
			const mark = relativeLuminance(colors.marker);
			const contrast = [colors.fill, colors.tray].map((background) => {
				const surface = relativeLuminance(background);
				return (Math.max(mark, surface) + 0.05) / (Math.min(mark, surface) + 0.05);
			});
			return Math.min(...contrast);
		}, { message: theme + " selection contrast after the palette transition" }).toBeGreaterThanOrEqual(3);
	}
});

test("hosting names no support system, and its three management cards share one row", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto("/hosting#management");
	const cards = page.locator("#management .lf-card");
	await expect(cards).toHaveCount(3);
	const tops = await cards.evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top)));
	expect(new Set(tops).size).toBe(1);
	await expect(page.locator("main")).not.toContainText("Zendesk");
});
