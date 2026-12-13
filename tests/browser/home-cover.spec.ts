import { expect, test } from "@playwright/test";

test("the illustrated cover keeps both direct enquiry links on a phone", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/");
	await page.evaluate(() => document.fonts.ready);
	const hero = page.locator(".lfw-cover");
	await expect(hero.locator(".lake-print")).toHaveAttribute("aria-hidden", "true");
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
		await expect(choices.getByRole("link", { name: "See growth services" })).toHaveAttribute("href", "/services#growth");
		const move = choices.getByRole("link", { name: "Move your site to us" });
		await move.focus();
		await expect(move).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(page).toHaveURL(/\/contact\?service=hosting#enquiry$/);
		await expect(page.locator('#enquiry input[data-enquiry-preset="true"]')).toBeChecked();
	} finally {
		await context.close();
	}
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
		if (name === "Talk about your app") {
			await page.locator('#enquiry label').filter({ hasText: /^No$/ }).click();
			await expect(page.locator('#enquiry input[name="platform"]:checked')).toHaveValue("No");
			await expect(page.locator('#enquiry textarea[name="notes"]')).toBeEditable();
		}
	}
	await page.goto("/");
	await page.locator(".lfw-paths--prints").getByRole("link", { name: "See growth services" }).click();
	await expect(page).toHaveURL(/\/services#growth$/);
	await page.evaluate(() => document.fonts.ready);
	await expect(page.locator("#growth")).toBeInViewport();
	await page.locator("#growth").getByRole("link", { name: "Explore SEO" }).click();
	await expect(page).toHaveURL(/\/services#seo$/);
	await expect(page.locator("#seo")).toBeVisible();
});
