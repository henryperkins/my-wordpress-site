import { enquiryPost, enquiryOrAlexPost } from "./fixtures/enquiry";
import { expect, test, type Page } from "@playwright/test";

const vendorScript = "https://elevenlabs.io/convai-widget/index.js";

// A stand-in for the vendor's script, with the markup, state rules and size its compact widget had on 2026-11-23: an
// attribution at half strength, the start button, and a feedback row that is only faded out, which leaves its buttons
// focusable.
const vendorStub = `
	customElements.define("elevenlabs-convai", class extends HTMLElement {
		constructor() {
			super();
			this.attachShadow({ mode: "open" }).innerHTML = \`
				<style>
					._wrapper_1968y_18 { box-sizing: border-box; width: 266px; max-width: calc(100vw - 64px); height: 118px; }
					._poweredBy_1968y_252 a, ._poweredBy_1968y_252 span { opacity: .5; }
					._feedback_1968y_355 { opacity: 0; transition: all .1s; }
					._feedback_1968y_355._show_1968y_340 { opacity: .5; }
					._btn_1968y_132 { height: 36px; outline: none; }
				</style>
				<div class="_wrapper_1968y_18 _compact_1968y_62 _open_1968y_57">
					<div class="_poweredBy_1968y_252"><span>Powered by ElevenLabs</span> <a href="https://elevenlabs.io/agents">Agents</a></div>
					<div class="_box_1968y_39"><button class="_btn_1968y_132" title="Talk with Alex">Talk with Alex</button></div>
					<div class="_feedback_1968y_355">
						<span class="_feedbackText_1968y_400">Is this response helpful?</span>
						<button class="_btn_1968y_132" title="Yes"></button>
						<button class="_btn_1968y_132" title="No"></button>
					</div>
				</div>\`;
		}
	});
`;

// Counts what the page asks ElevenLabs for, and answers the widget script with the stand-in.
async function watchVendor(page: Page) {
	const requests: string[] = [];
	await page.route("https://elevenlabs.io/**", (route) => {
		requests.push(route.request().url());
		return route.request().url() === vendorScript ? route.fulfill({ contentType: "text/javascript", body: vendorStub }) : route.abort();
	});
	return requests;
}

test("the assistant is a header button on wide screens and a menu link once the header collapses", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/");
	const banner = page.getByRole("banner");
	const launcher = banner.locator(".lfw-alex-trigger");
	await expect(launcher).toBeVisible();
	await expect(launcher).toHaveAccessibleName("Talk with Alex");
	// Its partner, the coral button, comes first.
	expect((await launcher.boundingBox())!.x).toBeGreaterThan((await banner.locator(".lfw-header__cta").boundingBox())!.x);

	for (const width of [1080, 390, 320]) {
		await page.setViewportSize({ width, height: 844 });
		await page.goto("/");
		await expect(launcher).toBeHidden();
		// The bar keeps the logo and the menu button; the page's own primary action stays clear.
		await page.getByRole("main").getByRole("link", { name: "Book a consultation" }).first().click({ trial: true });
		await page.getByRole("button", { name: "Open menu" }).click();
		const menu = page.getByRole("navigation", { name: "Menu", exact: true });
		const links = menu.getByRole("link");
		await expect(links.nth(-2)).toHaveAccessibleName("Book a consultation");
		await expect(links.last()).toHaveAccessibleName("Talk with Alex");
		await expect(links.last()).toHaveAccessibleDescription("AI assistant");
		await expect(links.last().getByText("AI assistant")).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
	}
});

