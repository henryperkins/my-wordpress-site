import { enquiryPost } from "./fixtures/enquiry";
import { expect, test, type Locator, type Page, type Request } from "@playwright/test";
import { ENQUIRY_FAILURE, ENQUIRY_HONEYPOT } from "../../src/lib/enquiry-data";
import copy from "../../seed/enquiry-copy.json" with { type: "json" };

test.use({ viewport: { width: 390, height: 844 } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const messages = {
	name: "Enter your name.",
	email: "Enter your email address.",
	emailFormat: "Enter a full email address, such as name@example.com.",
	phone: "Enter a phone number with its area code, or leave this blank.",
	failed: "We couldn't send this. Your details are still here, so try again or email Henry.",
	offline: "We couldn't confirm that this was sent. Check your internet connection, then try again or email Henry.",
	limit: "You've reached the 5,000-character limit.",
};
const phoneHint = "Include your area code.";
const notesHint = "Up to 5,000 characters.";
const timingLabel = "When do you need this?";

// The visitor sees a short topic. Existing drafts and the inbox use the original value.
const topicLabels = {
	"WordPress Design": "New website or store",
	Performance: "Speed and maintenance",
	SEO: "Search visibility (SEO)",
	Content: "Writing and content",
	Analytics: "Visitor reports",
	"Social Media": "Social media",
	Hosting: "Hosting and care",
	"Tech Consulting": "Tech advice",
	"Digital Marketing": "Digital marketing",
};

// Intercept enhanced sends. The no-JS recovery test also checks local validation and a held inbox record.
test.beforeEach(async ({ page }) => {
	await page.route(enquiryPost, (route) => route.abort("blockedbyclient"));
});

test("form returns, retry tokens and preview links stay out of browser caches", async ({ request }) => {
	for (const query of ["enquiry=invalid", "enquiry_token=" + crypto.randomUUID(), "_preview=example"]) {
		const response = await request.get("/contact?" + query);
		expect(response.status()).toBe(200);
		expect(response.headers()["cache-control"]).toContain("private");
		expect(response.headers()["cache-control"]).toContain("no-store");
	}
});

test("a form post the server can't read gets a plain explanation", async ({ request }) => {
	const response = await request.post("/api/enquiry", { headers: { "Content-Type": "multipart/form-data" }, data: "unreadable" });
	expect(response.status()).toBe(400);
	expect(await response.text()).toBe("We couldn't read that form. Go back and try again.");
});

async function openEnquiry(page: Page, path: string) {
	await page.goto(path);
	const form = page.locator("[data-enquiry] form");
	await expect(form).toBeVisible();
	await expect(form).toHaveJSProperty("noValidate", true);
	return form;
}

// Decode the wire body, including repeated multipart keys, rather than
// inferring the submission from the state of the visible controls.
async function postedFields(request: Request) {
	expect(request.method()).toBe("POST");
	return new Response(new Uint8Array(request.postDataBuffer()!), {
		headers: { "Content-Type": request.headers()["content-type"] },
	}).formData();
}

async function fillReply(form: Locator) {
	await form.getByLabel("Your name", { exact: true }).fill("Jordan Reyes");
	await form.getByLabel("Email address", { exact: true }).fill("jordan@example.com");
}

for (const [query, expected] of [
	["", []], ["?service=wordpress", ["WordPress Design"]], ["?service=hosting", ["Hosting"]],
	["?service=seo", ["SEO"]], ["?service=unknown-service", []],
] as const) {
	test(`short project form ${query || "without a preset"} sends only the selected CMS labels`, async ({ page }) => {
		await page.setViewportSize({ width: 1363, height: 936 });
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.route(enquiryPost, (route) => route.fulfill({ json: { ok: true } }));
		const form = await openEnquiry(page, "/contact" + query + "#enquiry");
		await expect(form).toHaveCount(1);
		await page.evaluate(() => document.fonts.ready);
		const heading = page.locator("#enquiry .lfw-sechead");
		expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual((await page.getByRole("banner").boundingBox())!.height);
		await expect(heading.locator("h2")).toHaveText("Send a message");
		await expect(heading.locator(".lfw-lead")).toHaveText("Henry will reply by email.");
		await expect(page.getByText("Only your name and email are required.", { exact: true })).toHaveCount(1);
		await expect(page.locator("#enquiry")).not.toContainText("unknown-service");
		await expect(form.locator("[data-enquiry-labels]")).toHaveText(expected.map(value => topicLabels[value]).join(", "));
		await expect(form.locator("[data-enquiry-context]")).not.toBeVisible();
		await expect(form.locator("[data-enquiry-selection]")).toBeVisible({ visible: expected.length > 0 });
		await expect(form.locator("details")).not.toHaveAttribute("open");
		await expect(form.locator('[name="website"]')).toBeHidden();
		const submit = form.getByRole("button", { name: "Send message" });
		await expect(submit).toBeInViewport({ ratio: 1 });
		const aside = page.locator("#enquiry aside");
		expect((await aside.boundingBox())!.y).toBeGreaterThan((await form.boundingBox())!.y + (await form.boundingBox())!.height);
		await expect(aside.getByRole("link")).toHaveCount(2);
		await expect(aside.getByRole("link", { name: "henry@lakefrontdigital.io" })).toHaveAttribute("href", "mailto:henry@lakefrontdigital.io");
		await expect(aside.getByRole("link", { name: "(773) 231-8020" })).toHaveAttribute("href", "tel:+17732318020");
		await fillReply(form);
		const notes = form.getByLabel(/Message.*Optional/);
		await expect(notes).toHaveAccessibleDescription(notesHint);
		const summary = form.locator("summary");
		await expect(summary).toHaveText("Project details (optional)");
		for (const field of [notes, summary, submit]) {
			await page.keyboard.press("Tab");
			await expect(field).toBeFocused();
		}
		const sent = page.waitForRequest(enquiryPost);
		await page.keyboard.press("Enter");
		const data = await postedFields(await sent);
		expect(data.getAll("needs")).toEqual(expected);
		expect(data.get("subject")).toBe("Project enquiry");
		expect(data.get("page")).toBe("/contact");
		expect(data.get("anchor")).toBe("enquiry");
		expect(data.get("enquiry_token")).toMatch(UUID);
		for (const key of ["notes", "website", "timeline", ENQUIRY_HONEYPOT]) expect(data.get(key)).toBe("");
		for (const key of ["phone", "platform"]) expect(data.has(key)).toBe(false);
		const done = page.locator("[data-enquiry-done]");
		await expect(done).toBeFocused();
		await expect(done).toContainText(copy.confirmations.project.success_title);
		await expect(done).toContainText(copy.confirmations.project.success_text.replace("{email}", "jordan@example.com"));
		expect(page.url()).not.toContain("jordan");
	});
}

test("direct form links show the primary action and group the two required fields on wide screens", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	for (const path of ["/contact#enquiry", "/consultation#enquiry"]) {
		for (const width of [390, 1440]) {
			await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
			const form = await openEnquiry(page, path);
			await page.evaluate(() => document.fonts.ready);
			await expect(form.locator('button[type="submit"]')).toBeInViewport({ ratio: 1 });
			await expect(form.locator("[required]")).toHaveCount(2);
			const name = form.locator("input[name=name]");
			const email = form.locator("input[name=email]");
			await expect(name).toHaveAttribute("required", "");
			await expect(email).toHaveAttribute("required", "");
			const first = (await name.boundingBox())!;
			const second = (await email.boundingBox())!;
			if (width === 390) expect(second.y).toBeGreaterThan(first.y + first.height);
			else expect(second.y).toBeCloseTo(first.y, 0);
		}
	}
});

test("consultation requests an email reply with optional topic and phone only", async ({ page }) => {
	const form = await openEnquiry(page, "/consultation#enquiry");
	await expect(page.locator("#enquiry .lfw-sechead h2")).toHaveText("Request a consultation");
	await expect(page.locator("#enquiry .lfw-lead")).toHaveText("Henry will email you to arrange a time. Nothing is booked yet.");
	await expect(page.getByText("Only your name and email are required.", { exact: true })).toHaveCount(1);
	await expect(form.locator("details, [name=website], [name=needs], [name=timeline], [name=platform]")).toHaveCount(0);
	await expect(form.getByLabel(/Phone.*Optional/)).toBeVisible();
	await expect(form.getByLabel(/What would you like to cover.*Optional/)).toBeVisible();
	await expect(form.getByRole("button", { name: "Request a time by email" })).toBeVisible();
});

test("public forms keep only the existing fields, required attributes and zero third-party challenge scripts", async ({ page }) => {
	const allowedHidden = new Set(["subject", "page", "anchor", "enquiry_token", "lf_measure"]);
	for (const [path, expectedFields] of [
		["/contact", ["email", ENQUIRY_HONEYPOT, "name", "needs", "notes", "platform", "timeline", "website"]],
		["/consultation", ["email", ENQUIRY_HONEYPOT, "name", "notes", "phone"]],
	] as const) {
		const form = await openEnquiry(page, path);
		const summary = await form.evaluate((element: HTMLFormElement) => {
			const hidden = Array.from(element.querySelectorAll<HTMLInputElement>('input[type="hidden"]'), (input) => input.name);
			const controls = Array.from(
				new Set(
					Array.from(
						element.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input:not([type=hidden]), textarea, select"),
						(field) => field.name,
					),
				),
			).sort();
			const required = Array.from(
				element.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("[required]"),
				(field) => field.name,
			).sort();
			return { hidden, controls, required };
		});
		expect(summary.hidden.every((name) => allowedHidden.has(name))).toBe(true);
		expect(summary.hidden).toEqual(expect.arrayContaining(["subject", "page", "anchor", "enquiry_token"]));
		expect(summary.controls).toEqual([...expectedFields].sort());
		expect(summary.required).toEqual(["email", "name"]);
		await expect(form.locator("[placeholder]:not([name=website])")).toHaveCount(0);
		await expect(form.locator("textarea")).toHaveAccessibleDescription(notesHint);
		await expectReadableMessage(form.getByText(notesHint, { exact: true }));

		const thirdParty = await page.evaluate(() => ({
			iframes: document.querySelectorAll("iframe").length,
			externalScripts: Array.from(document.querySelectorAll<HTMLScriptElement>("script[src]"), (script) => script.src)
				.filter((src) => new URL(src, location.href).origin !== location.origin),
		}));
		expect(thirdParty.iframes).toBe(0);
		expect(thirdParty.externalScripts).toEqual([]);
	}
});

test("editing a preset preserves a collapsed brief across validation, failure and retry, then resets", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	const sends: Request[] = [];
	await page.route(enquiryPost, (route) => {
		sends.push(route.request());
		if (sends.length === 1) return route.fulfill({ status: 422, json: { errors: { website: "Check the website." } } });
		if (sends.length === 2) return route.fulfill({ status: 502, json: { ok: false } });
		return route.fulfill({ json: { ok: true } });
	});
	const form = await openEnquiry(page, "/contact?service=wordpress#enquiry");
	await fillReply(form);
	await form.locator("textarea").fill("Online orders");
	const details = form.locator("details");
	const summary = details.locator("summary");
	const submit = form.getByRole("button", { name: "Send message" });
	const selected = form.locator("[data-enquiry-selection]");
	await selected.getByRole("button", { name: "Change" }).press("Enter");
	const preset = details.locator("[data-enquiry-preset]");
	await expect(preset).toBeFocused();
	await page.keyboard.press("Space");
	await expect(selected).toBeHidden();
	const website = details.getByLabel("Current website", { exact: true });
	await website.fill("example.org");
	const timing = details.getByLabel(timingLabel, { exact: true });
	await expect(timing.locator("option:checked")).toHaveText("Choose one");
	await timing.selectOption("Just exploring");
	await expect(details.locator("legend").filter({ hasText: /Optional/i })).toHaveCount(0);
	for (const [value, label] of Object.entries(topicLabels)) {
		await expect(details.getByRole("checkbox", { name: label, exact: true })).toHaveValue(value);
	}
	await summary.press("Enter");
	await submit.press("Enter");
	await expect(details).toHaveAttribute("open");
	await expect(website).toBeFocused();
	await expectFieldError(form, website, "Check the website.");
	expect((await postedFields(sends[0])).getAll("needs")).toEqual([]);

	await website.fill("example.com");
	for (const label of [topicLabels.SEO, topicLabels.Hosting, "No site yet"]) await details.locator("label").filter({ hasText: label }).click();
	await expect(selected.locator("strong")).toHaveText("Search visibility (SEO), Hosting and care");
	await expect(selected).not.toContainText(topicLabels["WordPress Design"]);
	await summary.press("Space");
	await expect(website).toBeHidden();
	await submit.press("Enter");
	await expectAlert(form, messages.failed);
	await expect(form.locator("textarea")).toHaveValue("Online orders");
	await submit.press("Enter");
	const done = page.locator("[data-enquiry-done]");
	await expect(done).toBeFocused();
	expect(sends).toHaveLength(3);
	const token = (await postedFields(sends[0])).get("enquiry_token");
	expect(token).toMatch(UUID);
	for (const request of sends.slice(1)) {
		const data = await postedFields(request);
		expect(data.getAll("needs")).toEqual(["SEO", "Hosting"]);
		expect(data.get("platform")).toBe("No site yet");
		expect(data.get("timeline")).toBe("Just exploring");
		expect(data.get("website")).toBe("example.com");
		expect(data.get("notes")).toBe("Online orders");
		expect(data.get("enquiry_token")).toBe(token);
	}
	await done.getByRole("link", { name: "Send another message" }).click();
	await expect(form.locator("[name=name]")).toBeFocused();
	await expect(details).not.toHaveAttribute("open");
	await expect(preset).toBeChecked();
	await expect(details.locator("input:checked")).toHaveCount(1);
	await expect(selected.locator("strong")).toHaveText(topicLabels["WordPress Design"]);
	await expect(selected).not.toContainText("WordPress Design");
	await expect(form.locator("[name=enquiry_token]")).not.toHaveValue(String(token));
	await expect(form.locator("[aria-invalid=true]")).toHaveCount(0);
	for (const name of ["name", "email", "website", "timeline", "notes"]) await expect(form.locator(`[name=${name}]`)).toHaveValue("");
	await expect(done).not.toContainText("jordan@example.com");
});

