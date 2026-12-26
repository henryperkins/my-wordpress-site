import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chromium, webkit, expect } from "@playwright/test";
import { createStudio } from "emdash-studio/platform";
import { studio, admin, museum } from "../../../plugins/emdash-studio/tests/workflow-fixture.mjs";
import { recordingHost, sample } from "../../../plugins/emdash-studio/tests/workflow-host.mjs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const { build } = createRequire(import.meta.resolve("wrangler"))("esbuild");
const assets = await build({
	stdin: {
		contents: `import * as React from "react";import {createRoot} from "react-dom/client";import {pages} from "emdash-studio/platform/admin";const Page=pages["/studio"];createRoot(document.querySelector("main")).render(<React.StrictMode><Page/></React.StrictMode>)`,
		loader: "jsx",
		resolveDir: process.cwd(),
	},
	bundle: true,
	write: false,
	outdir: "out",
	platform: "browser",
	define: { "process.env.NODE_ENV": '"development"' },
});
const origin = "https://site.invalid",
	prefix = "/_emdash/api/plugins/model-studio/";
const url = origin + "/_emdash/admin/plugins/model-studio/studio?studioView=workflows";
const doc =
	'<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Model Studio</title><link rel="stylesheet" href="/style.css"><style>body{color-scheme:light dark;background:Canvas;color:CanvasText;font-family:system-ui;margin:auto;max-width:1290px;padding:clamp(12px,3vw,40px)}</style></head><body><main><noscript>Enable JavaScript to run workflows.</noscript></main><script src="/app.js"></script></body></html>';
const button = (page, name) => page.getByRole("button", { name, exact: true });
const output = process.env.STUDIO_QA_OUTPUT;

async function open(t, { mobile = false, live = false, js = true, missing = false, engine = chromium } = {}) {
	const h = await recordingHost(t);
	const { services } = h;
	const actions = [];
	const client = live
		? {
				...services,
				workflows: {
					...services.workflows,
					durable: () => ({
						async handle(action, ctx, body) {
							if (action === "connection")
								return {
									status: "detected",
									ready: true,
									enabled: true,
									revision: 2,
									storageNotice: h.env.storageNotice,
									unattended: true,
									policy: { ...h.policy, eligible: true, active: true },
									target: { model: h.policy.grants[0].modelId, transport: "binding" },
									maintenanceHealthy: true,
								};
							const result = await h.engine.handle(action, ctx, body);
							if (["start", "confirm"].includes(action)) {
								for (let i = 0; i < 4; i++) {
									const row = await h.progress(result.runId);
									if (row.state !== "ready_to_send") break;
									await h.engine.dispatch(row.runId, row.cursor);
								}
							}
							return result;
						},
					}),
				},
			}
		: missing
			? {}
			: studio;
	const plugin = createStudio({}, client);
	const browser = await engine.launch();
	t.after(() => browser.close());
	const page = await browser.newPage({
		javaScriptEnabled: js,
		viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1060 },
		colorScheme: mobile ? "dark" : "light",
		reducedMotion: "reduce",
	});
	page.setDefaultTimeout(5500);
	if (live) await page.clock.install({ time: new Date(h.now()) });
	const errors = [];
	t.after(() => {
		if (!t.passed) console.log(errors, actions.slice(-6));
	});
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (m) => {
		if (["warning", "error"].includes(m.type())) errors.push(m.text());
	});
	await page.route("**/*", async (route) => {
		const req = route.request(),
			u = new URL(req.url());
		assert.equal(u.origin, origin);
		if (req.isNavigationRequest()) return route.fulfill({ contentType: "text/html", body: doc });
		if (u.pathname === "/style.css" || u.pathname === "/app.js")
			return route.fulfill({
				contentType: u.pathname.endsWith("css") ? "text/css" : "text/javascript",
				body: assets.outputFiles.find((f) => f.path.endsWith(u.pathname.slice(-3))).text,
			});
		if (!u.pathname.startsWith(prefix)) return route.abort();
		const action = u.pathname.slice(prefix.length);
		actions.push(action);
		const path = plugin.routes[action];
		if (!path) return route.fulfill({ status: 404, json: { success: false } });
		try {
			const body = req.postData();
			const input = body ? (path.request?.body === "text" ? body : JSON.parse(body)) : undefined;
			const data = await path.handler({
				user: live ? h.owner : admin,
				settings: h.site.settings,
				request: new Request(req.url()),
				input,
			});
			if (action === "workflows/review-start" && h.gate.pause) await h.gate.pause;
			return route.fulfill({ json: { success: true, data } }).catch(() => {});
		} catch (error) {
			return route
				.fulfill({
					status: error.status || 500,
					json: { success: false, error: { code: error.code, message: error.message } },
				})
				.catch(() => {});
		}
	});
	await page.goto(url);
	assert.equal(page.url(), url);
	assert.equal(await page.title(), "Model Studio");
	async function verify(tag) {
		await expect(page.locator("vite-error-overlay")).toHaveCount(0);
		assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
		assert.deepEqual(errors, []);
		if (output) {
			await mkdir(output, { recursive: true });
			await page.screenshot({ path: join(output, tag + ".png"), fullPage: true });
		}
	}
	return { page, h, actions, verify };
}

