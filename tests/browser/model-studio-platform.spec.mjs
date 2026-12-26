import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fixture, fake, writing, admin } from "../../plugins/emdash-studio/tests/sdk-fixture.mjs";

import writingExample, { faq } from "../../plugins/emdash-studio/examples/writing-tools/studio.mjs";

// Mount the same native page and handlers in a network-isolated browser. The
// populated-site suite separately exercises EmDash's real login and routing.
const { build } = createRequire(import.meta.resolve("wrangler"))("esbuild");
const location = "http://127.0.0.1:4332/_emdash/admin/plugins/model-studio/studio";
const root = "/_emdash/api/plugins/model-studio/";
const faqURL = "http://127.0.0.1:4332/_emdash/admin/plugins/writing-faq/faq";
async function shell(entry, path, title) {
	const { outputFiles, metafile } = await build({
		stdin: {
			contents: `import * as React from "react";
			import {createRoot} from "react-dom/client";
			import {pages} from "${entry}";
			const Page = pages["${path}"];
			createRoot(document.getElementById("app")).render(<React.StrictMode><Page /></React.StrictMode>);`,
			resolveDir: process.cwd(),
			loader: "jsx",
		},
		bundle: true,
		metafile: true,
		platform: "browser",
		outdir: "out",
		write: false,
		define: { "process.env.NODE_ENV": '"development"' },
	});
	expect(Object.keys(metafile.inputs).join("\n")).not.toMatch(
		/(ai-catalog|cloudflare|settings|connections|sdk-runtime)\.mjs/,
	);
	const source = (ext) => outputFiles.find((f) => f.path.endsWith(ext)).text;
	return (
		`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
		<style>body{font-family:system-ui,sans-serif;margin:0;padding:20px;background:Canvas;color:CanvasText;color-scheme:light dark}` +
		source(".css") +
		`</style></head>
		<body><main id="app"></main><script>` +
		source(".js").replaceAll("</script", "<\\/script") +
		`</script></body></html>`
	);
}

async function mount(page, user = admin, start = location) {
	const consumer = start === faqURL;
	const title = consumer ? "FAQ drafts" : "Model Studio";
	const html = await shell(
		consumer ? "./plugins/emdash-studio/examples/faq-plugin/admin.tsx" : "emdash-studio/platform/admin",
		consumer ? "/faq" : "/studio",
		title,
	);
	const issues = [],
		paths = [],
		calls = [];
	page.on("pageerror", (err) => issues.push(err.message));
	page.on("console", (message) => {
		if (["error", "warning"].includes(message.type())) issues.push(message.text());
	});
	const provider = fake({
		async generateObject(request) {
			calls.push(request.ability);
			if (request.ability === faq.name) return { value: faq.playground.examples[0].output };
			return { value: request.ability === "studio/model-test" ? { ok: true } : { text: "Live proposal" } };
		},
	});
	const f = fixture({
		provider,
		inspectConnection: () => ({ transport: "fake", services: [{ id: provider.id, status: "detected" }] }),
		extensions: consumer
			? [writingExample]
			: [
					{
						...writing,
						abilities: [
							{
								...writing.abilities[1],
								label: "Echo text",
								description: "Check a local result without sending text to a provider.",
							},
							{
								...writing.abilities[0],
								label: "Draft an answer",
								description: "Create an answer from the supplied text.",
							},
						],
					},
				],
	});
	const site = { user };
	if (consumer) await f.activate();
	await page.route("**/*", async (route) => {
		const req = route.request();
		const url = new URL(req.url());
		if (req.isNavigationRequest() && url.origin + url.pathname === (consumer ? faqURL : location))
			return route.fulfill({ contentType: "text/html", body: html });
		if (url.origin !== new URL(location).origin || !url.pathname.startsWith(root)) {
			issues.push("Unexpected request " + req.url());
			return route.abort();
		}
		const path = url.pathname.slice(root.length);
		paths.push(path);
		expect(req.headers()["x-emdash-request"]).toBe("1");
		const request = new Request(url, { method: req.method(), headers: req.headers() });
		try {
			const data = await f.call(path, req.postDataJSON() ?? {}, site.user, request);
			return route.fulfill({ json: { success: true, data } });
		} catch (error) {
			issues.push(path + " " + error.message);
			return route.fulfill({
				status: error.status ?? 500,
				json: { success: false, error: { code: error.code, message: error.message, details: error.details } },
			});
		}
	});
	await page.goto(start);
	await expect(page).toHaveTitle(title);
	await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
	return { calls, paths, issues, site };
}
async function shot(page, name) {
	await expect
		.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
		.toBeLessThanOrEqual(1);
	await expect(page.locator("vite-error-overlay,astro-error-overlay")).toHaveCount(0);
	if (process.env.STUDIO_SHOTS && test.info().project.name === "chromium")
		await page.screenshot({ path: join(process.env.STUDIO_SHOTS, name + ".png"), fullPage: true });
}
const button = (page, name) => page.getByRole("button", { name, exact: true });

