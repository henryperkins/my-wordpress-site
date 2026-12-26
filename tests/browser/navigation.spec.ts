import { expect, test } from "@playwright/test";
import { enableHeaderLinkTabbing } from "./fixtures/header-keyboard";
import seed from "../../seed/seed.json" with { type: "json" };

test("a long CMS menu collapses above the mobile breakpoint", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.route("**/contact", async (route) => {
		const response = await route.fetch();
		const menuLabel = "Website design, migration and ongoing management for small businesses";
		const markup = (await response.text()).replace(/(<nav\b[^>]*aria-label="Primary"[^>]*>[\s\S]*?<a\b[^>]*>)[^<]+/, `$1${menuLabel} ${menuLabel}`);
		await route.fulfill({ response, body: markup });
	});
	await page.goto("/contact");
	await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();
	await expect(page.getByRole("navigation", { name: "Primary" })).toBeHidden();
	expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test("text changes switch between navigation layouts and keep focus without a window resize", async ({ page }) => {
	const resizeErrors: string[] = [];
	page.on("pageerror", error => {
		if (error.message.includes("ResizeObserver")) resizeErrors.push(error.message);
	});
	await page.setViewportSize({ width: 1280, height: 840 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/services#growth");
	await page.evaluate(() => document.fonts.ready);
	const nav = page.locator(".lfw-nav");
	const first = nav.getByRole("link", { name: "Hosting" });
	const toggle = page.locator("[data-menu-toggle]");
	const menu = page.locator("[data-mobile-nav]");
	await expect(nav.locator('[aria-current="page"]')).toHaveText("Services");
	for (const rule of [".lfw-nav > a { font-size: 35px }", "html { font-size: 200% }"]) {
		await first.focus();
		const larger = await page.addStyleTag({ content: rule });
		await expect(toggle).toBeVisible();
		await expect(toggle).toBeFocused();
		await expect(nav).toBeHidden();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1280);
		await toggle.press("Enter");
		const growth = menu.getByRole("link", { name: "Growth" });
		await expect(menu.locator('[aria-current="page"]')).toHaveText("Services");
		await growth.focus();
		await page.keyboard.press("Escape");
		await expect(toggle).toBeFocused();
		await toggle.press("Enter");
		await growth.focus();
		await larger.evaluate((el) => el.remove());
		await expect(toggle).toBeHidden();
		await expect(menu).toBeHidden();
		await expect(first).toBeFocused();
	}
	expect(resizeErrors).toEqual([]);
});

test("mobile header leaves the primary action to the page", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/");
	await expect(page.locator(".lfw-header__cta")).toBeHidden();
	// The bar has no search button: search opens with Ctrl/Cmd+K, and the footer links to the /search page.
	await expect(page.getByRole("banner").getByRole("link", { name: "Search" })).toHaveCount(0);
	await expect(page.getByRole("contentinfo").getByRole("link", { name: "Search", exact: true })).toHaveAttribute("href", "/search");
	await page.getByRole("button", { name: "Open menu" }).click();
	const menu = page.getByRole("navigation", { name: "Menu", exact: true });
	await expect(menu.getByRole("link", { name: "Request a consultation" })).toBeVisible();
	await expect(menu.locator(".lf-btn")).toHaveCount(0);
	await expect(page.locator(".lfw-hero").getByRole("link", { name: "Book a consultation" })).toHaveCount(1);
});

test("service tabs keep the page marker and history restores the right page", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/services#growth");
	const expectCurrent = async (name: string) => {
		for (const nav of [".lfw-nav", ".lfw-mobile", ".lfw-footer__nav"]) {
			const current = page.locator(nav + " [aria-current]");
			await expect(current).toHaveText(name);
			await expect(current).toHaveAttribute("aria-current", "page");
			await expect(current).not.toHaveAttribute("href");
		}
	};
	await expectCurrent("Services");
	await page.locator('[role="tab"][aria-controls="seo"]').click();
	await expect(page).toHaveURL(/\/services#seo$/);
	await expectCurrent("Services");
	await page.locator(".lfw-nav").getByRole("link", { name: "Growth" }).click();
	await expect(page).toHaveURL(/\/growth$/);
	await expectCurrent("Growth");
	await expect(page.locator("main h1")).toBeInViewport();
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
	await page.goBack();
	await expect(page).toHaveURL(/\/services#seo$/);
	await expectCurrent("Services");
	await page.goForward();
	await expect(page).toHaveURL(/\/growth$/);
	await expectCurrent("Growth");
	await page.locator(".lfw-footer__nav").getByRole("link", { name: "About" }).click();
	await expect(page).toHaveURL(/\/about$/);
	await expectCurrent("About");
	await expect(page.locator("main h1")).toBeInViewport();
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
	await page.getByRole("banner").locator(".lfw-logo-link").click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.locator("header nav [aria-current]")).toHaveCount(0);
});

test("a fresh fragment lands without a moving target before later smooth navigation", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.addInitScript(() => {
		document.addEventListener("DOMContentLoaded", () => {
			document.documentElement.dataset.testInitialScroll = getComputedStyle(document.documentElement).scrollBehavior;
		}, { once: true });
	});
	await page.goto("/services#growth");
	const root = page.locator("html");
	await expect(root).toHaveAttribute("data-test-initial-scroll", "auto");
	await expect(page.locator("#growth")).toBeInViewport();
	await expect(root).toHaveCSS("scroll-behavior", "smooth");
	await page.locator("#growth").getByRole("link", { name: "SEO", exact: true }).click();
	await expect(page).toHaveURL(/\/services#seo$/);
	await expect(page.locator("#seo")).toBeInViewport();
	await page.goBack();
	await expect(page).toHaveURL(/\/services#growth$/);
	await expect(page.locator("#growth")).toBeInViewport();
});

test("the labelled menu floats over the page and returns focus on Escape", async ({ page, browserName }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/services#growth");
	await enableHeaderLinkTabbing(page, browserName);
	const toggle = page.locator("[data-menu-toggle]");
	const menu = page.getByRole("navigation", { name: "Menu", exact: true });
	const growth = page.locator("#growth");
	await expect(growth).toBeInViewport();
	const label = page.locator(".lfw-header__page");
	await expect(label).toHaveText("Services");
	await expect(label).toBeInViewport();
	await page.evaluate(() => document.fonts.ready);
	const position = async () => Math.round((await growth.boundingBox())!.y);
	const before = await position();
	await expect(toggle.getByText("Menu")).toBeVisible();
	const tapTarget = await toggle.boundingBox();
	await toggle.focus();
	await page.keyboard.press("Enter");
	await expect(toggle.getByText("Close")).toBeVisible();
	expect(await toggle.boundingBox()).toEqual(tapTarget);
	await expect(toggle).toHaveAttribute("aria-expanded", "true");
	await expect(menu.locator('[aria-current="page"]')).toHaveText("Services");
	expect(await position()).toBe(before);
	const rows = await menu.getByRole("link").evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height));
	expect(Math.min(...rows)).toBeGreaterThanOrEqual(48);
	await page.keyboard.press("Tab");
	await expect(menu.getByRole("link").first()).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(menu).toBeHidden();
	await expect(toggle).toBeFocused();
	expect(await position()).toBe(before);
	await toggle.click();
	await menu.locator('[aria-current="page"]').click();
	await expect(toggle).toHaveAttribute("aria-expanded", "true");
	await page.mouse.click(10, 650);
	await expect(toggle).toHaveAttribute("aria-expanded", "false");
	await expect(page).toHaveURL(/\/services#growth$/);
	await toggle.click();
	await page.setViewportSize({ width: 1440, height: 900 });
	await expect(toggle).toHaveAttribute("aria-expanded", "false");
	await expect(page.locator(".lfw-nav [aria-current]")).toHaveText("Services");
});

test("the landscape menu keeps the last action reachable and closes on focus leaving", async ({ page }) => {
	await page.setViewportSize({ width: 667, height: 375 });
	await page.goto("/");
	const menu = page.getByRole("navigation", { name: "Menu", exact: true });
	await page.getByRole("button", { name: "Open menu" }).click();
	const last = menu.getByRole("link", { name: "Talk with Alex" });
	await expect(last).toBeInViewport({ ratio: 1 });
	await last.focus();
	await page.keyboard.press("Tab");
	await expect(menu).toBeHidden();
	await expect(page.locator("[data-menu-toggle]")).toHaveAttribute("aria-expanded", "false");
});

test("the open menu and return focus stay visible on rotation from a deep section", async ({ page, browserName }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 320, height: 568 });
	await page.goto("/services#growth");
	await enableHeaderLinkTabbing(page, browserName);
	const toggle = page.locator("[data-menu-toggle]");
	const menu = page.locator("[data-mobile-nav]");
	await expect(page.locator("#growth")).toBeInViewport();
	await toggle.press("Enter");
	await expect(menu).toBeVisible();
	await page.setViewportSize({ width: 568, height: 320 });
	await expect(menu).toBeInViewport();
	await expect(toggle).toBeInViewport({ ratio: 1 });
	const links = menu.getByRole("link");
	await expect(links.last()).toHaveAccessibleName("Talk with Alex");
	for (const link of await links.all()) {
		await page.keyboard.press("Tab");
		await expect(link).toBeFocused();
		await expect(link).toBeInViewport({ ratio: 1 });
	}
	await page.keyboard.press("Escape");
	await expect(menu).toBeHidden();
	await expect(toggle).toBeFocused();
	await expect(toggle).toBeInViewport({ ratio: 1 });
	expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(320);

	await page.setViewportSize({ width: 320, height: 568 });
	await toggle.press("Enter");
	await page.setViewportSize({ width: 1440, height: 900 });
	await expect(toggle).toHaveAttribute("aria-expanded", "false");
	await expect(page.locator(".lfw-nav").getByRole("link", { name: "Hosting" })).toBeFocused();
});