test("choosing Alex shows the disclosure before opening the idle voice controls", async ({ page }) => {
	const requests = await watchVendor(page);
	await page.route(enquiryOrAlexPost, route => route.abort());
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/contact");
	await page.getByRole("radio", { name: /Talk with Alex/ }).check();
	const reply = page.locator("#reply-alex");
	await expect(reply).toContainText("ElevenLabs records and transcribes this call.");
	const open = reply.getByRole("link", { name: "Open Alex’s call controls" });
	await expect(open).toHaveAccessibleDescription(/ElevenLabs records and transcribes this call/);
	await expect(page.locator("elevenlabs-convai")).toBeHidden();
	expect(requests).toEqual([]);
	await open.click();
	await expect(page).toHaveURL(/#talk-with-alex$/);
	await expect(page.locator("#talk-with-alex")).toBeInViewport();
	await expect(page.locator('elevenlabs-convai button[title="Talk with Alex"]')).toBeVisible();
	expect(requests).toEqual([vendorScript]);
});

test("nothing loads from ElevenLabs until a visitor asks for the assistant", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	for (const width of [390, 1440]) {
		await page.setViewportSize({ width, height: 844 });
		const requests = await watchVendor(page);
		await page.goto("/");
		const section = page.getByRole("region", { name: "Talk with Alex" });
		const start = section.locator("[data-alex-start]");
		const widget = section.locator("elevenlabs-convai");

		// Reaching the band, as any visitor heading for the footer does, loads nothing.
		await section.scrollIntoViewIfNeeded();
		await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
		await expect(start).toBeVisible();
		await expect(start).toHaveAccessibleName("Talk with Alex");
		await expect(widget).toBeHidden();
		await page.waitForTimeout(500);
		expect(requests).toEqual([]);

		// Asking loads the widget into the space the band kept for it, so neither the band nor the footer moves.
		const before = (await section.boundingBox())!.height;
		await start.focus();
		await page.keyboard.press("Enter");
		await expect(widget).toBeVisible();
		await expect(start).toBeHidden();
		expect(requests).toEqual([vendorScript]);
		expect((await section.boundingBox())!.height).toBe(before);
		// The keyboard continues on the widget's own start button.
		await expect(widget.locator('button[title="Talk with Alex"]')).toBeFocused();
		await expect(widget.locator('button[title="Talk with Alex"]')).toHaveAccessibleDescription("ElevenLabs records and transcribes this call. You can use the enquiry form instead.");
		await page.unroute("https://elevenlabs.io/**");
	}
});

test("the menu's assistant link closes the menu, jumps to the band and loads the assistant", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 390, height: 844 });
	const requests = await watchVendor(page);
	await page.goto("/");
	await page.getByRole("button", { name: "Open menu" }).click();
	await page.getByRole("navigation", { name: "Menu", exact: true }).getByRole("link", { name: "Talk with Alex" }).click();
	await expect(page).toHaveURL(/#talk-with-alex$/);
	await expect(page.getByRole("button", { name: "Open menu" })).toHaveAttribute("aria-expanded", "false");
	const section = page.getByRole("region", { name: "Talk with Alex" });
	await expect(section).toBeInViewport();
	await expect(section.locator("elevenlabs-convai")).toBeVisible();
	expect(requests).toEqual([vendorScript]);
});

test("the Alex link leads to the band, and a failed load says so and leaves the contact form", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.route(vendorScript, (route) => route.abort());
	await page.goto("/");
	const launcher = page.getByRole("banner").getByRole("link", { name: "Talk with Alex" });
	const section = page.getByRole("region", { name: "Talk with Alex" });
	await launcher.press("Enter");
	await expect(page).toHaveURL(/#talk-with-alex$/);
	await expect(section).toBeInViewport();
	await expect(section.locator("elevenlabs-convai")).toHaveAttribute("avatar-image-url", "/favicon.png");
	await expect(section.getByRole("status")).toContainText("temporarily unavailable");
	await expect(section.getByRole("status")).toBeVisible();
	await expect(section.getByRole("link", { name: "use the enquiry form" })).toHaveAttribute("href", "/contact#enquiry");
	// The start button is back, so the visitor can try again.
	const start = section.getByRole("button", { name: "Talk with Alex" });
	await expect(start).toBeVisible();
	await expect(start).not.toHaveAttribute("aria-busy", "true");
});