test("local setup, draft recovery, fixed mock and a separately approved live operation", async ({ page }) => {
	const { calls, paths, issues } = await mount(page);
	await shot(page, "setup");
	await button(page, "Continue locally").press("Enter");
	await button(page, "Load example").click();
	const text = page.getByRole("textbox", { name: "Text", exact: true });
	await expect(text).toHaveValue("Hello from Model Studio");
	await button(page, "Run locally").click();
	await expect(page.getByText("Hello from Model Studio", { exact: true }).first()).toBeVisible();
	await text.fill("Private draft");
	await expect(page.getByText(/Earlier result/)).toBeVisible();
	await button(page, "JSON").click();
	const json = page.getByLabel("Input JSON");
	await json.fill("{");
	await button(page, "Form").click();
	await expect(json).toHaveValue("{");
	await expect(page.getByRole("alert")).toContainText("JSON");
	await json.fill('{"text":"The library opens at noon."}');
	await button(page, "Validate input").click();
	await expect(page.getByRole("status").filter({ hasText: "Server checks" })).toBeVisible();
	await button(page, "Form").click();
	await expect(text).toHaveValue("The library opens at noon.");
	await button(page, "Run locally").click();
	await expect(page.getByText("The library opens at noon.", { exact: true }).first()).toBeVisible();
	await shot(page, "local");
	await button(page, "Draft an answer").click();
	await button(page, "Run mock").click();
	await expect(page.getByText("fixture", { exact: true })).toBeVisible();
	expect(calls).toEqual([]);
	expect(paths).not.toContain("connections/discover");
	await button(page, "Connections").click();
	await button(page, "Cloudflare").click();
	await button(page, "Connect and find models").click();
	await page.getByLabel("Choose model").selectOption("one");
	await button(page, "Select model").click();
	await button(page, "Review test").click();
	expect(calls).toEqual([]);
	await button(page, "Run test").click();
	await expect(button(page, "Activate model")).toBeVisible();
	expect(calls).toEqual(["studio/model-test"]);
	await shot(page, "test");
	await button(page, "Activate model").click();
	await button(page, "Try in Playground").click();
	await page.getByLabel("Run mode").selectOption("live");
	await text.fill("Document A");
	await button(page, "Review live run").click();
	await expect(button(page, "Run live")).toBeVisible();
	await text.fill("Document B");
	await expect(button(page, "Run live")).toHaveCount(0);
	await text.fill("Document A");
	await expect(button(page, "Run live")).toHaveCount(0);
	expect(calls).toEqual(["studio/model-test"]);
	await button(page, "Review live run").click();
	await shot(page, "review");
	await button(page, "Run live").click();
	await expect(page.getByText("Live proposal", { exact: true })).toBeVisible();
	expect(calls).toEqual(["studio/model-test", "writing/answer"]);
	await expect(button(page, "Run live")).toHaveCount(0);
	expect(page.url()).not.toMatch(/Document|Secret|Private|reviewKey/);
	await shot(page, "result");
	await button(page, "Connections").click();
	await button(page, "Advanced").click();
	await button(page, "Disable SDK services").click();
	await button(page, "Confirm disable").click();
	await expect(page.getByText("Disabled", { exact: true }).first()).toBeVisible();
	expect(issues).toEqual([]);
});

test("narrow dark layout and Editor access preserve the local path", async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 812 });
	await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
	const { calls, paths, issues } = await mount(page, { id: "editor", role: 40 });
	await expect(button(page, "Connections")).toHaveCount(0);
	await button(page, "Load example").click();
	await button(page, "Run locally").press("Enter");
	await expect(page.getByText("Hello from Model Studio", { exact: true }).first()).toBeVisible();
	await shot(page, "mobile");
	await button(page, "Draft an answer").click();
	await expect(page.getByText(/Ask an administrator/)).toBeVisible();
	await expect(button(page, "Run mock")).toHaveCount(0);
	expect(paths).not.toContain("connections");
	expect(paths).not.toContain("playground/writing/answer");
	expect(calls).toEqual([]);
	expect(issues).toEqual([]);
});

test("a registered deep link rechecks access and discards drafts on an account change", async ({ page }) => {
	const { paths, calls, site, issues } = await mount(
		page,
		admin,
		location + "?studioView=playground&ability=writing%2Fanswer",
	);
	await expect(button(page, "Run mock")).toBeVisible();
	await page.getByLabel("Run mode").selectOption("live");
	const field = page.getByRole("textbox", { name: "Text", exact: true });
	await field.fill("private unpublished text");
	await expect(button(page, "Review live run")).toBeDisabled();
	expect(paths.some((path) => path.endsWith("/run") || path.endsWith("/review"))).toBe(false);
	site.user = { id: "new-user", role: 40 };
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));
	await expect(page.getByText(/Ask an administrator/)).toBeVisible();
	await expect(button(page, "Connections")).toHaveCount(0);
	await expect(page.getByText(/private unpublished/)).toHaveCount(0);
	expect(page.url()).not.toContain("private");
	expect(calls).toEqual([]);
	expect(issues).toEqual([]);
});

test("the independent FAQ plugin invalidates a pending edit and confirms the current draft once", async ({
	page,
}) => {
	const { calls, paths, issues, site } = await mount(page, admin, faqURL);
	await button(page, "Load museum example").click();
	const field = page.getByLabel("Source text");
	const input = await field.inputValue();
	await button(page, "Review FAQ request").click();
	await expect(button(page, "Generate FAQs")).toBeVisible();
	await field.fill(input + " Edited.");
	await field.fill(input);
	await expect(button(page, "Generate FAQs")).toHaveCount(0);
	expect(calls).toEqual(["studio/model-test"]);
	await button(page, "Review FAQ request").click();
	await expect(button(page, "Generate FAQs")).toBeVisible();
	await button(page, "Cancel review").click();
	await button(page, "Review FAQ request").click();
	await button(page, "Generate FAQs").evaluate((button) => {
		button.click();
		button.click();
	});
	await expect(page.getByRole("heading", { name: "When does it open?" })).toBeVisible();
	await expect(page.getByText("Five dollars.")).toBeVisible();
	expect(calls).toEqual(["studio/model-test", faq.name]);
	expect(paths.every((path) => path.startsWith("playground"))).toBe(true);
	await shot(page, "faq");
	site.user = { id: "editor", role: 40 };
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));
	await expect(page.getByRole("alert")).toContainText("administrator");
	await expect(field).toHaveCount(0);
	expect(issues).toEqual([]);
});