async function clickSubmit(submit: Locator) {
	// WebKit's automatic pointer scrolling can return before CSS smooth scrolling ends.
	// Settle the viewport first, then exercise a normal pointer click and its validation.
	await submit.evaluate((button) => button.scrollIntoView({ block: "center", behavior: "instant" }));
	await submit.click();
}

async function expectReadableMessage(message: Locator) {
	await expect(message).toBeVisible();
	const geometry = await message.evaluate((element) => {
		const style = getComputedStyle(element);
		const box = element.getBoundingClientRect();
		const parent = element.parentElement!.getBoundingClientRect();
		return {
			fontSize: Number.parseFloat(style.fontSize),
			lineHeight: Number.parseFloat(style.lineHeight),
			width: box.width,
			height: box.height,
			insideContainer: box.left >= parent.left - 1 && box.right <= parent.right + 1 && box.bottom <= parent.bottom + 1,
			insideViewport: box.left >= 0 && box.right <= document.documentElement.clientWidth,
		};
	});
	expect(geometry.fontSize).toBeGreaterThanOrEqual(14);
	expect(geometry.lineHeight).toBeGreaterThanOrEqual(geometry.fontSize);
	expect(geometry.width).toBeGreaterThan(40);
	expect(geometry.height).toBeGreaterThanOrEqual(geometry.fontSize);
	expect(geometry.insideContainer).toBe(true);
	expect(geometry.insideViewport).toBe(true);
}

