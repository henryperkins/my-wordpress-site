import { enquiryPost } from "./fixtures/enquiry";
import { expect, test, type Page } from "@playwright/test";
import { isBrowserCount, type BrowserCount } from "../../src/lib/enquiry-metrics";

const verify = process.env.PUBLIC_LAKEFRONT_METRICS === "verify";

test("same-site navigation keeps search and form parameters out of the Referer header", async ({ browser, baseURL }) => {
	test.skip(!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname));
	const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
	try {
		const response = await page.goto("/contact?service=hosting&lf_qa=private");
		expect(response!.headers()["referrer-policy"]).toBe("strict-origin");
		const navigation = page.waitForRequest(request => request.isNavigationRequest() && new URL(request.url()).pathname === "/privacy");
		await page.locator('footer a[href="/privacy"]').click();
		const nextRequest = await navigation;
		expect(await nextRequest.headerValue("referer")).toBe(new URL("/", baseURL).href);
	} finally {
		await page.close();
	}
});

if (!verify) {
	test("the main policy explains the disabled counters, opt-outs and separate providers", async ({ page, baseURL }) => {
		test.skip(!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname));
		await page.goto("/privacy");
		const policy = page.locator(".lfw-legal__body");
		for (const disclosure of ["optional inquiry counters are off", "Global Privacy Control", "Do Not Track",
			"directly through Alex", "Google Tag Manager", "_gcl_ls", "Cal.com", "ElevenLabs", "Cloudflare Web Analytics",
			"SHA-256", "Worker logs", "after the question mark", "up to 30 minutes", "within 14 days",
			"up to two years", "up to 90 days", "within 24 hours", "respond within 30 days"]) {
			await expect(policy).toContainText(disclosure);
		}
		await expect(policy.getByRole("link", { name: /standard Tag Manager request logs/ }))
			.toHaveAttribute("href", "https://support.google.com/tagmanager/answer/9323295?hl=en");
		await expect(policy.getByRole("link", { name: "arrange a consultation by email" })).toHaveAttribute("href", "/consultation#enquiry");
		// The contact card is hidden in print. The policy itself must still tell people how to exercise their rights.
		await page.emulateMedia({ media: "print" });
		await expect(policy.locator('a[href="mailto:henry@lakefrontdigital.io"]').last()).toBeVisible();
		await expect(policy.locator('a[href="tel:+17732318020"]')).toBeVisible();
	});

	test("a normal build does not enable collection on a preview", async ({ page, baseURL }) => {
		test.skip(!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname));
		await page.goto("/contact");
		await expect(page.locator("html")).not.toHaveAttribute("data-enquiry-metrics");
		await expect(page.locator('[name="lf_measure"]')).toHaveCount(0);
		const result = await page.request.post("/api/enquiry-events", { data: [] });
		expect(result.status()).toBe(404);
	});
}

async function watch(page: Page) {
	const rows: BrowserCount[] = [];
	await page.route("**/api/enquiry-events", async route => {
		const request = route.request();
		expect(request.method()).toBe("POST");
		expect(request.headers().referer).toBeUndefined();
		expect((await request.allHeaders()).cookie).toBeUndefined();
		const payload: unknown[] = request.postDataJSON();
		expect(payload.length).toBeGreaterThan(0);
		expect(payload.every(isBrowserCount)).toBe(true);
		rows.push(...payload as BrowserCount[]);
		await route.fulfill({ status: 204 });
	});
	return rows;
}

