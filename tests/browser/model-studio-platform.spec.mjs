import { test, expect } from "@playwright/test";
import { mock } from "node:test";
import { z } from "zod";
import { defineWorkflow } from "emdash-studio/workflows";
import writingExample, { faq } from "../../plugins/emdash-studio/examples/writing-tools/studio.mjs";
import { model, writing } from "../../plugins/emdash-studio/tests/sdk-fixture.mjs";
import { admin, editor, installed, modelFor, mount, providerFor, view } from "./studio-harness.mjs";

// What developers and operators could already do in Model Studio, checked in both kinds of install.
const kinds = ["platform", "full"];
const tools = [
	{
		...writing.abilities[1],
		label: "Echo text",
		description: "Check a local result without sending text to a provider.",
	},
	{ ...writing.abilities[0], label: "Draft an answer", description: "Create an answer from the supplied text." },
];
const chain = defineWorkflow({
	name: "briefs/echo-then-draft",
	version: "1.0.0",
	label: "Echo, then draft",
	description: "Run both tools in order.",
	input: z.strictObject({ text: z.string().min(1) }),
	output: z.strictObject({ text: z.string() }),
	examples: [{ id: "short", label: "Short text", input: { text: "Hello" } }],
})
	.step("echo", tools[0], { map: ({ input }) => ({ text: input.text }) })
	.step("draft", tools[1], { map: ({ steps }) => ({ text: steps.echo.text }), fixture: "short" })
	.finish(({ steps }) => ({ text: steps.draft.text }));

// Every request that reaches the stand-in provider is recorded here, so a test can say none did.
async function open(page, { kind = "platform", start = "", user, extra = [], provider = {}, workflows, settings, full } = {}) {
	const calls = [];
	const services = {
		provider: providerFor(kind, {
			async generateObject(request) {
				calls.push(request.ability);
				if (request.ability === faq.name) return { value: faq.playground.examples[0].output };
				return { value: request.ability === "studio/model-test" ? { ok: true } : { text: "Live proposal" } };
			},
			...provider,
		}),
		inspectConnection: () => ({
			transport: "fake",
			services: [{ id: kind === "full" ? "workers-ai" : "acme", status: "detected" }],
		}),
		extensions: [{ ...writing, abilities: [...extra, ...tools] }],
		...(workflows && { workflows: { definitions: [chain], pure: [tools[0]], models: [tools[1]] } }),
	};
	const site = await mount(page, { kind, services, user, start, settings, full });
	return { ...site, calls, ui: view(page) };
}
const side = (page) => page.getByRole("complementary", { name: "Registered abilities and workflows" });
const pick = (page, name) => side(page).getByRole("link", { name }).click();
const controls = (page) => page.getByRole("region", { name: "Advanced connection controls" });
const unfold = (page, name) => page.locator("summary").getByText(name, { exact: true }).click();
const fact = (page, name) => controls(page).locator("dt").filter({ hasText: name }).locator("+ dd");
const connection = "?studioView=settings&studioPage=ai";

