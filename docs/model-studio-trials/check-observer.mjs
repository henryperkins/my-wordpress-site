// Exercise the observer with a simulated clock. These checks provide no adoption data.
import { chromium, webkit } from "@playwright/test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const url = new URL("./observer.html", import.meta.url).href;
async function test(browserType) {
	const browser = await browserType.launch();
	const problems = [];
	try {
		const page = await browser.newPage({
			viewport: { width: 1440, height: 1100 },
			acceptDownloads: true,
			offline: browserType.name() === "chromium",
		});
		page.on("pageerror", (e) => problems.push(e.message));
		page.on("request", (req) => {
			if (/^https?:/.test(req.url())) problems.push("Unexpected network");
		});
		page.on("console", (msg) => {
			if (msg.type() === "error") problems.push(msg.text().slice(0, 160));
		});
		await page.addInitScript(() => {
			let t = 10;
			window.setTrialTime = (v) => {
				t = 10 + v;
			};
			Object.defineProperty(performance, "now", { value: () => t });
		});
		page.setDefaultTimeout(20000);
		const $ = (id) => page.locator("#" + id);
		const checkOverflow = async () =>
			assert.ok(
				await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
				"horizontal overflow",
			);
		await page.route(/^https?:/, (r) => r.abort());
		await page.goto(url);
		await checkOverflow();
		console.log(browserType.name(), "ready");
		for (const [scenario, ms, meets, count, verified = true] of [
			["local", 600000, true, 0],
			["local", 600001, false, 0],
			["live", 299999, true, 2],
			["live", 300000, false, 2],
			["live", 200000, false, 1],
			["feature", 1799999, true, 0],
			["feature", 1800000, false, 0],
			["bound", 150000, false, 2],
			["local", 110000, false, 0, false],
			["feature", 250000, false, 1],
		]) {
			await page.evaluate(() => setTrialTime(0));
			await $("trial").selectOption(scenario);
			const mobile = scenario === "live" || scenario === "bound";
			await page.setViewportSize(mobile ? { width: 360, height: 810 } : { width: 1366, height: 1000 });
			await page.emulateMedia({ colorScheme: mobile ? "dark" : "light", reducedMotion: "reduce" });
			await checkOverflow();
			assert.equal(await $("host").isDisabled(), mobile);
			await $("start").press("Enter");
			assert.equal(await $("finish").isVisible(), true);
			await page.evaluate(() => setTrialTime(1800));
			await page.getByRole("button", { name: "Deployment wait", exact: true }).click();
			await page.evaluate(() => setTrialTime(12700));
			await page.getByRole("button", { name: "Active work", exact: true }).click();
			await page.evaluate(() => setTrialTime(38200));
			await page.getByRole("button", { name: "Inference wait", exact: true }).click();
			for (let i = 0; i < count; i++) await $("attempt").click();
			await page.evaluate(() => setTrialTime(52100));
			await page.getByRole("button", { name: "Other setup wait", exact: true }).click();
			await page.evaluate(() => setTrialTime(60044));
			await page.getByRole("button", { name: "Active work", exact: true }).click();
			const n = await page.locator("#milestones li").count();
			assert.ok(n >= 4);
			for (let i = 0; i < n; i++) await $("mark").click();
			await page.evaluate((t) => setTrialTime(t), ms);
			await $("finish").press("Enter");
			if (verified) for (const id of ["independent", "baseline", "result", "complete"]) await $(id).check();
			await checkOverflow();
			assert.equal(await $("summary").evaluate((el) => el.classList.contains("met")), meets);
			const dl = page.waitForEvent("download");
			await $("save").click();
			const file = await dl;
			const data = JSON.parse(readFileSync(await file.path(), "utf8"));
			assert.equal(data.elapsedMs, ms);
			assert.equal(data.metTarget, meets);
			assert.equal(data.externalAttempts, count);
			assert.equal(data.stepsRequired, n);
			assert.equal(data.waitingMs, 10900 + 13900 + 7944);
			assert.equal(data.breakdownMs.active, ms - data.waitingMs);
			assert.equal(data.breakdownMs.deployment, 10900);
			assert.equal(data.breakdownMs.inference, 13900);
			assert.equal(data.breakdownMs.other, 7944);
			assert.equal(data.events.at(-1).elapsedMs, ms);
			assert.equal(data.scenario, scenario);
			assert.ok(data.events.every((x, i) => !i || x.elapsedMs >= data.events[i - 1].elapsedMs));
			assert.ok(!JSON.stringify(data).match(/@|account|credential|prompt|output|emails|https|api_key/i));
			await $("reset").click();
			assert.equal(await $("clock").innerText(), "00:00.0");
			assert.equal(await $("attempts").innerText(), "0 attempts");
			assert.equal(await $("independent").isChecked(), false);
			console.log(scenario, ms, meets ? "expected qualifier" : "expected ineligible");
		}
		assert.deepEqual(problems, []);
	} finally {
		await browser.close();
	}
}

for (const browser of [chromium, webkit]) await test(browser);
