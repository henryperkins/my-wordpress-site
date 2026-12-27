import { test as base, expect } from "@playwright/test";
import { storedRuns } from "./studio-runs.mjs";

export { expect };
export const test = base.extend({
	runs: async ({}, use) => {
		const cleanup = [];
		await use((options) => storedRuns({ after: (fn) => cleanup.push(fn) }, options));
		for (const fn of cleanup.reverse()) await fn();
	},
	// Keep what a Copy button puts on the clipboard, in browsers that would otherwise ask first.
	copied: async ({ page }, use) => {
		await page.addInitScript(() => {
			window.copied = [];
			const read = async (item) =>
				Object.fromEntries(await Promise.all(item.types.map(async (type) => [type, await (await item.getType(type)).text()])));
			Object.defineProperty(navigator, "clipboard", {
				value: {
					write: async (items) => void window.copied.push(await read(items[0])),
					writeText: async (text) => void window.copied.push({ "text/plain": text }),
				},
			});
		});
		// Copying finishes a moment after the click, so wait for it. Each copy is read once.
		await use(async () => {
			await page.waitForFunction(() => window.copied.length);
			return page.evaluate(() => window.copied.splice(0).at(-1));
		});
	},
});

export const own = "Our library opens at nine every morning, and anyone can join for free.";
export const brief = "?studioView=workflows&workflow=briefs/faq-brief";
export const words = "?studioView=tools&ability=writing/count-words";
export const draft = "?studioView=tools&ability=writing/generate-faq";
export const steps = (page) => page.getByRole("region", { name: "What happened" }).getByRole("listitem");
export const choice = (page, name) => page.getByRole("radio", { name, exact: true });
export const focus = (page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));
export const kept = (page) =>
	page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state, location.href, document.cookie]));