for (const kind of kinds) {
	test(`${kind}: local setup, draft recovery, fixed mock and a separately approved live operation`, async ({ page }) => {
		const { calls, paths, issues, ui } = await open(page, { kind, start: connection });
		await unfold(page, "Advanced connection controls");
		await controls(page).getByRole("button", { name: "Local", exact: true }).click();
		await ui.button("Continue locally").press("Enter");
		await ui.button("Load example").click();
		const text = ui.text("Text");
		const result = ui.region("Result");
		await expect(text).toHaveValue("Hello from Model Studio");
		await ui.button("Run locally").click();
		await expect(result).toContainText("Hello from Model Studio");
		await text.fill("Private draft");
		await expect(result).toContainText("Earlier result");
		await ui.button("JSON").click();
		const json = page.getByLabel("Input JSON");
		await json.fill("{");
		await ui.button("Form").click();
		await expect(json).toHaveValue("{");
		await expect(page.getByRole("alert")).toContainText("JSON");
		await json.fill('{"text":"The library opens at noon."}');
		await ui.button("Validate input").click();
		await expect(page.getByRole("status").filter({ hasText: "Server checks" })).toBeVisible();
		await ui.button("Form").click();
		await expect(text).toHaveValue("The library opens at noon.");
		await ui.button("Run locally").click();
		await expect(result).toContainText("The library opens at noon.");

		await pick(page, "Draft an answer");
		await ui.button("Run mock").click();
		await expect(result).toContainText("fixture");
		expect(calls).toEqual([]);
		expect(paths).not.toContain("connections/discover");

		await ui.tab("Settings").click();
		await ui.row("Connection and models").click();
		await unfold(page, "Advanced connection controls");
		const panel = controls(page);
		const press = (name) => panel.getByRole("button", { name, exact: true }).click();
		await press("Connect and find models");
		await panel.getByLabel("Choose model").selectOption(modelFor(kind));
		await press("Select model");
		await press("Review test");
		expect(calls).toEqual([]);
		await press("Run test");
		await expect(panel.getByRole("button", { name: "Activate model", exact: true })).toBeVisible();
		expect(calls).toEqual(["studio/model-test"]);
		await press("Activate model");
		await press("Try in Playground");

		await page.getByLabel("Run mode").selectOption("live");
		await text.fill("Document A");
		await ui.button("Review live run").click();
		await expect(ui.button("Run live")).toBeVisible();
		await text.fill("Document B");
		await expect(ui.button("Run live")).toHaveCount(0);
		await text.fill("Document A");
		await expect(ui.button("Run live")).toHaveCount(0);
		expect(calls).toEqual(["studio/model-test"]);
		await ui.button("Review live run").click();
		await ui.button("Run live").click();
		await expect(result).toContainText("Live proposal");
		expect(calls).toEqual(["studio/model-test", "writing/answer"]);
		await expect(ui.button("Run live")).toHaveCount(0);
		expect(page.url()).not.toMatch(/Document|Secret|Private|reviewKey/);

		await ui.tab("Settings").click();
		await ui.row("Connection and models").click();
		await unfold(page, "Advanced connection controls");
		await press("Advanced");
		await press("Disable SDK services");
		await press("Confirm disable");
		await expect(fact(page, "Connection").first()).toHaveText("Disabled");
		expect(issues).toEqual([]);
	});

	test(`${kind}: a tool takes someone through one test and one switch, and keeps their text`, async ({ page }) => {
		const { calls, issues, ui } = await open(page, { kind, start: "?studioView=tools&ability=writing/answer" });
		const text = ui.text("Text");
		const setup = ui.region("Shared AI");
		await text.fill("The library opens at noon.");
		await ui.button("Set up shared AI").click();
		if (kind === "platform") {
			// This provider suggests no default model, so someone chooses one.
			await expect(setup).toContainText("Acme AI");
			await ui.button("Find models").click();
			await setup.getByLabel("Model").selectOption("one");
			await ui.button("Get the test ready").click();
		}
		await expect(ui.region("Send a short test?")).toContainText("none of your text");
		await expect(ui.region("Send a short test?")).toContainText(kind === "full" ? "may bill it. Approve" : "Each request may be billed. Approve");
		expect(calls).toEqual([]);
		await ui.button("Send test").click();
		await expect(setup).toContainText("passed its test");
		expect(calls).toEqual(["studio/model-test"]);
		await ui.button("Turn on for this site").click();
		await expect(setup).toHaveCount(0);
		await expect(text).toHaveValue("The library opens at noon.");

		await ui.button("Review and send").click();
		await expect(ui.region("Ready to send?")).toContainText("The library opens at noon.");
		await text.fill("Changed");
		await expect(ui.button("Send")).toHaveCount(0);
		await ui.button("Review and send").click();
		expect(calls).toEqual(["studio/model-test"]);
		await ui.button("Send").click();
		await expect(ui.region("Result")).toContainText("Live proposal");
		await expect(ui.region("Result")).toContainText("Written by AI, check it before you use it");

		await ui.tab("Settings").click();
		await expect(ui.row("Connection and models")).toHaveAccessibleDescription(/ On$/);
		await ui.row("Connection and models").click();
		await expect(ui.heading("Shared AI is on")).toBeVisible();
		// Turning it off stops every plugin and costs a new test, so it asks first.
		await ui.button("Turn off").click();
		const question = page.getByRole("dialog", { name: "Turn off shared AI?" });
		await expect(question).toContainText("Turning shared AI on again needs a new test, which may be billed.");
		await question.getByRole("button", { name: "Cancel" }).click();
		await expect(ui.heading("Shared AI is on")).toBeVisible();
		await ui.button("Turn off").click();
		await question.getByRole("button", { name: "Turn off" }).click();
		await expect(ui.heading("Shared AI for your plugins")).toBeVisible();
		expect(issues).toEqual([]);
	});

	test(`${kind}: another administrator's unfinished setup doesn't block shared AI`, async ({ page }) => {
		const site = installed(kind, { provider: providerFor(kind) });
		const colleague = { ...admin, id: "colleague" };
		await site.call("connections/enable", { revision: (await site.status()).revision }, colleague);
		await site.call("connections/select", { revision: (await site.status()).revision, model: modelFor(kind) }, colleague);
		await site.call("connections/review", { revision: (await site.status()).revision }, colleague);
		const { issues } = await mount(page, { kind, site, start: connection });
		const ui = view(page);
		await ui.button("Set up shared AI").click();
		await ui.button("Send test").click();
		await expect(ui.region("Shared AI")).toContainText("passed its test");
		expect(issues).toEqual([]);
	});

	test(`${kind}: every developer control is still here`, async ({ page }) => {
		const { issues, ui } = await open(page, { kind, workflows: true, start: "?studioView=playground&ability=writing/answer" });
		const mode = page.getByLabel("Run mode");
		await expect(mode.locator("option")).toHaveText(["Mock", "Live", "Example"]);
		await mode.selectOption("live");
		await ui.button("JSON").click();
		await page.getByLabel("Input JSON").fill('{"text":"The library opens at noon."}');
		await ui.button("Validate input").click();
		await expect(page.getByRole("status").filter({ hasText: "Server checks" })).toBeVisible();
		await mode.selectOption("example");
		await ui.button("Show example").click();
		await ui.button("Raw JSON").click();
		await expect(ui.region("Result").locator("pre")).toContainText('"text": "fixture"');
		await expect(ui.region("Result").getByText("Run details", { exact: true })).toBeVisible();
		await expect(ui.button("Copy result")).toBeVisible();
		await unfold(page, "Inspect schema");
		for (const name of ["plugins:manage", "MCP eligible · consent required", "Uses AI in Live"])
			await expect(page.getByText(name, { exact: true })).toBeVisible();
		for (const name of [
			"POST /_emdash/api/plugins/model-studio/abilities/writing/answer/run",
			"model-studio__writing__answer",
		])
			await expect(ui.region("Contract").getByText(name, { exact: true })).toBeVisible();
		await expect(ui.button("Copy code")).toBeVisible();
		await ui.button("HTTP").click();
		await expect(ui.button("Copy API example")).toBeVisible();

		// Workflows
		await pick(page, "Echo, then draft");
		await ui.button("Short text").click();
		await ui.button("Run mock").click();
		await expect(ui.button("Copy sanitized diagnostics")).toBeVisible();
		await expect(page.getByText("Workflow schemas", { exact: true })).toBeVisible();
		await expect(page.getByText("2 steps · Up to 1 model call in Live · briefs", { exact: true })).toBeVisible();
		await page.getByRole("group", { name: "Input editor" }).getByRole("button", { name: "JSON", exact: true }).click();
		await expect(page.getByLabel("Workflow JSON")).toHaveValue(/Hello/);
		await ui.button("Cloudflare Workflows").click();
		await page.getByRole("link", { name: "Open background runs" }).click();
		await expect(ui.heading("Background runs aren’t set up yet")).toBeVisible();
		await expect(ui.button("Check again")).toBeVisible();

		// Connection
		await ui.tab("Settings").click();
		await ui.row("Connection and models").click();
		await expect(ui.button("Recheck")).toBeHidden();
		await unfold(page, "Advanced connection controls");
		const panel = controls(page);
		const button = (name) => panel.getByRole("button", { name, exact: true });
		for (const name of ["Local", "Connection", "Advanced", "Recheck"]) await expect(button(name)).toBeVisible();
		await button("Connect and find models").click();
		const models = panel.getByLabel("Choose model");
		await expect(models.locator("option")).toHaveCount(3);
		await models.selectOption(modelFor(kind));
		await button("Select model").click();
		await button("Review test").click();
		await button("Run test").click();
		await expect(button("Review retest")).toBeVisible();
		await expect(ui.region("Shared AI")).toContainText("Step 2 of 2: turn it on for this site");
		await button("Disable SDK services").click();
		await button("Cancel").click();
		await button("Disconnect").click();
		await button("Confirm disconnect").click();
		await expect(fact(page, "Last test")).toHaveText("Untested");
		expect(issues).toEqual([]);
	});

	test(`${kind}: narrow dark layout and editor access keep the local path`, async ({ page }) => {
		await page.setViewportSize({ width: 375, height: 812 });
		await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
		const { calls, paths, issues, ui } = await open(page, { kind, workflows: true, user: editor, start: "?studioView=playground" });
		await ui.button("Load example").click();
		await ui.button("Run locally").press("Enter");
		await expect(ui.region("Result")).toContainText("Hello from Model Studio");
		await ui.shot("phone-dark-" + kind);
		await pick(page, "Draft an answer");
		await expect(page.getByText(/Ask an administrator/)).toBeVisible();
		await expect(ui.button("Run mock")).toHaveCount(0);
		for (const name of ["Overview", "Tools", "Workflows", "Runs", "Settings"]) {
			await ui.tab(name).click();
			await expect(ui.tab(name)).toHaveAttribute("aria-current", "page");
			await ui.fits();
		}
		await expect(ui.row("Connection and models")).toHaveCount(0);
		// Asking for something an editor may not read would end the session, so nothing asks.
		expect(paths.filter((path) => /^(connections|workflows|playground\/writing\/answer)/.test(path))).toEqual([]);
		expect(calls).toEqual([]);
		expect(issues).toEqual([]);
	});

	test(`${kind}: a registered deep link rechecks access and discards drafts on an account change`, async ({ page }) => {
		const { paths, calls, session, issues, ui } = await open(page, {
			kind,
			start: "?studioView=playground&ability=writing%2Fanswer",
		});
		await expect(ui.button("Run mock")).toBeVisible();
		await page.getByLabel("Run mode").selectOption("live");
		await ui.text("Text").fill("private unpublished text");
		await expect(ui.button("Review live run")).toBeDisabled();
		expect(paths.some((path) => path.endsWith("/run") || path.endsWith("/review"))).toBe(false);
		session.user = { id: "new-user", role: 40 };
		await page.evaluate(() => window.dispatchEvent(new Event("focus")));
		await expect(page.getByText(/Ask an administrator/)).toBeVisible();
		await expect(page.getByText(/private unpublished/)).toHaveCount(0);
		// The first person signing back in doesn't get the draft back either.
		session.user = admin;
		await page.evaluate(() => window.dispatchEvent(new Event("focus")));
		await page.getByLabel("Run mode").selectOption("live");
		await expect(ui.text("Text")).toHaveValue("");
		expect(page.url()).not.toContain("private");
		expect(calls).toEqual([]);
		expect(issues).toEqual([]);
	});
}