test("scrolling the short menu leaves its toggle and keyboard return in view", async ({ page }) => {
	await page.setViewportSize({ width: 568, height: 320 });
	await page.goto("/");
	const toggle = page.locator("[data-menu-toggle]");
	const panel = page.locator("[data-mobile-nav]");
	await toggle.press("Enter");
	await expect(panel).toBeVisible();
	await panel.evaluate((element) => { element.scrollTop = element.scrollHeight; });
	await expect(panel.getByRole("link", { name: "Talk with Alex" })).toBeInViewport({ ratio: 1 });
	await page.keyboard.press("Escape");
	await expect(toggle).toBeFocused();
	await expect(toggle).toBeInViewport({ ratio: 1 });
	await expect(panel).toBeHidden();
	await expect(page.locator("[data-header]")).toHaveCSS("position", "sticky");
	await page.keyboard.press("Tab");
	await expect(page.locator("[data-header]")).toHaveCSS("position", "relative");
});

test("the high-density WebKit menu loads its edge without moving or shrinking links", async ({ browser, browserName, baseURL }) => {
	for (const deviceScaleFactor of [2, 3]) {
		const context = await browser.newContext({
			viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor, reducedMotion: "reduce",
		});
		try {
			const page = await context.newPage();
			const edges: string[] = [];
			page.on("response", (response) => {
				if (response.ok() && response.url().includes("/images/menu-shadow-")) edges.push(response.url());
			});
			await page.goto(`${baseURL}/services#growth`);
			await page.evaluate(() => document.fonts.ready);
			if (browserName === "webkit") {
				await expect.poll(() => edges).toEqual([new URL(`/images/menu-shadow-${deviceScaleFactor}x.webp`, baseURL).href]);
			}
			const toggle = page.locator("[data-menu-toggle]");
			const before = await toggle.boundingBox();
			await toggle.tap();
			const panel = page.locator("[data-mobile-nav]");
			await expect(panel).toBeVisible();
			expect(await toggle.boundingBox()).toEqual(before);
			await expect(panel.locator('[aria-current="page"]')).toHaveText("Services");
			expect((await panel.boundingBox())!.height).toBeGreaterThanOrEqual(6 * 48);
			if (browserName === "webkit") {
				await expect(panel).toHaveCSS("box-shadow", "none");
				const size = await panel.evaluate(async (el) => {
					const url = getComputedStyle(el).borderImageSource.match(/^url\("([^"]+)"\)$/)?.[1];
					if (!url) return 0;
					const image = new Image();
					image.src = url;
					await image.decode();
					return image.naturalWidth;
				});
				expect(size).toBe(256 * deviceScaleFactor);
			} else {
				await expect(panel).toHaveCSS("border-image-source", "none");
			}
			await page.setViewportSize({ width: 568, height: 320 });
			await expect(panel).toHaveCSS("border-image-source", "none");
			await page.keyboard.press("Escape");
			await expect(toggle).toBeFocused();
		} finally {
			await context.close();
		}
	}
});

