import { test, expect } from "@playwright/test";
import { defaultModel } from "../../plugins/emdash-studio/generate.mjs";
import { studio } from "../../plugins/emdash-studio/tests/workflow-fixture.mjs";
import { editor, installed, mount, view } from "./studio-harness.mjs";
import { publishedSite } from "./studio-site.mjs";
import { overlap } from "./studio-fixtures.mjs";

// What only the full install has: its built-in tools, on a site whose published pages are connected,
// and its AI settings. Mostly what survives a change of screen or a dropped connection, and what doesn't.
async function open(page, { start = "", ...options } = {}) {
	const pages = publishedSite(options);
	const site = installed("full", studio, { full: { siteIntelligence: pages.adapter } });
	const mounted = await mount(page, { kind: "full", site, start });
	const ui = view(page);
	return {
		...mounted,
		...pages,
		ui,
		tool: async (name) => {
			await ui.tab("Tools").click();
			await ui.row(name).click();
			await expect(ui.heading(name)).toBeVisible();
		},
	};
}
const status = "**/model-studio/site-intelligence";
const assistant = "**/model-studio/assistant";
const refocus = (page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));

async function findLinks({ page, ui, tool }) {
	await tool("Find places to add links");
	await ui.button("Load published destinations").click();
	await page.getByRole("combobox", { name: "Destination" }).click();
	await page.getByRole("option", { name: /^Hosting/ }).click();
	await ui.button("Check link opportunities").click();
	await expect(page.getByRole("heading", { name: "2 entries could link to “Hosting”" })).toBeVisible();
}

test("a result kept from before is checked again when you come back to it", async ({ page }) => {
	const s = await open(page);
	const { ui, tool, edit, paths, issues } = s;
	await findLinks(s);
	await tool("Compare with approved wording");
	await ui.button("Check wording").click();
	await expect(page.getByText("Ask our team", { exact: false }).or(page.getByText("our team")).first()).toBeVisible();

	// Nothing changed, so both are still there, and both were verified.
	await tool("Find places to add links");
	await expect(page.getByRole("heading", { name: "2 entries could link to “Hosting”" })).toBeVisible();
	await expect.poll(() => paths.filter((path) => path === "site-intelligence/links/revalidate").length).toBe(1);
	await tool("Compare with approved wording");
	await expect.poll(() => paths.filter((path) => path === "site-intelligence/consistency/revalidate").length).toBe(1);
	await expect(ui.button("Check again")).toBeVisible();

	// Someone fixes the page in EmDash. The old answers must not pass for current ones.
	edit("pages", "about", { passages: ["The first free consultation is by email."], links: ["/hosting"] });
	await tool("Find places to add links");
	await expect(page.getByText("This content changed since the check.")).toBeVisible();
	await expect(page.getByRole("heading", { name: /could link to/ })).toHaveCount(0);
	await tool("Compare with approved wording");
	await expect(page.getByText("This content changed since the check.")).toBeVisible();
	await ui.button("Check again").click();
	await expect(page.getByText("our team")).toHaveCount(0);
	expect(issues).toEqual([]);
});

test("a dropped connection hides the work in every check and then gives it back", async ({ page }) => {
	const s = await open(page);
	const { ui, tool, expected, issues } = s;
	const drop = async (pattern, hidden) => {
		await page.route(pattern, (route) => route.abort());
		await refocus(page);
		await expect(ui.button("Try again")).toBeVisible();
		await expect(hidden).toHaveCount(0);
		await page.unroute(pattern);
		await ui.button("Try again").click();
		await expect(hidden.first()).toBeVisible();
	};
	await tool("Find a phrase");
	await page.getByLabel("Word, phrase or year").fill("hosting");
	await ui.button("Check pages").click();
	const found = page.getByRole("heading", { name: /2 pages mention “hosting”/ });
	await expect(found).toBeVisible();
	await drop(status, found);

	await findLinks(s);
	await drop(status, page.getByRole("heading", { name: "2 entries could link to “Hosting”" }));

	await tool("Ask about your site");
	await ui.button("Where do we mention backups?").click();
	const log = page.getByRole("log", { name: "Conversation" });
	await expect(log).toContainText("Where do we mention backups?");
	await expect(page.getByText("Checking the site…")).toHaveCount(0);
	await page.getByRole("textbox", { name: "Question" }).fill("Where do we mention our team?");
	await drop(assistant, log);
	await expect(log).toContainText("Where do we mention backups?");
	await expect(page.getByRole("textbox", { name: "Question" })).toHaveValue("Where do we mention our team?");
	expected(/ERR_FAILED/);
	expect(issues).toEqual([]);
});