async function expectFieldError(form: Locator, input: Locator, message: string, hint = "") {
	await expect(input).toHaveAttribute("aria-invalid", "true");
	await expect(input).toHaveAccessibleDescription(`${hint} ${message}`.trim());
	const text = form.getByText(message, { exact: true });
	await expectReadableMessage(text);
	await expect(text.locator("..").locator('[data-icon="circle-alert"] svg')).toBeVisible();
	expect(await form.ariaSnapshot()).toContain(message);
}

// A failed send offers email as the end of its sentence. Hidden parts of the alert don't count.
async function expectAlert(form: Locator, message: string) {
	const alert = form.getByRole("alert");
	await expect(alert).toBeVisible();
	await expect(alert).toHaveText(message, { useInnerText: true });
	await expectReadableMessage(alert.locator("[data-enquiry-alert-text]"));
	await expect(alert.locator('[data-icon="circle-alert"] svg')).toBeVisible();
	const email = alert.getByRole("link", { name: "email Henry", exact: true });
	if (!message.includes("email Henry")) return expect(email).toHaveCount(0);
	const address = await form.page().locator('footer a[href^="mailto:"]').first().getAttribute("href");
	await expect(email).toHaveAttribute("href", address!);
}

async function fillConsultation(form: Locator) {
	await form.getByLabel("Your name", { exact: true }).fill("Jordan Reyes");
	await form.getByLabel("Email address", { exact: true }).fill("jordan@example.com");
	await form.getByLabel("Phone", { exact: false }).fill("(312) 555-0142");
	await form.locator('textarea[name="notes"]').fill("Please help with an existing website.");
}

async function expectConsultationValues(form: Locator) {
	await expect(form.getByLabel("Your name", { exact: true })).toHaveValue("Jordan Reyes");
	await expect(form.getByLabel("Email address", { exact: true })).toHaveValue("jordan@example.com");
	await expect(form.getByLabel("Phone", { exact: false })).toHaveValue("(312) 555-0142");
	await expect(form.locator('textarea[name="notes"]')).toHaveValue("Please help with an existing website.");
}

for (const [path, width] of [["/contact", 390], ["/contact", 1440], ["/consultation", 390], ["/consultation", 1440]] as const) {
	test(`${path} at ${width}px: blank and invalid fields expose readable descriptions after correction and retry`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		let requests = 0;
		await page.route(enquiryPost, async (route) => {
			requests += 1;
			await route.abort("blockedbyclient");
		});
		const form = await openEnquiry(page, path);
		const name = form.getByLabel("Your name", { exact: true });
		const email = form.getByLabel("Email address", { exact: true });
		const submit = form.locator('button[type="submit"]');

		await clickSubmit(submit);
		await expect(name).toBeFocused();
		await expect(name).toBeInViewport();
		await expectFieldError(form, name, messages.name);
		await expectFieldError(form, email, messages.email);

		await name.fill("Jordan Reyes");
		await email.fill("not-an-email");
		await expect(name).not.toHaveAttribute("aria-invalid", "true");
		await expect(name).toHaveAccessibleDescription("");
		await expect(email).toHaveAccessibleDescription("");
		await clickSubmit(submit);
		await expect(email).toBeFocused();
		await expectFieldError(form, email, messages.emailFormat);

		await name.fill("");
		await clickSubmit(submit);
		await expectFieldError(form, name, messages.name);
		await expectFieldError(form, email, messages.emailFormat);
		expect(requests).toBe(0);
	});
}

