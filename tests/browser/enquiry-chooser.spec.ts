import { expect, test } from "@playwright/test";
import { enquiryOrAlexPost } from "./fixtures/enquiry";

test.use({ reducedMotion: "reduce" });

test.beforeEach(async ({ page }) => {
	await page.route(enquiryOrAlexPost, route => route.abort());
	await page.route(/https:\/\/[^/]*elevenlabs\.io\//, route => route.abort());
});

test("all three routes are direct links and the written option keeps the draft", async ({ page, browserName }) => {
	const requests: string[] = [];
	page.on("request", request => {
		if (enquiryOrAlexPost.test(request.url()) || request.url().includes("elevenlabs.io/")) requests.push(request.url());
	});
	await page.goto("/contact");
	const choices = page.getByRole("region", { name: "Get in touch" });
	const links = choices.getByRole("link");
	const message = choices.getByRole("link", { name: "Send Henry a message" });
	const consultation = choices.getByRole("link", { name: "Request a consultation" });
	const alex = choices.getByRole("link", { name: "Talk with Alex" });
	await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
	await expect(links).toHaveCount(3);
	await expect(choices.getByRole("radio")).toHaveCount(0);
	await expect(message).toHaveAccessibleDescription("Ask a question or describe your project.");
	await expect(page.locator("#enquiry .lfw-aside__img")).toHaveCount(0);
	await expect(choices.locator("#reply-alex")).toContainText("ElevenLabs records and transcribes calls.");
	await expect(alex).toHaveAttribute("href", "#talk-with-alex");
	const form = page.locator("#enquiry form");
	await expect(form).toBeVisible();
	await message.click();
	await expect(page).toHaveURL(/\/contact#enquiry$/);
	await expect(page.locator("#enquiry")).toBeInViewport();
	await form.locator("textarea").fill("Keep these project notes.");
	if (browserName === "webkit" && process.platform === "win32") {
		// Windows WebKit skips regular links with Tab. Match the header keyboard fixture.
		for (const link of [consultation, alex]) {
			await expect(link).toHaveJSProperty("tabIndex", 0);
			await link.evaluate(el => el.setAttribute("tabindex", "0"));
		}
	}
	await message.focus();
	await page.keyboard.press("Tab");
	await expect(consultation).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(alex).toBeFocused();
	await expect(message).toBeVisible();
	await message.press("Enter");
	await expect(page.locator("#enquiry")).toBeInViewport();
	await expect(form.locator("textarea")).toHaveValue("Keep these project notes.");
	expect(requests).toEqual([]);
});

test("mobile visitors can request a consultation in one tap", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/contact");
	const choices = page.locator("#contact-options");
	for (const link of await choices.getByRole("link").all()) {
		await expect(link).toBeInViewport({ ratio: 1 });
		expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
	}
	await expect(page.locator("#reply-consultation")).toContainText("Henry will email you to arrange");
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
		await expect(page.locator("#contact-options").getByRole("link")).toHaveCount(2);
		await expect(page.locator("#reply-alex")).toBeHidden();
		await expect(page.locator("#enquiry form")).toHaveAttribute("method", "post");
		await page.locator("#reply-message a").click();
		await expect(page.locator("#enquiry")).toBeInViewport();
		await page.locator("#reply-consultation a").click();
		await expect(page).toHaveURL(/\/consultation#enquiry$/);
		await expect(page.locator("#enquiry form")).toHaveAttribute("method", "post");
	});
});