test("a question on its way is answered even if you look at another screen", async ({ page }) => {
	const { ui, tool, control, session, paths, issues } = await open(page);
	const waiting = Promise.withResolvers();
	control.held = waiting.promise;
	await tool("Ask about your site");
	await page.getByRole("textbox", { name: "Question" }).fill("Where do we mention hosting?");
	await ui.button("Send").click();
	await expect(page.getByText("Checking the site…")).toBeVisible();
	await ui.tab("Overview").click();
	await tool("Ask about your site");
	await expect(page.getByText("Checking the site…")).toBeVisible();
	await ui.tab("Overview").click();
	waiting.resolve();
	await tool("Ask about your site");
	const log = page.getByRole("log", { name: "Conversation" });
	await expect(log).toContainText("Where do we mention hosting?");
	await expect(log).toContainText("About");
	expect(paths.filter((path) => path === "assistant/site")).toHaveLength(1);

	// A different account starts with none of it, even if an answer was still coming.
	const late = Promise.withResolvers();
	control.held = late.promise;
	await page.getByRole("textbox", { name: "Question" }).fill("Where do we mention backups?");
	await ui.button("Send").click();
	await expect(page.getByText("Checking the site…")).toBeVisible();
	session.user = { ...editor, id: "someone-else" };
	await refocus(page);
	late.resolve();
	await tool("Ask about your site");
	await expect(page.getByRole("textbox", { name: "Question" })).toHaveValue("");
	await expect(log).toHaveCount(0);
	expect(issues).toEqual([]);
});

test("every suggestion works when someone types it instead", async ({ page }) => {
	const { ui, tool, issues } = await open(page);
	await tool("Ask about your site");
	const log = page.getByRole("log", { name: "Conversation" });
	const box = page.getByRole("textbox", { name: "Question" });
	const suggestions = ["Where do we mention backups?", "Which articles could link to Hosting?", "Does our copy match the approved wording?"];
	for (const [i, text] of suggestions.entries()) {
		await expect(ui.button(text)).toBeVisible();
		await box.fill(text);
		await box.press("Enter");
		await expect(log.locator(".ms-turn")).toHaveCount(i + 1);
		await expect(page.getByText("Checking the site…")).toHaveCount(0);
		await expect(log.locator(".ms-turn").last()).not.toContainText(/isn’t connected|can’t make changes|Ask about a phrase/);
	}
	await box.fill("Find places to add links to Hosting");
	await box.press("Enter");
	await expect(log.locator(".ms-turn")).toHaveCount(4);
	await expect(log.locator(".ms-turn").last()).not.toContainText("can’t make changes");
	expect(issues).toEqual([]);
});

test("a short destination list keeps its warning", async ({ page }) => {
	const { ui, tool, control, issues } = await open(page);
	control.missing = 3;
	await tool("Find places to add links");
	await ui.button("Load published destinations").press("Enter");
	const warning = page.getByText("Partial destination list. Some published entries may be missing.");
	await expect(warning).toBeVisible();
	// The button that loaded the list is gone, so the keyboard moves on to what's next.
	await expect(page.getByRole("combobox", { name: "Destination" })).toBeFocused();
	await ui.tab("Overview").click();
	await tool("Find places to add links");
	await expect(warning).toBeVisible();
	expect(issues).toEqual([]);
});