test("enquiry actions and timeline options fit at 320px with doubled browser text", async ({ page, browserName }) => {
	test.skip(browserName !== "chromium", "Changing the browser default font size requires CDP.");
	await page.setViewportSize({ width: 320, height: 844 });
	const session = await page.context().newCDPSession(page);
	await session.send("Page.setFontSizes", { fontSizes: { standard: 32 } });

	for (const path of ["/contact", "/consultation"]) {
		const form = await openEnquiry(page, path);
		await page.evaluate(() => document.fonts.ready);
		await expect(page.locator("html")).toHaveCSS("font-size", "32px");
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
		const submit = form.getByRole("button", { name: /send message|request a time by email/i });
		const button = (await submit.boundingBox())!;
		const footer = (await submit.locator("..").boundingBox())!;
		expect(button.x).toBeGreaterThanOrEqual(footer.x - 1);
		expect(button.x + button.width).toBeLessThanOrEqual(footer.x + footer.width + 1);
		expect(await submit.evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);

		if (path === "/contact") {
			await form.locator("summary").click();
			const { available, longest } = await form.getByLabel(timingLabel, { exact: true }).evaluate((select: HTMLSelectElement) => {
				const style = getComputedStyle(select);
				const canvas = document.createElement("canvas").getContext("2d")!;
				canvas.font = style.font;
				return {
					available: select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
					longest: Math.max(...Array.from(select.options, option => canvas.measureText(option.text).width)),
				};
			});
			expect(longest).toBeLessThanOrEqual(available);
		}
	}
});

test("tabbing in either direction brings the focused contact choice fully into view", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 620 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	const form = await openEnquiry(page, "/contact");
	await form.locator("summary").press("Enter");
	const card = form.locator('label:has(input[name="needs"])').first();
	const header = page.getByRole("banner");
	for (const reverse of [false, true]) {
		const headerBottom = (await header.boundingBox())!.height;
		const initialTop = reverse ? headerBottom - 14 : 620 - 22;
		await card.evaluate((element, top) => window.scrollBy({ top: element.getBoundingClientRect().top - top, behavior: "instant" }), initialTop);
		const adjacent = reverse ? form.locator('input[name="needs"]').nth(1) : form.locator('select[name="timeline"]');
		await adjacent.evaluate((element: HTMLElement) => element.focus({ preventScroll: true }));
		await page.keyboard.press(reverse ? "Shift+Tab" : "Tab");
		await expect(card.locator("input")).toBeFocused();
		await expect.poll(async () => {
			const box = (await card.boundingBox())!;
			return box.y >= headerBottom && box.y + box.height <= 620;
		}).toBe(true);
	}
});

test("project details reflow with doubled text and keep keyboard focus in both directions", async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 844 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	const form = await openEnquiry(page, "/contact?service=wordpress#enquiry");
	await page.addStyleTag({ content: "html { font-size: 200% !important }" });
	await page.evaluate(() => document.fonts.ready);
	const summary = form.locator("summary");
	const website = form.locator("[name=website]");
	const timeline = form.locator("[name=timeline]");
	await summary.press("Enter");
	for (const [key, target] of [["Tab", website], ["Tab", timeline], ["Shift+Tab", website], ["Shift+Tab", summary]] as const) {
		await page.keyboard.press(key);
		await expect(target).toBeFocused();
		await expect(target).toBeInViewport({ ratio: 1 });
	}
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
	for (const item of [summary, form.locator("[data-enquiry-selection]"), form.locator("[type=submit]")]) {
		expect(await item.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)).toBe(true);
	}
	await summary.press("Space");
	await page.keyboard.press("Tab");
	await expect(form.locator("[type=submit]")).toBeFocused();
});

test("a phone number without its area code is explained, and a browser's +1 format is accepted", async ({ page }) => {
	await page.route(enquiryPost, (route) => route.fulfill({ json: { ok: true } }));
	const form = await openEnquiry(page, "/consultation");
	const phone = form.getByLabel("Phone", { exact: false });
	// The rule is on the page before anyone types, not in the example that typing replaces.
	await expectReadableMessage(form.getByText(phoneHint, { exact: true }));
	await expect(phone).toHaveAccessibleDescription(phoneHint);
	await fillConsultation(form);
	await phone.fill("555-0142");
	await clickSubmit(form.locator('button[type="submit"]'));
	await expect(phone).toBeFocused();
	await expectFieldError(form, phone, messages.phone, phoneHint);

	await phone.fill("+1 (312) 555-0142");
	await expect(phone).toHaveAccessibleDescription(phoneHint);
	const sent = page.waitForRequest(enquiryPost);
	await clickSubmit(form.locator('button[type="submit"]'));
	expect((await postedFields(await sent)).get("phone")).toBe("+1 (312) 555-0142");
	await expect(page.locator("[data-enquiry-done]")).toBeFocused();
});

test("the message limit is visible up front and switches to a warning only while full", async ({ page }) => {
	await page.route(enquiryPost, (route) => route.fulfill({ json: { ok: true } }));
	const form = await openEnquiry(page, "/contact");
	const notes = form.locator('textarea[name="notes"]');
	const limit = form.getByText(messages.limit, { exact: true });
	const height = async () => (await form.boundingBox())!.height;
	await expect(limit).toHaveCount(0);
	await expect(notes).toHaveAccessibleDescription(notesHint);
	const empty = await height();
	await fillReply(form);
	await notes.focus();
	await page.keyboard.insertText("x".repeat(4999));
	await expect(notes).toHaveValue("x".repeat(4999));
	await expect(limit).toHaveCount(0);
	await expect(notes).toHaveAccessibleDescription(notesHint);

	// The browser cuts a longer paste to fit without saying so.
	await notes.fill("");
	await page.keyboard.insertText("Line one\n" + "x".repeat(6000));
	await expect.poll(async () => (await notes.inputValue()).length).toBe(5000);
	await expectReadableMessage(limit);
	await expect(form.getByText(notesHint, { exact: true })).toBeHidden();
	await expect(notes).toHaveAccessibleDescription(messages.limit);
	await expect(notes).not.toHaveAttribute("aria-invalid", "true");
	await page.keyboard.press("Backspace");
	await expect(limit).toHaveCount(0);
	await expect(notes).toHaveAccessibleDescription(notesHint);
	expect(await height()).toBe(empty);

	await page.keyboard.insertText("xx");
	await expect(limit).toBeVisible();
	await clickSubmit(form.locator('button[type="submit"]'));
	await page.locator("[data-enquiry-again]").click();
	await expect(notes).toHaveValue("");
	await expect(limit).toHaveCount(0);
	await expect(notes).toHaveAccessibleDescription(notesHint);
});