test("the widget's faded-out controls leave the tab order until they show", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 1440, height: 900 });
	await watchVendor(page);
	await page.goto("/");
	await page.getByRole("banner").getByRole("link", { name: "Talk with Alex" }).press("Enter");
	const widget = page.locator("elevenlabs-convai");
	await expect(widget).toBeVisible();
	const feedback = widget.locator('[class^="_feedback_"]');
	const yes = feedback.locator('button[title="Yes"]');
	const takesFocus = () => yes.evaluate((button: HTMLButtonElement) => {
		button.focus();
		return (button.getRootNode() as ShadowRoot).activeElement === button;
	});

	// Faded out: the row is inert, so Tab passes from the start button straight out of the widget.
	await expect(feedback).toHaveJSProperty("inert", true);
	expect(await takesFocus()).toBe(false);
	await widget.locator('button[title="Talk with Alex"]').focus();
	await page.keyboard.press("Tab");
	await expect(widget).not.toBeFocused();
	expect(await widget.evaluate((host) => host.shadowRoot!.activeElement)).toBeNull();

	// Shown by the vendor: the row is reachable again, and it and the attribution read at full strength.
	await feedback.evaluate((row) => row.classList.add("_show_1968y_340"));
	await expect(feedback).toHaveJSProperty("inert", false);
	expect(await takesFocus()).toBe(true);
	await expect(feedback).toHaveCSS("opacity", "1");
	await expect(widget.locator('[class^="_poweredBy_"] a')).toHaveCSS("opacity", "1");
	await expect(widget.locator('[class^="_poweredBy_"] span')).toHaveCSS("opacity", "1");

	// Faded out again, it leaves once more.
	await feedback.evaluate((row) => row.classList.remove("_show_1968y_340"));
	await expect(feedback).toHaveJSProperty("inert", true);

	// Only the empty feedback row collapses on short screens. Once visible
	// its buttons must still occupy space and accept keyboard focus.
	await page.setViewportSize({ width: 320, height: 568 });
	await expect(feedback).toBeHidden();
	await feedback.evaluate((row) => row.classList.add("_show_1968y_340"));
	await expect(feedback).toBeVisible();
	await expect(feedback).toHaveJSProperty("inert", false);
	expect(await takesFocus()).toBe(true);
});

test("enquiry pages allow same-origin microphone capture and link back to their form on denial", async ({ page, context, browserName }) => {
	test.skip(browserName !== "chromium", "The microphone permission override requires Chromium.");
	await context.grantPermissions([]);
	await watchVendor(page);
	for (const path of ["/contact", "/consultation"]) {
		const response = await page.goto(path);
		expect(response!.headers()["permissions-policy"]).toBe("camera=(), microphone=(self), geolocation=(), payment=()");
		const section = page.locator("#talk-with-alex");
		const start = section.locator("[data-alex-start]");
		await expect(start).toHaveAccessibleDescription("ElevenLabs records and transcribes this call. You can use the enquiry form instead.");
		await start.press("Enter");
		const status = section.getByRole("status");
		await expect(status).toContainText("Microphone access is blocked.");
		await status.getByRole("link", { name: "Continue with the enquiry form" }).click();
		await expect(page).toHaveURL(new RegExp(`${path}#enquiry$`));
	}
	for (const path of ["/_emdash/admin", "/api/enquiry"]) {
		const response = await page.request.get(path, { maxRedirects: 0 });
		expect(response.headers()["permissions-policy"]).toContain("microphone=()");
	}
});

test("keyboard focus is visible on the loaded call button in both forced-colour palettes", async ({ page, browserName }) => {
	test.skip(browserName !== "chromium", "The palette check uses Chromium forced-colour emulation.");
	await watchVendor(page);
	for (const colorScheme of ["light", "dark"] as const) {
		await page.emulateMedia({ forcedColors: "active", colorScheme, reducedMotion: "reduce" });
		await page.goto("/consultation");
		await page.locator("[data-alex-start]").press("Enter");
		const widget = page.locator("elevenlabs-convai");
		const call = widget.getByRole("button", { name: "Talk with Alex" });
		await widget.getByRole("link", { name: "Agents" }).focus();
		const before = await call.screenshot();
		await page.keyboard.press("Tab");
		await expect(call).toBeFocused();
		await expect(call).toHaveCSS("outline-style", "solid");
		await expect(call).toHaveCSS("outline-width", "2px");
		expect(await call.screenshot()).not.toEqual(before);
	}
});

