import { defineConfig } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4372";
if (!["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname)) throw Error("Use the isolated build");

export default defineConfig({
	testDir: ".",
	workers: 1,
	timeout: 90_000,
	expect: { timeout: 10_000 },
	outputDir: "../../test-results/motion",
	use: { baseURL, serviceWorkers: "block" },
	projects: (["chromium", "webkit", "firefox"] as const).map(browserName => ({
		name: browserName, use: { browserName },
	})),
});