test("an invalid optional phone is explained and can be cleared before retrying", async ({ page }) => {
	await page.route(enquiryPost, (route) => route.fulfill({ status: 502, json: { ok: false, message: ENQUIRY_FAILURE } }));
	const form = await openEnquiry(page, "/consultation");
	await fillConsultation(form);
	const phone = form.getByLabel("Phone", { exact: false });
	await phone.fill("123");
	await clickSubmit(form.locator('button[type="submit"]'));
	await expect(phone).toBeFocused();
	await expectFieldError(form, phone, messages.phone, phoneHint);

	await phone.fill("");
	await expect(phone).not.toHaveAttribute("aria-invalid", "true");
	await expect(phone).toHaveAccessibleDescription(phoneHint);
	await clickSubmit(form.locator('button[type="submit"]'));
	await expectAlert(form, messages.failed);
	await expect(phone).toHaveValue("");
});

test("server field errors preserve details and describe the fields", async ({ page }) => {
	await page.route(enquiryPost, (route) => route.fulfill({
		status: 422,
		json: { ok: false, errors: { name: messages.name, email: messages.email, phone: messages.phone } },
	}));
	const form = await openEnquiry(page, "/consultation");
	await fillConsultation(form);
	const request = page.waitForRequest(enquiryPost);
	await clickSubmit(form.locator('button[type="submit"]'));
	expect((await request).headers().accept).toContain("application/json");
	await expectConsultationValues(form);
	await expect(form.getByLabel("Your name", { exact: true })).toBeFocused();
	await expectFieldError(form, form.getByLabel("Your name", { exact: true }), messages.name);
	await expectFieldError(form, form.getByLabel("Email address", { exact: true }), messages.email);
	await expectFieldError(form, form.getByLabel("Phone", { exact: false }), messages.phone, phoneHint);
	await expect(form.locator('button[type="submit"]')).toBeEnabled();
});

for (const [path, noun] of [["/contact", "message"], ["/consultation", "request"]] as const) {
	test(`${path} keeps keyboard focus and announces progress through a single pending send`, async ({ page }) => {
		let release!: () => void;
		const pending = new Promise<void>((resolve) => { release = resolve; });
		let requests = 0;
		await page.route(enquiryPost, async (route) => {
			requests++;
			await pending;
			await route.fulfill({ json: { ok: true } });
		});
		const form = await openEnquiry(page, path);
		await form.getByLabel("Your name", { exact: true }).fill("Jordan Reyes");
		await form.getByLabel("Email address", { exact: true }).fill("jordan@example.com");
		const submit = form.locator('button[type="submit"]');
		const progress = form.getByRole("status");
		await expect(progress).toBeEmpty();
		try {
			await submit.focus();
			await page.keyboard.press("Enter");
			await expect(submit).toBeFocused();
			await expect(submit).toHaveAttribute("aria-disabled", "true");
			await expect(submit).toHaveText("Sending…");
			await expect(progress).toHaveText(`Sending your ${noun}…`);
			await page.keyboard.press("Enter");
			await form.evaluate((element: HTMLFormElement) => element.requestSubmit());
		} finally {
			release();
		}
		await expect(page.locator("[data-enquiry-done]")).toBeFocused();
		await expect(page.locator("[data-enquiry-again]")).toHaveText(`Send another ${noun}`);
		expect(requests).toBe(1);
	});
}

// "Sending…" is shorter than either label. The button must not shrink under the pointer or pull up what follows it.
async function holdSend(page: Page, path: string, width: number, text: string) {
	await page.setViewportSize({ width, height: 844 });
	let fail!: () => void;
	const pending = new Promise<void>((resolve) => { fail = resolve; });
	await page.route(enquiryPost, async (route) => {
		await pending;
		await route.fulfill({ status: 502, json: { ok: false, message: ENQUIRY_FAILURE } });
	});
	const form = await openEnquiry(page, path);
	await page.addStyleTag({ content: `html { font-size: ${text} !important }` });
	await page.evaluate(() => document.fonts.ready);
	await fillReply(form);
	const submit = form.locator('button[type="submit"]');
	const size = () => submit.evaluate((button) => {
		const { width, height } = button.getBoundingClientRect();
		return { width, height };
	});
	const idle = await size();
	await submit.press("Enter");
	await expect(submit).toHaveText("Sending…");
	return { form, submit, size, idle, fail };
}

for (const [path, width, text] of [
	["/contact", 1280, "100%"], ["/consultation", 1280, "100%"], ["/consultation", 390, "200%"],
] as const) {
	test(`${path} keeps the send button's size while sending at ${width}px with ${text} text`, async ({ page }) => {
		const { submit, size, idle, fail } = await holdSend(page, path, width, text);
		expect(await size()).toEqual(idle);
		fail();
		await expect(submit).not.toHaveAttribute("aria-busy", "true");
		expect(await size()).toEqual(idle);
	});
}

test("the send button follows a window that changes size during and after a send", async ({ page }) => {
	const { form, submit, size, idle, fail } = await holdSend(page, "/consultation", 1280, "200%");
	await page.setViewportSize({ width: 390, height: 844 });
	expect((await size()).width).toBeLessThanOrEqual((await form.boundingBox())!.width);
	fail();
	await expect(submit).not.toHaveAttribute("aria-busy", "true");
	expect((await size()).height).toBeGreaterThan(idle.height);
	await submit.press("Enter");
	await expect(submit).not.toHaveAttribute("aria-busy", "true");
	await page.setViewportSize({ width: 1280, height: 844 });
	expect(await size()).toEqual(idle);
});