test("full: a default model that can't be used says where to change it", async ({ page }) => {
	const { calls, ui, issues, expected } = await open(page, {
		kind: "full",
		start: connection,
		provider: {
			listModels: async () => ({ models: [model(modelFor("full"), { structuredOutput: "none" })], completeness: "complete" }),
		},
	});
	await ui.button("Set up shared AI").click();
	await expect(ui.region("Shared AI").getByRole("alert")).toContainText("choose a different default model in Settings");
	await expect(ui.button("Set up shared AI")).toBeEnabled();
	expect(calls).toEqual([]);
	expected(/Failed to load resource/);
	expect(issues).toEqual([]);
});

test("the FAQ API example uses a valid synthetic body and never copies a private draft", async ({ page }) => {
	const { calls, issues, ui } = await open(page, {
		start: "?studioView=playground&ability=writing%2Fgenerate-faq",
		extra: [faq],
	});
	await ui.button("HTTP").click();
	const pre = ui.region("Use it in your plugin").locator("pre");
	const payload = await pre.textContent();
	expect(payload).toContain("POST /_emdash/api/plugins/model-studio/abilities/writing/generate-faq/run");
	expect(payload).not.toMatch(/museum|noon/);
	expect(faq.input.safeParse(JSON.parse(payload.split("\n\n")[1])).success).toBe(true);
	await page.getByLabel("Run mode").selectOption("live");
	await ui.text("Content").fill("Private content for a reviewed example.");
	await expect(pre).toHaveText(payload, { useInnerText: false });
	// This ability can be reviewed first, but not when it's called this way.
	await expect(ui.region("Use it in your plugin")).toContainText("This skips the review.");
	await expect(ui.region("Use it in your plugin")).toContainText("under Settings → API tokens");
	await ui.button("TypeScript").click();
	await expect(pre).not.toContainText("Private content");
	expect(calls).toEqual([]);
	expect(issues).toEqual([]);
});

