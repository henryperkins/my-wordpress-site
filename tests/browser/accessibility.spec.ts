import { expect, test, type Locator, type Page } from "@playwright/test";

const resultChunks = (count: number) => Array.from({ length: count }, (_, index) => ({
	id: `result-${index}`,
	item: { key: index === 0 ? "/hosting" : "/services", metadata: {
		title: index === 0 ? "Hosting" : `Service ${index}`,
		description: "Website services",
	} },
}));

// The header has no search button: Ctrl/Cmd+K opens the modal from wherever focus is, and closing it returns focus
// there. These tests open it from the header's home link.
const homeLink = (page: Page) => page.getByRole("banner").getByRole("link", { name: /home/ });

const focusableControls = (dialog: Locator) => dialog.locator("a[href], button, input, select, textarea, [tabindex]");
const visibleControlIndexes = async (dialog: Locator) => focusableControls(dialog).evaluateAll((elements) =>
	elements.flatMap((element, index) => element instanceof HTMLElement && element.tabIndex >= 0 &&
		!element.matches(":disabled") && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden" ? [index] : []));

test("AI search keeps named dialog and grid semantics across result states", async ({ page }) => {
	let releaseEmptyResults!: () => void;
	const emptyResultsReady = new Promise<void>((resolve) => { releaseEmptyResults = resolve; });
	await page.route("**/api/ai-search/search", async (route) => {
		const query = route.request().postDataJSON().messages[0].content;
		if (query === "failure") {
			await route.fulfill({ status: 503, json: { success: false, error: "Search is temporarily unavailable" } });
			return;
		}
		if (query === "nothing") await emptyResultsReady;
		await route.fulfill({ json: {
			success: true,
			result: { chunks: query === "nothing" ? [] : resultChunks(2) },
		} });
	});
	await page.goto("/");
	const opener = homeLink(page);
	expect(await page.evaluate(() => !!customElements.get("search-modal-snippet"))).toBe(false);
	await opener.focus();
	await page.keyboard.press("Control+k");
	const dialog = page.getByRole("dialog", { name: "Search", exact: true });
	const input = dialog.getByRole("combobox", { name: "Search", exact: true });
	await expect(dialog).toBeVisible();
	await expect(dialog).toHaveJSProperty("inert", false);
	await expect(input).toBeFocused();
	await expect(input).toHaveAttribute("aria-haspopup", "grid");
	await expect(input).toHaveAttribute("aria-expanded", "false");
	await expect(dialog.getByRole("grid")).toHaveCount(0);
	const popular = dialog.getByRole("region", { name: "Popular searches" });
	await expect(popular.getByRole("link").first()).toBeVisible();
	const ask = dialog.getByRole("link", { name: "Send Henry a message" });
	await expect(ask).toBeHidden();

	await input.fill("hosting");
	const grid = dialog.getByRole("grid", { name: "Search results" });
	await expect(grid.getByRole("row")).toHaveCount(2);
	await expect(grid.locator(".modal-result-url")).toHaveCount(0);
	await expect(grid.getByRole("row").first()).toContainText("Website services");
	await expect(grid.getByRole("gridcell")).toHaveCount(4);
	await expect(grid.getByRole("button")).toHaveCount(2);
	await expect(input).toHaveAttribute("aria-expanded", "true");
	await expect(input).toHaveAttribute("aria-activedescendant", "result-0");
	await input.press("ArrowDown");
	await expect(input).toHaveAttribute("aria-activedescendant", "result-1");
	await expect(grid.getByRole("gridcell", { selected: true })).toContainText("Service 1");
	await expect(grid.getByRole("listbox")).toHaveCount(0);
	await expect(grid.getByRole("option")).toHaveCount(0);

	await input.fill("nothing");
	await expect(dialog.getByRole("status").locator(".modal-loading")).toBeVisible();
	await expect(dialog.locator(".loading")).toHaveAttribute("role", "img");
	await expect(dialog.locator(".loading")).toHaveAccessibleName(/loading/i);
	await expect(input).toHaveAttribute("aria-expanded", "false");
	await expect(input).not.toHaveAttribute("aria-activedescendant", /./);
	releaseEmptyResults();
	await expect(dialog.getByRole("status")).toContainText("No results for “nothing”");
	await expect(dialog.locator(".modal-empty-title")).toHaveText("No results for “nothing”");
	await expect(dialog.getByRole("status")).toContainText("Try fewer words or a different term.");
	await expect(popular.getByRole("link").first()).toBeVisible();
	await expect(ask).toBeVisible();
	await expect(ask).toHaveAttribute("href", "/contact#enquiry");
	await expect(input).toHaveAttribute("aria-expanded", "false");
	await expect(input).not.toHaveAttribute("aria-activedescendant", /./);
	await expect(dialog.getByRole("grid")).toHaveCount(0);

	await input.fill("failure");
	await expect(dialog.getByRole("alert")).toContainText("We couldn’t load results.");
	await expect(dialog.getByRole("alert")).not.toContainText("503");
	await expect(popular).toBeHidden();
	await expect(input).toHaveAttribute("aria-expanded", "false");
	await input.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(page.locator("#lfw-ai-search .modal-container")).toHaveJSProperty("inert", true);
	await expect(opener).toBeFocused();
	await page.keyboard.press("Control+k");
	await expect(dialog).toBeVisible();
	await expect(dialog).toHaveJSProperty("inert", false);
	await expect(input).toBeFocused();
	await expect(input).toHaveAttribute("aria-expanded", "false");
	await input.press("Escape");
	await expect(opener).toBeFocused();
});

test("the message link in an empty search keeps what was typed on the contact page", async ({ page }) => {
	await page.route("**/api/ai-search/search", (route) => route.fulfill({ json: { success: true, result: { chunks: [] } } }));
	await page.goto("/contact?service=hosting");
	await page.locator("[data-enquiry] [name=name]").fill("Jordan Reyes");
	await homeLink(page).focus();
	await page.keyboard.press("Control+k");
	const dialog = page.getByRole("dialog", { name: "Search", exact: true });
	await dialog.getByRole("combobox", { name: "Search", exact: true }).fill("nothing");
	await dialog.getByRole("link", { name: "Send Henry a message" }).click();
	await expect(dialog).toBeHidden();
	await expect(page).toHaveURL(/\/contact\?service=hosting#enquiry$/);
	await expect(page.locator("[data-enquiry] [name=name]")).toHaveValue("Jordan Reyes");
});

test("search contains Tab and Escape across every control including favourites and see more", async ({ page }) => {
	await page.route("**/api/ai-search/search", (route) => route.fulfill({ json: {
		success: true, result: { chunks: resultChunks(11) },
	} }));
	await page.goto("/");
	const opener = homeLink(page);
	const dialog = page.getByRole("dialog", { name: "Search", exact: true });
	const input = dialog.getByRole("combobox", { name: "Search", exact: true });
	const openWithResults = async () => {
		await opener.focus();
		await page.keyboard.press("Control+k");
		await expect(input).toBeFocused();
		await input.fill("many");
		await expect(dialog.getByRole("grid").getByRole("row")).toHaveCount(11);
	};
	await openWithResults();
	const grid = dialog.getByRole("grid");
	const favorite = grid.getByRole("button").first();
	await favorite.click();
	await expect(favorite).toHaveAttribute("aria-pressed", "true");
	await expect(grid.locator(".modal-see-more")).toHaveAttribute("href", "/search?q=many");
	await expect(grid.locator(".modal-see-more").locator("..")).toHaveAttribute("role", "gridcell");
	await expect.poll(() => page.locator("[data-header]").evaluate((header) => (header as HTMLElement).inert)).toBe(true);

	const indexes = await visibleControlIndexes(dialog);
	const controls = focusableControls(dialog);
	await controls.nth(indexes[0]).focus();
	for (const index of indexes.slice(1)) {
		await page.keyboard.press("Tab");
		await expect(controls.nth(index)).toBeFocused();
	}
	await page.keyboard.press("Tab");
	await expect(input).toBeFocused();
	await page.keyboard.press("Shift+Tab");
	await expect(controls.nth(indexes.at(-1)!)).toBeFocused();

	// Every currently rendered tabbable control must dismiss the modal, not
	// only its input. Reopen with the same results after each dismissal.
	for (const index of indexes) {
		await controls.nth(index).focus();
		await page.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
		await expect(opener).toBeFocused();
		await expect.poll(() => page.locator("[data-header]").evaluate((header) => (header as HTMLElement).inert)).toBe(false);
		if (index !== indexes.at(-1)) await openWithResults();
	}
});

test("search preserves favourite and recent result groups without changing their layout", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.addInitScript(() => {
		const result = (id: string, title: string, url: string) => ({ type: "result", id, title, description: "Saved result", url });
		localStorage.setItem("search-snippet:favorite-results", JSON.stringify([result("hosting", "Hosting", "/hosting")]));
		localStorage.setItem("search-snippet:recent-results", JSON.stringify([result("services", "Services", "/services")]));
	});
	await page.goto("/");
	await page.keyboard.press("Control+k");
	const dialog = page.getByRole("dialog", { name: "Search", exact: true });
	const grid = dialog.getByRole("grid", { name: "Search results" });
	await expect(grid.getByRole("rowgroup")).toHaveCount(2);
	await expect(grid.getByRole("rowgroup").first()).toContainText("Hosting");
	await expect(grid.getByRole("rowgroup").last()).toContainText("Services");
	await expect(grid.getByRole("row")).toHaveCount(4); // Two headings and two results.
	await expect(grid.getByRole("button").first()).toHaveAttribute("aria-pressed", "true");
	await expect(dialog.getByRole("combobox")).toHaveAttribute("aria-expanded", "true");
	expect(await grid.evaluate((element) => [...element.querySelectorAll<HTMLElement>("[data-lfw-search-wrapper]")]
		.every((wrapper) => getComputedStyle(wrapper).display === "contents"))).toBe(true);
	const geometry = await grid.locator(".modal-result-row").first().evaluate((row) => {
		const link = row.querySelector<HTMLElement>(".modal-result-item")!;
		const button = row.querySelector<HTMLElement>(".modal-favorite-button")!;
		const rowBox = row.getBoundingClientRect();
		const linkBox = link.getBoundingClientRect();
		const buttonBox = button.getBoundingClientRect();
		const svgBox = button.querySelector("svg")!.getBoundingClientRect();
		return { flex: getComputedStyle(row).display, fullWidth: Math.abs(rowBox.width - linkBox.width) < 1,
			buttonWidth: buttonBox.width, buttonHeight: buttonBox.height, svgWidth: svgBox.width,
			buttonInside: buttonBox.x >= rowBox.x && buttonBox.right <= rowBox.right && buttonBox.y >= rowBox.y && buttonBox.bottom <= rowBox.bottom };
	});
	expect(geometry).toEqual({ flex: "flex", fullWidth: true, buttonWidth: 44, buttonHeight: 44, svgWidth: 20, buttonInside: true });
	const motion = await dialog.evaluate((element) => {
		const durations = (value: string) => value.split(",").map((duration) => parseFloat(duration) * (duration.trim().endsWith("ms") ? 1 : 1000));
		const styles = [element, ...element.querySelectorAll("*")].map((node) => getComputedStyle(node));
		return { maxDuration: Math.max(...styles.flatMap((style) => [...durations(style.animationDuration), ...durations(style.transitionDuration)])),
			oneIteration: styles.every((style) => style.animationIterationCount === "1"), scroll: getComputedStyle(element).scrollBehavior };
	});
	expect(motion.maxDuration).toBeLessThanOrEqual(.01);
	expect(motion.oneIteration).toBe(true);
	expect(motion.scroll).toBe("auto");
	await dialog.getByRole("combobox").press("Escape");
});

for (const [width, role, name] of [[1440, "link", /home/], [390, "button", "Open menu"]] as const) {
	test(`search opened with nothing focused returns focus to the header at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await page.goto("/");
		await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
		await page.keyboard.press("Control+k");
		const dialog = page.getByRole("dialog", { name: "Search", exact: true });
		await expect(dialog).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
		await expect(page.getByRole("banner").getByRole(role, { name })).toBeFocused();
	});
}

test("closing search cancels its pending request and queued debounce", async ({ page }) => {
	let releasePending!: () => void;
	const pending = new Promise<void>((resolve) => { releasePending = resolve; });
	let requests = 0;
	await page.route("**/api/ai-search/search", async (route) => {
		requests++;
		await pending;
		try { await route.fulfill({ json: { success: true, result: { chunks: resultChunks(2) } } }); }
		catch { /* A dismissed request has already been aborted by the browser. */ }
	});
	await page.clock.install();
	await page.goto("/");
	const opener = homeLink(page);
	await opener.focus();
	await page.keyboard.press("Control+k");
	const dialog = page.getByRole("dialog", { name: "Search", exact: true });
	const input = dialog.getByRole("combobox", { name: "Search", exact: true });
	await input.fill("pending");
	await expect(dialog.getByRole("status").locator(".modal-loading")).toBeVisible();
	await expect.poll(() => requests).toBe(1);
	const cancelled = page.waitForEvent("requestfailed", { predicate: (request) => request.url().endsWith("/api/ai-search/search") });
	await input.press("Escape");
	await cancelled;
	await expect(page.locator("#lfw-ai-search .modal-container")).toHaveJSProperty("inert", true);
	releasePending();
	await expect(opener).toBeFocused();
	await page.keyboard.press("Control+k");
	await expect(dialog.getByRole("region", { name: "Popular searches" })).toBeVisible();
	await expect(dialog.getByRole("status")).not.toContainText("Searching");
	await expect(input).not.toHaveAttribute("aria-activedescendant", /./);
	// Escape must land inside the 300ms debounce, even when a busy WebKit
	// worker takes longer than that to dispatch the next keyboard action.
	await page.clock.pauseAt(new Date(Date.now() + 60_000));
	await input.fill("queued");
	await page.clock.runFor(150);
	await expect(input).toHaveValue("queued");
	expect(requests).toBe(1);
	await input.press("Escape");
	await page.clock.runFor(500);
	await expect(dialog).toBeHidden();
	await expect(opener).toBeFocused();
	expect(requests).toBe(1);
});

for (const width of [390, 1440]) {
	test(`search shows a close button at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await page.goto("/");
		// Measured before opening: the scroll lock reserves a scrollbar gutter, which shifts the header in headless runs.
		const menu = width <= 600 ? await page.locator("[data-menu-toggle]").boundingBox() : null;
		const opener = homeLink(page);
		await opener.focus();
		await page.keyboard.press("Control+k");
		const dialog = page.getByRole("dialog", { name: "Search", exact: true });
		const close = dialog.getByRole("button", { name: "Close search" });
		await expect(close).toBeVisible();
		const box = (await close.boundingBox())!;
		expect(box.width).toBeGreaterThanOrEqual(width <= 1080 ? 44 : 40);
		if (menu) {
			// Search fills the screen. The icon aligns with the right edge of the wider, labelled Menu button.
			await expect.poll(async () => (await dialog.boundingBox())!.y).toBe(0);
			const sheet = (await dialog.boundingBox())!;
			expect([sheet.x, sheet.width, sheet.height].map(Math.round)).toEqual([0, width, 844]);
			const placed = (await close.boundingBox())!;
			expect([placed.x + placed.width, placed.y, placed.height].map(Math.round)).toEqual([menu.x + menu.width, menu.y, menu.height].map(Math.round));
		}
		await close.click();
		await expect(dialog).toBeHidden();
		await expect(opener).toBeFocused();
		await expect.poll(() => page.locator("[data-header]").evaluate((header) => (header as HTMLElement).inert)).toBe(false);
	});
}

test("popular searches run in the modal, and a slow answer offers the search page", async ({ page }) => {
	let releaseSlow!: () => void;
	const slow = new Promise<void>((resolve) => { releaseSlow = resolve; });
	const queries: string[] = [];
	await page.route("**/api/ai-search/search", async (route) => {
		const query = route.request().postDataJSON().messages[0].content;
		queries.push(query);
		if (queries.length === 2) await slow;
		try { await route.fulfill({ json: { success: true, result: { chunks: resultChunks(2) } } }); }
		catch { /* Superseded requests have been aborted. */ }
	});
	await page.goto("/");
	await page.keyboard.press("Control+k");
	const dialog = page.getByRole("dialog", { name: "Search", exact: true });
	const input = dialog.getByRole("combobox", { name: "Search", exact: true });
	const popular = dialog.getByRole("region", { name: "Popular searches" });
	const chips = popular.getByRole("link");
	const queryOf = async (index: number) => new URL((await chips.nth(index).getAttribute("href"))!, page.url()).searchParams.get("q")!;
	const [first, second] = [await queryOf(0), await queryOf(1)];

	// A pointer runs the search here rather than following the link to /search.
	await chips.nth(0).click();
	await expect(input).toHaveValue(first);
	await expect(dialog.getByRole("grid", { name: "Search results" }).getByRole("row")).toHaveCount(2);
	await expect(popular).toBeHidden();
	await expect(page).not.toHaveURL(/\/search/);

	// From the keyboard, focus returns to the field. A slow answer offers the /search page after four seconds.
	await input.fill("");
	await chips.nth(1).focus();
	await page.keyboard.press("Enter");
	await expect(input).toBeFocused();
	await expect(input).toHaveValue(second);
	await expect(dialog.getByRole("status")).toContainText("Searching");
	const fallback = dialog.getByRole("link", { name: "Use site search" });
	await expect(fallback).toBeHidden();
	await expect(fallback).toHaveAttribute("href", `/search?q=${encodeURIComponent(second)}`, { timeout: 8000 });
	await expect(dialog.getByRole("status")).toContainText("Taking longer than usual.");
	releaseSlow();
	await expect(dialog.getByRole("grid").getByRole("row")).toHaveCount(2);
	expect(queries).toEqual([first, second]);
});

test("search failures say what happened and offer a way on", async ({ page, context }) => {
	let mode: "unavailable" | "offline" | "working" = "unavailable";
	let requests = 0;
	await page.route("**/api/ai-search/search", (route) => {
		requests++;
		// Routes still answer while the context is offline, so fail the fetch as the network would.
		if (mode === "offline") return route.abort("internetdisconnected");
		return mode === "unavailable"
			? route.fulfill({ status: 503, json: { success: false, error: "Search is temporarily unavailable" } })
			: route.fulfill({ json: { success: true, result: { chunks: resultChunks(2) } } });
	});
	await page.goto("/");
	await page.keyboard.press("Control+k");
	const dialog = page.getByRole("dialog", { name: "Search", exact: true });
	const input = dialog.getByRole("combobox", { name: "Search", exact: true });
	await input.fill("hosting");
	const alert = dialog.getByRole("alert");
	await expect(alert).toContainText("We couldn’t load results.");
	await expect(alert.getByRole("link", { name: "Use site search" })).toHaveAttribute("href", "/search?q=hosting");
	mode = "working";
	await alert.getByRole("button", { name: "Try again" }).click();
	await expect(dialog.getByRole("grid").getByRole("row")).toHaveCount(2);
	await expect(input).toHaveValue("hosting");
	expect(requests).toBe(2);

	mode = "offline";
	await context.setOffline(true);
	await input.fill("backups");
	await expect(dialog.getByRole("alert")).toContainText("You’re offline");
	await expect(dialog.getByRole("alert").getByRole("button", { name: "Try again" })).toBeVisible();
	await expect(dialog.getByRole("alert").getByRole("link")).toHaveCount(0);
	mode = "working";
	await context.setOffline(false);
	await dialog.getByRole("alert").getByRole("button", { name: "Try again" }).click();
	await expect(dialog.getByRole("grid").getByRole("row")).toHaveCount(2);
});

test("Growth uses the service tabs on desktop and direct links beside the mobile selector", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 1440, height: 844 });
	await page.goto("/services#growth");
	const services = page.locator("#growth .lfw-shortcuts");
	await expect(services).toBeHidden();
	await expect(page.getByRole("tab", { name: "SEO", exact: true })).toBeVisible();
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(services).toBeVisible();
	const names = ["SEO", "Content", "Social media", "Analytics"];
	await expect(services.getByRole("listitem")).toHaveText(names);
	await expect(services.getByRole("link")).toHaveText(names);
	const seo = services.getByRole("link", { name: "SEO", exact: true });
	await seo.focus();
	await expect(seo).toBeFocused();
	const item = services.getByRole("listitem").first();
	const box = (await item.boundingBox())!;
	expect(box.height).toBeGreaterThanOrEqual(44);
	// The empty space beside the short label is part of the target.
	await page.mouse.click(box.x + box.width - 6, box.y + box.height / 2);
	await expect(page).toHaveURL(/\/services#seo$/);
	await expect(page.locator("#seo")).toBeInViewport();
});

