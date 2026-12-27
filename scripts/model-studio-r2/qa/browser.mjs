import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chromium, webkit, expect } from "@playwright/test";
import { z } from "zod";
import { defineAbility, defineExtension } from "emdash-studio/sdk";
import { defineWorkflow, compileWorkflows } from "emdash-studio/workflows";
import { createPlugin } from "emdash-studio";
import { createStudio } from "emdash-studio/platform";
import { studio, admin, museum } from "../../../plugins/emdash-studio/tests/workflow-fixture.mjs";
import { name as twoCalls, recordingHost, sample } from "../../../plugins/emdash-studio/tests/workflow-host.mjs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

// Both installs share these screens. STUDIO_QA_KIND=full runs the same checks in the full one.
const full = process.env.STUDIO_QA_KIND === "full";
const { build } = createRequire(import.meta.resolve("wrangler"))("esbuild");
const assets = await build({
	stdin: {
		contents: `import * as React from "react";import {createRoot} from "react-dom/client";import {pages} from "emdash-studio/${full ? "admin" : "platform/admin"}";const Page=pages["/studio"];createRoot(document.querySelector("main")).render(<React.StrictMode><Page/></React.StrictMode>)`,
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
const studioURL = origin + "/_emdash/admin/plugins/model-studio/studio";
// The Playground has every execution control. The Workflows tab is the everyday version of the same run.
const bench = (name = "briefs/faq-brief") => studioURL + "?studioView=playground&workflow=" + name;
const doc =
	'<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Model Studio</title><link rel="stylesheet" href="/style.css"><style>body{color-scheme:light dark;background:Canvas;color:CanvasText;font-family:system-ui;margin:auto;max-width:1290px;padding:clamp(12px,3vw,40px)}</style></head><body><main><noscript>Enable JavaScript to run workflows.</noscript></main><script src="/app.js"></script></body></html>';
const button = (page, name) => page.getByRole("button", { name, exact: true });
const tab = (page, name) =>
	page.getByRole("navigation", { name: "Model Studio" }).getByRole("link", { name, exact: true });
const output = process.env.STUDIO_QA_OUTPUT;

async function open(
	t,
	{ mobile = false, live = false, js = true, missing = false, engine = chromium, extra, url } = {},
) {
	url ??= bench(live && !extra ? twoCalls : undefined);
	const h = await recordingHost(t);
	const services = extra ?? h.services;
	if (extra) for (const [name, plan] of compileWorkflows(extra)) h.plans.set(name, plan);
	const actions = [];
	const client = live
		? {
				...services,
				workflows: {
					...services.workflows,
					durable: () => ({
						async handle(action, ctx, body) {
							if (h.gate.degraded && ["connection", "disable", "disconnect"].includes(action))
								return h.gate.degraded(action, body);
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
	const plugin = full ? createPlugin({}, { sdk: client }) : createStudio({}, client);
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
			await page
				.getByRole("region", { name: "Timeline" })
				.getByText("Generate FAQs", { exact: true })
				.click();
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
			await expect(page.getByRole("link", { name: "Open background runs" })).toBeVisible();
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
	await expect(button(page, "Start run")).toHaveCount(0);
	await button(page, "Review run").click();
	await button(page, "Start run").click();
	await expect(button(page, "Review and send")).toBeVisible();
	await tab(page, "Runs").click();
	await button(page, "Two calls").first().click();
	await button(page, "Review and send").click();
	await expect(button(page, "Send")).toBeVisible();
	assert.equal(h.calls.length, 0);
	await verify("review");
	h.tick(300000);
	await page.clock.fastForward(300000);
	await expect(button(page, "Send")).toHaveCount(0);
	await expect(page.getByRole("alert")).toContainText("Five minutes passed, so nothing was sent.");
	await button(page, "Review and send").click();
	assert.equal(h.calls.length, 0);
	await button(page, "Send").click();
	await expect(page.getByRole("status").filter({ hasText: "Step 2 of 2 is ready to send" })).toBeVisible();
	await expect(button(page, "Review and send")).toBeVisible();
	assert.equal(h.calls.length, 1);
	await button(page, "Stop").click();
	await expect(page.getByRole("status").filter({ hasText: "Stopped by you" }).first()).toBeVisible();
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
	await button(page, "Approve and start").click();
	await expect(page.getByRole("alert")).toContainText("no answer came back. It may have been billed.");
	await expect(page.getByRole("alert")).toContainText("It’s never retried for you.");
	assert.equal(h.calls.length, 1);
	await expect(page.getByRole("button", { name: /retry/i })).toHaveCount(0);
	await verify("uncertain");
	await page.evaluate(() => window.dispatchEvent(new Event("model-studio:access-lost")));
	await expect(page.getByText("Access changed.", { exact: false })).toBeVisible();
	assert.ok(!(await page.locator("body").innerText()).includes(sample.text));
});

test("blank installation and disabled JavaScript provide guidance", async (t) => {
	const { page } = await open(t, { missing: true, url: studioURL + "?studioView=workflows" });
	await expect(page.getByText("Workflows appear here once a developer registers them.")).toBeVisible();
	await page.getByRole("link", { name: "How to build one" }).click();
	await expect(page.getByRole("heading", { name: "Build your own" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Run them in order as a workflow" })).toBeVisible();
	const nojs = await open(t, { js: false });
	assert.match(await nojs.page.locator("body").innerText(), /Enable JavaScript to run workflows\./);
	await expect(nojs.page.getByRole("button")).toHaveCount(0);
});

test("page navigation discards a workflow draft even when the browser restores the page", async (t) => {
	const { page, actions } = await open(t);
	const field = page.getByLabel("Text", { exact: true });
	await field.fill("An unsaved synthetic draft for the prior page");
	const reads = actions.filter((a) => a === "playground").length;
	await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
	await expect(field).toHaveCount(0, { timeout: 1500 });
	await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
	await expect(field).toBeVisible();
	await expect(field).toHaveValue("");
	assert.ok(actions.filter((a) => a === "playground").length > reads);
});

test("generated form, JSON, client and stored run agree on nested omitted defaults", async (t) => {
	const flags = z.strictObject({
		flags: z.strictObject({ enabled: z.boolean().default(false), offset: z.number().default(0) }),
	});
	const label = { label: "Options", description: "Nested flags" };
	const ability = defineAbility({
		...label,
		name: "flags/show",
		permission: "plugins:manage",
		contractVersion: 1,
		input: flags,
		output: flags,
		execute: ({ input }) => input,
	});
	const extension = defineExtension({ id: "flags", name: "Flags", version: "1.0.0", abilities: [ability] });
	const definition = defineWorkflow({
		...label,
		name: "flags/defaults",
		version: "1.0.0",
		input: flags,
		output: flags,
		examples: [{ id: "empty", label: "Omitted flags", input: { flags: {} } }],
	})
		.step("echo", ability, { map: ({ input }) => input })
		.finish(({ steps }) => steps.echo);
	const extra = { extensions: [extension], workflows: { definitions: [definition], pure: [ability] } };
	const { page, h, actions } = await open(t, { live: true, extra, url: bench("flags/defaults") });
	await button(page, "Omitted flags").click();
	const expected = { flags: { enabled: false, offset: 0 } };
	const read = async (action) =>
		(await (await page.waitForResponse(origin + prefix + "workflows/" + action)).json()).data;
	const form = read("preview");
	await button(page, "Run locally").click();
	assert.deepEqual((await form).result, expected);
	await button(page, "JSON").click();
	const editor = page.getByLabel("Workflow JSON");
	await editor.fill('{"flags":{"extra":0}}');
	await button(page, "Run locally").click();
	await expect(page.getByRole("alert").filter({ hasText: "flags.extra" })).toBeVisible();
	assert.equal(actions.filter((a) => a === "workflows/preview").length, 1);
	await editor.fill('{"flags":{}}');
	const json = read("preview");
	await button(page, "Run locally").click();
	assert.deepEqual((await json).result, expected);
	await button(page, "Cloudflare Workflows").click();
	const approval = read("review-start");
	await button(page, "Review run").click();
	assert.deepEqual((await approval).input, expected);
	const start = read("start");
	await button(page, "Start run").click();
	const row = await start;
	const saved = await h.read(row.runId);
	assert.equal(saved.state, "succeeded");
	assert.deepEqual(saved.payload.result, expected);
	assert.equal(h.calls.length, 0);
});

test("a newer polling revision cannot abort a consumed confirmation while the provider responds", async (t) => {
	const { page, h, actions, verify } = await open(t, { live: true });
	const pending = Promise.withResolvers();
	const answer = h.gate.response;
	h.gate.response = async () => {
		await pending.promise;
		return answer();
	};
	await page.evaluate(() => {
		const fetch = window.fetch;
		window.fetch = (url, init) => {
			if (String(url).endsWith("/workflows/confirm")) {
				window.confirmSent = true;
				init.signal?.addEventListener("abort", () => {
					window.confirmAborted = true;
				});
			}
			return fetch(url, init);
		};
	});
	try {
		await button(page, "Cloudflare Workflows").click();
		await page.getByLabel("Text", { exact: true }).fill(sample.text);
		await page.getByLabel("Execution mode").selectOption("reviewed");
		await button(page, "Review run").click();
		await button(page, "Start run").click();
		await button(page, "Review and send").click();
		await button(page, "Send").click();
		await expect.poll(() => h.calls.length).toBe(1);
		await page.clock.fastForward(5000);
		await expect(page.getByRole("status").filter({ hasText: "Waiting for the AI’s answer" }).first()).toBeVisible();
		assert.equal(await page.evaluate(() => window.confirmSent), true);
		assert.equal(await page.evaluate(() => Boolean(window.confirmAborted)), false);
		await expect(button(page, "Check progress")).toBeDisabled();
	} finally {
		pending.resolve();
	}
	await expect(page.getByRole("status").filter({ hasText: "Step 2 of 2 is ready to send" })).toBeVisible();
	await expect(button(page, "Review and send")).toBeEnabled();
	await expect(page.getByText(/Request canceled|selected run changed/)).toHaveCount(0);
	assert.equal(actions.filter((a) => a === "workflows/confirm").length, 1);
	assert.equal(h.calls.length, 1);
	await verify("delayed-confirmation");
});

test("a degraded host still lets an administrator disable or disconnect without starting work", async (t) => {
	const { page, h, actions } = await open(t, { live: true });
	let enabled = true,
		testedAt = h.now(),
		revision = 2;
	h.gate.degraded = (action, body) => {
		if (action !== "connection") {
			assert.equal(body.revision, revision++);
			assert.equal(body.confirmed, true);
			assert.equal(body.scope, "durable");
			enabled = false;
			if (action === "disconnect") testedAt = null;
		}
		return {
			ready: false,
			status: "incomplete",
			services: [{ id: "workflows", status: "missing" }],
			testedAt,
			revision,
			enabled,
		};
	};
	await page.goto(studioURL + "?studioView=settings&studioPage=background");
	await expect(button(page, "Turn off")).toBeVisible({ timeout: 2500 });
	await expect(button(page, "Test the connection")).toHaveCount(0);
	await expect(button(page, "Test again")).toHaveCount(0);
	await button(page, "Turn off").click();
	await button(page, "Confirm").click();
	await expect(button(page, "Turn off")).toHaveCount(0);
	await button(page, "Disconnect").click();
	await button(page, "Confirm").click();
	await expect(button(page, "Disconnect")).toHaveCount(0);
	assert.equal(enabled, false);
	assert.equal(testedAt, null);
	assert.equal(h.calls.length, 0);
	assert.ok(!actions.some((a) => ["workflows/activate", "workflows/test", "workflows/start"].includes(a)));
});