test("the independent FAQ plugin invalidates a pending edit and confirms the current draft once", async ({ page }) => {
	const calls = [];
	const site = installed("platform", {
		provider: providerFor("platform", {
			async generateObject(request) {
				calls.push(request.ability);
				return { value: request.ability === faq.name ? faq.playground.examples[0].output : { ok: true } };
			},
		}),
		extensions: [writingExample],
	});
	await site.activate();
	const { paths, issues, session, expected } = await mount(page, { kind: "consumer", site });
	const ui = view(page);
	await ui.button("Load museum example").click();
	const field = page.getByLabel("Source text");
	const input = await field.inputValue();
	await ui.button("Review FAQ request").click();
	await expect(ui.button("Generate FAQs")).toBeVisible();
	await field.fill(input + " Edited.");
	await field.fill(input);
	await expect(ui.button("Generate FAQs")).toHaveCount(0);
	expect(calls).toEqual(["studio/model-test"]);
	await ui.button("Review FAQ request").click();
	await expect(ui.button("Generate FAQs")).toBeVisible();
	await ui.button("Cancel review").click();
	await ui.button("Review FAQ request").click();
	await ui.button("Generate FAQs").evaluate((button) => {
		button.click();
		button.click();
	});
	await expect(page.getByRole("heading", { name: "When does it open?" })).toBeVisible();
	await expect(page.getByText("Five dollars.")).toBeVisible();
	expect(calls).toEqual(["studio/model-test", faq.name]);
	expect(paths.every((path) => path.startsWith("playground"))).toBe(true);
	session.user = editor;
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));
	await expect(page.getByRole("alert")).toContainText("administrator");
	await expect(field).toHaveCount(0);
	expected(/Failed to load resource/);
	expect(issues).toEqual([]);
});

