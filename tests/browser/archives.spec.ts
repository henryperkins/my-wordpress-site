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
		await expect(page.getByText("This link to older posts no longer works.")).toBeVisible();
		await page.getByRole("link", { name: "Newest posts" }).click();
		await expect(page).toHaveURL(url.href);
	});
}

test("the guide list, filters and next article work without JavaScript", async ({ browser, baseURL }) => {
	const page = await browser.newPage({ baseURL, javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
	try {
		await page.goto("/blog");
		await expect(page.locator("h1")).toHaveText("Blog");
		await expect(page.locator(".lfw-intro .lf-eyebrow")).toHaveCount(0);
		const guides = page.locator(".lfw-postgrid h2");
		await expect(guides).toHaveCount(2);
		await expect(guides.first()).toContainText("SEO and content strategy");
		await expect(guides.last()).toBeInViewport();
		const filters = page.getByRole("navigation", { name: "Blog categories" });
		await expect(filters.getByRole("link", { name: "RSS" })).toHaveAttribute("href", "/rss.xml");
		await filters.getByRole("link", { name: "SEO", exact: true }).click();
		await expect(filters.getByRole("link", { name: "SEO" })).toHaveAttribute("aria-current", "page");
		await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Plain-English guides to SEO for small businesses.");
		await filters.getByRole("link", { name: "Content strategy", exact: true }).click();
		await expect(page.locator(".lfw-bloglist h2")).toHaveCount(1);
		await page.getByRole("link", { name: /SEO and content strategy/ }).click();
		await expect(page.locator(".lfw-help")).not.toContainText("Chicago");
		await page.getByRole("region", { name: "Read next" }).getByRole("link", { name: "On-page optimization" }).click();
		await expect(page.locator("h1")).toHaveText("On-page optimization");
	} finally {
		await page.close();
	}
});

test("RSS includes published sample guides and omits draft outlines", async ({ request }) => {
	const response = await request.get("/rss.xml");
	expect(response.ok()).toBeTruthy();
	expect(response.headers()["content-type"]).toContain("application/rss+xml");
	const feed = await response.text();
	expect(feed).toContain("/blog/on-page-optimization</link>");
	expect(feed).not.toContain("/blog/keyword-research</link>");
});