// A linked card's link names where it goes; the card around it is only the bigger target. A screen reader then hears
// "Book a consultation", not the whole card read out as one link.
test("linked cards keep a short link name and the whole card as the target", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/services");
	const cards = page.locator("main .lf-card--interactive").filter({ has: page.locator(".lfw-card-title") });
	const count = await cards.count();
	expect(count).toBeGreaterThan(0);
	for (let index = 0; index < count; index++) {
		const card = cards.nth(index);
		const link = card.getByRole("link");
		await expect(link).toHaveCount(1);
		const label = card.locator(".lf-btn__label");
		const name = ((await label.count()) ? await label.innerText() : await card.locator(".lfw-card-title").innerText()).trim();
		await expect(link).toHaveAccessibleName(name);
	}

	// From the keyboard the ring goes around the whole card, drawn once.
	const card = cards.first();
	const link = card.getByRole("link");
	await link.focus();
	await expect(link).toBeFocused();
	await expect(card).toHaveCSS("outline-color", "rgb(39, 136, 145)");
	await expect(card).toHaveCSS("outline-offset", "2px");
	await expect(link).toHaveCSS("outline-style", "none");
	await expect(link).toHaveCSS("box-shadow", "none");

	// A click on the card's text, away from the link's own label, follows the link.
	const destination = new URL((await link.getAttribute("href"))!, page.url());
	const text = (await card.locator(".lfw-card-text").boundingBox())!;
	await page.mouse.click(text.x + 6, text.y + 6);
	await expect(page).toHaveURL(destination.href);
});