test("cancel, run an example and leave without keeping a late result or a private draft", async ({ page }) => {
	const { calls, paths, issues, ui } = await open(page, { start: "?studioView=playground&ability=writing%2Flocal" });
	const field = ui.text("Text");
	await field.fill("Draft before cancellation");
	await ui.button("JSON").press("Enter");
	const raw = page.getByLabel("Input JSON");
	await raw.fill("{");
	await ui.button("Form").press("Enter");
	await expect(raw).toBeFocused();
	const before = paths.length;
	await raw.fill('{"text":"Draft before cancellation"}');
	await ui.button("Validate input").press("Enter");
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
	await ui.button("Run locally").press("Enter");
	await page.waitForFunction(() => !!window.releasePending);
	await ui.button("Cancel").press("Enter");
	await expect(page.getByText("Canceled.", { exact: true })).toBeVisible();
	await page.getByLabel("Run mode").selectOption("example");
	await ui.button("Show example").press("Enter");
	const result = ui.region("Result");
	await expect(result).toContainText("Example · Validated");
	await page.evaluate(() => window.releasePending());
	await expect(result).toContainText("fixture");
	await expect(result).not.toContainText("Draft before cancellation");

	// Approved on 27 December 2026: another tab no longer throws away what you typed, and leaving still does.
	await ui.tab("Overview").press("Enter");
	await ui.tab("Playground").press("Enter");
	await pick(page, "Echo text");
	await page.getByLabel("Run mode").selectOption("local");
	await expect(raw).toHaveValue('{"text":"Draft before cancellation"}');
	await expect(result).toContainText("fixture");
	expect(page.url()).not.toContain("Draft");
	expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state]))).not.toContain("Draft before");
	await page.reload();
	await expect(result).toContainText("No run yet");
	await expect(field).toHaveValue("");
	expect(calls).toEqual([]);
	expect(issues).toEqual([]);
});