test("the loaded call button keeps a 44px touch target down to 320px", async ({ browser, baseURL }) => {
	const context = await browser.newContext({ baseURL, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
	try {
		const page = await context.newPage();
		await watchVendor(page);
		for (const width of [390, 320]) {
			await page.setViewportSize({ width, height: 844 });
			await page.goto("/consultation");
			await page.locator("[data-alex-start]").tap();
			const call = page.locator("elevenlabs-convai").getByRole("button", { name: "Talk with Alex" });
			await expect(call).toBeVisible();
			const box = (await call.boundingBox())!;
			expect(box.height).toBeGreaterThanOrEqual(44);
			expect(box.x + box.width).toBeLessThanOrEqual(width);
		}
	} finally {
		await context.close();
	}
});

test("without JavaScript the assistant and its links are not offered", async ({ browser, baseURL }) => {
	for (const width of [390, 1440]) {
		const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width, height: 844 } });
		const page = await context.newPage();
		await page.goto(`${baseURL}/`);
		await expect(page.getByRole("navigation", { name: width === 390 ? "Menu" : "Primary", exact: true })).toBeVisible();
		await expect(page.locator("[data-alex-trigger]").first()).toBeAttached();
		for (const trigger of await page.locator("[data-alex-trigger]").all()) await expect(trigger).toBeHidden();
		await expect(page.locator("#talk-with-alex")).toBeHidden();
		// The contact routes that work without JavaScript are still there.
		await expect(page.getByRole("main").getByRole("link", { name: "Book a consultation" }).first()).toBeVisible();
		await context.close();
	}
});

async function callAlexTool(page: Page, name: string, args: Record<string, string>) {
	return page.locator("elevenlabs-convai").evaluate((widget, { name, args }) => {
		const config = { clientTools: {} as Record<string, (params: typeof args) => string> };
		widget.dispatchEvent(new CustomEvent("elevenlabs-convai:call", { detail: { config } }));
		return config.clientTools[name](args);
	}, { name, args });
}

// Reuse the same tool configuration for corrections within a single conversation.
function sameCall(page: Page) {
	return (name: string, args: Record<string, string>) =>
		page.locator("elevenlabs-convai").evaluate((widget, { name, args }) => {
			const state = widget as HTMLElement & { mockCall?: { clientTools: Record<string, (args: Record<string, string>) => string> } };
			if (!state.mockCall) {
				state.mockCall = { clientTools: {} };
				widget.dispatchEvent(new CustomEvent("elevenlabs-convai:call", { detail: { config: state.mockCall } }));
			}
			return state.mockCall.clientTools[name](args);
		}, { name, args });
}

test("Alex shows only approved links and leaves the call tab and form alone", async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 760 });
	await watchVendor(page);
	await page.goto("/");
	await page.locator("[data-alex-start]").click();
	await expect(page.locator("elevenlabs-convai")).toBeVisible();
	const link = page.locator("[data-alex-action] a");
	for (const pageName of ["https://example.com", "constructor", "__proto__"]) {
		expect(await callAlexTool(page, "show_service_page", { page: pageName })).toBe("unavailable");
		await expect(link).toHaveCount(0);
	}
	expect(await callAlexTool(page, "show_service_page", { page: "growth" })).toBe("link_shown");
	await expect(link).toHaveAttribute("href", "/services#growth");
	await expect(link).toHaveAttribute("rel", "noopener");
	await expect(link).toHaveAttribute("target", "_blank");
	expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
	await expect(page).toHaveURL(/\/$/);
});

