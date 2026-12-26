import { enquiryPost, enquiryOrAlexPost } from "./fixtures/enquiry";
import copy from "../../seed/enquiry-copy.json" with { type: "json" };
import { expect, test, type Page } from "@playwright/test";
import { isBrowserCount, type BrowserCount } from "../../src/lib/enquiry-metrics";

// The browser runner prepares a separate EmDash seed for this phase.
// Never probe the real assistant, submit to production or access a live calendar.
const full = process.env.PUBLIC_LAKEFRONT_FUNNEL === "problems";
const measured = process.env.PUBLIC_LAKEFRONT_METRICS === "verify";
const brief = { intent: "project", name: "Test owner", email: "owner@example.invalid", notes: "A private request" };

async function fixture(page: Page) {
	const requests: string[] = [];
	const saves: string[] = [];
	const counts: BrowserCount[] = [];
	await page.context().route(/https:\/\/[^/]*elevenlabs\.io\//, async route => {
		requests.push(route.request().url());
		if (!route.request().url().endsWith("convai-widget/index.js")) return route.abort();
		await route.fulfill({ contentType: "text/javascript", body: `
			customElements.define("elevenlabs-convai", class extends HTMLElement {
				connectedCallback() {
					const root = this.attachShadow({mode:"open"});
					const button = document.createElement("button");
					button.textContent = button.title = this.getAttribute("start-call-text");
					button.onclick = () => {
						if (this.call) {
							this.call.onDisconnect?.({});
							this.call = undefined;
							button.textContent = button.title = "Start voice call";
							return;
						}
						this.call = {};
						this.dispatchEvent(new CustomEvent("elevenlabs-convai:call", {detail:{config:this.call}}));
						this.call.onConnect?.({conversationId:"private-call"});
						button.textContent = button.title = "End";
					};
					root.append(button);
				}
			});
		` });
	});
	await page.context().route(enquiryOrAlexPost, async route => {
		saves.push(route.request().url());
		await route.fulfill({ json: { ok: true } });
	});
	await page.context().route("**/api/enquiry-events", async route => {
		const headers = await route.request().allHeaders();
		expect(headers.cookie).toBeUndefined();
		expect(headers.referer).toBeUndefined();
		const data = route.request().postDataJSON();
		expect(data.every(isBrowserCount)).toBe(true);
		counts.push(...data);
		await route.fulfill({ status: 204 });
	});
	return { requests, saves, counts };
}

async function offer(page: Page, args: Record<string, unknown> = brief) {
	return page.locator("elevenlabs-convai").evaluate((el: any, fields) =>
		el.call.clientTools.show_enquiry_form(fields), args);
}