test("a deep-linked nested JSON ability validates offline and keeps server failures authoritative", async ({ page }) => {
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
	const { paths, calls, ui } = await open(page, {
		start: "?studioView=playground&ability=writing%2Finspect",
		extra: [ability],
	});
	const field = page.getByLabel("Input JSON");
	await expect(field).toBeVisible();
	const before = paths.length;
	const validate = () => ui.button("Validate input").press("Enter");
	const run = () => ui.button("Run locally").press("Enter");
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
	await expect(ui.region("Result")).toContainText("Yes");
	expect(calls).toEqual([]);
});

test("reopen setup and activate a tested replacement after retirement without any new provider work", async ({ page }) => {
	// Prepare a serialized installation from two minutes ago. Restore the
	// clock before any browser, navigation or activation work starts.
	const cutoff = Date.now() - 60_000;
	const clock = mock.method(Date, "now", () => cutoff - 60_000);
	const provider = {
		listModels: async () => ({ completeness: "complete", models: [model("one", { retiresAt: cutoff }), model("two")] }),
	};
	const original = installed("platform", { provider: providerFor("platform", provider), extensions: [writing] });
	try {
		await original.activate("one");
		await original.action("select", { model: "two" });
		const { reviewedAt, reviewKey } = await original.action("review");
		await original.action("test", { reviewedAt, reviewKey, confirmed: true });
		expect((await original.status()).activeModel).toBe("one");
	} finally {
		clock.mock.restore();
	}
	const { calls, paths, issues, ui } = await open(page, { settings: original.settings, start: connection });
	// The everyday steps show where things stand, and so do the detailed controls.
	await expect(ui.button("Turn on for this site")).toBeVisible();
	await unfold(page, "Advanced connection controls");
	const panel = controls(page);
	const button = (name) => panel.getByRole("button", { name, exact: true });
	await expect(button("Activate model")).toBeVisible();
	await button("Advanced").click();
	await button("Recheck").click();
	await expect(button("Recheck")).toBeEnabled();
	await expect(fact(page, "Active model")).toHaveText("None");
	await expect(fact(page, "Candidate")).toHaveText("two");
	await button("Activate model").click();
	await expect(ui.heading("Shared AI is on")).toBeVisible();
	await expect(ui.region("Shared AI")).toContainText("two");
	expect(paths.filter((path) => path.startsWith("connections/"))).toEqual(["connections/activate"]);
	expect(calls).toEqual([]);
	expect(issues).toEqual([]);
});