for (const failure of ["server", "offline", "non-json"] as const) {
	test(`${failure} failure keeps the request available for a successful retry`, async ({ page }) => {
		let succeed = false;
		const submittedTokens: string[] = [];
		await page.route(enquiryPost, async (route) => {
			// Enhanced submissions use multipart FormData; inspect the actual hidden field sent.
			const body = route.request().postData() ?? "";
			submittedTokens.push(body.match(/name="enquiry_token"\r\n\r\n([^\r\n]*)/)?.[1] ?? "");
			if (succeed) return route.fulfill({ json: { ok: true } });
			if (failure === "offline") return route.abort("connectionfailed");
			if (failure === "non-json") return route.fulfill({ status: 502, contentType: "text/html", body: "Temporary failure" });
			return route.fulfill({ status: 502, json: { ok: false, message: ENQUIRY_FAILURE } });
		});
		const form = await openEnquiry(page, "/consultation");
		const token = form.locator('input[name="enquiry_token"]');
		const initialToken = await token.inputValue();
		expect(initialToken).toMatch(UUID);
		await fillConsultation(form);
		const submit = form.locator('button[type="submit"]');
		const idleLabel = await submit.innerText();
		await clickSubmit(submit);
		const message = failure === "offline" ? messages.offline : messages.failed;
		const alert = form.getByRole("alert");
		await expectAlert(form, message);
		await expect(alert).toBeFocused();
		await expect(alert).toBeInViewport({ ratio: 1 });
		expect(await alert.ariaSnapshot()).toContain(message.replace(" email Henry.", ""));
		await expectConsultationValues(form);
		await expect(submit).toBeEnabled();
		await expect(submit).toHaveText(idleLabel);
		await expect(submit).not.toHaveAttribute("aria-busy", "true");
		await expect(token).toHaveValue(initialToken);

		// A second failure exercises alert clearing without destroying its icon.
		await clickSubmit(submit);
		await expectAlert(form, message);
		await expectConsultationValues(form);
		await expect(token).toHaveValue(initialToken);

		succeed = true;
		await clickSubmit(submit);
		const done = page.locator("[data-enquiry-done]");
		await expect(done).toBeVisible();
		await expect(done).toBeFocused();
		await expect(done).toContainText(copy.confirmations.consultation.success_title);
		await expect(done).toContainText(copy.confirmations.consultation.success_text.replace("{email}", "jordan@example.com"));
		expect(page.url()).not.toContain("jordan");
		await expect(form).toBeHidden();
		await expect(done).not.toContainText(/\{name\}|\{email\}/);
		expect(submittedTokens).toEqual([initialToken, initialToken, initialToken]);
		await done.getByRole("link", { name: "Send another request" }).click();
		await expect(done).toBeHidden();
		await expect(form).toBeVisible();
		await expect(form.getByLabel("Your name", { exact: true })).toBeFocused();
		const nextToken = await token.inputValue();
		expect(nextToken).toMatch(UUID);
		expect(nextToken).not.toBe(initialToken);
		for (const field of ["name", "email", "phone", "notes"]) {
			await expect(form.locator(`[name="${field}"]`)).toHaveValue("");
		}
		await expect(alert).toBeHidden();
		await expect(form.locator('[aria-invalid="true"]')).toHaveCount(0);
		await expect(submit).toBeEnabled();
		await expect(submit).toHaveText(idleLabel);
		await clickSubmit(submit);
		await expectFieldError(form, form.getByLabel("Your name", { exact: true }), messages.name);
	});
}

test("a contact delivery error is focused and revealed above the long form", async ({ page }) => {
	await page.route(enquiryPost, (route) => route.fulfill({ status: 502, json: { ok: false, message: ENQUIRY_FAILURE } }));
	const form = await openEnquiry(page, "/contact");
	await form.locator("summary").press("Enter");
	await form.getByLabel("Your name", { exact: true }).fill("Jordan Reyes");
	await form.getByLabel("Email address", { exact: true }).fill("jordan@example.com");
	await clickSubmit(form.locator('button[type="submit"]'));
	const alert = form.getByRole("alert");
	await expect(alert).toBeFocused();
	await expect(alert).toBeInViewport({ ratio: 1 });
	await expectAlert(form, messages.failed);
	await expect(form.getByLabel("Your name", { exact: true })).toHaveValue("Jordan Reyes");
});

test("a recovered draft starts a blank request after an enhanced success", async ({ page }) => {
	const response = await page.request.post("/api/enquiry", {
		form: { page: "/consultation", anchor: "enquiry", name: "Jordan Reyes", email: "jordan@example.com", phone: "123", notes: "Recovered notes" },
		maxRedirects: 0,
	});
	expect(response.status()).toBe(303);
	await page.route(enquiryPost, (route) => route.fulfill({ json: { ok: true } }));
	const form = await openEnquiry(page, response.headers().location);
	await expect(form.locator('[name="notes"]')).toHaveValue("Recovered notes");
	await form.getByLabel("Phone", { exact: false }).fill("(312) 555-0142");
	await clickSubmit(form.locator('button[type="submit"]'));
	const done = page.locator("[data-enquiry-done]");
	await expect(done).toBeVisible();
	await done.getByRole("link", { name: "Send another request" }).click();
	await expect(done).toBeHidden();
	await expect(form.getByLabel("Your name", { exact: true })).toBeFocused();
	for (const name of ["name", "email", "phone", "notes"]) await expect(form.locator(`[name="${name}"]`)).toHaveValue("");
	await expect(form.getByRole("alert")).toBeHidden();
	await expect(form.locator('[aria-invalid="true"]')).toHaveCount(0);
});

