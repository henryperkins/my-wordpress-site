import assert from "node:assert/strict";
import { chromium, webkit, expect } from "@playwright/test";
import { join } from "node:path";
import { trialModel, joinFaqs } from "./gate.mjs";
import { client, prefix, budget, museum, plan } from "./trial.mjs";
import { setTimeout as pause } from "node:timers/promises";
import { inspectCompleted } from "./qualification.mjs";

const button = (page, name) => page.getByRole("button", { name, exact: true });
// The Playground has every execution control. The Workflows tab is the everyday version of the same run.
const bench = (name) => "/?studioView=playground&workflow=" + name;
export async function browserTrial(env, shots, { operator = false, mobile = false, js = true } = {}) {
	const origin = env.QA_ORIGIN;
	assert.match(origin, /^https:\/\/model-studio-r2-qa-[0-9a-f]{8}\.[a-z0-9-]+\.workers\.dev$/);
	const browser = await (mobile ? webkit : chromium).launch();
	const page = await browser.newPage({
		javaScriptEnabled: js,
		viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1080 },
		reducedMotion: "reduce",
		colorScheme: mobile ? "dark" : "light",
	});
	page.setDefaultTimeout(18000);
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message.slice(0, 120)));
	page.on("response", (r) => {
		if (r.status() >= 400) errors.push(new URL(r.url()).pathname + " " + r.status());
	});
	await page.route("**/*", async (route) => {
		const r = route.request();
		if (new URL(r.url()).origin !== origin) return route.abort();
		return operator
			? route.continue({ headers: { ...r.headers(), authorization: "Bearer " + env.QA_OPERATOR } })
			: route.continue();
	});
	async function verify(name) {
		if (name) await page.screenshot({ path: join(shots, "trial-" + name + ".png"), fullPage: true });
		assert.deepEqual(errors, []);
		assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
	}
	try {
		if (operator) await page.goto(origin + "/?studioView=workflows");
		else {
			await page.goto(origin);
			await page.getByLabel("Test access code").fill(env.QA_ACCESS);
			await button(page, "Open Playground").click();
			await page.waitForURL(origin + "/?studioView=workflows");
		}
		return { page, verify, close: () => browser.close(), origin, errors };
	} catch (e) {
		await browser.close();
		throw Error([e.name, "Sign in failed", ...errors].join(" "));
	}
}

// Preflight is safe without an attempt number. A live test requires the
// separate operator credential and the exact next slot in the QA ledger.
export async function unattendedBrowser(env, shots, attempt, { pair = false } = {}) {
	const { page, verify, close, origin } = await browserTrial(env, shots, { operator: true });
	const api = client(env);
	let runId, closedAt;
	try {
		const before = await api.op("summary");
		await page.goto(origin + bench(pair ? "checks/faq-rewrite" : plan.name));
		await button(page, "Museum hours").click();
		await button(page, "Cloudflare Workflows").click();
		await page.getByLabel("Execution mode").selectOption("unattended");
		const review = page.waitForResponse(origin + prefix + "workflows/review-start");
		await button(page, "Review run").click();
		const { data } = await (await review).json();
		assert.deepEqual(data.input, museum);
		assert.equal(data.name, pair ? "checks/faq-rewrite" : plan.name);
		assert.deepEqual(data.budget, pair ? { ...budget, maxCalls: 2 } : budget);
		assert.equal(data.target.model, trialModel);
		assert.equal(data.target.transport, "binding");
		assert.equal(data.target.gateway, null);
		assert.deepEqual(
			data.calls.map((c) => [c.stepId, c.limit]),
			pair
				? [
						["draft", 384],
						["rewrite", 384],
					]
				: [["draft", 768]],
		);
		await expect(button(page, "Approve and start")).toBeVisible();
		await verify(pair ? "paired" : "preflight");
		assert.deepEqual((await api.op("summary")).calls, before.calls);
		if (attempt === undefined) return { checked: true };
		assert.equal(before.calls.length, attempt - 1);
		assert.deepEqual(before.permit, { purpose: null, sealed: 0 });
		assert.ok(Number.isInteger(attempt) && attempt >= 1 && attempt <= (pair ? 5 : 6));
		const permit = pair
			? await api.op("pair", { attempt, admissionId: data.admissionId })
			: await api.op("permit", { attempt, purpose: "faq" });
		assert.ok(permit.armed);
		const confirmed = page.waitForResponse(origin + prefix + "workflows/start");
		await button(page, "Approve and start").click();
		const admission = await (await confirmed).json();
		assert.ok(admission.success, "Admission failed");
		runId = admission.data.runId;
	} finally {
		await close();
		closedAt = Date.now();
	}
	const result = pair
		? await inspectPair(client(env), runId, attempt)
		: await inspectCompleted(client(env), runId, attempt);
	const { calls } = await api.op("summary");
	const sent = calls[attempt - 1].sent;
	return { ...result, closedAt, sent, closedBeforeSend: closedAt < sent };
}