test("a shared theme link still opens if you look at another screen first", async ({ page }) => {
	const held = Promise.withResolvers();
	await page.route("**/abilities/studio/get-theme/run", async (route) => {
		await held.promise;
		await route.fallback();
	});
	const { ui, tool, issues } = await open(page, { start: "?studioPreview=not-a-theme" });
	await expect(ui.heading("Customize theme")).toBeVisible();
	await ui.tab("Overview").click();
	held.resolve();
	await tool("Customize theme");
	await expect(page.getByText("Invalid preview link. Showing the current theme.")).toBeVisible();
	expect(issues.filter((issue) => !/sandboxed/.test(issue))).toEqual([]);
});

// A Workers AI account that answers from memory.
const other = "@cf/test/other";
const account = (run = async () => ({ response: { ok: true } })) => ({
	run,
	models: async () =>
		[defaultModel, other].map((name) => ({ name, task: { name: "Text Generation" }, tags: ["JSON Mode"], properties: [], source: 1 })),
	schema: async () => ({
		input: {
			properties: {
				messages: { type: "array" },
				response_format: { properties: { type: { enum: ["json_schema"] }, json_schema: {} } },
				max_tokens: { type: "integer" },
			},
		},
	}),
});
const settings = "?studioView=settings&studioPage=ai";

test("turning AI off and on says what happens to shared AI, before it's saved", async ({ page }) => {
	const site = installed("full", studio, { full: { getAI: async () => account() } });
	await site.activate();
	const { issues } = await mount(page, { kind: "full", site, start: settings });
	const ui = view(page);
	const toggle = page.getByRole("switch", { name: "Enable Workers AI" });
	await expect(ui.heading("Shared AI is on")).toBeVisible();
	await toggle.click();
	await expect(page.getByText("Saving this also stops shared AI for every plugin, until you turn AI back on.")).toBeVisible();
	await ui.button("Save settings").click();
	await expect(page.getByText(/Settings saved/)).toBeVisible();
	expect((await site.status()).activeModel).toBe(null);
	await toggle.click();
	await expect(page.getByText(`Saving this turns shared AI back on with ${defaultModel}.`, { exact: false })).toBeVisible();
	await ui.button("Save settings").click();
	await expect(ui.heading("Shared AI is on")).toBeVisible();
	expect((await site.status()).activeModel).toBe(defaultModel);
	expect(issues).toEqual([]);
});

test("going back to an earlier default says that it turns shared AI back on", async ({ page }) => {
	const site = installed("full", studio, { full: { getAI: async () => account() } });
	await site.activate();
	const { issues } = await mount(page, { kind: "full", site, start: settings });
	const ui = view(page);
	const model = page.getByRole("region", { name: "Default model", exact: true });
	const toggle = page.getByRole("switch", { name: "Enable Workers AI" });
	const resumes = page.getByText(`Saving this turns shared AI back on with ${defaultModel}.`, { exact: false });
	const shared = ui.region("Shared AI");
	const active = async () => (await site.status()).activeModel;
	async function save() {
		await ui.button("Save settings").click();
		await expect(page.getByText(/Settings saved/)).toBeVisible();
	}
	async function useOther() {
		await model.getByRole("button", { name: "Browse models" }).click();
		await ui.button("Choose " + other).press("Enter");
		await expect(model).toContainText(other);
	}
	await useOther();
	await expect(page.getByText("Saving this turns off shared AI.", { exact: false })).toBeVisible();
	await save();
	expect(await active()).toBe(null);
	await expect(resumes).toHaveCount(0);
	// Back to the model that was tested and turned on before.
	await ui.button("Use the site’s own default").click();
	await expect(resumes).toContainText("your plugins can use it without a new test, and each use may be billed.");
	await expect(shared).toContainText("Saving your changes turns shared AI back on, without a new test.");
	await expect(shared).not.toContainText("Then you can test");
	await save();
	await expect(ui.heading("Shared AI is on")).toBeVisible();
	expect(await active()).toBe(defaultModel);

	// With the switch as well, only the model that was approved comes back.
	await useOther();
	await toggle.click();
	await save();
	await toggle.click();
	await expect(ui.button("Save settings")).toBeEnabled();
	await expect(page.getByText(/turns shared AI back on|shared AI was on/)).toHaveCount(0);
	await toggle.click();
	await ui.button("Restore defaults").click();
	await expect(toggle).toBeChecked();
	await expect(resumes).toBeVisible();
	await toggle.click();
	await expect(page.getByText(/turns shared AI back on|shared AI was on/)).toHaveCount(0);
	await toggle.click();
	await save();
	expect(await active()).toBe(defaultModel);
	expect(issues).toEqual([]);
});

