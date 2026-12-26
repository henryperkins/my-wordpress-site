import { test, expect } from "@playwright/test";
import { z } from "zod";
import { createRequire } from "node:module";
import { join } from "node:path";
import { mock } from "node:test";
import { fixture, fake, writing, admin, model } from "../../plugins/emdash-studio/tests/sdk-fixture.mjs";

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

async function mount(page, user = admin, start = location, extra = [], settings) {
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
	const f = fixture(
		{
			provider,
			inspectConnection: () => ({ transport: "fake", services: [{ id: provider.id, status: "detected" }] }),
			extensions: consumer
				? [writingExample]
				: [
						{
							...writing,
							abilities: [
								...extra,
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
		},
		settings,
	);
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

test("the FAQ API example uses a valid synthetic body and never copies a private draft", async ({ page }) => {
	const { calls, issues } = await mount(
		page,
		admin,
		location + "?studioView=playground&ability=writing%2Fgenerate-faq",
		[faq],
	);
	await page.getByText("API example", { exact: true }).click();
	const pre = page.locator("details").filter({ hasText: "Copy API example" }).locator("pre");
	const payload = await pre.textContent();
	expect(payload).toContain("POST /_emdash/api/plugins/model-studio/abilities/writing/generate-faq/run");
	expect(payload).not.toMatch(/museum|noon/);
	expect(faq.input.safeParse(JSON.parse(payload.split("\n\n")[1])).success).toBe(true);
	await page.getByLabel("Run mode").selectOption("live");
	await page
		.getByRole("textbox", { name: "Content", exact: true })
		.fill("Private content for a reviewed example.");
	await expect(pre).toHaveText(payload, { useInnerText: false });
	expect(calls).toEqual([]);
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

test("cancel, run an example and exit without retaining a late result or a private draft", async ({ page }) => {
	const { calls, paths, issues } = await mount(
		page,
		admin,
		location + "?studioView=playground&ability=writing%2Flocal",
	);
	const field = page.getByRole("textbox", { name: "Text", exact: true });
	await field.fill("Draft before cancellation");
	await button(page, "JSON").press("Enter");
	const raw = page.getByLabel("Input JSON");
	await raw.fill("{");
	await button(page, "Form").press("Enter");
	await expect(raw).toBeFocused();
	const before = paths.length;
	await raw.fill('{"text":"Draft before cancellation"}');
	await button(page, "Validate input").press("Enter");
	await expect(page.getByRole("status").filter({ hasText: "Server checks" })).toBeVisible();
	expect(paths.length).toBe(before);
	// Simulate a completed transport whose response arrives after the user
	// canceled. The browser may no longer be able to abort at this point.
	await page.evaluate(() => {
		const original = window.fetch;
		window.fetch = async (...args) => {
			const response = await original(...args);
			if (String(args[0]).endsWith("/playground/writing/local/run")) {
				window.fetch = original;
				const data = await response.json();
				await new Promise((resolve) => {
					window.releasePending = resolve;
				});
				return Response.json(data);
			}
			return response;
		};
	});
	await button(page, "Run locally").press("Enter");
	await page.waitForFunction(() => !!window.releasePending);
	await button(page, "Cancel").press("Enter");
	await expect(page.getByText("Canceled.", { exact: true })).toBeVisible();
	await page.getByLabel("Run mode").selectOption("example");
	await button(page, "Show example").press("Enter");
	const result = page.getByRole("region", { name: "Result" });
	await expect(result).toContainText("Example · Validated");
	await page.evaluate(() => window.releasePending());
	await expect(result).toContainText("fixture");
	await expect(result).not.toContainText("Draft before cancellation");
	await button(page, "Abilities").press("Enter");
	await button(page, "Playground").press("Enter");
	await expect(field).toHaveValue("");
	await expect(result).toContainText("No run yet");
	expect(page.url()).not.toContain("Draft");
	expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain("Draft before");
	expect(calls).toEqual([]);
	expect(issues).toEqual([]);
});

test("a deep-linked nested JSON ability validates offline and keeps server failures authoritative", async ({
	page,
}) => {
	const ability = {
		...writing.abilities[1],
		name: "writing/inspect",
		label: "Inspect",
		input: z.strictObject({
			html: z.string().regex(/^<article>/),
			items: z.array(
				z.strictObject({
					rank: z.number().int().default(0),
					active: z.boolean().default(false),
					flag: z.boolean().nullable().optional(),
				}),
			),
		}),
		output: z.strictObject({ checked: z.boolean() }),
		playground: { enabled: true },
		execute: ({ input }) => {
			if (input.html.includes("fail")) throw new Error("hidden debug text");
			return {
				checked: input.html.includes("bad output")
					? 42
					: input.items[0]?.rank === 0 && input.items[0]?.active === false,
			};
		},
	};
	const { paths, calls } = await mount(
		page,
		admin,
		location + "?studioView=playground&ability=writing%2Finspect",
		[ability],
	);
	const field = page.getByLabel("Input JSON");
	await expect(field).toBeVisible();
	const before = paths.length;
	const validate = () => button(page, "Validate input").press("Enter");
	const run = () => button(page, "Run locally").press("Enter");
	const write = (html, items = [{}]) => field.fill(JSON.stringify({ html, items }));
	await write("<article>Noon", [{}, { rank: "no" }]);
	await validate();
	await expect(page.getByRole("alert")).toContainText("items[1].rank");
	await expect(field).toBeFocused();
	await write("<article>Noon", [{ flag: null }, { flag: "yes" }]);
	await validate();
	await expect(page.getByRole("alert")).toContainText("items[1].flag");
	await write("Plain text", [{ flag: null }, { flag: false }]);
	await validate();
	await expect(page.getByText(/Local checks passed/)).toBeVisible();
	expect(paths.length).toBe(before);
	await run();
	const trace = page.locator(".sp-trace");
	await expect(trace).toContainText("Inputfailed");
	await expect(trace).toContainText("Executionskipped");
	await expect(trace).toContainText("Outputskipped");
	await write("<article>fail");
	await run();
	await expect(trace).toContainText("Executionfailed");
	await expect(page.getByText("hidden debug text")).toHaveCount(0);
	await write("<article>bad output");
	await run();
	await expect(trace).toContainText("Outputfailed");
	await write("<article>Noon");
	await run();
	await expect(page.getByRole("region", { name: "Result" })).toContainText("true");
	expect(calls).toEqual([]);
});

test("reopen setup and activate a tested replacement after retirement without any new provider work", async ({
	page,
}) => {
	// Prepare a serialized installation from two minutes ago. Restore the
	// clock before any browser, navigation or activation work starts.
	const cutoff = Date.now() - 60_000;
	const clock = mock.method(Date, "now", () => cutoff - 60_000);
	const original = fixture({
		provider: fake({
			async listModels() {
				return { completeness: "complete", models: [model("one", { retiresAt: cutoff }), model("two")] };
			},
		}),
	});
	try {
		await original.activate("one");
		await original.check("two");
		expect((await original.status()).activeModel).toBe("one");
	} finally {
		clock.mock.restore();
	}
	const { calls, paths, issues } = await mount(page, admin, location, [], original.settings);
	await button(page, "Continue locally").click();
	await expect(button(page, "Run locally")).toBeVisible();
	await page.goto(location);
	await expect(button(page, "Run locally")).toBeVisible();
	await button(page, "Setup guide").click();
	await button(page, "Cloudflare").click();
	await expect(button(page, "Activate model")).toBeVisible();
	await button(page, "Advanced").click();
	await button(page, "Recheck").click();
	await expect(button(page, "Recheck")).toBeEnabled();
	await expect(page.locator("dt").filter({ hasText: "Active model" }).locator("+ dd")).toHaveText("None");
	await expect(page.locator("dt").filter({ hasText: "Candidate" }).locator("+ dd")).toHaveText("two");
	await button(page, "Activate model").click();
	await expect(page.locator("dt").filter({ hasText: "Active model" }).locator("+ dd")).toHaveText("two");
	await expect(button(page, "Try in Playground")).toBeVisible();
	expect(paths.filter((path) => path.startsWith("connections/"))).toEqual(["connections/activate"]);
	expect(calls).toEqual([]);
	expect(issues).toEqual([]);
});