if (full) test.describe("staged contact routes", () => {
	test.beforeEach(async ({ page, baseURL }) => {
		expect(["127.0.0.1", "localhost"]).toContain(new URL(baseURL!).hostname);
		await page.emulateMedia({ reducedMotion: "reduce" });
	});

	test("the first screen fits all three choices and the desktop header retains direct scheduling", async ({ page }) => {
		const { requests } = await fixture(page);
		await page.goto("/");
		const header = page.locator("[data-header]");
		const hero = page.locator(".lfw-hero__pair");
		await expect(header.locator(".lfw-header__cta")).toHaveAttribute("href", "/consultation#enquiry");
		await expect(header.locator(".lfw-header__cta")).toHaveText(copy.consultation);
		await expect(page.locator(".lfw-cover .lfw-lead")).toHaveText("Work directly with Henry Perkins, even if someone else built your site. Alex, our AI assistant, can help draft your message.");
		await expect(page.locator("#lfw-alex-title")).toHaveText(copy.alex.heading);
		await expect(page.locator(".lfw-alex__guide .lfw-p")).toHaveText(copy.alex.intro);
		await expect(page.locator(".lfw-alex__info")).toContainText("time and time zone with Cal.com");
		await expect(page.locator("[data-alex-written]")).toHaveText(copy.button);
		await expect(hero.getByText("Send Henry a message")).toBeVisible();
		await expect(hero.getByRole("link", { name: "Talk with Alex" })).toBeVisible();
		await expect(hero.getByText(/free consultation with Henry/)).toBeVisible();
		await expect(page.locator("main")).not.toContainText(/clear brief|already know what you need/);
		await page.evaluate(() => document.fonts.ready);
		for (const [width, height] of [[1440,900],[1081,800],[1024,768],[768,1024],[601,812],[390,844],[320,568],[360,741],[375,812],[390,741],[430,932]]) {
			await page.setViewportSize({ width, height });
			if (width === 1081) await expect(header.locator(".lfw-header__cta")).toBeVisible();
			for (const action of await hero.getByRole("link").all()) await expect(action).toBeInViewport({ ratio: 0.99 });
			expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
		}
		expect(requests).toEqual([]);
		await hero.getByRole("link", { name: /free consultation with Henry/ }).click();
		await expect(page).toHaveURL(/\/consultation#enquiry$/);
		await expect(page.locator("[data-enquiry] form")).toBeVisible();
		await expect(page.locator("[data-mobile-enquiry]")).toHaveCount(0);
	});

	test("the compact homepage buttons require both a narrow and a short screen", async ({ page }) => {
		await page.goto("/");
		await page.evaluate(() => document.fonts.ready);
		const buttons = page.locator(".lfw-journey .lf-btn");
		await expect(buttons).toHaveCount(2);
		for (const [width, height, size, leading] of [[320,568,48,1.45], [359,600,48,1.45], [360,600,52,1.55], [320,601,52,1.55], [390,844,52,1.55]]) {
			await page.setViewportSize({ width, height });
			for (const button of await buttons.all()) await expect(button).toHaveCSS("height", size + "px");
			const ratio = await page.locator(".lfw-cover .lfw-lead").evaluate(el => {
				const style = getComputedStyle(el);
				return parseFloat(style.lineHeight) / parseFloat(style.fontSize);
			});
			expect(ratio).toBeCloseTo(leading);
		}
	});

	test("the published system fonts keep all three actions and the enlarged form example in view", async ({ page }) => {
		await fixture(page);
		// Model Studio can override the sample fonts independently of the build.
		const theme = ":root:root { --font-display: system-ui, sans-serif; --font-body: system-ui, sans-serif; }";
		await page.goto("/");
		await page.addStyleTag({ content: theme });
		const links = page.locator(".lfw-journey a");
		await expect(links).toHaveCount(3);
		for (const [width, height] of [[320,568],[320,601],[320,741],[340,741],[390,818],[412,741],[428,812],[601,812],[680,741]]) {
			await page.setViewportSize({ width, height });
			await page.evaluate(() => window.scrollTo(0, 0));
			for (const link of await links.all()) await expect(link, width + " × " + height).toBeInViewport({ ratio: 0.99 });
		}
		await page.setViewportSize({ width: 320, height: 568 });
		await page.goto("/contact?service=wordpress&context=store#enquiry");
		await page.addStyleTag({ content: theme + "html { font-size: 200% !important; }" });
		const notes = page.locator("[data-enquiry] textarea");
		expect(await notes.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(2);
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
	});

	test("each invitation keeps its reviewed label and the original consultation destination", async ({ page }) => {
		await fixture(page);
		await page.goto("/");
		await expect(page.locator("#consultation .lf-btn")).toHaveText(copy.consultation);
		await expect(page.locator("[data-header] .lfw-header__cta")).toHaveAttribute("href", "/consultation#enquiry");
		await expect(page.locator("[data-header] .lfw-header__cta")).toHaveText(copy.consultation);
		await expect(page.locator("[data-mobile-enquiry] [data-mobile-write]")).toHaveText("Message Henry");
		await expect(page.locator("[data-invite=unsure] a")).toHaveText(copy.alex.invitations.unsure);
		await page.goto("/services#wordpress");
		await expect(page.locator("#talk-with-alex [data-alex-start]")).toHaveText("Set up voice call");
		await expect(page.locator("#performance [data-alex-trigger]")).toHaveText(copy.alex.invitations.performance);
		await expect(page.locator("[data-invite=growth] [data-alex-trigger]")).toHaveText(copy.alex.invitations.growth);
		for (const id of ["social", "analytics", "wordpress", "seo", "content"]) {
			await expect(page.locator("#" + id + ' a[href="/consultation#enquiry"]')).toHaveText(copy.consultation);
		}
		await page.goto("/hosting");
		await expect(page.locator("[data-alex-start]")).toHaveText("Set up voice call");
		await page.goto("/contact");
		await expect(page.locator('#reply-consultation a')).toHaveAccessibleName(copy.consultation);
		await expect(page.locator("[data-invite=project]")).toHaveCount(0);
		await expect(page.locator(".lfw-contact__intro h2")).toHaveText("Send a message");
		await expect(page.locator('[data-enquiry] [type="submit"]')).toHaveText("Send message");
		await page.goto("/contact?service=hosting#enquiry");
		await expect(page.locator("[data-invite=project] a")).toHaveText(copy.alex.invitations.project);
		await page.goto("/consultation");
		await expect(page.locator('[data-header] .lfw-header__cta')).toHaveAttribute("href", "#enquiry");
		await expect(page.locator('main a[href="#enquiry"]')).toHaveText(copy.consultation);
		await expect(page.locator(".lfw-contact__intro h2")).toHaveText(copy.consultation);
		await expect(page.locator('[data-enquiry] [type="submit"]')).toHaveText("Request a time by email");
		await expect(page.locator('[data-invite=availability] a')).toHaveText("Check availability with Alex");
		// The missing-page links name the same destination the same way as the header.
		await page.goto("/missing-page");
		await expect(page.locator('.lfw-404__links a[href="/consultation#enquiry"]')).toHaveText(copy.consultation);
	});

	test("contact actions reflow at 320px with doubled text", async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 720 });
		for (const path of ["/", "/services#performance", "/hosting#e-commerce", "/contact#enquiry", "/consultation#enquiry"]) {
			await page.goto(path);
			await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
			await page.evaluate(() => document.fonts.ready);
			const overflow = await page.evaluate(() => {
				const controls = document.querySelectorAll(".lfw-journey a, .lfw-invite a, [data-mobile-enquiry] a, #talk-with-alex button, .lfw-panel .lf-btn");
				return Math.max(document.documentElement.scrollWidth - innerWidth, ...[...controls].map(el => {
					const rect = el.getBoundingClientRect();
					return Math.max(-rect.left, rect.right - innerWidth, el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight);
				}));
			});
			expect(overflow, path).toBeLessThanOrEqual(2);
		}
	});

	test("the first visible tab doesn't select a need, and only a topic chosen for this call is shared", async ({ page }) => {
		const { saves, requests } = await fixture(page);
		await page.goto("/services?note=private");
		const start = page.getByRole("button", { name: "Start voice call" });
		const topic = page.getByRole("checkbox", { name: "Share this topic with Alex" });
		const config = () => page.locator("elevenlabs-convai").evaluate((el: any) => el.call.dynamicVariables);
		const written = page.locator("[data-alex-written]");
		await expect(page.locator("#performance")).toBeVisible();
		await expect(written).toHaveAttribute("href", "/contact#enquiry");
		await expect(page.locator("[data-alex-example]")).toBeHidden();
		expect(requests).toEqual([]);
		await page.locator("[data-header] .lfw-alex-trigger").click();
		await start.click();
		expect(await config()).toEqual({ visitor_topic: "general" });
		await offer(page);
		await expect(page.locator("[data-alex-action] a")).toHaveAttribute("href", "/contact#enquiry");
		await page.getByRole("button", { name: "End", exact: true }).click();
		await page.locator('[role=tab][aria-controls="performance"]').click();
		await expect(page.locator("[data-alex-question]")).toHaveText("Why is my website slow?");
		await topic.check();
		await page.locator('[role=tab][aria-controls="seo"]').click();
		await expect(topic).not.toBeChecked();
		await expect(page.locator("[data-alex-question]")).toHaveText("How can more local customers find me?");
		await topic.focus();
		await page.keyboard.press("Space");
		expect(requests).toHaveLength(1);
		await start.click();
		expect(await config()).toEqual({ visitor_topic: "seo" });
		await expect(topic).toBeDisabled();
		await expect(page.locator("[data-alex-action] a")).toHaveCount(0);
		await page.getByRole("button", { name: "End", exact: true }).click();
		await expect(topic).not.toBeChecked();
		await start.click();
		expect(await config()).toEqual({ visitor_topic: "general" });
		expect(saves).toEqual([]);
	});

	test("correcting speed to SEO reuses the open review and respects later edits and clears", async ({ page, context }) => {
		const { saves } = await fixture(page);
		await page.goto("/services#performance");
		await page.locator("#performance [data-alex-trigger]").click();
		await page.getByRole("button", { name: "Start voice call" }).click();
		await offer(page);
		const review = page.getByRole("link", { name: "Review your message (another tab)", exact: true });
		const popup = page.waitForEvent("popup");
		await review.click();
		const tab = await popup;
		await expect(tab.locator("[name=notes]")).toHaveValue(brief.notes);
		await tab.locator("[name=notes]").fill("My own text");
		await offer(page, { ...brief, topic: "seo" });
		await expect(review).toHaveAttribute("href", "/contact?service=seo#enquiry");
		await expect(tab.locator("[data-service-key=performance]")).toBeChecked();
		await review.click();
		await expect(tab).toHaveURL(/contact\?service=seo#enquiry$/);
		await expect(tab.locator(".lfw-contact__intro h2").first()).toHaveText(copy.project.seo[0]);
		await expect(tab.locator("[data-service-key=seo]")).toBeChecked();
		await expect(tab.locator("[data-service-key=performance]")).not.toBeChecked();
		await expect(tab.locator("[data-enquiry] form")).toHaveAttribute("action", "/api/enquiry?service=seo");
		await tab.getByRole("button", { name: "Change selected services" }).click();
		await tab.locator("label:has([data-service-key=seo])").click();
		await offer(page, { ...brief, topic: "store" });
		await review.click();
		await expect(tab.locator("[name=needs]:checked")).toHaveCount(0);
		await expect(tab.locator("[name=notes]")).toHaveValue("My own text");
		await expect(tab.locator("[data-alex-review]")).toHaveText("We kept your service choices. Check your details before sending.");
		expect(context.pages()).toHaveLength(2);
		expect(saves).toEqual([]);
		await tab.close();
	});

	test("sharing a store topic excludes form details and a second need clears the suggestion", async ({ page }) => {
		const { saves } = await fixture(page);
		await page.goto("/contact?service=wordpress&context=store&reference=private#enquiry");
		await page.locator("[data-enquiry] input[name=email]").fill(brief.email);
		await page.locator("[data-enquiry] textarea[name=notes]").fill(brief.notes);
		await page.locator("[data-header] .lfw-alex-trigger").click();
		await expect(page.locator("[data-alex-question]")).toHaveText(copy.alex.questions.store);
		await page.locator("[data-alex-share]").check();
		await page.getByRole("button", { name: "Start voice call" }).click();
		const variables = () => page.locator("elevenlabs-convai").evaluate((el: any) => el.call.dynamicVariables);
		expect(await variables()).toEqual({ visitor_topic: "store" });
		await page.getByRole("button", { name: "End", exact: true }).click();
		await page.getByRole("button", { name: "Change selected services" }).click();
		await page.locator("label:has([data-service-key=seo])").click();
		await expect(page.locator("[data-alex-example]")).toBeHidden();
		await page.getByRole("button", { name: "Start voice call" }).click();
		expect(await variables()).toEqual({ visitor_topic: "general" });
		await offer(page, { intent: "project", topic: "performance" });
		await page.getByRole("link", { name: "Review your message", exact: true }).click();
		await expect(page.locator("input[name=needs]:checked")).toHaveCount(2);
		await expect(page.locator("input[name=email]")).toHaveValue(brief.email);
		await expect(page.locator("textarea[name=notes]")).toHaveValue(brief.notes);
		expect(saves).toEqual([]);
	});

	test("a local review can switch to a store, an app or multiple needs without submitting", async ({ page }) => {
		const { saves } = await fixture(page);
		await page.goto("/contact?service=performance#enquiry");
		await page.locator("[data-header] .lfw-alex-trigger").click();
		await page.getByRole("button", { name: "Start voice call" }).click();
		for (const [topic, query] of [["store","?service=wordpress&context=store"], ["app","?service=hosting&context=app"], ["general",""]] as const) {
			await offer(page, { ...brief, topic });
			await page.getByRole("link", { name: "Review your message", exact: true }).click();
			expect(new URL(page.url()).search).toBe(query);
			await expect(page.locator(".lfw-contact__intro h2").first()).toHaveText(copy.project[topic][0]);
			await expect(page.locator("[name=needs]:checked")).toHaveCount(query ? 1 : 0);
		}
		expect(await offer(page, { ...brief, topic: "seo&email=private" })).toBe("unavailable");
		await expect(page.locator("[data-alex-action] a")).toHaveCount(0);
		expect(saves).toEqual([]);
	});

	test("the review link expires independently and removing it keeps the service link", async ({ page }) => {
		const { saves } = await fixture(page);
		await page.clock.install();
		await page.goto("/services");
		await page.locator("[data-alex-start]").click();
		await page.getByRole("button", { name: "Start voice call" }).click();
		const action = page.locator("[data-alex-action]");
		const service = () => page.locator("elevenlabs-convai").evaluate((el: any) =>
			el.call.clientTools.show_service_page({ page: "hosting" }));
		await offer(page, { ...brief, topic: "seo" });
		await page.clock.fastForward(240_000);
		await service();
		await expect(action.locator("a")).toHaveCount(2);
		await page.clock.fastForward(61_000);
		await expect(action.locator("a")).toHaveCount(1);
		await expect(action.locator("a")).toHaveAttribute("href", "/hosting");
		await offer(page, { ...brief, topic: "app" });
		await expect(action.getByRole("link", { name: /Review/ })).toHaveAttribute("href", "/contact?service=hosting&context=app#enquiry");
		await action.getByRole("button", { name: "Remove link" }).press("Enter");
		await expect(action.locator("a")).toHaveCount(1);
		await expect(action.locator("a")).toHaveAccessibleName("Explore hosting (new tab)");
		await expect(action.locator("a")).toBeFocused();
		await expect(action).not.toContainText(brief.email);
		expect(saves).toEqual([]);
	});

	test("the Alex invitation loads controls, never a session, and a review requires a second decision", async ({ page }) => {
		const { requests, saves, counts } = await fixture(page);
		await page.goto("/services#performance");
		const region = page.locator("#talk-with-alex");
		const trigger = page.locator("#performance [data-alex-trigger]");
		await expect(trigger).toHaveText("Talk through the slowdown with Alex");
		await trigger.press("Enter");
		const start = region.getByRole("button", { name: "Start voice call" });
		await expect(start).toBeVisible();
		await expect(start).toHaveAccessibleDescription(/AI assistant.*microphone.*ElevenLabs records and transcribes.*up to 10 minutes.*confirm a booking.*Cal.com/);
		await expect(region).not.toHaveAttribute("data-alex-active");
		await expect(region.locator("[data-alex-written]")).toHaveAttribute("href", "/contact?service=performance#enquiry");
		expect(requests).toHaveLength(1);
		expect(saves).toEqual([]);
		await start.click();
		expect(await offer(page)).toBe("link_shown");
		const review = region.locator("[data-alex-action] a");
		await expect(review).toHaveAttribute("href", "/contact?service=performance#enquiry");
		await expect(region.locator("[data-alex-written]")).toBeHidden();
		await expect(region.getByRole("button", { name: "Remove link" })).toBeVisible();
		await expect(region.locator("#lfw-alex-notice")).toBeVisible();
		expect(page.context().pages()).toHaveLength(1);
		const received = page.waitForEvent("popup");
		await review.click();
		const tab = await received;
		await expect(tab.locator("[name=notes]")).toHaveValue(brief.notes);
		await expect(tab.locator("[data-service-key=performance]")).toBeChecked();
		expect(await tab.evaluate(() => window.opener === null)).toBe(true);
		await tab.getByRole("button", { name: "Change selected services" }).click();
		await tab.locator("label:has([data-service-key=performance])").click();
		await expect(tab.locator("[data-service-key=performance]")).not.toBeChecked();
		await tab.locator("[name=notes]").fill("My edit");
		expect(saves).toEqual([]);
		await tab.locator("[data-enquiry] [type=submit]").click();
		await expect(tab.locator("[data-enquiry-done]")).toBeVisible();
		expect(saves).toHaveLength(1);
		if (measured) {
			await expect.poll(() => counts.some(row => row[0] === "draft_filled")).toBe(true);
			expect(counts.filter(row => row[0] === "call_started" && row[2] === "performance")).toHaveLength(1);
			expect(JSON.stringify(counts)).not.toMatch(/private|owner@example|My edit/);
		}
	});

	test("a review link still fills the draft after its first new tab is closed", async ({ page }) => {
		const { saves } = await fixture(page);
		await page.goto("/services#performance");
		await page.locator("#performance [data-alex-trigger]").click();
		await page.getByRole("button", { name: "Start voice call" }).click();
		expect(await offer(page)).toBe("link_shown");
		const review = page.locator("[data-alex-action] a");
		const first = page.waitForEvent("popup");
		await review.click();
		const firstTab = await first;
		await expect(firstTab.locator("[name=notes]")).toHaveValue(brief.notes);
		await firstTab.close();
		const second = page.waitForEvent("popup");
		await review.click();
		const secondTab = await second;
		await expect(secondTab.locator("[name=name]")).toHaveValue(brief.name);
		await expect(secondTab.locator("[name=notes]")).toHaveValue(brief.notes);
		await expect(secondTab.locator("[data-service-key=performance]")).toBeChecked();
		expect(saves).toEqual([]);
		await secondTab.close();
	});

	test("the contact chooser keeps opening, calling, reviewing and sending separate", async ({ page }) => {
		const { requests, saves, counts } = await fixture(page);
		await page.goto("/contact");
		await expect(page.locator("[data-invite=project]")).toHaveCount(0);
		await expect(page.locator("#reply-alex")).toContainText("ElevenLabs records and transcribes calls.");
		expect(requests).toEqual([]);
		await page.locator("#reply-alex [data-alex-trigger]").click();
		const start = page.getByRole("button", { name: "Start voice call" });
		await expect(start).toBeVisible();
		expect(requests).toEqual(["https://elevenlabs.io/convai-widget/index.js"]);
		await start.click();
		await offer(page);
		const form = page.locator("#enquiry form");
		await expect(form.locator("[name=notes]")).toHaveValue("");
		await page.locator("[data-alex-action] a").click();
		await expect(form.locator("[name=notes]")).toHaveValue(brief.notes);
		await form.locator("[name=notes]").fill("My revised brief");
		expect(saves).toEqual([]);
		await form.locator("[type=submit]").click();
		await expect(page.locator("[data-enquiry-done]")).toBeVisible();
		expect(saves.map(url => new URL(url).pathname)).toEqual(["/api/enquiry"]);
		if (measured) {
			await expect.poll(() => counts.some(row => row[0] === "draft_filled" && row[2] === "chooser")).toBe(true);
			expect(counts.filter(row => row[0] === "call_started" && row[2] === "chooser")).toHaveLength(1);
		}
	});

	test("a visitor can correct or abandon an on-page draft without saving", async ({ page }) => {
		const { saves } = await fixture(page);
		await page.goto("/contact?service=hosting#enquiry");
		await page.locator("textarea[name=notes]").fill("Keep this edit");
		await page.locator('[data-invite="project"] a').click();
		await page.getByRole("button", { name: "Start voice call" }).click();
		await offer(page);
		await page.locator("[data-alex-action] a").click();
		await expect(page.locator("[name=name]")).toHaveValue(brief.name);
		await expect(page.locator("[name=notes]")).toHaveValue("Keep this edit");
		await expect(page.locator("[data-service-key=hosting]")).toBeChecked();
		await expect(page.locator("[data-invite=project]")).toBeHidden();
		await expect(page.locator("[data-alex-review]")).toContainText("We couldn’t add everything");
		await page.locator("elevenlabs-convai button").click();
		await page.reload();
		expect(saves).toEqual([]);
	});

	test("availability and email scheduling stay separate", async ({ page }) => {
		const { saves, requests } = await fixture(page);
		await page.goto("/consultation#enquiry");
		const email = page.locator("[data-enquiry] input[name=email]");
		await email.fill(brief.email);
		await expect(page.locator(".lfw-contact__intro")).toContainText("Nothing is booked yet.");
		await expect(page.locator(".lfw-form__foot [data-invite=availability]")).toHaveText(copy.alex.invitations.availability);
		expect(requests).toHaveLength(0);
		await page.getByRole("link", { name: "Check availability with Alex" }).click();
		const region = page.locator("#talk-with-alex");
		await expect(region).toContainText("time zone");
		await expect(region).toContainText("30-minute video consultation");
		await expect(region).toContainText("ElevenLabs records and transcribes calls, which last up to 10 minutes.");
		await expect(region.getByRole("link", { name: copy.button })).toHaveCount(0);
		await expect(region).toContainText("When you confirm a booking, we share your name, email, time and time zone with Cal.com.");
		await region.getByRole("link", { name: "Request a time by email" }).click();
		await expect(email).toHaveValue(brief.email);
		expect(saves).toEqual([]);
		await page.locator("[name=name]").fill(brief.name);
		await page.getByRole("button", { name: "Request a time by email" }).click();
		await expect(page.locator("[data-enquiry-done]")).toContainText("Nothing is booked yet.");
		expect(saves.map(url => new URL(url).pathname)).toEqual(["/api/enquiry"]);
	});

	test("problem routes, the founder link and articles lead to the right starting point", async ({ page }) => {
		await fixture(page);
		await page.goto("/");
		await expect(page.locator("#services h2").first()).toContainText("Does any of this sound familiar?");
		await expect(page.locator("#hosting .lfw-plainsplit__checks")).toHaveCount(0);
		await expect(page.locator("#hosting dd")).toHaveText(["AWS", "Daily", "24/7 alerts", "99.9%"]);
		await expect(page.locator("#consultation h3")).toHaveText("What a quote can include");
		await expect(page.locator("#consultation ul li")).toHaveCount(4);
		await expect(page.locator("#hosting .lfw-lead")).not.toContainText(/backups|monitoring/i);
		await expect(page.locator("#consultation .lfw-lead")).toContainText("30 minutes");
		await expect(page.locator(".lfw-closing h2")).toHaveText("What do you need from your website?");
		for (const [name, path] of [
			["Tell us about your idea", "/contact?service=wordpress#enquiry"],
			["Explore ongoing care", "/hosting#management"],
			["Tell us about your app", "/contact?service=hosting&context=app#enquiry"],
			["Discuss my hosting", "/contact?service=hosting#enquiry"],
			["Request a consultation with Henry", "/consultation#enquiry"],
			["Ask Alex where to start", "#talk-with-alex"],
		]) await expect(page.locator("main").getByRole("link", { name, exact: true })).toHaveAttribute("href", path);
		await page.getByRole("link", { name: "Ask Alex about growth" }).click();
		await expect(page.locator("[data-alex-written]")).toHaveAttribute("href", "/contact?service=marketing#enquiry");
		for (const [slug, service] of [["seo-content-strategy","content"],["on-page-optimization","seo"]]) {
			await page.goto("/blog/" + slug);
			await expect(page.locator(".lfw-alex__guide .lfw-p")).toHaveText(copy.alex.topicIntro);
			await expect(page.locator("[data-alex-example]")).toBeVisible();
			await expect(page.getByRole("link", { name: service === "content" ? "Ask Henry about content strategy" : "Ask Henry about SEO" })).toHaveAttribute("href", `/contact?service=${service}#enquiry`);
		}
	});

	test("the Growth cover puts the written enquiry first and keeps Alex optional", async ({ page }) => {
		const { requests, saves } = await fixture(page);
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto("/#cover-growth");
		const cover = page.locator('[data-cover="cover-growth"]');
		await expect(cover.locator("h2")).toBeFocused();
		const actions = cover.locator(".cover-copy").getByRole("link");
		await expect(actions).toHaveText(["Tell us about your goals", "Ask Alex about growth"]);
		const primary = actions.first();
		const action = actions.last();
		await page.evaluate(() => document.fonts.ready);
		expect((await primary.boundingBox())!.y).toBeCloseTo((await action.boundingBox())!.y, 0);
		await expect(primary).toHaveAttribute("href", "/contact?service=marketing#enquiry");
		await expect(primary).toHaveCSS("background-color", "rgb(242, 107, 91)");
		await expect(primary.locator('[data-icon="arrow-right"]')).toBeVisible();
		await expect(action).toHaveClass(/lf-btn--outline/);
		await expect(action.locator('[data-icon="phone"]')).toBeVisible();
		await expect(action).toHaveAttribute("aria-describedby", "lfw-alex-notice");
		await expect(action).toHaveAttribute("href", "#talk-with-alex");
		await expect(action).toHaveAttribute("data-service", "marketing");
		await page.keyboard.press("Tab");
		await expect(primary).toBeFocused();
		await page.keyboard.press("Tab");
		await expect(action).toBeFocused();
		expect(requests).toEqual([]);
		await page.keyboard.press("Enter");
		await expect(page.getByRole("button", { name: "Start voice call" })).toBeVisible();
		const write = page.locator("[data-alex-written]");
		await expect(write).toHaveAttribute("href", "/contact?service=marketing#enquiry");
		await write.click();
		await expect(page.locator("[data-service-key=marketing]")).toBeChecked();
		expect(saves).toEqual([]);
	});

	test.describe("short phones", () => {
		test.use({ viewport: { width: 320, height: 568 }, hasTouch: true });

		test("the call control stays in view below a suggested question and the disclosures", async ({ page }) => {
			const { requests } = await fixture(page);
			await page.emulateMedia({ reducedMotion: "reduce" });
			await page.goto("/hosting");
			await page.evaluate(() => document.fonts.ready);
			const band = page.locator("#talk-with-alex");
			await band.evaluate(element => element.scrollIntoView({ block: "start" }));
			await expect(band.locator("[data-alex-question]")).toBeInViewport({ ratio: 1 });
			await expect(band.locator("[data-alex-written]")).toBeInViewport({ ratio: 1 });
			await expect(band.locator("#lfw-alex-notice")).toBeInViewport({ ratio: 1 });
			await expect(band.locator("#lfw-alex-booking")).toBeInViewport({ ratio: 1 });
			// Allow for the full touch widget, even though the fixture renders just its button.
			const slot = (await band.locator(".lfw-alex__slot").boundingBox())!;
			expect(slot.y + 74).toBeLessThanOrEqual(568);
			expect(requests).toEqual([]);
			await band.locator("[data-alex-start]").tap();
			await expect(band.getByRole("button", { name: "Start voice call" })).toBeInViewport({ ratio: 1 });
			await expect(band).not.toHaveAttribute("data-alex-active");
		});

		test("a tap opens each service with its whole action clear of the contact bar", async ({ page }) => {
			const { requests } = await fixture(page);
			await page.goto("/");
			await page.evaluate(() => document.fonts.ready);
			for (const service of ["websites", "wordpress", "apps", "growth"]) {
				await page.locator("#cover-" + service + " .cover-open").tap();
				const cover = page.locator('[data-cover="cover-' + service + '"]');
				await expect(cover.locator("h2")).toBeFocused();
				const actions = cover.locator(".cover-copy .lf-btn");
				await expect(actions).toHaveCount(service === "growth" ? 2 : 1);
				for (const action of await actions.all()) {
					await expect(action).toBeInViewport({ ratio: 1 });
					await expect(action).toHaveCSS("min-height", "52px");
				}
				await expect(page.locator("[data-mobile-enquiry]")).toHaveAttribute("hidden", "");
				if (service === "growth") {
					await actions.first().tap();
					await expect(page).toHaveURL(/\/contact\?service=marketing#enquiry$/);
					await expect(page.locator("[data-service-key=marketing]")).toBeChecked();
					break;
				}
				await cover.locator(".cover-return").tap();
				await expect(page.locator(".service-covers")).toBeHidden();
			}
			expect(requests).toEqual([]);
		});
	});

	test("the mobile bar follows service changes and hides near actions, menus, search and active calls", async ({ page }) => {
		const { requests, counts } = await fixture(page);
		await page.setViewportSize({ width: 390, height: 760 });
		await page.goto("/services");
		const bar = page.locator("[data-mobile-enquiry]");
		const write = bar.locator("[data-mobile-write]");
		await expect(bar).toBeHidden();
		await page.evaluate(() => document.fonts.ready);
		// The shorter sections fit their real contact actions in view sooner.
		// Check the reading space just before Growth's actions enter the viewport.
		const growth = page.locator("#growth");
		await growth.locator("[data-invite]").evaluate(el => {
			window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - innerHeight - 24, behavior: "instant" });
		});
		await expect(growth).toBeInViewport();
		await expect(growth.locator("[data-invite]")).not.toBeInViewport();
		await expect(bar).toBeVisible();
		await expect(bar.getByRole("link")).toHaveText(["Message Henry", "Talk with Alex"]);
		await expect(write).toHaveAttribute("href", "/contact?service=marketing#enquiry");
		await page.locator("[data-menu-toggle]").click();
		await expect(bar).toBeHidden();
		await page.locator("[data-menu-toggle]").click();
		await expect(bar).toBeVisible();
		await page.keyboard.press("Control+k");
		await expect(bar).toBeHidden();
		await page.keyboard.press("Escape");
		await page.locator("[data-menu-toggle]").blur();
		await expect(bar).toBeVisible();
		await page.locator("[data-tabs]").evaluate(el => el.scrollIntoView({ block: "start", behavior: "instant" }));
		await expect(write).toHaveAttribute("href", "/contact#enquiry");
		await page.goto("/#services");
		await expect(page.locator("#services .lfw-path__go").first()).toBeInViewport();
		await expect(bar).toBeHidden();
		await page.goto("/services#performance");
		await expect(page.locator("#performance .lfw-hero__ctas")).toBeInViewport();
		await expect(write).toHaveAttribute("href", "/contact?service=performance#enquiry");
		await expect(bar).toBeHidden();
		await page.locator("select[data-tab-select]").selectOption("wordpress");
		await page.locator("select[data-tab-select]").blur();
		await expect(write).toHaveAttribute("href", "/contact?service=wordpress#enquiry");
		await expect(page.locator("#wordpress .lfw-hero__ctas")).toBeInViewport();
		await expect(bar).toBeHidden();
		await page.goto("/hosting#e-commerce");
		await expect(bar).toBeVisible();
		await expect(write).toHaveAttribute("href", "/contact?service=wordpress&context=store#enquiry");
		expect(requests).toHaveLength(0);
		await bar.locator("[data-alex-trigger]").click();
		await expect(page.locator("[data-alex-written]")).toHaveAttribute("href", "/contact?service=wordpress&context=store#enquiry");
		await page.getByRole("button", { name: "Start voice call" }).click();
		await page.evaluate(() => { location.hash = "e-commerce"; });
		await expect(page.locator("#e-commerce")).toBeInViewport();
		await expect(bar).toBeHidden();
		await offer(page);
		await expect(page.locator("[data-alex-action] a")).toHaveAttribute("href", "/contact?service=wordpress&context=store#enquiry");
		if (measured) await expect.poll(() => counts.some(([step,,source]) => step === "call_started" && source === "mobile_bar")).toBe(true);
		await page.locator("elevenlabs-convai").evaluate((el: any) => el.call.onDisconnect({}));
		await expect(bar).toBeVisible();
		await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
		await expect(bar).toBeHidden();
	});

	test("without JavaScript every voice-only invitation falls back to a direct route", async ({ browser, baseURL }) => {
		const page = await browser.newPage({ baseURL, javaScriptEnabled: false, viewport: { width: 320, height: 568 } });
		try {
			await page.goto("/");
			await expect(page.locator(".lfw-hero__pair").getByRole("link")).toHaveCount(2);
			await expect(page.locator("#talk-with-alex")).toBeHidden();
			await expect(page.locator(".lfw-voice-lead")).toBeHidden();
			await expect(page.locator(".lfw-cover .lfw-lead")).toHaveText("Work directly with Henry Perkins, even if someone else built your site.", { useInnerText: true });
			await expect(page.locator("[data-mobile-enquiry]")).toBeHidden();
			await page.locator("#services").getByRole("link", { name: "Tell us about your goals" }).click();
			await expect(page.locator("[data-service-key=marketing]")).toBeChecked();
			await expect(page.locator("[data-invite=project]")).toBeHidden();
			await expect(page.locator("form [type=submit]").first()).toBeVisible();
			await page.goto("/services#performance");
			await expect(page.locator("#performance a[data-alex-trigger]")).toBeHidden();
			await expect(page.locator("#performance a[href*='service=performance']")).toBeVisible();
			await page.goto("/hosting#e-commerce");
			await expect(page.locator("html")).toHaveCSS("scroll-behavior", "auto");
			await expect(page.locator("#e-commerce")).toBeInViewport();
			await page.getByRole("link", { name: "Tell us about your store" }).click();
			await expect(page.locator("[data-service-key=wordpress]")).toBeChecked();
		} finally { await page.close(); }
	});

	test("a failed widget keeps a service-specific written escape route", async ({ page }) => {
		await page.route("https://elevenlabs.io/**", route => route.abort());
		await page.goto("/services#growth");
		await page.getByRole("link", { name: "Explore growth options with Alex" }).click();
		const status = page.locator("[data-alex-status]");
		await expect(status).toHaveText("Alex isn’t available right now. Send Henry a message instead.");
		await expect(page.locator("#talk-with-alex").getByRole("link", { name: copy.button })).toHaveCount(1);
		await expect(page.locator("[data-alex-written]")).toHaveAttribute("href", "/contact?service=marketing#enquiry");
		const written = status.getByRole("link", { name: copy.button });
		await expect(written).toHaveAttribute("href", "/contact?service=marketing#enquiry");
		// A new topic changes the written route while the retry action stays available.
		await page.locator('[role=tab][aria-controls="seo"]').click();
		await expect(page.locator("[data-alex-start]")).toHaveAccessibleName("Try again");
		await expect(written).toHaveAttribute("href", "/contact?service=seo#enquiry");
		await written.click();
		await expect(page).toHaveURL(/contact\?service=seo#enquiry$/);
		await expect(page.locator("[data-service-key=seo]")).toBeChecked();
	});

	test("a second review keeps the visitor’s cleared fields in the same unsent tab", async ({ page, context }) => {
		const { saves } = await fixture(page);
		await page.goto("/hosting#apps");
		const route = "/contact?service=hosting&context=app#enquiry";
		await expect(page.locator("#apps .lf-btn")).toHaveAttribute("href", route);
		await page.locator("[data-header] .lfw-alex-trigger").click();
		await expect(page.locator("[data-alex-written]")).toHaveAttribute("href", route);
		await page.getByRole("button", { name: "Start voice call" }).click();
		await offer(page);
		const link = page.locator("[data-alex-action] a");
		await expect(link).toHaveAttribute("href", route);
		const [tab] = await Promise.all([page.waitForEvent("popup"), link.click()]);
		const form = tab.locator("[data-enquiry] form");
		await expect(form.locator("[name=email]")).toHaveValue(brief.email);
		await form.locator("[name=email]").fill("");
		await form.locator("[name=notes]").fill("My own words");
		await page.bringToFront();
		await offer(page, { ...brief, email: "correction@example.invalid", notes: "Corrected draft" });
		await link.click();
		await expect(form.locator("[data-alex-review]")).toContainText("We couldn’t add everything");
		await expect(form.locator("[name=email]")).toHaveValue("");
		await expect(form.locator("[name=notes]")).toHaveValue("My own words");
		await expect(tab.locator(".lfw-contact__intro .lfw-lead")).toContainText(copy.project.app[1]);
		expect(context.pages()).toHaveLength(2);
		expect(saves).toEqual([]);
	});

	test("clearing a timeline before asking Alex also keeps it out of the notes", async ({ page }) => {
		const { saves } = await fixture(page);
		await page.goto("/contact?service=hosting&context=app#enquiry");
		const form = page.locator("[data-enquiry] form");
		await form.locator("summary").click();
		const timeline = form.locator("[name=timeline]");
		await timeline.selectOption({ index: 1 });
		await timeline.selectOption({ index: 0 });
		const fields = { ...brief, timeline: "Just exploring" };
		await page.locator("[data-invite=project] a").click();
		await page.getByRole("button", { name: "Start voice call" }).click();
		await offer(page, fields);
		await page.locator("[data-alex-action] a").click();
		await expect(timeline).toHaveValue("");
		await expect(form.locator("[name=notes]")).toHaveValue(brief.notes);
		expect(saves).toEqual([]);
	});

	for (const enhanced of [true, false]) test.describe(enhanced ? "enhanced" : "ordinary", () => {
		test.use({ javaScriptEnabled: enhanced, viewport: { width: 320, height: 650 } });

		test("app, multiple and cleared choices update in place and survive validation", async ({ page }) => {
			await page.goto("/contact?service=hosting&context=app#enquiry");
			const form = page.locator("[data-enquiry] form");
			const lead = page.locator(".lfw-contact__intro .lfw-lead:visible");
			await expect(lead).toContainText(copy.project.app[1]);
			await form.locator("summary").click();
			for (const [key, topic] of [["seo","general"], ["hosting","seo"], ["seo","general"]] as const) {
				await form.locator(`label:has([data-service-key=${key}])`).click();
				await expect(lead).toContainText(copy.project[topic][1]);
			}
			await form.locator("[name=name]").fill(brief.name);
			// HTML permits an email with a local domain. The server rejects it.
			await form.locator("[name=email]").fill("sam@example");
			await form.locator("[type=submit]").click();
			await expect(form.locator("[name=email]")).toHaveAttribute("aria-invalid", "true");
			if (!enhanced) await expect(page).toHaveURL(/enquiry=invalid&service=hosting&context=app/);
			await expect(form.locator("[name=needs]:checked")).toHaveCount(0);
			await expect(lead).toContainText(copy.project.general[1]);
		});

		for (const kind of ["project", "consultation"] as const) {
			test(kind + " gives an accurate confirmation and a reusable form", async ({ page }) => {
				const store = kind === "project";
				const path = store ? "/contact?service=wordpress&context=store" : "/consultation";
				await page.goto(path + "#enquiry");
				const form = page.locator("[data-enquiry] form");
				const done = page.locator("[data-enquiry-done]");
				await expect(form.locator('[name="service"],[name="context"]')).toHaveCount(0);
				await form.locator("[name=name]").fill(brief.name);
				await form.locator("[name=email]").fill(brief.email);
				await form.locator("[name=notes]").fill(brief.notes);
				if (enhanced) {
					// The failure occurs before any data reaches the local inbox.
					await page.route(enquiryPost, route => route.fulfill({ status: 502, json: { ok: false } }), { times: 1 });
					await form.locator("[type=submit]").click();
					await expect(form.locator("[data-enquiry-alert]")).toBeVisible();
					await expect(form.locator("[name=notes]")).toHaveValue(brief.notes);
				}
				// The loopback-only runner holds a flagged test record without email.
				await form.locator("[name=lf_check]").evaluate((el: HTMLInputElement) => { el.value = "held"; });
				const [response] = await Promise.all([
					page.waitForResponse(r => new URL(r.url()).pathname === "/api/enquiry"),
					form.locator("[type=submit]").click(),
				]);
				expect(response.status()).toBe(enhanced ? 200 : 303);
				expect(new URL(response.url()).searchParams.get("context")).toBe(store ? "store" : null);
				await expect(done).toBeVisible();
				await expect(done.locator("h2")).toHaveText(copy.confirmations[kind].success_title);
				await expect(done.locator("p")).toHaveText(copy.confirmations[kind].success_text.replace("{email}", enhanced ? brief.email : "you"));
				await expect(page.locator(".lfw-contact__intro")).toBeHidden();
				expect(page.url()).not.toContain("owner");
				await expect(done).not.toContainText("Your consultation is booked.");
				await expect(form).toBeHidden();
				if (enhanced) await expect(done).toBeFocused();
				else await expect(page).toHaveURL(/enquiry=sent/);
				await done.locator("a").click();
				await expect(form.locator("[name=email]")).toHaveValue("");
				if (store) await expect(page.locator(".lfw-contact__intro h2:visible")).toHaveText(copy.project.store[0]);
			});
		}
	});

	test("all project origins support the editable form and keep a generic fallback", async ({ page }) => {
		await fixture(page);
		const intro = page.locator(".lfw-contact__intro");
		for (const [query, topic] of [
			["", "general"], ["service=wordpress", "wordpress"], ["service=hosting", "hosting"],
			["service=performance", "performance"], ["service=seo", "seo"], ["service=consulting", "general"],
			["service=wordpress&context=store", "store"], ["service=missing", "general"], ["service=seo&service=wordpress", "general"],
			["service=hosting&context=store", "hosting"], ["service=hosting&context=app", "app"],
		] as const) {
			await page.goto("/contact?" + query + "#enquiry");
			const [title, opening] = copy.project[topic];
			await expect(intro.locator("h2")).toHaveText(title);
			await expect(intro.locator(".lfw-lead")).toHaveText(topic === "general" ? opening : opening + " " + copy.project.reply);
			await expect(intro).toContainText("Only your name and email are required.");
		}
		const form = page.locator("[data-enquiry] form");
		await form.locator("summary").click();
		const choose = (key: string) => form.locator(`label:has([data-service-key="${key}"])`).click();
		await choose("seo");
		await expect(intro.locator(".lfw-lead")).toHaveText(copy.project.general[1]);
		await choose("hosting");
		await expect(intro.locator("h2")).toHaveText(copy.project.seo[0]);
		await choose("seo");
		await expect(intro.locator(".lfw-lead")).toHaveText(copy.project.general[1]);
		await choose("wordpress");
		await expect(intro.locator("h2")).toHaveText(copy.project.wordpress[0]);
		expect(await form.evaluate(f => [...new FormData(f as HTMLFormElement).entries()].filter(([name]) => ["service", "needs", "context"].includes(name)))).toEqual([["needs", "WordPress Design"]]);
	});

	if (process.env.PUBLIC_LAKEFRONT_TEXT_AGENT_ID === "agent_localtexttest0000000000000001") {
		test("text is opt-in, requests no microphone and offers only a review link", async ({ page }) => {
			const { requests, saves, counts } = await fixture(page);
			const sent: any[] = [];
			let connections = 0;
			await page.addInitScript(() => {
				if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => {
					document.documentElement.dataset.microphone = "requested";
					return Promise.reject(new Error("No microphone allowed"));
				};
			});
			await page.routeWebSocket(/^wss?:\/\/(?!127\.0\.0\.1:)/, socket => {
				connections++;
				expect(new URL(socket.url()).searchParams.get("agent_id")).toBe("agent_localtexttest0000000000000001");
				socket.onMessage(raw => {
					const event = JSON.parse(raw.toString());
					sent.push(event);
					if (event.type === "conversation_initiation_client_data") {
						socket.send(JSON.stringify({ type: "conversation_initiation_metadata", conversation_initiation_metadata_event: {
							conversation_id: "conv_test", agent_output_audio_format: "pcm_16000", user_input_audio_format: "pcm_16000",
						} }));
					} else if (event.type === "user_message") {
						socket.send(JSON.stringify({ type: "agent_response", agent_response_event: {
							agent_response: "Here is a draft. <b>Check it</b>", event_id: 1,
						} }));
						socket.send(JSON.stringify({ type: "client_tool_call", client_tool_call: {
							tool_name: "show_enquiry_form", tool_call_id: "tool-fixture", parameters: brief,
						} }));
					}
				});
			});
			await page.goto("/services#seo");
			const chat = page.locator("[data-text-agent]");
			await expect(chat).toContainText("ElevenLabs");
			expect(connections).toBe(0);
			await chat.locator("[data-text-start]").click();
			const field = chat.locator("textarea");
			await expect(field).toBeEnabled({ timeout: 20000 });
			await expect(chat.locator("[data-text-status]")).toHaveText("Ask Alex to draft a message you can edit.");
			expect(sent[0].conversation_config_override.conversation.text_only).toBe(true);
			await expect(page.locator("[data-alex-start]")).toBeHidden();
			await field.fill(brief.notes);
			await chat.getByRole("button", { name: "Send to Alex" }).click();
			await expect(chat.locator("[role=log]")).toContainText("<b>Check it</b>");
			await expect(chat.locator("[role=log] b")).toHaveCount(0);
			const link = chat.locator("[data-text-action] a");
			await expect(link).toHaveAttribute("href", "/contact?service=seo#enquiry");
			await expect(link).toHaveAccessibleName("Review your message (another tab)");
			await expect(page.locator("html")).not.toHaveAttribute("data-microphone");
			expect(saves).toEqual([]);
			expect(requests).toHaveLength(0);
			expect(connections).toBe(1);
			await chat.getByRole("button", { name: "End chat" }).click();
			await expect(link).toHaveCount(0);
			await expect(chat.locator("[role=log]")).toBeEmpty();
			await expect(field).toHaveValue("");
			await expect(page.locator("[data-alex-start]")).toBeVisible();
			expect(counts.some(([step]) => step.startsWith("call_"))).toBe(false);
			expect(JSON.stringify(counts)).not.toContain(brief.notes);
		});
	}
});