if (verify) test.describe("anonymous enquiry measurement", () => {
	test.beforeEach(async ({ baseURL, page }) => {
		expect(["localhost", "127.0.0.1"]).toContain(new URL(baseURL!).hostname);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.route("https://elevenlabs.io/**", route => route.abort());
		await page.route(enquiryPost, route => route.abort());
	});

	test("both engines deliver counts to the actual local collector with no cookies or referrer", async ({ page, baseURL }) => {
		await page.context().addCookies([{ name: "test-only", value: "exclude", url: baseURL! }]);
		const delivery = page.waitForResponse(r => r.url().endsWith("/api/enquiry-events"));
		await page.goto("/contact?service=wordpress#enquiry");
		await page.locator('input[name="name"]').fill("Example");
		const result = await delivery;
		expect(result.status()).toBe(204);
		const headers = await result.request().allHeaders();
		expect(headers.origin).toBe(new URL(baseURL!).origin);
		expect(headers.referer).toBeUndefined();
		expect(headers.cookie).toBeUndefined();
		expect(result.request().postDataJSON().every(isBrowserCount)).toBe(true);
	});

	test("visible placements count once, including a quick selection before navigation", async ({ page }) => {
		const rows = await watch(page);
		await page.setViewportSize({ width: 1440, height: 960 });
		await page.goto("/?utm_source=private-test#top");
		const select = page.locator(".lfw-hero__pair a").last();
		await expect.poll(() => rows.filter(([event,,pl]) => event === "cta_seen" && pl === "hero").length).toBe(2);
		expect(rows.some(([, ,pl]) => pl === "menu" || pl === "closing")).toBe(false);
		await page.evaluate(() => document.addEventListener("click", e => e.preventDefault()));
		await select.click();
		await select.click();
		await expect.poll(() => rows.filter(([event]) => event === "cta_selected").length).toBe(1);
		expect(rows).toContainEqual(["cta_selected", "home", "hero", "write", "desktop"]);
		await page.locator(".lfw-header__cta").click();
		await expect.poll(() => rows).toContainEqual(["cta_selected", "home", "header", "meet", "desktop"]);
		await page.setViewportSize({ width: 390, height: 844 });
		await page.getByRole("button", { name: "Open menu" }).click();
		await page.locator("[data-mobile-nav] [data-alex-trigger]").click();
		await expect.poll(() => rows.filter(([event]) => event === "alex_opened").length).toBe(1);
		for (const action of ["cta_seen", "cta_selected", "alex_opened"]) {
			expect(rows).toContainEqual([action, "home", "menu", "alex", "mobile"]);
		}
		expect(rows.some(([event]) => event === "call_started" || event === "call_connected")).toBe(false);
	});

	test("two invitations sharing the same hosting preset have different fixed placement labels", async ({ page }) => {
		const rows = await watch(page);
		await page.goto("/");
		await page.waitForLoadState("networkidle");
		await page.evaluate(() => document.addEventListener("click", e => e.preventDefault()));
		const routes = page.locator('#services a[href="/contact?service=hosting#enquiry"]');
		await expect(routes).toHaveCount(2);
		await routes.first().click();
		await routes.last().click();
		await expect.poll(() => rows.filter(([action]) => action === "cta_selected").map(row => row[2]))
			.toEqual(["site_move", "apps"]);
	});

	test("the contact chooser and managed hosting intro report their own placements", async ({ page }) => {
		const rows = await watch(page);
		await page.setViewportSize({ width: 1440, height: 960 });
		await page.goto("/contact");
		await page.waitForLoadState("networkidle");
		await page.evaluate(() => document.addEventListener("click", e => {
			if ((e.target as Element).closest("a")) e.preventDefault();
		}));
		await page.locator("#reply-message a").click();
		await page.locator("#reply-consultation a").click();
		await page.locator("#reply-alex [data-alex-trigger]").click();
		await expect.poll(() => rows.filter(([action]) => action === "alex_opened").length).toBe(1);
		await page.locator("[data-header] .lfw-alex-trigger").click();
		await page.locator("#reply-alex [data-alex-trigger]").click();
		await page.locator("elevenlabs-convai").evaluate(el => {
			el.dispatchEvent(new CustomEvent("elevenlabs-convai:call", { detail: { config: {} } }));
		});
		await expect.poll(() => rows.some(([action]) => action === "call_started")).toBe(true);
		expect(rows).toContainEqual(["cta_selected", "contact", "chooser", "write", "desktop"]);
		expect(rows).toContainEqual(["cta_selected", "contact", "chooser", "meet", "desktop"]);
		expect(rows).toContainEqual(["cta_selected", "contact", "chooser", "alex", "desktop"]);
		expect(rows.filter(([action, , place, route]) => action === "cta_selected" && place === "chooser" && route === "alex")).toHaveLength(1);
		expect(rows).toContainEqual(["alex_opened", "contact", "chooser", "alex", "desktop"]);
		expect(rows).toContainEqual(["call_started", "contact", "chooser", "alex", "desktop"]);
		await page.goto("/hosting");
		await page.waitForLoadState("networkidle");
		await page.evaluate(() => document.addEventListener("click", e => {
			if ((e.target as Element).closest("a")) e.preventDefault();
		}));
		await page.locator("#managed-hosting a").click();
		await expect.poll(() => rows.some(([action, p, place]) => action === "cta_selected" && p === "hosting" && place === "hosting")).toBe(true);
		expect(rows).toContainEqual(["cta_selected", "hosting", "hosting", "write", "desktop"]);
		expect(rows.some(([, , place]) => place === "other")).toBe(false);
	});

	test("a call, connection, review click, prefill and personal edit are distinct steps", async ({ page }) => {
		const rows = await watch(page);
		await page.goto("/contact?service=wordpress#enquiry");
		await page.waitForLoadState("networkidle");
		await page.locator("[data-alex-start]").click();
		await expect.poll(() => rows.some(([event]) => event === "alex_opened")).toBe(true);
		const widget = page.locator("elevenlabs-convai");
		await widget.evaluate(el => {
			const config = { onConnect: () => { el.setAttribute("data-callback", "called"); } };
			Object.assign(el, { mock: config });
			el.dispatchEvent(new CustomEvent("elevenlabs-convai:call", { detail: { config } }));
		});
		await expect.poll(() => rows.some(([event]) => event === "call_started")).toBe(true);
		expect(rows.some(([event]) => event === "call_connected")).toBe(false);
		for (let i = 0; i < 2; i++) {
			await widget.evaluate((el: any) => {
				el.mock.onConnect({ conversationId: "conv_PRIVATE" });
				el.mock.clientTools.show_enquiry_form({ intent: "project", name: "Sample", email: "sample@example.invalid", notes: "PRIVATE" });
			});
			await expect(widget).toHaveAttribute("data-callback", "called");
			await page.locator("[data-alex-action] a").click();
		}
		await expect.poll(() => rows.some(([event]) => event === "draft_filled")).toBe(true);
		expect(rows.some(([event]) => event === "form_started")).toBe(false);
		const form = page.locator("[data-enquiry] form");
		await expect(form.locator("textarea")).toHaveValue("PRIVATE");
		await form.locator("textarea").fill("A change");
		await form.locator("textarea").fill("Another change");
		await expect.poll(() => rows.some(([event]) => event === "form_started")).toBe(true);
		for (const step of ["call_started", "call_connected", "review_shown", "review_opened", "draft_filled", "form_started"]) {
			expect(rows.filter(([event]) => event === step)).toHaveLength(1);
		}
		expect(JSON.stringify(rows)).not.toMatch(/PRIVATE|@|Sample|wordpress|change/);
		await page.route(enquiryPost, route => route.fulfill({ json: { ok: true } }));
		const source = () => form.evaluate((f: HTMLFormElement) => new FormData(f).get("lf_measure"));
		expect(await source()).toBe("review");
		await form.getByRole("button", { name: "Send message" }).click();
		await page.locator("[data-enquiry-again]").click();
		expect(await source()).toBe("form");
		await form.locator('[name="name"]').fill("Example");
		await expect.poll(() => rows.filter(([event]) => event === "form_started").length).toBe(2);
	});

	test("cross-tab review transfers no personal details to the collector and requires a click", async ({ page, context }) => {
		const rows = await watch(page);
		await context.route("**/api/enquiry-events", route => route.fulfill({ status: 204 }));
		await page.goto("/hosting");
		await page.waitForLoadState("networkidle");
		await page.locator("elevenlabs-convai").evaluate(el => {
			const config = { clientTools: {} as Record<string, (args: unknown) => string> };
			el.dispatchEvent(new CustomEvent("elevenlabs-convai:call", { detail: { config } }));
			config.clientTools.show_enquiry_form({ intent: "project", email: "example@example.invalid" });
		});
		await expect.poll(() => rows.some(([event]) => event === "review_shown")).toBe(true);
		expect(rows.some(([event]) => event === "review_opened" || event === "draft_filled")).toBe(false);
		const next = page.waitForEvent("popup");
		await page.locator("[data-alex-action] a").click();
		const popup = await next;
		await expect(popup.locator("[data-alex-review][data-filled]")).toBeVisible();
		await expect.poll(() => rows.some(([event]) => event === "draft_filled")).toBe(true);
		expect(rows.filter(([event]) => event === "review_opened")).toHaveLength(1);
		expect(rows.some(([event]) => event === "cta_selected")).toBe(false);
		expect(JSON.stringify(rows)).not.toContain("@");
		await popup.close();
	});

	test("QA visits do not send engagement or mark form saves", async ({ page }) => {
		const rows = await watch(page);
		const qa = await page.goto("/contact?lf_qa=1");
		expect(qa!.headers()["cache-control"]).toContain("no-store");
		await expect(page.locator("[name=lf_measure]")).toHaveCount(0);
		await page.context().addCookies([{ name: "lf_qa", value: "1", url: page.url() }]);
		await page.goto("/contact");
		await expect(page.locator("[name=lf_measure]")).toHaveCount(0);
		expect(rows).toEqual([]);
	});

	test("opening the skip link once keeps that browser's later visits out of the counts", async ({ page }) => {
		const rows = await watch(page);
		await page.goto("/api/skip-counting");
		await expect(page.locator("body")).toContainText("no longer counted");
		const [cookie] = await page.context().cookies();
		expect(cookie.expires - Date.now() / 1000).toBeGreaterThan(300 * 86400);
		await page.goto("/contact");
		await expect(page.locator("[name=lf_measure]")).toHaveCount(0);
		await page.locator("[data-enquiry] input[name=name]").fill("Example");
		await page.waitForTimeout(1500);
		expect(rows).toEqual([]);
	});

	for (const signal of ["globalPrivacyControl", "doNotTrack"]) test(`${signal} suppresses engagement and form markers`, async ({ page }) => {
		const rows = await watch(page);
		await page.addInitScript(key => Object.defineProperty(navigator, key, { value: key === "doNotTrack" ? "1" : true }), signal);
		await page.goto("/consultation#enquiry");
		await expect(page.locator("[name=lf_measure]")).toBeDisabled();
		await page.locator("input[name=name]").fill("Test");
		expect(await page.locator("[data-enquiry] form").evaluate((f: HTMLFormElement) => new FormData(f).has("lf_measure"))).toBe(false);
		await page.waitForTimeout(1500);
		expect(rows).toEqual([]);
	});
});