test("the menus link only to other pages, with Alex as the single section action", async ({ page }) => {
	const pages = ["/services", "/hosting", "/growth", "/about"];
	for (const path of ["/", ...pages, "/consultation"]) {
		await page.goto(path);
		const primary = pages.filter(url => url !== path);
		const actions = path === "/consultation" ? [] : ["/consultation"];
		// Both layouts are server-rendered, even when the mobile panel is closed.
		const links = (selector: string) => page.locator(selector).evaluateAll(
			items => items.map(item => item.getAttribute("href")),
		);
		expect(await links(".lfw-nav a[href], .lfw-header__cta[href], .lfw-header__in .lfw-alex-trigger[href]"), path)
			.toEqual([...primary, ...actions, "#talk-with-alex"]);
		expect(await links(".lfw-mobile a[href]"), path).toEqual([...primary, ...actions, "#talk-with-alex"]);
		expect(await links(".lfw-footer__nav a[href]"), path).toEqual(primary);
	}
});

// Existing bookmarks and in-page links still need to land clear of the pinned header.
for (const width of [390, 1440]) {
	test(`anchored sections stop clear of the pinned header at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await page.emulateMedia({ reducedMotion: "reduce" });
		const landing = (id: string) => page.evaluate((target) => {
			const header = document.querySelector<HTMLElement>("[data-header]")!;
			const covered = getComputedStyle(header).position === "sticky" ? header.getBoundingClientRect().bottom : 0;
			const section = document.getElementById(target)!;
			const lead = section.querySelector<HTMLElement>(".lf-eyebrow, h1, h2, h3") ?? section;
			const top = lead.getBoundingClientRect().top;
			return { clear: top >= covered, inView: top < innerHeight };
		}, id);
		let anchors = 0;
		for (const path of ["/", "/services", "/hosting"]) {
			await page.goto(path);
			const ids = await page.locator("main section[id]").evaluateAll((sections) => sections.map((section) => section.id));
			for (const id of ids) {
				anchors++;
				// Following a link on the page itself.
				await page.goto(path);
				await page.evaluate((target) => { location.hash = target; }, id);
				await expect.poll(() => landing(id), { message: `${path}#${id} followed on the page` }).toEqual({ clear: true, inView: true });
				// Arriving from another page.
				await page.goto("about:blank");
				await page.goto(`${path}#${id}`);
				await expect.poll(() => landing(id), { message: `${path}#${id} opened from another page` }).toEqual({ clear: true, inView: true });
			}
		}
		expect(anchors).toBeGreaterThan(0);
	});
}