for (const mobile of [false, true])
	test(
		"FAQ form, skip, validation, inert inspector and keyboard navigation " +
			(mobile ? "narrow dark" : "desktop light"),
		async (t) => {
			const { page, verify, actions } = await open(t, { mobile, engine: mobile ? webkit : chromium });
			await expect(page.getByRole("heading", { name: "FAQ brief", exact: true })).toBeVisible();
			const example = button(page, "Museum hours");
			await example.focus();
			await expect(example).toBeFocused();
			await page.keyboard.press("Enter");
			await expect(page.getByLabel("Text", { exact: true })).toHaveValue(museum.text);
			assert.ok(!actions.includes("workflows/preview"));
			await button(page, "Run mock").click();
			await expect(page.getByText("9 source words · 2 FAQs · 4 answer words")).toBeVisible();
			await verify(mobile ? "mobile" : "desktop");
			await page.getByText("Generate FAQs", { exact: true }).first().click();
			await expect(page.locator("details[open]").getByText("Mapped input", { exact: true })).toBeVisible();
			await button(page, "Short passage").click();
			await button(page, "Run mock").click();
			await expect(page.getByText("4 source words · 0 FAQs · 0 answer words")).toBeVisible();
			await expect(page.getByText("Skipped", { exact: true }).first()).toBeVisible();
			await button(page, "JSON").click();
			await page.getByLabel("Workflow JSON").fill('{"text":"a"}');
			await button(page, "Run mock").click();
			await expect(page.getByRole("alert")).toContainText("20");
			assert.ok(!actions.includes("workflows/connection"));
			await button(page, "Cloudflare Workflows").click();
			await expect(button(page, "Open Connections")).toBeVisible();
			assert.equal(
				await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]).includes("museum")),
				false,
			);
			await verify(mobile ? "mobile-missing" : "missing");
			await button(page, "In this request").click();
			const canary = "<img src=x onerror=alert(1)> Unknown content, safe to show in JSON.";
			await page.getByLabel("Workflow JSON").fill(JSON.stringify({ text: canary }));
			await button(page, "Run mock").click();
			await expect(page.getByText("Validated JSON", { exact: true })).toBeVisible();
			await expect(page.locator("img[src=x]")).toHaveCount(0);
			assert.ok(!actions.some((a) => a.startsWith("connections/")));
		},
	);

test("reviewed approvals invalidate on edit, resume through My runs and stop polling after cancellation", async (t) => {
	const { page, h, verify, actions } = await open(t, { live: true });
	await button(page, "Cloudflare Workflows").click();
	const field = page.getByLabel("Text", { exact: true });
	await field.fill(sample.text);
	await page.getByLabel("Execution mode").selectOption("reviewed");
	let release;
	h.gate.pause = new Promise((resolve) => {
		release = resolve;
	});
	await button(page, "Review run").click();
	await expect.poll(() => actions.includes("workflows/review-start")).toBe(true);
	await field.fill("new text");
	await field.fill(sample.text);
	release();
	await expect(button(page, "Authorize and run")).toHaveCount(0);
	await button(page, "Review run").click();
	await button(page, "Authorize and run").click();
	await expect(button(page, "Review request")).toBeVisible();
	await button(page, "My runs").click();
	await button(page, "Open run").first().click();
	await button(page, "Review request").click();
	await expect(button(page, "Confirm request")).toBeVisible();
	assert.equal(h.calls.length, 0);
	await verify("review");
	h.tick(300000);
	await page.clock.fastForward(300000);
	await expect(button(page, "Confirm request")).toHaveCount(0);
	await button(page, "Review request").click();
	assert.equal(h.calls.length, 0);
	await button(page, "Confirm request").click();
	await expect(page.getByRole("status").filter({ hasText: "Awaiting review · rewrite" })).toBeVisible();
	await expect(button(page, "Review request")).toBeVisible();
	assert.equal(h.calls.length, 1);
	await button(page, "Cancel run").click();
	await expect(page.getByRole("status").filter({ hasText: "Canceled" }).first()).toBeVisible();
	const count = actions.filter((a) => a === "workflows/status").length;
	await page.waitForTimeout(1600);
	assert.equal(actions.filter((a) => a === "workflows/status").length, count);
	assert.equal(h.calls.length, 1);
});

test("unattended preflight, uncertainty, privacy and recovery actions", async (t) => {
	const { page, h, verify } = await open(t, { live: true });
	h.gate.response = () => {
		throw Error("network loss");
	};
	await button(page, "Cloudflare Workflows").click();
	await page.getByLabel("Execution mode").selectOption("unattended");
	await page.getByLabel("Text", { exact: true }).fill(sample.text);
	await button(page, "Review run").click();
	await expect(page.getByText("Maximum requested output tokens", { exact: true })).toBeVisible();
	await verify("budget");
	await button(page, "Authorize and run").click();
	await expect(page.getByText(/Usage may have been billed/).first()).toBeVisible();
	assert.equal(h.calls.length, 1);
	await expect(page.getByText("Retry", { exact: true })).toHaveCount(0);
	await verify("uncertain");
	await page.evaluate(() => window.dispatchEvent(new Event("model-studio:access-lost")));
	await expect(page.getByText("Access changed.", { exact: false })).toBeVisible();
	assert.ok(!(await page.locator("body").innerText()).includes(sample.text));
});

test("blank installation and disabled JavaScript provide guidance", async (t) => {
	const { page } = await open(t, { missing: true });
	await expect(page.getByRole("heading", { name: "Register a workflow" })).toBeVisible();
	const nojs = await open(t, { js: false });
	assert.match(await nojs.page.locator("body").innerText(), /Enable JavaScript to run workflows\./);
	await expect(nojs.page.getByRole("button")).toHaveCount(0);
});
