// Run in separate processes for each clean site, including the blank check.
import { chromium, webkit, expect } from "@playwright/test";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";

const [base, host, variant] = process.argv.slice(2);
assert.ok(["worker", "node"].includes(host) && /^model-studio-packs-/.test(base.split("/").at(-1)));
const cwd = resolve(base, host);
const blank = variant === "blank";
if (blank) process.env.QA_BLANK = "1";
const shots = process.env.STUDIO_QA_OUTPUT;
process.chdir(cwd);
const local = createRequire(join(cwd, "package.json"));
const { dev } = await import(pathToFileURL(local.resolve("astro")).href);
const start = Date.now();
const server = await dev({ root: cwd, server: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
const origin = "http://127.0.0.1:" + server.address.port;
const browser = await (host === "worker" ? webkit : chromium).launch();
let passed = false;
try {
	const page = await browser.newPage({ viewport: { width: 1400, height: 1040 }, reducedMotion: "reduce" });
	page.setDefaultTimeout(165000);
	page.on("console", (m) => {
		if (m.type() === "error") console.error(m.text().slice(0, 130));
	});
	page.on("response", (r) => {
		if (r.status() >= 400 || r.url().startsWith(prefix))
			console.log("response", r.status(), new URL(r.url()).pathname.slice(-140));
	});
	const failures = [];
	page.on("pageerror", (e) => {
		failures.push(e.message.slice(0, 145));
		console.error(failures.at(-1));
	});
	const prefix = origin + "/_emdash/api/plugins/model-studio/";
	const api = async (path, body) => {
		const r = await page.request.fetch(prefix + path, {
			headers: { "X-EmDash-Request": "1" },
			method: body ? "POST" : "GET",
			...(body && { data: body }),
			timeout: 90000,
		});
		if (!r.ok()) throw Error(path + " " + r.status() + " " + (await r.text()).slice(0, 165));
		return (await r.json()).data;
	};
	await page.route(
		(url) => url.origin !== origin && ["http:", "https:"].includes(url.protocol),
		(r) => r.abort(),
	);
	for (const phase of ["setup", "auth"]) {
		const r = await page.request.get(origin + "/_emdash/api/" + phase + "/dev-bypass?content=0", {
			timeout: 120000,
		});
		if (!r.ok()) throw Error(phase + " failed " + r.status());
	}
	const { items } = await api("workflows/catalog");
	assert.equal(items.length, blank ? 0 : 1);
	assert.equal((await api("workflows/connection")).ready, false);
	assert.equal((await page.request.get(prefix + "workflows/catalog")).status(), 403);
	const visit = async (key) => {
		const response = await page.goto(origin + "/_emdash/admin/plugins/" + key, {
			waitUntil: "domcontentloaded",
			timeout: 120000,
		});
		assert.equal(response.status(), 200);
	};
	const visible = async (text) =>
		expect(page.getByText(text, { exact: true }).first()).toBeVisible({ timeout: 165000 });
	const click = async (name) => {
		const button = page.getByRole("button", { name, exact: true });
		await expect(button).toBeVisible({ timeout: 110000 });
		await button.click();
	};
	const capture = async (name) => {
		if (!shots) return;
		await mkdir(shots, { recursive: true });
		await page.screenshot({ path: join(shots, "clean-" + host + "-" + name + ".png") });
	};
	console.log(host, variant, "EmDash HTTP passed, loading admin");
	const studio = "model-studio/studio?studioView=";
	await visit(studio + "workflows" + (blank ? "" : "&workflow=briefs/faq-brief"));
	await expect(page.getByText("Loading EmDash...", { exact: true })).toHaveCount(0, { timeout: 148000 });
	const welcome = page.getByRole("button", { name: "Get Started", exact: true });
	const shell = page.locator(".sp-shell");
	await shell.waitFor({ state: "attached", timeout: 140000 });
	if (await welcome.isVisible()) await welcome.click();
	await expect(shell).toBeVisible();
	const tab = async (name) => {
		await shell.getByRole("navigation", { name: "Model Studio" }).getByRole("link", { name, exact: true }).click();
		// Focus moves to the new page's title, so a screen reader announces it.
		await expect(shell.locator("h2:focus")).toHaveCount(1);
	};
	if (blank) {
		await visible("Workflows appear here once a developer registers them.");
		await capture("blank");
		await tab("Tools");
		await visible("Tools appear here once a developer registers them.");
		await page.getByRole("link", { name: "How to build one" }).click();
		await visible("Build your own");
		await capture("blank-guide");
	} else {
		const { name, version } = items[0];
		const short = {
			name,
			version,
			workflowProtocol: 1,
			mode: "mock",
			input: { text: "Open by appointment only." },
		};
		const skip = await api("workflows/preview", short);
		assert.deepEqual(skip.result, { sourceWords: 4, faqs: null, answerWords: 0 });
		const result = shell.getByRole("region", { name: "Result" });
		await click("Museum hours");
		await click("Start test run");
		await expect(result).toContainText("9 source words");
		await expect(result).toContainText("When does it open?");
		await expect(result).toContainText("What does entry cost?");
		await expect(result).toContainText("4 answer words");
		await capture("mock");
		await click("Short passage");
		await click("Start test run");
		await expect(result).toContainText("4 source words");
		await expect(result).toContainText("The passage has fewer than eight words.");
		await expect(result).toContainText("FAQs: None");
		await expect(result).toContainText("0 answer words");
		await tab("Overview");
		await capture("overview");
		await tab("Playground");
		await shell.getByRole("link", { name: "Count words" }).click();
		await click("Load example");
		await click("Run locally");
		await expect(result).toContainText("Words: 4");
		await capture("playground");
		await visit("faq-briefs/briefs");
		await click("Preview offline");
		await visible("9 source words · 4 answer words");
		await capture("consumer");
	}
	assert.deepEqual(failures, []);
	console.log(host, variant, "passed", Date.now() - start, "ms");
	passed = true;
} finally {
	await browser.close();
	await server.stop();
	if (passed) process.exit(0);
}