test("pages without their own image share the built-in card", async ({ page, request }) => {
	for (const path of ["/", "/contact", "/search"]) {
		await page.goto(path);
		const image = await page.locator('meta[property="og:image"]').getAttribute("content");
		expect(image).toMatch(/^https?:\/\/.+\/brand\/share-card\.jpg$/);
		await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
		await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute("content", "1200");
		await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute("content", "630");
	}
	const card = await request.get("/brand/share-card.jpg");
	expect(card.ok()).toBe(true);
	expect(card.headers()["content-type"]).toBe("image/jpeg");
});

test("the header opens the consultation introduction and its form link keeps entered details", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/services#growth");
	await page.locator(".lfw-header__cta").click();
	await expect(page).toHaveURL(/\/consultation$/);
	await expect(page.locator("main h1")).toBeInViewport();
	await page.locator('input[name="name"]').fill("Alex Sample");
	await page.locator('textarea[name="notes"]').fill("Please keep this draft.");
	let documents = 0;
	page.on("request", (request) => { if (request.isNavigationRequest()) documents++; });
	await page.locator(".lfw-product__summary").getByRole("link").click();
	await expect(page).toHaveURL(/\/consultation#enquiry$/);
	await expect(page.locator('input[name="name"]')).toHaveValue("Alex Sample");
	await expect(page.locator('textarea[name="notes"]')).toHaveValue("Please keep this draft.");
	expect(documents).toBe(0);
});