// The page can be ahead of the server: a save went through, and what it did to shared AI isn't known yet.
for (const answer of ["is slow", "fails"])
	test(`when checking shared AI ${answer}, saving never says the opposite of what it does`, async ({ page }) => {
		const site = installed("full", studio, { full: { getAI: async () => account() } });
		await site.activate();
		await mount(page, { kind: "full", site, start: settings });
		const ui = view(page);
		const model = ui.region("Default model");
		const toggle = page.getByRole("switch", { name: "Enable Workers AI" });
		const wrong = page.getByText(/Saving this (also )?(turns off|stops) shared AI|Then you can test/);
		const maybe = page.getByText("Shared AI hasn’t been checked since these settings were saved.", { exact: false });
		const active = async () => (await site.status()).activeModel;
		async function save() {
			await ui.button("Save settings").click();
			await expect(page.getByText(/Settings saved/)).toBeVisible();
		}
		await expect(ui.heading("Shared AI is on")).toBeVisible();
		const gate = Promise.withResolvers();
		await page.route("**/model-studio/connections", async (route) => {
			if (answer === "fails") return route.abort();
			await gate.promise;
			await route.fallback().catch(() => {});
		});
		// Another default, and straight back.
		await model.getByRole("button", { name: "Browse models" }).click();
		await ui.button("Choose " + other).press("Enter");
		await save();
		expect(await active()).toBe(null);
		await ui.button("Restore defaults").click();
		await expect(maybe).toContainText(`If it was on before with ${defaultModel}, saving this turns shared AI back on without a new test`);
		await expect(wrong).toHaveCount(0);
		await save();
		expect(await active()).toBe(defaultModel);
		// Off, and straight back on.
		await toggle.click();
		await expect(maybe).toContainText("If it’s on, saving this stops it for every plugin");
		await save();
		expect(await active()).toBe(null);
		await toggle.click();
		await expect(maybe).toContainText("saving this turns shared AI back on without a new test");
		await expect(wrong).toHaveCount(0);
		await save();
		expect(await active()).toBe(defaultModel);
		await expect(ui.heading("Shared AI is on")).toHaveCount(0);
		await page.unroute("**/model-studio/connections");
		gate.resolve();
		if (answer === "fails") await ui.region("Shared AI").getByRole("button", { name: "Try again" }).click();
		await expect(ui.heading("Shared AI is on")).toBeVisible();
		await expect(maybe).toHaveCount(0);
	});

test("getting a new test ready says that it removes the earlier approval", async ({ page }) => {
	const site = installed("full", studio, { full: { getAI: async () => account() } });
	await site.activate();
	const { paths } = await mount(page, { kind: "full", site, start: settings });
	const ui = view(page);
	const shared = ui.region("Shared AI");
	const removes = "Getting this test ready removes that approval, so going back to it would need a new test";
	await ui.region("Default model").getByRole("button", { name: "Browse models" }).click();
	await ui.button("Choose " + other).press("Enter");
	await ui.button("Save settings").click();
	await expect(shared).toContainText(`${defaultModel} was tested and turned on before. ${removes}`);
	expect((await site.status()).pausedModel).toBe(defaultModel);
	// The advanced controls can remove it too, so they say the same.
	await page.getByText("Advanced connection controls").click();
	await expect(page.getByText("Connecting again removes that approval", { exact: false })).toBeVisible();
	// Coming from a tool, setup starts by itself. Not when that would cost something nobody has mentioned.
	await ui.tab("Tools").click();
	await ui.row("Generate FAQs").click();
	await ui.button("Set up shared AI").first().click();
	await expect(page.getByText(removes, { exact: false })).toBeVisible();
	expect(paths.filter((path) => /connections\/(enable|select|review)/.test(path))).toEqual([]);
	expect((await site.status()).pausedModel).toBe(defaultModel);
});