test("a consultation stays on the page and existing typing wins over voice data", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/consultation");
	const name = page.locator('[data-enquiry] input[name=name]');
	await name.fill("Typed name");
	const email = page.locator('[data-enquiry] input[name=email]');
	const token = page.locator('[data-enquiry] input[name=enquiry_token]');
	const original = await token.inputValue();
	expect(await callAlexTool(page, "show_enquiry_form", {
		intent: "consultation", name: "Different", email: "robin+web@example.com", phone: "3125550142",
		website: "example.org", notes: "<b>Check hosting</b>", enquiry_token: "spoofed",
	})).toBe("link_shown");
	await expect(email).toHaveValue("");
	const link = page.locator("[data-alex-action] a");
	await expect(link).toHaveAttribute("href", "#enquiry");
	await link.focus();
	await page.keyboard.press("Enter");
	await expect(name).toBeFocused();
	await expect(name).toHaveValue("Typed name");
	await expect(email).toHaveValue("robin+web@example.com");
	await expect(page.locator("[data-enquiry] textarea")).toHaveValue("Website: example.org\n<b>Check hosting</b>");
	await expect(token).toHaveValue(original);
	await expect(page).toHaveURL(/\/consultation#enquiry$/);
});

test("a visitor can review a prefilled project in another tab without sending or exposing contact data", async ({ page, context }) => {
	await page.setViewportSize({ width: 390, height: 820 });
	const requests: string[] = [];
	await context.route(enquiryOrAlexPost, (route) => { requests.push(route.request().url()); return route.abort(); });
	// Hold a later deferred script until review has started. Chromium can
	// otherwise resolve the incoming fragment before the test sees the race.
	const deferred = Promise.withResolvers<void>();
	await context.route("**/contact", async (route) => {
		const response = await route.fetch();
		const body = (await response.text()).replace("</body>", '<script defer src="/late-script.js"></script></body>');
		await route.fulfill({ response, body });
	});
	await context.route("**/late-script.js", async (route) => {
		await deferred.promise;
		await route.fulfill({ contentType: "text/javascript", body: "" });
	});
	await page.goto("/hosting");
	expect(await callAlexTool(page, "show_enquiry_form", {
		intent: "follow_up", name: "Robin", email: "robin@example.com", phone: "3125550142",
		preference: "phone", website: "example.com", notes: "Move a site", timeline: "Early spring",
	})).toBe("link_shown");
	const link = page.locator("[data-alex-action] a");
	await expect(link).toHaveAttribute("href", "/contact#enquiry");
	const popup = page.waitForEvent("popup");
	await link.click();
	const form = await popup;
	try {
		await expect(form.locator("[data-alex-review]")).toBeVisible();
	} finally {
		deferred.resolve();
	}
	await form.waitForLoadState("domcontentloaded");
	await expect(form).toHaveURL(/\/contact#enquiry$/);
	await expect(form.locator("[data-enquiry] input[name=email]")).toHaveValue("robin@example.com");
	await expect(form.locator("[data-enquiry] input[name=website]")).toHaveValue("example.com");
	await expect(form.locator("[data-enquiry] input[name=website]")).toBeVisible();
	await expect(form.locator("[data-enquiry] input[name=name]")).toBeFocused();
	await expect(form.locator("[data-alex-review]")).toContainText("Nothing has been submitted");
	await expect(form.locator("[data-enquiry] textarea")).toHaveValue(/^Personal follow-up requested.\nPreferred reply by phone./);
	await expect(form.locator("[data-enquiry] textarea")).toHaveValue(/Phone: 3125550142\nTimeline: Early spring\nMove a site/);
	expect(await form.evaluate(() => !window.opener)).toBe(true);
	await expect(page).toHaveURL(/\/hosting$/);
	expect(requests).toEqual([]);
});

test("within one call Alex updates only untouched values and clears invalid actions", async ({ page }) => {
	await page.goto("/consultation");
	const invoke = sameCall(page);
	const link = page.locator("[data-alex-action] a");
	const name = page.locator("[data-enquiry] input[name=name]");
	const email = page.locator("[data-enquiry] input[name=email]");
	await invoke("show_enquiry_form", { intent: "consultation", name: "First", email: "wrong@example.invalid" });
	await link.click();
	await email.fill("typed@example.invalid");
	await invoke("show_enquiry_form", { intent: "consultation", name: "Corrected", email: "second@example.invalid" });
	await link.click();
	await expect(name).toHaveValue("Corrected");
	await expect(email).toHaveValue("typed@example.invalid");
	await expect(page.locator("[data-alex-review]")).toContainText("Check your contact details");
	await name.fill("");
	await invoke("show_enquiry_form", { intent: "consultation", name: "Third" });
	await link.click();
	await expect(name).toHaveValue("");
	expect(await invoke("show_service_page", { page: "unknown" })).toBe("unavailable");
	await expect(link).toHaveCount(0);
	await invoke("show_service_page", { page: "growth" });
	expect(await invoke("show_enquiry_form", { intent: "unknown" })).toBe("unavailable");
	await expect(link).toHaveCount(0);
});

test("project review reveals later corrections, respects edits and sends once only on submit", async ({ page, context }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	const writes: string[] = [];
	await context.route(enquiryOrAlexPost, (route) => {
		writes.push(new URL(route.request().url()).pathname);
		return route.fulfill({ json: { ok: true } });
	});
	await page.goto("/contact?service=wordpress#enquiry");
	const invoke = sameCall(page);
	const link = page.locator("[data-alex-action] a");
	const form = page.locator("[data-enquiry] form");
	const website = form.locator("[name=website]");
	const timeline = form.locator("[name=timeline]");
	const notes = form.locator("textarea");
	const brief = {
		intent: "project", name: "Robin Lee", email: "robin@example.com", website: "example.org",
		timeline: "Just exploring", phone: "3125550142", preference: "email", notes: "Online store",
	};
	expect(await invoke("show_enquiry_form", brief)).toBe("link_shown");
	await expect(link).toHaveAttribute("href", "#enquiry");
	await expect(website).toBeHidden();
	await expect(website).toHaveValue("");
	await expect(form.locator("[name=name]")).toHaveValue("");
	await link.press("Enter");
	await expect(form.locator("[name=name]")).toBeFocused();
	await expect(form.locator("[name=name]")).toBeInViewport({ ratio: 1 });
	const heading = await page.locator("#enquiry .lfw-sechead").boundingBox();
	expect(heading!.y).toBeGreaterThanOrEqual((await page.getByRole("banner").boundingBox())!.height);
	await expect(website).toBeVisible();
	await expect(website).toHaveValue("example.org");
	await expect(timeline).toHaveValue("Just exploring");
	await expect(notes).toHaveValue("Preferred reply by email.\nPhone: 3125550142\nOnline store");
	await expect(form.locator("[data-alex-review]")).toBeInViewport();
	await form.locator("summary").press("Enter");
	await invoke("show_enquiry_form", { ...brief, timeline: "Early spring" });
	await link.press("Enter");
	await expect(timeline).toBeVisible();
	await expect(timeline).toHaveValue("");
	await expect(notes).toHaveValue(/Timeline: Early spring\nOnline store/);
	await form.locator("summary").press("Enter");
	await invoke("show_enquiry_form", { ...brief, website: "example.com", timeline: "In 1–3 months" });
	await expect(website).toBeHidden();
	await link.press("Enter");
	await expect(website).toBeVisible();
	await expect(website).toHaveValue("example.com");
	await expect(timeline).toHaveValue("In 1–3 months");
	await expect(notes).toHaveValue("Preferred reply by email.\nPhone: 3125550142\nOnline store");
	await website.fill("");
	await timeline.selectOption("As soon as possible");
	await notes.fill("Visitor’s brief");
	await form.locator("summary").press("Space");
	await invoke("show_enquiry_form", brief);
	await link.press("Enter");
	await expect(form.locator("[data-alex-review]")).toContainText("Check your contact details");
	await expect(website).toBeVisible();
	await expect(website).toHaveValue("");
	await expect(timeline).toHaveValue("As soon as possible");
	await expect(notes).toHaveValue("Visitor’s brief");
	await expect(page).toHaveURL(/\/contact\?service=wordpress#enquiry$/);
	expect(writes).toEqual([]);
	const sent = page.waitForRequest(enquiryPost);
	await form.locator("[type=submit]").press("Enter");
	const request = await sent;
	expect(request.method()).toBe("POST");
	const data = await new Response(new Uint8Array(request.postDataBuffer()!), {
		headers: { "Content-Type": request.headers()["content-type"] },
	}).formData();
	expect(data.get("page")).toBe("/contact");
	expect(data.get("email")).toBe(brief.email);
	expect(data.get("website")).toBe("");
	expect(data.get("notes")).toBe("Visitor’s brief");
	expect(data.getAll("needs")).toEqual(["WordPress Design"]);
	await page.locator("[data-enquiry-again]").click();
	await expect(form.locator("[data-alex-review]")).toHaveCount(0);
	await expect(form.locator("details")).not.toHaveAttribute("open");
	await expect(notes).toHaveValue("");
	await expect(timeline).toHaveValue("");
	// The first correction in a fresh request must not recover the old brief.
	await invoke("show_enquiry_form", { intent: "project", timeline: "Early spring" });
	await link.press("Enter");
	await expect(notes).toHaveValue("Timeline: Early spring");
	await invoke("show_enquiry_form", { intent: "project", timeline: "Just exploring" });
	await link.press("Enter");
	await expect(notes).toHaveValue("");
	await expect(timeline).toHaveValue("Just exploring");
	expect(writes).toEqual(["/api/enquiry"]);
});

for (const [initial, correction] of [["Early spring", "In 1–3 months"], ["In 1–3 months", "Early spring"]]) {
	test(`a partial timeline correction from ${initial} to ${correction} keeps the reviewed brief`, async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.goto("/contact#enquiry");
		const invoke = sameCall(page);
		const review = page.locator("[data-alex-action] a");
		const form = page.locator("[data-enquiry] form");
		const notes = form.locator("[name=notes]");
		const timeline = form.locator("[name=timeline]");
		const description = "Online store\nTimeline: keep this line from the brief.";
		const expectedNotes = (date: string) => [
			"Preferred reply by phone.", "Phone: 3125550142",
			...(date === "Early spring" ? ["Timeline: Early spring"] : []), description,
		].join("\n");
		await invoke("show_enquiry_form", {
			intent: "project", preference: "phone", phone: "3125550142", notes: description, timeline: initial,
		});
		await review.press("Enter");
		await expect(notes).toHaveValue(expectedNotes(initial));
		// A superseded suggestion was never reviewed. Only the date is corrected.
		await invoke("show_enquiry_form", { intent: "project", notes: "Unreviewed replacement" });
		await invoke("show_enquiry_form", { intent: "project", timeline: correction });
		await expect(notes).toHaveValue(expectedNotes(initial));
		await review.press("Enter");
		await expect(timeline).toHaveValue(correction === "Early spring" ? "" : correction);
		await expect(notes).toHaveValue(expectedNotes(correction));
		await notes.fill("Keep my edit");
		await invoke("show_enquiry_form", { intent: "project", timeline: initial });
		await review.press("Enter");
		await expect(notes).toHaveValue("Keep my edit");
	});
}

test("reviewing a restored project preserves its website, notes and cleared fields", async ({ page }) => {
	const response = await page.request.post("/api/enquiry", {
		form: { page: "/contact", anchor: "enquiry", website: "existing.example", notes: "Saved brief", name: "Typed" },
		maxRedirects: 0,
	});
	expect(response.status()).toBe(303);
	await page.goto(response.headers().location);
	const form = page.locator("[data-enquiry] form");
	await form.locator("[name=name]").fill("");
	await form.locator("summary").press("Enter");
	await callAlexTool(page, "show_enquiry_form", {
		intent: "follow_up", website: "other.example", notes: "New brief", name: "Alex value", email: "robin@example.com",
	});
	await page.locator("[data-alex-action] a").press("Enter");
	await expect(form.locator("[name=website]")).toBeVisible();
	await expect(form.locator("[name=website]")).toHaveValue("existing.example");
	await expect(form.locator("[name=notes]")).toHaveValue("Saved brief");
	await expect(form.locator("[name=name]")).toHaveValue("");
	await expect(form.locator("[name=email]")).toHaveValue("robin@example.com");
	await expect(form.locator("[data-alex-review]")).toContainText("couldn’t be updated");
});