for (const width of [390, 1440]) {
	for (const javaScriptEnabled of [true, false]) {
		test(`consultation tracking URL keeps drafts at ${width}px with JavaScript ${javaScriptEnabled}`, async ({ browser, baseURL }) => {
			const context = await browser.newContext({ javaScriptEnabled, viewport: { width, height: 900 } });
			const page = await context.newPage();
			await page.goto(`${baseURL}/consultation?utm_source=referral&enquiry=failed`);
			await page.locator('input[name="name"]').fill("Alex Sample");
			await page.locator('textarea[name="notes"]').fill("Please keep this draft.");
			let documents = 0;
			page.on("request", (request) => { if (request.isNavigationRequest()) documents++; });
			if (width < 1081 && javaScriptEnabled) await page.getByRole("button", { name: "Open menu" }).click();
			const current = page.locator(width < 1081 ? ".lfw-mobile__consult" : ".lfw-header__cta");
			await expect(current).toBeVisible();
			await expect(current).toHaveAttribute("aria-current", "page");
			await expect(current).not.toHaveAttribute("href");
			if (width < 1081 && javaScriptEnabled) await page.keyboard.press("Escape");
			const link = page.locator(".lfw-product__summary").getByRole("link");
			await expect(link).toHaveAttribute("href", "#enquiry");
			// Exercise native keyboard navigation in the no-JavaScript lane.
			if (javaScriptEnabled) await link.click();
			else await link.press("Enter");
			await expect(page).toHaveURL(/\/consultation\?utm_source=referral&enquiry=failed#enquiry$/);
			await expect(page.locator('input[name="name"]')).toHaveValue("Alex Sample");
			await expect(page.locator('textarea[name="notes"]')).toHaveValue("Please keep this draft.");
			expect(documents).toBe(0);
			await context.close();
		});
	}
}

test("consultation explanation precedes its photo and preparation follows the form", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/consultation");
	const summary = page.locator(".lfw-product__summary");
	const photo = await page.locator(".lfw-product__media").boundingBox();
	expect((await summary.boundingBox())!.y).toBeLessThan(photo!.y);
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Website Consultation");
	await expect(page.locator(".lfw-product__intro")).toHaveText("Your first consultation is a free 30-minute conversation about your site and goals. After that, we can quote for:");
	await expect(summary.locator("li")).toHaveText([
		"A review of your website", "Business planning", "Recommended changes", "A plan for growth",
	]);
	const action = summary.getByRole("link");
	await expect(action).toHaveCount(1);
	await expect(action).toHaveAccessibleName("Request a consultation");
	await expect(action).toHaveAttribute("href", "#enquiry");
	await expect(page.locator("#enquiry").getByRole("heading")).toBeVisible();
	const prep = page.getByRole("heading", { name: "Before we talk (optional)", exact: true });
	await expect(prep).toBeVisible();
	await expect(page.locator("section").filter({ has: prep }).locator("ul li")).toHaveText([
		"Your website address, if you have one", "What you want your site to do", "One question for Henry",
	]);
	expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
	const form = await page.locator("#enquiry").boundingBox();
	expect(form!.y + form!.height).toBeLessThanOrEqual((await prep.boundingBox())!.y);
	await expect(page.getByText("Sample White Papers", { exact: true })).toHaveCount(0);
});

test("a page's search result shows its summary, never the keywords it is indexed by", async ({ page }) => {
	const hosting = seed.content.pages.find((entry) => entry.slug === "hosting")!.data;
	await page.goto("/search?q=hosting");
	const result = page.locator(".lfw-result").filter({ has: page.getByRole("link", { name: "Hosting", exact: true }) });
	await expect(result.locator("p")).toHaveText(hosting.summary);
	await expect(result.locator("mark").first()).toHaveText(/hosting/i);
	await expect(page.locator(".lfw-results")).not.toContainText("NGINX, SSL");
});

test("a search with no results offers the message form", async ({ page }) => {
	await page.goto("/search?q=zzzz");
	await expect(page.getByRole("heading", { name: "No results for “zzzz”" })).toBeVisible();
	await expect(page.locator(".lfw-empty").getByRole("link", { name: "Send Henry a message" })).toHaveAttribute("href", "/contact#enquiry");
});