test("a model test waits for an access check that's still going", async ({ page }) => {
	const sent = [];
	const site = installed("full", studio, {
		full: { getAI: async () => account(async () => (sent.push("test"), { response: {} })) },
	});
	await mount(page, { kind: "full", site, start: settings });
	const ui = view(page);
	const writing = ui.region("Writing");
	for (const passes of [false, true]) {
		await writing.getByRole("button", { name: "Test model" }).click();
		const gate = Promise.withResolvers();
		await page.route("**/model-studio/playground", async (route) => {
			await gate.promise;
			await (passes ? route.fallback() : route.abort());
		});
		await refocus(page);
		await ui.button("Run test").press("Enter");
		await expect(page.getByRole("dialog")).toHaveCount(0);
		await page.waitForTimeout(300);
		expect(sent).toEqual([]);
		gate.resolve();
		if (!passes) {
			await expect(ui.button("Try again")).toBeVisible();
			await page.unroute("**/model-studio/playground");
			await ui.button("Try again").click();
			await expect(page.getByText("Your access couldn’t be checked, so nothing was sent.", { exact: false })).toBeVisible();
			expect(sent).toEqual([]);
		} else await expect.poll(() => sent.length).toBe(1);
	}
});

for (const late of [true, false])
	test(`an answer to an old check, ${late ? "after" : "before"} getting back in, never sends a model test`, async ({ page }) => {
		const calls = [];
		const site = installed("full", studio, {
			full: { getAI: async () => account(async () => (calls.push("test"), { response: { ok: true } })) },
		});
		const { paths } = await mount(page, { kind: "full", site, start: settings });
		const ui = view(page);
		const sent = () => paths.filter((path) => path === "settings/ai/test").length;
		const open = () => ui.region("Writing").getByRole("button", { name: "Test model" }).click();
		await open();
		await overlap(page, () => ui.button("Run test").press("Enter"), late);
		await expect(page.getByText("Your access couldn’t be checked, so nothing was sent.", { exact: false })).toBeVisible();
		await expect(page.getByRole("dialog")).toHaveCount(0);
		expect([sent(), calls.length]).toEqual([0, 0]);
		await open();
		await ui.button("Run test").press("Enter");
		await expect.poll(() => calls.length).toBe(1);
		expect(sent()).toBe(1);
	});

test("a model test can't be sent once access couldn't be checked", async ({ page }) => {
	const sent = [];
	const site = installed("full", studio, {
		full: { getAI: async () => account(async () => (sent.push("test"), { response: {} })) },
	});
	await mount(page, { kind: "full", site, start: settings });
	const ui = view(page);
	const writing = page.getByRole("region", { name: "Writing", exact: true });
	const dialog = page.getByRole("dialog");
	for (const name of ["Test model", "Change"]) {
		await writing.getByRole("button", { name }).click();
		await expect(dialog).toBeVisible();
		await page.route("**/model-studio/playground", (route) => route.abort());
		await refocus(page);
		await expect(page.getByText("Your work is hidden until your access is checked.", { exact: false })).toBeVisible();
		await expect(dialog).toHaveCount(0);
		await expect(ui.button("Try again")).toBeVisible();
		for (let i = 0; i < 4; i++) {
			await page.keyboard.press("Tab");
			await page.keyboard.press("Enter");
		}
		await page.unroute("**/model-studio/playground");
		await ui.button("Try again").click();
		await expect(writing).toBeVisible();
		await expect(dialog).toHaveCount(0);
	}
	expect(sent).toEqual([]);
	// It's still possible to start again and decide afresh.
	await writing.getByRole("button", { name: "Test model" }).click();
	await ui.button("Run test").press("Enter");
	await expect.poll(() => sent.length).toBe(1);
});