for (const width of [390, 1440]) {
	test(`legal section jumps move keyboard focus at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.goto("/privacy");
		const link = page.locator("[data-toc-link]").nth(2);
		const targetId = await link.getAttribute("data-toc-link");
		const target = page.locator(`[id="${targetId}"]`);
		if (width < 901) {
			await page.getByRole("combobox", { name: "Jump to section" }).selectOption(targetId!);
		} else {
			await link.focus();
			await page.keyboard.press("Enter");
		}
		await expect(page).toHaveURL(new RegExp(`#${targetId}$`));
		await expect(target).toBeFocused();
		await expect(target).toHaveAttribute("tabindex", "-1");
		await expect.poll(async () => {
			const heading = await target.boundingBox();
			const header = await page.locator("[data-header]").boundingBox();
			return heading!.y >= header!.height && heading!.y < 200;
		}).toBe(true);
	});
}

test("legal contents links preserve modified clicks", async ({ page }) => {
	await page.goto("/privacy");
	const prevented = await page.locator("[data-toc-link]").nth(2).evaluate((link) => {
		let intercepted = false;
		link.addEventListener("click", (event) => {
			intercepted = event.defaultPrevented;
			event.preventDefault(); // Observe the handler without opening a new tab.
		}, { once: true });
		link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }));
		return intercepted;
	});
	expect(prevented).toBe(false);
	await expect(page).toHaveURL(/\/privacy$/);
});

test("search and legal section links remain available without JavaScript", async ({ browser, baseURL }) => {
	const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
	const page = await context.newPage();
	await page.goto(`${baseURL}/privacy`);
	const link = page.locator("[data-toc-link]").nth(2);
	const targetId = await link.getAttribute("data-toc-link");
	await link.press("Enter");
	await expect(page).toHaveURL(new RegExp(`#${targetId}$`));
	await page.getByRole("contentinfo").getByRole("link", { name: "Search", exact: true }).press("Enter");
	await expect(page).toHaveURL(/\/search$/);
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
	await context.close();
});
