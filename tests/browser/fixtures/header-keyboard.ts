import type { Page } from "@playwright/test";

export async function enableHeaderLinkTabbing(page: Page, browserName: string) {
	if (browserName !== "webkit" || process.platform !== "win32") return;

	// Windows WebKit skips ordinary links under Tab. Opt the native header
	// links into tabbing at index zero so the tests still exercise browser focus order.
	await page.locator("[data-header] a[href]:not([tabindex])").evaluateAll((links) => {
		for (const link of links) link.setAttribute("tabindex", "0");
	});
}
