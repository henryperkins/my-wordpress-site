import { expect, test } from "@playwright/test";

for (const path of ["/blog", "/blog/category/seo"]) {
	test(`${path} keeps a clean canonical and recovers from invalid pagination`, async ({ page, baseURL }) => {
		const url = new URL(path, baseURL);
		await page.goto(url.href + "?utm_source=archive");
		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", url.href);
		await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /\S/);
		const response = await page.goto(url.href + "?cursor=invalid");
		expect(response?.status()).toBe(400);
		expect(response?.headers()["cache-control"]).toContain("no-store");
		await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
		await expect(page.getByText(/link to older posts is invalid/)).toBeVisible();
		await page.getByRole("link", { name: "Newest posts" }).click();
		await expect(page).toHaveURL(url.href);
	});
}

test("RSS includes published sample guides and omits draft outlines", async ({ request }) => {
	const response = await request.get("/rss.xml");
	expect(response.ok()).toBeTruthy();
	expect(response.headers()["content-type"]).toContain("application/rss+xml");
	const feed = await response.text();
	expect(feed).toContain("/blog/on-page-optimization</link>");
	expect(feed).not.toContain("/blog/keyword-research</link>");
});
