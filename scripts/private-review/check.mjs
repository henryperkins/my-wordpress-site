// Point only at local.mjs. This runner never submits to a deployed site.
import { chromium, webkit, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const port = Number(process.env.REVIEW_TEST_PORT || 4340);
const baseURL = "http://127.0.0.1:" + port;
const shots = process.env.REVIEW_SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const areas = ["/", "/services", "/hosting", "/consultation", "/contact", "/privacy", "/terms", "/search", "/review"];
const projects =
	process.argv[2] === "webkit" ? [webkit] : process.argv[2] === "chromium" ? [chromium] : [chromium, webkit];
for (const engine of projects) {
	const browser = await engine.launch();
	const engineName = engine.name();
	const failures = [];
	try {
		const session = async (viewport, js = true) => {
			const page = await browser.newPage({
				viewport,
				baseURL,
				javaScriptEnabled: js,
				reducedMotion: "reduce",
				serviceWorkers: "block",
			});
			page.setDefaultTimeout(10000);
			page.on("request", (r) => {
				if (!r.url().startsWith(baseURL + "/") && /^https?:/.test(r.url()))
					failures.push("External " + new URL(r.url()).hostname);
			});
			page.on("pageerror", (error) => failures.push(error.message.slice(0, 170)));
			page.on("response", (r) => {
				if (r.status() >= 400 && !(r.url().includes("/api/enquiry") && r.status() === 503))
					failures.push(r.status() + " " + new URL(r.url()).pathname);
			});
			return page;
		};
		const first = await session({ width: 1440, height: 948 });
		const links = new Set();
		const hashes = new Map();
		for (const [width, height] of [
			[1440, 948],
			[390, 844],
			[320, 640],
		]) {
			await first.setViewportSize({ width, height });
			for (const path of areas) {
				const res = await first.goto(path);
				assert.equal(res.status(), 200, path);
				await first.evaluate(async () => {
					await document.fonts.ready;
					await Promise.all(
						[...document.images].map((im) => {
							im.loading = "eager";
							return im.decode();
						}),
					);
				});
				assert((await first.locator("meta[name=robots]").count()) === 1);
				await expect(first.locator("main h1").first()).toBeVisible();
				const drift = await first.evaluate(() => document.documentElement.scrollWidth - innerWidth);
				assert(drift <= 1, path + " " + width + "px overflow " + drift);
				if (width === 1440) {
					for (const href of await first.locator("a[href]").evaluateAll((els) => els.map((el) => el.href)))
						links.add(href);
					hashes.set(path, new Set(await first.locator("[id]").evaluateAll((els) => els.map((e) => e.id))));
				}
				if (shots && [390, 1440].includes(width)) {
					await first.screenshot({
						path: shots + "/" + engineName + "-" + (path.slice(1) || "home") + "-" + width + ".png",
						fullPage: true,
					});
					if (path === "/") await first.screenshot({ path: shots + "/" + engineName + "-hero-" + width + ".png" });
				}
			}
			console.log(engineName, width, "9 pages, all images loaded, no horizontal overflow.");
		}
		for (const href of links) {
			const u = new URL(href);
			assert.equal(u.origin, baseURL);
			if (u.pathname.startsWith("/review/")) {
				assert.equal((await first.request.get(href)).status(), 200);
				continue;
			}
			assert(hashes.has(u.pathname), "Missing internal destination " + u.href);
			if (u.hash) assert(hashes.get(u.pathname).has(decodeURIComponent(u.hash.slice(1))), "Missing anchor " + u.href);
		}
		console.log(engineName, links.size, "destinations, all anchors present.");
		await first.setViewportSize({ width: 1440, height: 900 });
		await first.goto("/");
		const view = first.locator(".lake-switch");
		await expect(view).toHaveAccessibleName("Show night view of Chicago");
		await view.click();
		await expect(first.locator(".lake-moon")).toHaveCSS("opacity", "1");
		await expect(view).toHaveAccessibleName("Show day view of Chicago");
		if (shots) await first.screenshot({ path: shots + "/" + engineName + "-night.png" });
		await view.press("Enter");
		await expect(first.locator(".lake-sun")).toHaveCSS("opacity", "1");
		await expect(view).toHaveAccessibleName("Show night view of Chicago");
		await first.goto("/services#growth");
		const current = first.locator("header .lfw-nav a[aria-current]");
		await expect(current).toHaveText("Growth");
		await expect(current).toHaveAttribute("aria-current", "location");
		await first.locator('[role="tab"][aria-controls="seo"]').click();
		await expect(current).toHaveText("Services");
		await expect(current).toHaveAttribute("aria-current", "page");
		await first.close();
		const mobile = await session({ width: 390, height: 844 });
		const entry = async (text) => {
			await mobile.goto("/");
			const link = mobile.locator(".lfw-paths--prints").getByRole("link", { name: text });
			await link.click();
		};
		for (const [label, service, checked] of [
			["Plan a new site", "wordpress", "WordPress Design"],
			["Move your site to us", "hosting", "Hosting"],
			["Talk about your app", "hosting", "Hosting"],
		]) {
			await entry(label);
			await expect(mobile).toHaveURL(baseURL + "/contact?service=" + service + "#enquiry");
			await expect(mobile.locator("input[name=needs]:checked")).toHaveCount(1);
			await expect(mobile.locator("input[name=needs]:checked")).toHaveValue(checked);
		}
		await mobile.locator("#enquiry label").filter({ hasText: /^No$/ }).click();
		await expect(mobile.locator("input[name=platform]:checked")).toHaveValue("No");
		const sample = async (p) => {
			await p.locator("input[name=name]").fill("Sample Reviewer");
			await p.locator("input[name=email]").fill("sample@example.invalid");
			await p.locator("textarea[name=notes]").fill("Hosting an app built without WordPress.");
			await p.locator("input[name=review_failure]").check();
		};
		const submit = (p) => p.locator(".lfw-form button[type=submit]").click();
		const retry = async (p) => {
			await expect(p.locator("[data-enquiry-alert]")).toContainText("Test failure");
			await expect(p.locator("input[name=name]")).toHaveValue("Sample Reviewer");
			await expect(p.locator("input[name=email]")).toHaveValue("sample@example.invalid");
			await expect(p.locator("textarea[name=notes]")).toHaveValue("Hosting an app built without WordPress.");
			await expect(p.locator("input[name=review_failure]")).not.toBeChecked();
			await submit(p);
			await expect(p.locator("[data-enquiry-done]")).toBeVisible();
			await expect(p.locator("[data-enquiry-done]")).toContainText("Nothing was sent, saved or booked.");
		};
		await sample(mobile);
		await submit(mobile);
		await expect(mobile.locator("input[name=platform]:checked")).toHaveValue("No");
		await retry(mobile);
		await mobile.locator("[data-enquiry-again]").click();
		await expect(mobile.locator("input[name=name]")).toHaveValue("");
		await expect(mobile.locator("input[name=needs]:checked")).toHaveValue("Hosting");
		await entry("See growth services");
		await expect(mobile).toHaveURL(baseURL + "/services#growth");
		await expect(mobile.locator("#growth")).toBeInViewport();
		const menuButton = mobile.locator("[data-menu-toggle]");
		const menu = mobile.getByRole("navigation", { name: "Menu", exact: true });
		await mobile.evaluate(() => document.fonts.ready);
		const top = async () => Math.round((await mobile.locator("#growth").boundingBox()).y);
		const before = await top();
		await expect(menuButton.getByText("Menu")).toBeVisible();
		await menuButton.click();
		await expect(menuButton.getByText("Close")).toBeVisible();
		await expect(menu.locator('a[aria-current="location"]')).toHaveText("Growth");
		await expect(menu.getByRole("link").last()).toHaveAccessibleDescription("AI assistant");
		assert.equal(await top(), before);
		if (shots) await mobile.screenshot({ path: shots + "/" + engineName + "-menu.png" });
		await mobile.keyboard.press("Escape");
		await expect(menuButton).toBeFocused();
		await expect(menu).toBeHidden();
		assert.equal(await top(), before);
		await mobile.locator("#growth").getByRole("link", { name: "Explore SEO" }).click();
		await expect(mobile).toHaveURL(baseURL + "/services#seo");
		await expect(mobile.locator('[data-mobile-nav] a[aria-current]')).toHaveText("Services");
		await expect(mobile.locator("#seo")).toBeVisible();
		await mobile.goto("/");
		await mobile.locator(".lfw-cover").getByRole("link", { name: "Start a project" }).click();
		await expect(mobile).toHaveURL(baseURL + "/contact#enquiry");
		await expect(mobile.locator("input[name=needs]:checked")).toHaveCount(0);
		await mobile.goto("/");
		await mobile.locator(".lfw-cover").getByRole("link", { name: "Book a consultation" }).click();
		await expect(mobile).toHaveURL(baseURL + "/consultation#enquiry");
		await sample(mobile);
		await submit(mobile);
		await retry(mobile);
		await mobile.getByRole("button", { name: "Open menu" }).click();
		await mobile.getByRole("navigation", { name: "Menu", exact: true }).getByRole("link", { name: "About" }).click();
		await expect(mobile.locator("#about")).toContainText("Henry Perkins");
		await expect(mobile.locator("#about")).toBeInViewport();
		await expect(mobile.locator('[data-mobile-nav] a[aria-current]')).toHaveText("About");
		for (const id of ["apps", "specs"]) {
			await mobile.goto("/hosting#" + id);
			await expect(mobile.locator("#" + id)).toBeInViewport();
		}
		await mobile.goto("/");
		await mobile.keyboard.press("Tab");
		await expect(mobile.locator('a[href="#main"]').first()).toBeFocused();
		await mobile.keyboard.press("Enter");
		await expect(mobile.locator("main")).toBeFocused();
		await mobile.getByRole("button", { name: "Open menu" }).click();
		await mobile
			.getByRole("navigation", { name: "Menu", exact: true })
			.getByRole("link", { name: "Talk with Alex" })
			.click();
		for (const name of ["Try a consultation", "10 am Central", "Confirm test booking"])
			await mobile.getByRole("button", { name }).click();
		await expect(mobile.locator("[data-alex-action]")).toContainText("No appointment");
		await mobile.getByRole("button", { name: "Finish" }).click();
		await mobile.goto("/search?q=hosting");
		await expect(mobile.locator(".lfw-results a[href='/hosting']")).toBeVisible();
		await mobile.goto("/");
		await mobile.keyboard.press("Control+k");
		const dialog = mobile.getByRole("dialog", { name: "Search", exact: true });
		await dialog.getByRole("combobox").fill("hosting");
		await expect(dialog.getByRole("grid").getByRole("row").first()).toContainText("Hosting");
		await mobile.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
		await mobile.close();
		console.log(engineName, "7 routes, hosting, keyboard, app, mail retry, booking and local search passed.");
		const plain = await session({ width: 390, height: 844 }, false);
		await plain.goto("/");
		await expect(plain.locator(".lake-print")).toBeVisible();
		await expect(plain.locator(".lake-switch")).toBeHidden();
		for (const path of ["/contact?service=hosting#enquiry", "/consultation#enquiry"]) {
			await plain.goto(path);
			await sample(plain);
			await submit(plain);
			if (path.startsWith("/contact")) await expect(plain.locator("input[name=needs]:checked")).toHaveValue("Hosting");
			await retry(plain);
			await plain.locator("[data-enquiry-again]").click();
			await expect(plain.locator("input[name=name]")).toHaveValue("");
		}
		await plain.goto("/services#growth");
		await expect(plain.locator("#seo")).toBeVisible();
		await plain.goto("/hosting#specs");
		await expect(plain.locator("#specs")).toBeVisible();
		await plain.close();
		assert.deepEqual(failures, []);
		console.log(
			engineName,
			"both plain forms, retained values and simulated confirmations passed. No unexpected requests.",
		);
	} finally {
		await browser.close();
	}
}
