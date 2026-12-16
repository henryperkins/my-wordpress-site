import { enquiryPost } from "./fixtures/enquiry";
import { expect, test } from "@playwright/test";
import { ENQUIRY_HONEYPOT } from "../../src/lib/enquiry-data";

// Address autofill is implemented in full Chromium, outside the headless shell.
test.use({ channel: "chromium" });
test.skip(({ browserName }) => browserName !== "chromium");

for (const path of ["/contact", "/consultation"]) {
	test(`${path} fills the reply fields and leaves the spam check empty`, async ({ page, context }) => {
		await page.route(enquiryPost, (route) => route.abort());
		await page.goto(path);
		const form = page.locator("[data-enquiry] form");
		await form.locator('[name="name"]').focus();
		const cdp = await context.newCDPSession(page);
		const { root } = await cdp.send("DOM.getDocument");
		const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: '[data-enquiry] input[name="name"]' });
		const { node } = await cdp.send("DOM.describeNode", { nodeId });
		const { frameTree } = await cdp.send("Page.getFrameTree");
		await cdp.send("Autofill.trigger", {
			fieldId: node.backendNodeId, frameId: frameTree.frame.id,
			address: { fields: [
				{ name: "NAME_FULL", value: "Jordan Reyes" }, { name: "EMAIL_ADDRESS", value: "jordan@example.com" },
				{ name: "COMPANY_NAME", value: "Example Company" }, { name: "PHONE_HOME_WHOLE_NUMBER", value: "+13125550142" },
			] },
		});
		await expect(form.locator('[name="name"]')).toHaveValue("Jordan Reyes");
		await expect(form.locator('[name="email"]')).toHaveValue("jordan@example.com");
		await expect(form.locator(`[name="${ENQUIRY_HONEYPOT}"]`)).toHaveValue("");
	});
}