export async function visitorChecks(env, shots, { mobile = false, js = true } = {}) {
	const { page, verify, close, origin, errors } = await browserTrial(env, shots, { mobile, js });
	const click = (name) => button(page, name).click();
	const device = mobile ? "mobile" : "desktop";
	try {
		if (!js) {
			assert.match(await page.locator("body").innerText(), /Enable JavaScript to run workflows/);
			await expect(page.locator("main button")).toHaveCount(0);
			await verify("no-js");
			return { js: false };
		}
		await page.goto(origin + bench(plan.name));
		await click("Museum hours");
		await click("Run mock");
		await expect(page.getByText("9 source words · 2 FAQs · 4 answer words")).toBeVisible();
		await verify("mock-" + device);
		const marker = "test-marker-" + crypto.randomUUID();
		await page.getByLabel("Text", { exact: true }).fill(museum.text + " " + marker);
		await click("Cloudflare Workflows");
		await click("Review run");
		const created = page.waitForResponse(origin + prefix + "workflows/start");
		await click("Start run");
		const { runId } = (await (await created).json()).data;
		await expect(page.getByText("10 source words · 2 FAQs · 4 answer words")).toBeVisible({ timeout: 30000 });
		await verify("completed-" + device);
		const storage = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
		assert.ok(!storage.includes(marker) && !storage.includes(runId));
		if (!mobile) {
			await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
			await click("Copy sanitized diagnostics");
			const diagnostics = await page.evaluate(() => navigator.clipboard.readText());
			assert.ok(
				!diagnostics.includes(marker) &&
					!diagnostics.includes(museum.text) &&
					!diagnostics.includes("reviewKey"),
			);
			assert.equal(JSON.parse(diagnostics).runId, runId);
		}
		await page.getByRole("navigation", { name: "Model Studio" }).getByRole("link", { name: "Runs" }).click();
		await button(page, "FAQ brief").first().click();
		await page.locator("summary").filter({ hasText: "Diagnostics" }).click();
		await expect(page.getByText(runId, { exact: true })).toBeVisible();
		await expect(page.getByText("10 source words · 2 FAQs · 4 answer words")).toBeVisible();
		await click("Delete");
		await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
		await expect(page.getByRole("heading", { name: "Runs", exact: true })).toBeVisible();
		await page.goto(origin + "/briefs");
		await click("Review stored mock");
		const starting = page.waitForResponse(origin + prefix + "workflows/start");
		await click("Start stored mock");
		const independent = (await (await starting).json()).data;
		assert.ok(independent.runId && independent.runId !== runId);
		const recent = page.getByRole("button", { name: /^Open .*succeeded/ }).first();
		await expect
			.poll(
				async () => {
					const listed = page.waitForResponse(origin + prefix + "workflows/list");
					await click("My recent mock runs");
					const pageData = (await (await listed).json()).data;
					const example = pageData.items.filter((item) => item.mode === "mock")[0];
					return (
						example?.runId === independent.runId &&
						example?.state === "succeeded" &&
						example?.workflowProtocol === 1
					);
				},
				{ timeout: 25000 },
			)
			.toBe(true);
		await recent.click();
		await expect(page.getByText("9 source words · 4 answer words")).toBeVisible();
		await verify("independent-" + device);
		await page.goto(origin + "/?studioView=settings&studioPage=background");
		await expect(button(page, "Turn off")).toBeDisabled();
		await verify("connections-" + device);
		await page.goto(origin + "/?studioView=playground&ability=writing/count-words");
		await click("Load example");
		const local = page.waitForResponse(origin + prefix + "playground/writing/count-words/run");
		await click("Run locally");
		assert.equal((await (await local).json()).data.result.words, 4);
		await expect(page.getByRole("region", { name: "Result" })).toContainText("Words: 4");
		await verify("local-" + device);
		await click("Sign out");
		await expect(page.getByLabel("Test access code")).toBeVisible();
		return { runId, marker, device, wasDeleted: true, independentId: independent.runId };
	} catch (e) {
		await page.screenshot({ path: join(shots, "visitor-failure.png"), fullPage: true });
		throw Error(e.name + " " + e.message.slice(0, 320) + " " + errors.join(" "));
	} finally {
		await close();
	}
}

async function inspectPair(api, runId, attempt) {
	const identity = { ...plan, name: "checks/faq-rewrite", runId };
	let row;
	for (let i = 0; i < 60; i++) {
		row = await api.flow("status", identity);
		if (["succeeded", "failed", "outcome_unknown", "expired", "canceled"].includes(row.state)) break;
		await pause(Math.min(1600, 160 + i * 120));
	}
	assert.equal(row.state, "succeeded", runId + " " + row.state + " " + row.code);
	const d = await api.flow("detail", identity);
	assert.equal(d.redacted, false);
	assert.equal(row.attempts, 2);
	assert.equal(row.reservedCalls, 2);
	assert.equal(row.reservedTokens, 768);
	const [first, last] = d.steps;
	assert.deepEqual(
		d.steps.map((s) => [s.id, s.delivery, s.attempts, s.reserved]),
		[
			["draft", "responded", 1, 384],
			["rewrite", "responded", 1, 384],
		],
	);
	assert.equal(first.input.content, museum.text);
	assert.equal(last.input.content, joinFaqs(first.output));
	assert.ok(first.invocationId && last.invocationId && first.invocationId !== last.invocationId);
	assert.deepEqual(d.result, last.output);
	assert.equal(d.result.items.length, 2);
	const { calls } = await api.op("summary");
	assert.equal(calls.length, attempt + 1);
	assert.deepEqual(
		calls.slice(-2).map((c) => [c.purpose, c.field, c.requested]),
		[
			["draft", "max_tokens", 384],
			["rewrite", "max_tokens", 384],
		],
	);
	return {
		runId,
		mode: row.mode,
		state: row.state,
		attempts: row.attempts,
		usage: row.usage,
		steps: d.steps.map((s) => ({ id: s.id, usage: s.usage, elapsed: s.elapsed })),
		duration: row.updated - row.created,
		reservedTokens: row.reservedTokens,
	};
}
