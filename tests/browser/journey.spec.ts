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
	await page.context().route(/\/api\/(enquiry|alex\/(enquiry|booking))$/, async route => {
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

async function offer(page: Page, args = brief) {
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
		await expect(hero.getByText("Tell us what you need")).toBeVisible();
		await expect(hero.getByRole("link", { name: "Talk with Alex" })).toBeVisible();
		await expect(hero.getByText(/free consultation with Henry/)).toBeVisible();
		await expect(page.locator("main")).not.toContainText(/clear brief|already know what you need/);
		await page.evaluate(() => document.fonts.ready);
		for (const [width, height] of [[1440,900],[390,844],[320,568],[360,741],[375,812],[430,932]]) {
			await page.setViewportSize({ width, height });
			for (const action of await hero.getByRole("link").all()) await expect(action).toBeInViewport({ ratio: 0.99 });
			expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
		}
		expect(requests).toEqual([]);
		await hero.getByRole("link", { name: /free consultation with Henry/ }).click();
		await expect(page).toHaveURL(/\/consultation#enquiry$/);
		await expect(page.locator("[data-enquiry] form")).toBeVisible();
		await expect(page.locator("[data-mobile-enquiry]")).toHaveCount(0);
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

	test("the Alex invitation loads controls, never a session, and a review requires a second decision", async ({ page }) => {
		const { requests, saves, counts } = await fixture(page);
		await page.goto("/services#performance");
		const region = page.locator("#talk-with-alex");
		const trigger = page.locator("#performance [data-alex-trigger]");
		await expect(trigger).toHaveText("Talk through the problem");
		await trigger.press("Enter");
		const start = region.getByRole("button", { name: "Start voice call" });
		await expect(start).toBeVisible();
		await expect(start).toHaveAccessibleDescription(/AI assistant.*ElevenLabs records and transcribes.*enquiry form/);
		await expect(region).not.toHaveAttribute("data-alex-active");
		await expect(region.locator("#lfw-alex-notice a")).toHaveAttribute("href", "/contact?service=performance#enquiry");
		await region.locator("summary").click();
		await expect(region.getByText(/slowing down/)).toBeVisible();
		expect(requests).toHaveLength(1);
		expect(saves).toEqual([]);
		await start.click();
		expect(await offer(page)).toBe("link_shown");
		const review = region.locator("[data-alex-action] a");
		await expect(review).toHaveAttribute("href", "/contact?service=performance#enquiry");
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
		await expect(page.locator("[data-alex-review]")).toContainText("Check your contact details");
		await page.locator("elevenlabs-convai button").click();
		await page.reload();
		expect(saves).toEqual([]);
	});

	test("availability and email scheduling stay separate", async ({ page }) => {
		const { saves, requests } = await fixture(page);
		await page.goto("/consultation#enquiry");
		const email = page.locator("[data-enquiry] input[name=email]");
		await email.fill(brief.email);
		await expect(page.locator(".lfw-contact__intro")).toContainText("doesn’t reserve a slot");
		expect(requests).toHaveLength(0);
		await page.getByRole("link", { name: "Check availability with Alex" }).click();
		const region = page.locator("#talk-with-alex");
		await expect(region).toContainText("time zone");
		await expect(region).toContainText("Cal.com after you confirm");
		await region.getByRole("link", { name: "Arrange a time by email" }).click();
		await expect(email).toHaveValue(brief.email);
		expect(saves).toEqual([]);
		await page.locator("[name=name]").fill(brief.name);
		await page.getByRole("button", { name: "Request a time by email" }).click();
		await expect(page.locator("[data-enquiry-done]")).toContainText("schedule");
		expect(saves.map(url => new URL(url).pathname)).toEqual(["/api/enquiry"]);
	});

	test("problem routes, the founder link and articles lead to the right starting point", async ({ page }) => {
		await fixture(page);
		await page.goto("/");
		await expect(page.locator("#services h2").first()).toContainText("Does any of this sound familiar?");
		for (const [name, path] of [
			["Tell us about your idea", "/contact?service=wordpress#enquiry"],
			["Explore ongoing care", "/hosting#management"],
			["Talk about your app", "/contact?service=hosting#enquiry"],
			["Discuss my hosting", "/contact?service=hosting#enquiry"],
			["Request a conversation with Henry", "/consultation#enquiry"],
			["Ask Alex", "#talk-with-alex"],
		]) await expect(page.locator("main").getByRole("link", { name, exact: true })).toHaveAttribute("href", path);
		await page.getByRole("link", { name: "Talk through my options" }).click();
		await expect(page.locator("#lfw-alex-notice a")).toHaveAttribute("href", "/contact?service=marketing#enquiry");
		for (const [slug, service] of [["seo-content-strategy","content"],["on-page-optimization","seo"]]) {
			await page.goto("/blog/" + slug);
			await expect(page.getByRole("link", { name: "Get help with this" })).toHaveAttribute("href", `/contact?service=${service}#enquiry`);
		}
	});

	test("the mobile bar follows service changes and hides near actions, menus, search and active calls", async ({ page }) => {
		const { requests, counts } = await fixture(page);
		await page.setViewportSize({ width: 390, height: 760 });
		await page.goto("/services");
		const bar = page.locator("[data-mobile-enquiry]");
		const write = bar.locator("[data-mobile-write]");
		await expect(bar).toBeHidden();
		await page.evaluate(() => document.fonts.ready);
		const layout = await page.evaluate(() => {
			const growth = document.querySelector("#growth")!;
			const tabs = document.querySelector("[data-tabs]")!;
			return {
				growthTop: growth.getBoundingClientRect().top + scrollY,
				tabsTop: tabs.getBoundingClientRect().top + scrollY,
			};
		});
		await page.evaluate(y => window.scrollTo(0, y), layout.growthTop - 300);
		await expect(bar).toBeVisible();
		await expect(write).toHaveAttribute("href", "/contact?service=marketing#enquiry");
		await page.evaluate(y => window.scrollTo(0, y), layout.tabsTop - 200);
		await expect(write).toHaveAttribute("href", "/contact?service=performance#enquiry");
		await page.goto("/#services");
		await expect(page.locator("#services .lfw-path__go").first()).toBeInViewport();
		await expect(bar).toBeHidden();
		await page.goto("/services#performance");
		await expect(bar).toBeVisible();
		await expect(write).toHaveAttribute("href", "/contact?service=performance#enquiry");
		await page.locator("select[data-tab-select]").selectOption("wordpress");
		await page.locator("select[data-tab-select]").blur();
		await expect(write).toHaveAttribute("href", "/contact?service=wordpress#enquiry");
		await expect(bar).toBeVisible();
		await page.locator("[data-menu-toggle]").click();
		await expect(bar).toBeHidden();
		await page.locator("[data-menu-toggle]").click();
		await expect(bar).toBeVisible();
		await page.keyboard.press("Control+k");
		await expect(bar).toBeHidden();
		await page.keyboard.press("Escape");
		await page.locator("[data-menu-toggle]").blur();
		await expect(bar).toBeVisible();
		await page.locator("#wordpress .lfw-hero__ctas").scrollIntoViewIfNeeded();
		await expect(bar).toBeHidden();
		await page.goto("/hosting#e-commerce");
		await expect(bar).toBeVisible();
		await expect(write).toHaveAttribute("href", "/contact?service=wordpress#enquiry");
		expect(requests).toHaveLength(0);
		await bar.locator("[data-alex-trigger]").click();
		await expect(page.locator("#lfw-alex-notice a")).toHaveAttribute("href", "/contact?service=wordpress#enquiry");
		await page.getByRole("button", { name: "Start voice call" }).click();
		await page.evaluate(() => { location.hash = "e-commerce"; });
		await expect(page.locator("#e-commerce")).toBeInViewport();
		await expect(bar).toBeHidden();
		await offer(page);
		await expect(page.locator("[data-alex-action] a")).toHaveAttribute("href", "/contact?service=wordpress#enquiry");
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
			await expect(page.locator("[data-mobile-enquiry]")).toBeHidden();
			await page.locator("#services").getByRole("link", { name: "Write about your goals" }).click();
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
		await page.getByRole("link", { name: "Help me choose where to start" }).click();
		await expect(page.locator("[data-alex-status]")).toContainText("temporarily unavailable");
		await page.locator("#lfw-alex-notice a").click();
		await expect(page).toHaveURL(/contact\?service=marketing#enquiry$/);
		await expect(page.locator("[data-service-key=marketing]")).toBeChecked();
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
			expect(sent[0].conversation_config_override.conversation.text_only).toBe(true);
			await expect(page.locator("[data-alex-start]")).toBeHidden();
			await field.fill(brief.notes);
			await chat.getByRole("button", { name: "Send to Alex" }).click();
			await expect(chat.locator("[role=log]")).toContainText("<b>Check it</b>");
			await expect(chat.locator("[role=log] b")).toHaveCount(0);
			const link = chat.locator("[data-text-action] a");
			await expect(link).toHaveAttribute("href", "/contact?service=seo#enquiry");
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