test("a missing page offers search and direct page links without JavaScript", async ({ browser, baseURL }) => {
	const page = await browser.newPage({ baseURL, javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
	try {
		const response = await page.goto("/outdated-link");
		expect(response?.status()).toBe(404);
		await expect(page.getByRole("heading", { level: 1 })).toHaveText("We can’t find that page.");
		await expect(page.locator("main")).not.toContainText("/outdated-link");
		const search = page.getByRole("searchbox", { name: "Search the site" });
		await search.fill("hosting");
		await page.getByRole("button", { name: "Search", exact: true }).click();
		await expect(page).toHaveURL(/\/search\?q=hosting$/);
		await expect(page.locator(".lfw-header__page")).toHaveText("Search");
		await expect(search).toHaveValue("hosting");
		await expect(page.locator(".lfw-result__title").first()).toBeVisible();
		await expect(page.locator(".lfw-results .lf-badge, .lfw-result__path")).toHaveCount(0);
		await page.goBack();
		await page.getByRole("link", { name: "Browse pages" }).click();
		// The expanded no-script menu keeps the action in view even as the directory grows.
		await expect(page.locator(".lfw-mobile__consult")).toBeInViewport();
		const pages = page.getByRole("navigation", { name: "Browse pages" });
		await expect(pages.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
		await expect(pages.getByRole("link", { name: "Growth" })).toHaveAttribute("href", "/growth");
		await expect(pages.getByRole("link", { name: "About" })).toHaveAttribute("href", "/about");
		await expect(pages.getByRole("link", { name: "Website Consultation" })).toHaveAttribute("href", "/consultation");
		await pages.getByRole("link", { name: "Hosting" }).click();
		await expect(page).toHaveURL(/\/hosting$/);
	} finally {
		await page.close();
	}
});

test("the Home starting point matches the WordPress icon on Services", async ({ page }) => {
	await page.goto("/");
	const card = page.locator(".lfw-path").filter({ has: page.getByRole("heading", { name: "A new website or store" }) });
	await expect(card.locator(".lfw-path__icon [data-icon]")).toHaveAttribute("data-icon", "layout-template");
	await page.goto("/services");
	await expect(page.getByRole("tab", { name: "WordPress", exact: true }).locator("[data-icon]")).toHaveAttribute("data-icon", "layout-template");
});

test("service links reveal accessible Analytics and SEO examples", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/services#analytics");
	await expect(page.getByRole("table", { name: "Sample data" })).toBeVisible();
	await expect(page.getByRole("row", { name: /Unpaid search results.*45%/ })).toBeVisible();
	await expect(page.getByRole("row", { name: /Direct or unknown.*30%/ })).toBeVisible();

	await page.getByRole("combobox", { name: "Services", exact: true }).selectOption("seo");
	await expect(page.locator("#seo figcaption")).toHaveText(/Example.*Page title for search results/s);
	await expect(page.getByText("Bike repair in Chicago | Example Cycle Shop")).toBeVisible();
});

test("all six services are available in the mobile selector and keep deep links", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/services#seo");
	const selector = page.getByRole("combobox", { name: "Services", exact: true });
	await expect(selector).toBeVisible();
	await expect(selector.locator("option")).toHaveCount(6);
	await expect(selector).toHaveValue("seo");
	for (const value of ["content", "analytics", "wordpress", "social", "performance", "seo"]) {
		await selector.selectOption(value);
		await expect(page.locator(`[role="tabpanel"]#${value}`)).toBeVisible();
		await expect(page).toHaveURL(new RegExp(`#${value}$`));
	}
	await page.setViewportSize({ width: 1440, height: 900 });
	await expect(selector).toBeHidden();
	const selected = page.getByRole("tab", { selected: true });
	await expect(selected).toHaveAttribute("aria-controls", "seo");
	await selected.focus();
	await page.keyboard.press("End");
	await expect(page.getByRole("tab", { selected: true })).toHaveAttribute("aria-controls", "content");
});

test("without JavaScript navigation and every service remain available", async ({ browser, baseURL }) => {
	const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
	const page = await context.newPage();
	await page.goto(`${baseURL}/services`);
	await expect(page.getByRole("navigation", { name: "Menu", exact: true })).toBeVisible();
	await expect(page.locator('[data-tabs] [role="tabpanel"]:visible')).toHaveCount(6);
	await expect(page.locator("[data-tab-select]")).toBeHidden();
	await expect(page.locator('[data-tabs] .lfw-benefit')).toHaveCount(0);
	await expect(page.locator('[data-tabs]')).not.toContainText(/Service \d+ of \d+/);
	await page.locator("#growth").getByRole("link", { name: "Social media" }).click();
	await expect(page.locator("#social")).toBeInViewport();
	const menu = page.locator(".lfw-mobile");
	await expect(menu.locator('[aria-current="page"]')).toHaveText("Services");
	await menu.getByRole("link", { name: "Growth" }).click();
	await expect(page).toHaveURL(/\/growth$/);
	await expect(menu.locator('[aria-current="page"]')).toHaveText("Growth");
	await menu.getByRole("link", { name: "About" }).click();
	await expect(page).toHaveURL(/\/about$/);
	await expect(menu.locator('[aria-current="page"]')).toHaveText("About");
	await context.close();
});