test("without the SDK, turning AI back on says nothing about sharing it", async ({ page }) => {
	const site = installed("full", undefined, { full: { getAI: async () => account() } });
	await mount(page, { kind: "full", site, start: settings });
	const ui = view(page);
	const toggle = page.getByRole("switch", { name: "Enable Workers AI" });
	await toggle.click();
	await ui.button("Save settings").click();
	await expect(page.getByText(/Settings saved/)).toBeVisible();
	await toggle.click();
	await expect(ui.button("Save settings")).toBeEnabled();
	await expect(page.getByText(/shared AI was on|turns shared AI back on/)).toHaveCount(0);
});

test("settings hold you back only for a save or a paid test, and say why", async ({ page }) => {
	const models = Promise.withResolvers();
	const tested = Promise.withResolvers();
	const site = installed("full", studio, {
		full: {
			getAI: async () =>
				account(async () => {
					await tested.promise;
					return { response: {} };
				}),
		},
	});
	await page.route("**/settings/ai/models", async (route) => {
		await models.promise;
		await route.fallback();
	});
	await mount(page, { kind: "full", site, start: settings });
	const ui = view(page);
	// Reading the model list is no reason to stay.
	await expect(page.getByRole("switch", { name: "Enable Workers AI" })).toBeVisible();
	await ui.tab("Overview").click();
	await expect(ui.heading("Connect AI once. Build capabilities anywhere in EmDash.")).toBeVisible();
	models.resolve();
	await ui.tab("Settings").click();
	await ui.row("Connection and models").click();
	await page.getByRole("region", { name: "Writing", exact: true }).getByRole("button", { name: "Test model" }).click();
	// Without EmDash's own styles, this dialog's backdrop sits on top of its buttons.
	await ui.button("Run test").press("Enter");
	await ui.tab("Overview").click();
	const question = page.getByRole("dialog", { name: "Leave while a model is being tested?" });
	await expect(question).toContainText("The test still finishes and may be billed.");
	await question.getByRole("button", { name: "Stay" }).click();
	await expect(page.getByRole("switch", { name: "Enable Workers AI" })).toBeVisible();
	await ui.tab("Overview").click();
	await question.getByRole("button", { name: "Leave" }).click();
	await expect(ui.heading("Connect AI once. Build capabilities anywhere in EmDash.")).toBeVisible();
	tested.resolve();
});

test("one failed AI check doesn't turn generating off for the visit", async ({ page }) => {
	const site = installed("full", studio, { full: { getAI: async () => account() } });
	let down = true;
	const { expected, issues } = await mount(page, {
		kind: "full",
		site,
		start: "?studioView=tools&studioPage=write",
		answer: ({ url }) =>
			down && url.pathname.endsWith("ai/status")
				? { status: 503, json: { success: false, error: { code: "STUDIO_FAILED", message: "Studio could not complete this request." } } }
				: null,
	});
	const ui = view(page);
	await page.getByLabel("Article brief").fill("Our new opening hours");
	await expect(page.getByText("The AI connection couldn’t be checked.", { exact: false })).toBeVisible();
	await expect(ui.button("Generate post")).toBeDisabled();
	// Trying again and failing again is worth saying.
	await ui.button("Check again").click();
	await expect(page.getByText("The AI connection still couldn’t be checked.", { exact: false })).toBeVisible();
	down = false;
	await ui.button("Check again").click();
	await expect(ui.button("Generate post")).toBeEnabled();
	await expect(page.getByLabel("Article brief")).toHaveValue("Our new opening hours");
	expected(/Failed to load resource/);
	expect(issues).toEqual([]);
});

test("the Playground shows how an ability is declared, as the old Abilities tab did", async ({ page }) => {
	await mount(page, { kind: "full", services: studio, start: "?studioView=playground&ability=studio/apply-theme" });
	const contract = page.getByRole("region", { name: "Contract" });
	await expect(contract).toContainText("destructive, so an assistant should ask first");
	await page.goto(page.url().replace("apply-theme", "get-theme"));
	await expect(contract).toContainText("readonly, idempotent");
});