test("a cleared draft overrides a link until a new request, which restores only that link", async ({ page }) => {
	const token = crypto.randomUUID();
	const response = await page.request.post("/api/enquiry", {
		form: { page: "/contact", anchor: "enquiry", enquiry_token: token, email: "jordan@example.com", website: "example.com" },
		maxRedirects: 0,
	});
	expect(response.status()).toBe(303);
	const url = new URL(response.headers().location);
	expect(url.search).toBe("?enquiry=invalid");
	url.searchParams.set("service", "wordpress");
	const form = await openEnquiry(page, url.href);
	await expect(form.locator("[name=website]")).toBeVisible();
	await expect(form.locator("[name=website]")).toHaveValue("example.com");
	await expect(form.locator("[name=needs]:checked")).toHaveCount(0);
	await expect(form.locator("[data-enquiry-selection]")).toBeHidden();
	await form.locator("[name=name]").fill("Jordan");
	await page.route(enquiryPost, (route) => route.fulfill({ json: { ok: true } }));
	const sent = page.waitForRequest(enquiryPost);
	await form.locator("[type=submit]").press("Enter");
	const data = await postedFields(await sent);
	expect(data.get("enquiry_token")).toBe(token);
	expect(data.getAll("needs")).toEqual([]);
	await page.locator("[data-enquiry-again]").click();
	await expect(page).toHaveURL(/\/contact\?service=wordpress#enquiry$/);
	await expect(form.locator("details")).not.toHaveAttribute("open");
	await expect(form.locator("[name=needs]:checked")).toHaveValue("WordPress Design");
	await expect(form.locator("[data-enquiry-labels]")).toHaveText(topicLabels["WordPress Design"]);
	await expect(form.locator("[name=website]")).toHaveValue("");
	await expect(form.locator("[name=email]")).toHaveValue("");
	await expect(form.locator("[name=enquiry_token]")).not.toHaveValue(token);
});

test.describe("without JavaScript", () => {
	test.use({ javaScriptEnabled: false });

	for (const [path, confirmation] of [["/contact", copy.confirmations.project], ["/consultation", copy.confirmations.consultation]] as const) {
		test(`${path} shows the message limit and a generic confirmation after a redirect`, async ({ page }) => {
			await page.goto(path + "#enquiry");
			const form = page.locator("[data-enquiry] form");
			await expectReadableMessage(form.getByText(notesHint, { exact: true }));
			await expect(form.locator("textarea")).toHaveAccessibleDescription(notesHint);
			await page.goto(path + "?enquiry=sent#enquiry");
			const done = page.locator("[data-enquiry-done]");
			await expect(done).toBeVisible();
			await expect(done).toContainText(confirmation.success_title);
			await expect(done).toContainText(confirmation.success_text.replace("{email}", "you"));
			await expect(done).not.toContainText(/\{email\}|@/);
		});
	}

	test("an ordinary project POST sends the checked labels after closing, with or without edits", async ({ page }) => {
		await page.route(enquiryPost, (route) => route.fulfill({ contentType: "text/plain", body: "Captured" }));
		for (const expected of [["WordPress Design"], [], ["SEO", "Hosting"]] as const) {
			await page.goto("/contact?service=wordpress#enquiry");
			const form = page.locator("[data-enquiry] form");
			await fillReply(form);
			await expect(form.locator("details")).not.toHaveAttribute("open");
			await expect(form.locator("[data-enquiry-edit]")).toBeHidden();
			await expect(form.locator("[data-enquiry-selection]")).toContainText("Your topic (change in project details)");
			await expect(form.locator("[data-enquiry-labels]")).toHaveText(topicLabels["WordPress Design"]);
			if (expected[0] !== "WordPress Design") {
				await form.locator("summary").press("Enter");
				for (const label of [topicLabels["WordPress Design"], ...expected.map(value => topicLabels[value])]) {
					await form.locator("label").filter({ hasText: label }).click();
				}
				await form.locator("summary").press("Enter");
			}
			const sent = page.waitForRequest(enquiryPost);
			await form.locator("[type=submit]").press("Enter");
			const request = await sent;
			expect(request.headers().accept).not.toContain("application/json");
			const data = await postedFields(request);
			expect(data.getAll("needs")).toEqual(expected);
			expect(data.get("page")).toBe("/contact");
			expect(data.get("notes")).toBe("");
			await expect(page.getByText("Captured")).toBeVisible();
		}
	});

	test("a missing project draft leaves a usable blank retry with its original token", async ({ page }) => {
		const token = crypto.randomUUID();
		await page.goto(`/contact?enquiry=failed&enquiry_token=${token}#enquiry`);
		const form = page.locator("[data-enquiry] form");
		await expect(form.locator("details")).not.toHaveAttribute("open");
		await expect(form.locator("[name=enquiry_token]")).toHaveValue(token);
		await expectAlert(form, "We couldn't send this. Enter your details and try again or email Henry.");
		await expect(form.locator("[name=needs]:checked")).toHaveCount(0);
		await expect(form.locator("[name=name]")).toHaveValue("");
	});

	test("the contact draft restores website, timeline, repeated needs and platform choices", async ({ page }) => {
		await page.goto("/contact");
		const form = page.locator("[data-enquiry] form");
		await form.locator("summary").press("Enter");
		const timeline = await form.locator('[name="timeline"] option').nth(1).getAttribute("value");
		const platform = await form.locator('[name="platform"]').first().getAttribute("value");
		const needs = await form.locator('[name="needs"]').evaluateAll((inputs) => inputs.slice(0, 2).map((input) => (input as HTMLInputElement).value));
		const data = new URLSearchParams({ page: "/contact", anchor: "enquiry", name: "", email: "jordan@example.com", website: "example.com", timeline: timeline!, platform: platform!, notes: "Keep every choice" });
		for (const need of needs) data.append("needs", need);
		const response = await page.request.post("/api/enquiry", { data: data.toString(), headers: { "Content-Type": "application/x-www-form-urlencoded" }, maxRedirects: 0 });
		expect(response.status()).toBe(303);
		// Check the server's cookie attributes on the wire. Windows WebKit omits SameSite from its cookie inspector.
		const draftCookie = response.headersArray().find(({ name, value }) => name.toLowerCase() === "set-cookie" && value.startsWith("lf_enquiry_draft="));
		expect(draftCookie?.value).toMatch(/;\s*SameSite=Lax\b/i);
		await page.goto(response.headers().location);
		await expect(page).toHaveURL(/\/contact\?enquiry=invalid#enquiry$/);
		await expect(form.locator("[data-enquiry-labels]")).toHaveText("New website or store, Speed and maintenance");
		await expect(form.locator("details")).toHaveAttribute("open");
		await expect(form.locator('[name="website"]')).toBeVisible();
		await expect(form.locator('[name="website"]')).toHaveValue("example.com");
		await expect(form.locator('[name="timeline"]')).toHaveValue(timeline!);
		expect(await form.locator('[name="needs"]:checked').evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value))).toEqual(needs);
		await expect(form.locator('[name="platform"]:checked')).toHaveValue(platform!);
		await expectAlert(form, "Fix the fields marked below, then send the form again.");
		await expectFieldError(form, form.getByLabel("Your name", { exact: true }), messages.name);
	});

	test("local invalid redirects recover private values and errors through reload and correction", async ({ page, browser, baseURL }) => {
		test.skip(!["localhost", "127.0.0.1", "[::1]"].includes(new URL(baseURL!).hostname), "This check writes to the local Forms inbox.");
		await page.unroute(enquiryPost);
		await page.goto("/consultation");
		const form = page.locator("[data-enquiry] form");
		await fillConsultation(form);
		await form.getByLabel("Phone", { exact: false }).fill("123");
		const notes = 'First line\n<keep this text> & "quotes"';
		await form.locator('[name="notes"]').fill(notes);
		const response = page.waitForResponse((response) => response.url().endsWith("/api/enquiry"));
		await form.locator('button[type="submit"]').press("Enter");
		expect((await response).status()).toBe(303);
		await expect(page).toHaveURL(/\/consultation\?enquiry=invalid#enquiry$/);
		await expect(form.getByLabel("Your name", { exact: true })).toHaveValue("Jordan Reyes");
		await expect(form.getByLabel("Email address", { exact: true })).toHaveValue("jordan@example.com");
		await expect(form.getByLabel("Phone", { exact: false })).toHaveValue("123");
		await expect(form.locator('[name="notes"]')).toHaveValue(notes);
		await expect(form).not.toContainText("character limit");
		await expectFieldError(form, form.getByLabel("Phone", { exact: false }), messages.phone, phoneHint);
		const firstCookie = (await page.context().cookies()).find((cookie) => cookie.name === "lf_enquiry_draft")!;
		expect(firstCookie.httpOnly).toBe(true);
		expect(firstCookie.value).toMatch(UUID);
		expect(firstCookie.expires - Date.now() / 1000).toBeLessThanOrEqual(1800);
		expect(firstCookie.expires - Date.now() / 1000).toBeGreaterThan(1700);
		const reload = await page.reload();
		expect(reload!.headers()["cache-control"]).toContain("private");
		expect(reload!.headers()["cache-control"]).toContain("no-store");
		await expect(form.locator('[name="notes"]')).toHaveValue(notes);

		const isolated = await browser.newContext({ javaScriptEnabled: false });
		try {
			const other = await isolated.newPage();
			await other.goto(page.url());
			await expect(other.locator('[data-enquiry] [name="name"]')).toHaveValue("");
			await expect(other.locator('[data-enquiry] [name="notes"]')).toHaveValue("");
		} finally { await isolated.close(); }
		await page.goto("/contact?enquiry=invalid#enquiry");
		await expect(page.locator('[data-enquiry] [name="name"]')).toHaveValue("");
		await page.goto("/consultation?enquiry=invalid#enquiry");
		await form.locator('[name="notes"]').fill("Corrected notes");
		await Promise.all([page.waitForNavigation(), form.locator('button[type="submit"]').press("Enter")]);
		await expect(form.locator('[name="notes"]')).toHaveValue("Corrected notes");
		const replacement = (await page.context().cookies()).find((cookie) => cookie.name === "lf_enquiry_draft")!;
		expect(replacement.value).not.toBe(firstCookie.value);

		// A valid flagged request is archived locally and takes the success cleanup path without sending mail.
		const success = await page.request.post("/api/enquiry", {
			form: { [ENQUIRY_HONEYPOT]: "filled", page: "/consultation", anchor: "enquiry", name: "Local inbox check", email: "held@example.invalid", enquiry_token: "9d2c3b54-b94d-4fc8-b655-44df7aad5f9f" },
			maxRedirects: 0,
		});
		expect(success.status()).toBe(303);
		expect(success.headers().location).toContain("/consultation?enquiry=sent#enquiry");
		expect((await page.context().cookies()).some((cookie) => cookie.name === "lf_enquiry_draft")).toBe(false);
		await page.context().addCookies([replacement]);
		await page.reload();
		await expect(form.locator('[name="notes"]')).toHaveValue("");
	});

	test("the form posts its details normally without JSON enhancement", async ({ page }) => {
		await page.route(enquiryPost, (route) => route.fulfill({ status: 200, contentType: "text/plain", body: "Request captured" }));
		await page.goto("/consultation");
		const form = page.locator("[data-enquiry] form");
		// noValidate reflects this boolean attribute. Firefox cannot reliably
		// read a main-world JS property with page scripts disabled.
		await expect(form).not.toHaveAttribute("novalidate");
		await form.locator('button[type="submit"]').press("Enter");
		await expect(form.locator('[name="name"]')).toBeFocused();
		await fillConsultation(form);
		const [request] = await Promise.all([
			page.waitForRequest(enquiryPost),
			form.locator('button[type="submit"]').press("Enter"),
		]);
		expect(request.method()).toBe("POST");
		expect(request.headers().accept).not.toContain("application/json");
		const data = new URLSearchParams(request.postData() ?? "");
		expect(data.get("name")).toBe("Jordan Reyes");
		expect(data.get("email")).toBe("jordan@example.com");
		expect(data.get("phone")).toBe("(312) 555-0142");
		expect(data.get("notes")).toBe("Please help with an existing website.");
		expect(data.get("page")).toBe("/consultation");
		expect(data.get("anchor")).toBe("enquiry");
		expect(data.get(ENQUIRY_HONEYPOT)).toBe("");
		expect(data.get("enquiry_token")).toBe("");
	});

	test("a failed return page keeps a valid retry token and rejects malformed tokens", async ({ page }) => {
		const retryToken = "9d2c3b54-b94d-4fc8-b655-44df7aad5f9f";
		await page.goto(`/consultation?enquiry=failed&enquiry_token=${retryToken}#enquiry`);
		const token = page.locator('[data-enquiry] input[name="enquiry_token"]');
		await expect(token).toHaveValue(retryToken);
		await page.goto("/consultation?enquiry=failed&enquiry_token=invalid%22%3Etoken#enquiry");
		await expect(token).toHaveValue("");
		await page.goto(`/consultation?enquiry=invalid&enquiry_token=${retryToken}#enquiry`);
		await expect(token).toHaveValue("");
	});

	for (const status of ["invalid", "failed"] as const) {
		test(`the ${status} return page renders a readable alert`, async ({ page }) => {
			// Load the endpoint's return destination directly; no mail is sent.
			await page.goto(`/consultation?enquiry=${status}#enquiry`);
			const form = page.locator("[data-enquiry] form");
			await expect(form).not.toHaveAttribute("novalidate");
			await expectAlert(form, status === "failed"
				? "We couldn't send this. Enter your details and try again or email Henry."
				: "Enter your name and email address, then send the form again.");
			await expect(form).toBeVisible();
		});
	}
});

test("focus puts a solid 2px ring on ordinary and invalid fields", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/contact?service=wordpress#enquiry");
	const name = page.locator("[data-enquiry] input[name=name]");
	const ring = (color: string) => `${color} 0px 0px 0px 2px`;
	await name.focus();
	await expect(name).toHaveCSS("border-top-color", "rgb(39, 136, 145)");
	await expect(name).toHaveCSS("box-shadow", ring("rgb(39, 136, 145)"));

	// The border is already coral, so the ring is what shows the focus.
	await name.evaluate((field) => field.setAttribute("aria-invalid", "true"));
	await expect(name).toHaveCSS("border-top-color", "rgb(184, 57, 43)");
	await expect(name).toHaveCSS("box-shadow", ring("rgb(184, 57, 43)"));
	await name.blur();
	await expect(name).toHaveCSS("box-shadow", "none");
});
