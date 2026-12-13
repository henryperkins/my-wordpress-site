// Public checks only. Never submit the sign-in form, use saved credentials or follow a magic link.
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";

const url = "https://lakefront-review.lfd.workers.dev";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
	for (const width of [390, 1440]) {
		const page = await browser.newPage({ viewport: { width, height: 844 }, serviceWorkers: "block" });
		const origins = new Set([url, "https://hperkins.cloudflareaccess.com"]);
		await page.route("**/*", (route) => {
			const req = route.request();
			return req.method() === "GET" && origins.has(new URL(req.url()).origin) ? route.continue() : route.abort();
		});
		const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
		assert.equal(res.status(), 200);
		assert.equal(new URL(page.url()).origin, "https://hperkins.cloudflareaccess.com");
		await expect(page.getByRole("heading", {name: /Lakefront Digital.*Private review/})).toBeVisible();
		await expect(page.locator("input[type=email]")).toBeVisible();
		await expect(page.getByRole("button", {name: "Send login code"})).toBeVisible();
		assert.equal(await page.locator(".lfw-cover, [data-enquiry], .review-guide").count(), 0);
		console.log("Signed out at "+width+"px. Cloudflare Access shows the email prompt only.");
		await page.close();
	}
} finally {
	await browser.close();
}
