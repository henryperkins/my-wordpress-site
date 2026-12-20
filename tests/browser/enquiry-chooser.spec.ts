import { expect, test } from "@playwright/test";
import { enquiryOrAlexPost } from "./fixtures/enquiry";

test.use({ reducedMotion: "reduce" });

test.beforeEach(async ({ page }) => {
	await page.route(enquiryOrAlexPost, route => route.abort());
	await page.route(/https:\/\/[^/]*elevenlabs\.io\//, route => route.abort());
});

test("the default message and the Alex alternative reach the same draft without submitting it", async ({ page, browserName }) => {
	const requests: string[] = [];
	page.on("request", request => {
		if (enquiryOrAlexPost.test(request.url()) || request.url().includes("elevenlabs.io/")) requests.push(request.url());
	});
	await page.goto("/contact");
	const choices = page.getByRole("radiogroup", { name: "How would you like to get in touch?" });
	const message = choices.getByRole("radio", { name: /Send a message/ });
	const alex = choices.getByRole("radio", { name: /Talk with Alex/ });
	await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
	await expect(message).toBeChecked();
	const form = page.locator("#enquiry form");
	await expect(form).toBeVisible();
	await expect(form.locator('[name="contact-method"]')).toHaveCount(0);
	await page.locator("#reply-message").getByRole("link", { name: "Send Henry a message" }).click();
	await expect(page).toHaveURL(/\/contact#enquiry$/);
	await expect(page.locator("#enquiry")).toBeInViewport();
	await form.locator("textarea").fill("Keep these project notes.");
	await message.focus();
	await page.keyboard.press("ArrowDown");
	await expect(page.locator("#reply-consultation")).toBeVisible();
	await page.keyboard.press("ArrowDown");
	await expect(alex).toBeFocused();
	await expect(alex).toBeChecked();
	await expect(page.locator("#reply-message")).toBeHidden();
	await expect(page.locator("#reply-alex")).toContainText("ElevenLabs records and transcribes this call.");
	const open = page.locator("#reply-alex [data-alex-trigger]");
	if (browserName === "webkit" && process.platform === "win32") {
		// Windows WebKit skips regular links with Tab. Match the header keyboard fixture.
		await expect(open).toHaveJSProperty("tabIndex", 0);
		await open.evaluate(link => link.setAttribute("tabindex", "0"));
	}
	await page.keyboard.press("Tab");
	await expect(open).toBeFocused();
	await page.getByRole("link", { name: "Write to Henry instead" }).click();
	await expect(page.locator("#enquiry")).toBeInViewport();
	await expect(form.locator("textarea")).toHaveValue("Keep these project notes.");
	expect(requests).toEqual([]);
});

test("choosing a consultation opens the separate email request only on activation", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/contact");
	await page.getByRole("radio", { name: /Request a consultation/ }).check();
	await expect(page).toHaveURL(/\/contact$/);
	await expect(page.locator("#reply-consultation")).toContainText("doesn’t reserve a slot");
	await page.locator("#reply-consultation a").click();
	await expect(page).toHaveURL(/\/consultation#enquiry$/);
	await expect(page.locator("#contact-options")).toHaveCount(0);
	await expect(page.locator("#enquiry")).toBeInViewport();
	await expect(page.locator('#enquiry form [name="page"]')).toHaveValue("/consultation");
	await expect(page.locator('#enquiry form [name="phone"]')).toBeVisible();
});

test("direct links, preselected services and form returns keep their destinations", async ({ page }) => {
	await page.goto("/contact#enquiry");
	await expect(page.locator("#enquiry")).toBeInViewport();
	await expect(page.locator('#enquiry form [name="page"]')).toHaveValue("/contact");
	for (const query of ["service=hosting&context=app", "service=wordpress", "enquiry=invalid", "enquiry=sent", "enquiry_token=" + crypto.randomUUID()]) {
		await page.goto("/contact?" + query + "#enquiry");
		await expect(page.locator("#contact-options")).toHaveCount(0);
		await expect(page.locator("#enquiry")).toBeInViewport();
		await expect(page.locator("h1")).toHaveCount(1);
		if (query.startsWith("service=")) await expect(page.locator("[data-enquiry-selection]")).toBeVisible();
		if (query === "enquiry=sent") await expect(page.locator("[data-enquiry-done]")).toBeVisible();
		if (query === "enquiry=invalid") await expect(page.locator("[data-enquiry-alert]")).toBeVisible();
	}
});

test.describe("without JavaScript", () => {
	test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 568 } });
	test("both written routes work and the voice controls are absent", async ({ page }) => {
		await page.goto("/contact");
		await expect(page.getByRole("radio")).toHaveCount(2);
		await expect(page.locator("#reply-alex")).toBeHidden();
		await expect(page.locator("#enquiry form")).toHaveAttribute("method", "post");
		await page.locator("#reply-message a").click();
		await expect(page.locator("#enquiry")).toBeInViewport();
		await page.getByRole("radio", { name: /Request a consultation/ }).check();
		await page.locator("#reply-consultation a").click();
		await expect(page).toHaveURL(/\/consultation#enquiry$/);
		await expect(page.locator("#enquiry form")).toHaveAttribute("method", "post");
	});
});
