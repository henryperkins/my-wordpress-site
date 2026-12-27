import { z } from "zod";
import { defineAbility, defineExtension } from "emdash-studio/sdk";
import { defineWorkflow } from "emdash-studio/workflows";
import { faq, studio } from "../../plugins/emdash-studio/tests/workflow-fixture.mjs";
import { brief, choice, draft, expect, focus, kept, own, test, words } from "./studio-fixtures.mjs";
import { admin, editor, home, installed, mount, providerFor, view } from "./studio-harness.mjs";

// What happens when a person makes a mistake, a colleague gets there first, or something fails halfway.
// Nothing typed or paid for may be lost, and every message has to be true.
const colleague = { id: "colleague", role: 50 };
const settings = "?studioView=settings&studioPage=ai";
const alert = (page) => page.getByRole("alert");
const refusal = (status, code, message = "The workflow could not continue.") => ({
	status,
	json: { success: false, error: { code, message } },
});

// An install whose AI provider writes down every request, because each one may be billed.
function paying(extra = {}, kind = "platform") {
	const paid = [];
	const site = installed(kind, {
		...studio,
		provider: providerFor(kind, {
			async generateObject({ ability }) {
				paid.push(ability);
				return { value: ability === faq.name ? faq.playground.examples[0].output : { ok: true } };
			},
		}),
		...extra,
	});
	const status = (user = admin) => site.call("connections", {}, user);
	const act = async (op, args = {}, user = admin) =>
		site.call("connections/" + op, { revision: (await status(user)).revision, ...args }, user);
	async function pass(model, user = admin) {
		if (!(await status(user)).enabled) await act("enable", {}, user);
		await act("select", { model }, user);
		const { reviewedAt, reviewKey } = await act("review", {}, user);
		await act("test", { reviewedAt, reviewKey, confirmed: true }, user);
	}
	return { site, paid, status, act, pass };
}

const plain = {
	contractVersion: 1,
	description: "Works on text.",
	permission: "plugins:read",
	input: z.strictObject({ text: z.string().min(1) }),
	output: z.strictObject({ text: z.string() }),
	execute: ({ input }) => input,
};
const ability = (name, more) =>
	defineAbility({ ...plain, name: "shop/" + name, label: name, playground: { enabled: true, examples: [] }, ...more });
const shop = (...abilities) => defineExtension({ id: "shop", name: "Shop", version: "1.0.0", abilities });
const one = (name, step, more) =>
	defineWorkflow({ name: "shop/" + name, version: "1.0.0", label: name, description: "One step.", input: plain.input, output: plain.output, ...more })
		.step("only", step, { map: ({ input }) => input })
		.finish(({ steps }) => steps.only);

test.describe("two administrators", () => {
	test("a colleague's passed test is offered, never thrown away", async ({ page }) => {
		const { site, paid, status, pass } = paying();
		await pass("one", colleague);
		await mount(page, { site });
		const ui = view(page);
		await expect(page.getByText("Another administrator tested the model. They can turn it on for this site.")).toBeVisible();
		await ui.tab("Tools").click();
		await ui.row("Generate FAQs").click();
		await ui.button("Set up shared AI").click();
		const setup = ui.region("Shared AI");
		await expect(setup).toContainText("Another administrator tested one, and only they can use that test to turn it on.");
		await expect(setup).toContainText("Getting it ready removes theirs, and sending it may be billed.");
		await ui.button("Not now").click();
		expect((await status(colleague)).canActivate).toBe(true);
		expect(paid).toHaveLength(1);
		// Taking over is a choice of its own.
		await ui.button("Set up shared AI").click();
		await ui.button("Run my own test").click();
		await expect(ui.region("Send a short test?")).toBeVisible();
		expect((await status(colleague)).canActivate).toBe(false);
	});

	test("a passed test is never paid for twice", async ({ page }) => {
		const { site, paid, pass } = paying({ defaultModel: "one" });
		const { expected, issues } = await mount(page, { site, start: draft });
		const ui = view(page);
		const setup = ui.region("Shared AI");
		await ui.button("Set up shared AI").click();
		// The server runs the test and saves it. The answer never arrives, and then nothing does.
		let down = true;
		await page.route("**/connections/test", async (route) => {
			await site.call("connections/test", JSON.parse(route.request().postData()));
			await route.abort();
		});
		await page.route("**/connections", (route) => (down ? route.abort() : route.fallback()));
		await ui.button("Send test").click();
		await expect(setup.getByRole("alert")).toContainText("it’s not clear whether the request arrived");
		down = false;
		await setup.getByRole("button", { name: /Set up shared AI|Try again/ }).click();
		await expect(setup).toContainText("Step 2 of 2: turn it on for this site");
		expect(paid).toEqual(["studio/model-test"]);
		await ui.button("Turn on for this site").click();
		await expect(ui.button("Review and send")).toBeVisible();

		// The same goes for a test this person finished in another tab.
		await site.action("disable");
		await ui.tab("Overview").click();
		await ui.tab("Tools").click();
		await ui.row("Generate FAQs").click();
		await expect(ui.button("Set up shared AI")).toBeVisible();
		await pass("one");
		await ui.button("Set up shared AI").click();
		await expect(setup).toContainText("one passed its test");
		expect(paid).toHaveLength(2);
		expected(/ERR_FAILED/);
		expect(issues).toEqual([]);
	});

	test("a decision only ever covers what's on screen", async ({ page }) => {
		const { site, paid, status, act, pass } = paying({ defaultModel: "one" });
		await pass("one");
		await mount(page, { site, start: settings });
		const ui = view(page);
		const setup = ui.region("Shared AI");
		await expect(setup).toContainText("one passed its test");
		await pass("two");
		await ui.button("Turn on for this site").click();
		await expect(setup.getByRole("alert")).toContainText("Shared AI changed while you were here, so nothing was sent or turned on.");
		await expect(setup).toContainText("two passed its test");
		expect((await status()).activeModel).toBe(null);
		await ui.button("Turn on for this site").click();
		await expect(ui.heading("Shared AI is on")).toBeVisible();
		expect((await status()).activeModel).toBe("two");
		// Turning it off is no different.
		await act("disable", {}, colleague);
		await pass("one", colleague);
		await act("activate", {}, colleague);
		await ui.button("Turn off").click();
		await page.getByRole("dialog").getByRole("button", { name: "Turn off" }).click();
		await expect(setup.getByRole("alert")).toContainText("Shared AI changed while you were here");
		expect((await status()).activeModel).toBe("one");
		expect(paid).toHaveLength(3);
	});

	test("a colleague's change stops a test without clearing what you typed", async ({ page }) => {
		const { site, paid, act } = paying({ defaultModel: "one" });
		await mount(page, { site, start: draft });
		const ui = view(page);
		await ui.text("Content").fill(own);
		await ui.button("Set up shared AI").click();
		await expect(ui.region("Send a short test?")).toBeVisible();
		await act("select", { model: "two" }, colleague);
		await ui.button("Send test").click();
		await expect(ui.region("Shared AI").getByRole("alert")).toContainText("Shared AI changed, so this test doesn’t count.");
		await expect(ui.text("Content")).toHaveValue(own);
		expect(paid).toEqual([]);
	});

	test("a test that was already sent never reads as nothing sent", async ({ page }) => {
		const answer = Promise.withResolvers();
		const sent = [];
		const { site, act } = paying({
			defaultModel: "one",
			provider: providerFor("platform", {
				async generateObject({ ability }) {
					sent.push(ability);
					await answer.promise;
					return { value: { ok: true } };
				},
			}),
		});
		await mount(page, { site, start: settings });
		const ui = view(page);
		await ui.button("Set up shared AI").click();
		await ui.button("Send test").click();
		await expect.poll(() => sent.length).toBe(1);
		await act("select", { model: "two" }, colleague);
		answer.resolve();
		const problem = ui.region("Shared AI").getByRole("alert");
		await expect(problem).toContainText("If it had already been sent, it may be billed.");
		await expect(problem).not.toContainText("nothing was sent");
	});
});

test.describe("shared AI setup", () => {
	test("every state can be closed, and says what's true", async ({ page }) => {
		const ui = view(page);
		await mount(page, { services: { ...studio, provider: undefined }, start: draft });
		await ui.button("Set up shared AI").click();
		await expect(ui.region("Shared AI")).toContainText("This site has no AI provider yet.");
		await ui.button("Not now").click();
		await expect(ui.button("See an example answer")).toBeVisible();
	});

	test("no usable model leaves a way to look again", async ({ page }) => {
		const base = providerFor("platform");
		let usable = false;
		const listModels = async () => {
			const listed = await base.listModels();
			return { ...listed, models: listed.models.map((item) => ({ ...item, structuredOutput: usable ? item.structuredOutput : "none" })) };
		};
		await mount(page, { services: { ...studio, provider: { ...base, listModels } }, start: settings });
		const ui = view(page);
		const setup = ui.region("Shared AI");
		await setup.getByRole("button", { name: "Find models" }).click();
		await expect(setup).toContainText("listed no model that these abilities can use");
		usable = true;
		await setup.getByRole("button", { name: "Find models again" }).click();
		await expect(setup.getByLabel("Model")).toBeVisible();
	});

	test("a check that fails never keeps saying AI is on", async ({ page }) => {
		const { site, act, pass } = paying({ defaultModel: "one" });
		await pass("one");
		await act("activate");
		await mount(page, { site });
		const ui = view(page);
		const list = page.getByRole("list", { name: "Status" });
		await expect(list).toContainText("one, on for your plugins");
		await act("disable", {}, colleague);
		await page.route("**/connections", (route) => route.fulfill(refusal(500, "STUDIO_FAILED")));
		await ui.tab("Settings").click();
		await expect(ui.row("Connection and models")).toHaveAccessibleDescription(/Couldn’t check$/);
		await ui.tab("Overview").click();
		await expect(list).toContainText("Couldn’t check");
		await expect(list).not.toContainText("on for your plugins");
	});

	test("full: a paid test isn't offered while there's something to save, and off isn't connected", async ({ page }) => {
		await mount(page, { kind: "full", services: studio, start: settings });
		const ui = view(page);
		await ui.button("Set up shared AI").click();
		await expect(ui.button("Send test")).toBeVisible();
		await page.getByRole("switch", { name: "Enable Workers AI" }).click();
		await expect(ui.region("Shared AI")).toContainText("Save your changes first.");
		await expect(ui.button("Send test")).toHaveCount(0);
		await ui.button("Save settings").click();
		await expect(page.getByText(/Settings saved/)).toBeVisible();
		await ui.tab("Overview").click();
		await expect(page.getByRole("list", { name: "Status" })).toContainText("Workers AI, turned off for this site");
	});

	test("full: an open approval doesn't outlive a change to the settings around it", async ({ page }) => {
		const { site, paid } = paying({}, "full");
		await mount(page, { kind: "full", site, start: settings });
		const ui = view(page);
		await ui.button("Set up shared AI").click();
		await expect(ui.region("Send a short test?")).toBeVisible();
		const toggle = page.getByRole("switch", { name: "Enable Workers AI" });
		await toggle.click();
		await expect(ui.region("Send a short test?")).toHaveCount(0);
		await toggle.click();
		await expect(ui.button("Set up shared AI")).toBeVisible();
		await expect(ui.region("Send a short test?")).toHaveCount(0);
		expect(paid).toEqual([]);
	});

	for (const kind of ["platform", "full"])
		test(`${kind}: turning shared AI off says exactly what stops`, async ({ page }) => {
			const site = installed(kind, studio);
			await site.activate();
			await mount(page, { kind, site, start: settings });
			const ui = view(page);
			await ui.button("Turn off").click();
			const question = page.getByRole("dialog", { name: "Turn off shared AI?" });
			await expect(question).toContainText("Every registered ability, workflow and plugin stops using this model");
			const own = question.getByText("Model Studio’s own tools keep using AI until you turn it off for the whole site.", { exact: false });
			await expect(own).toHaveCount(kind === "full" ? 1 : 0);
		});

	test("a check that failed doesn't keep saying it's checking, or guess at a setup", async ({ page }) => {
		await mount(page, {
			services: { ...studio, provider: providerFor("platform", { transport: "rest" }) },
			start: "?studioView=settings&studioPage=data",
			answer: ({ url }) => (url.pathname.endsWith("/connections") ? refusal(500, "STUDIO_FAILED") : null),
		});
		const ui = view(page);
		await expect(page.getByText("Couldn’t check", { exact: true })).toBeVisible();
		await ui.tab("Settings").click();
		await ui.row("Connection and models").click();
		await page.locator("summary").getByText("Advanced connection controls").click();
		await expect(ui.button("Recheck")).toBeVisible();
		await expect(ui.heading("Set up the server connection")).toHaveCount(0);
	});

	test("another provider's route is never called Cloudflare's", async ({ page }) => {
		const site = installed("platform", { ...studio, provider: providerFor("platform", { transport: "rest" }) });
		await mount(page, { site, start: "?studioView=settings&studioPage=data" });
		await expect(page.getByText("From your site’s server (rest)")).toBeVisible();
		await expect(page.getByText(/Cloudflare/)).toHaveCount(0);
	});
});

test.describe("forms", () => {
	const got = [];
	const tidy = ability("tidy", {
		label: "Tidy text",
		input: z.strictObject({
			text: z.string().min(1),
			remove_links: z.boolean().default(true),
			limit: z.number().int().min(1).max(9).default(3),
			source: z.strictObject({ city: z.string().min(1) }).optional(),
		}),
		output: z.strictObject({ removed: z.boolean() }),
		execute: ({ input }) => {
			got.push(input);
			return { removed: input.remove_links };
		},
	});

	test("a box that's on by default looks on, and an emptied group is left out", async ({ page }) => {
		await mount(page, { services: { extensions: [shop(tidy)] }, start: "?studioView=tools&ability=shop/tidy" });
		const ui = view(page);
		const box = page.getByRole("checkbox", { name: "Remove links" });
		await ui.text("Text").fill("hello");
		await expect(box).toBeChecked();
		await expect(page.getByText("Optional. Left empty, this uses 3.")).toBeVisible();
		await ui.text("City").fill("Chicago");
		await ui.text("City").fill("");
		await ui.button("Run").click();
		await expect(ui.region("Result")).toContainText("Removed: Yes");
		expect(got.at(-1)).toEqual({ text: "hello", remove_links: true, limit: 3 });
		await box.uncheck();
		await ui.button("Run").click();
		await expect(ui.region("Result")).toContainText("Removed: No");
		// The developer's view shows the same box the same way.
		await page.getByRole("link", { name: "Open in the Playground" }).click();
		await expect(box).not.toBeChecked();
		await page.getByRole("button", { name: "Omit Remove links" }).click();
		await expect(box).toBeChecked();
	});

	test("a group shows only what's sent, and can be left out again", async ({ page }) => {
		const sent = [];
		const grouped = ability("grouped", {
			label: "Grouped",
			input: z.strictObject({
				text: z.string().min(1),
				style: z.strictObject({ polite: z.boolean().default(true), city: z.string().min(1) }).optional(),
				page: z.strictObject({ size: z.string().default("big") }).default({ size: "big" }),
				note: z.string().min(3).optional(),
			}),
			output: z.strictObject({ done: z.boolean() }),
			execute: ({ input }) => {
				sent.push(input);
				return { done: true };
			},
		});
		await mount(page, { services: { extensions: [shop(grouped)] }, start: "?studioView=tools&ability=shop/grouped" });
		const ui = view(page);
		const polite = page.getByRole("checkbox", { name: "Polite" });
		const page_ = { size: "big" };
		await ui.text("Text").fill("hello");
		await expect(page.getByText("[object")).toHaveCount(0);
		// Left alone, the group isn't sent, so its box doesn't claim to be on.
		await expect(polite).not.toBeChecked();
		await ui.button("Run").click();
		await expect(ui.region("Result")).toContainText("Done: Yes");
		expect(sent.at(-1)).toEqual({ text: "hello", page: page_ });
		// In use, it shows the default that goes with it.
		await ui.text("City").fill("Chicago");
		await expect(polite).toBeChecked();
		await ui.button("Run").click();
		await expect.poll(() => sent.length).toBe(2);
		expect(sent.at(-1)).toEqual({ text: "hello", page: page_, style: { city: "Chicago", polite: true } });
		// Emptied, it's left out by itself. Started by accident, it can be left out by hand.
		await ui.text("City").fill("");
		await expect(polite).not.toBeChecked();
		await polite.check();
		await polite.uncheck();
		await ui.button("Run").click();
		await expect(alert(page)).toContainText("This field is required.");
		await ui.button("Leave out Style").click();
		await ui.button("Run").click();
		await expect.poll(() => sent.length).toBe(3);
		expect(sent.at(-1)).toEqual({ text: "hello", page: page_ });
		// The Playground keeps an emptied field, so it says how to leave that one out.
		await page.getByRole("link", { name: "Open in the Playground" }).click();
		await ui.text("Note").fill("abc");
		await ui.text("Note").fill("");
		await ui.button("Validate input").click();
		await expect(page.getByText("Enter at least 3 characters, or leave this out.", { exact: false })).toBeVisible();
	});
});

test.describe("failures", () => {
	test("refusing one input isn't losing access", async ({ page }) => {
		const guarded = ability("translate", { label: "Translate", canExecute: ({ input }) => !input.text.includes("draft") });
		const { session } = await mount(page, { services: { extensions: [...studio.extensions, shop(guarded)] }, start: words });
		const ui = view(page);
		await ui.text("Text").fill(own);
		await ui.button("Run").click();
		await expect(ui.region("Result")).toContainText("Words: 13");
		await ui.tab("Tools").click();
		await ui.row("Translate").click();
		await ui.text("Text").fill("This is a draft.");
		await ui.button("Run").click();
		await expect(ui.region("Result")).toContainText("This wasn’t allowed.");
		await expect(ui.text("Text")).toHaveValue("This is a draft.");
		await ui.tab("Runs").click();
		await expect(page.getByRole("list", { name: "This visit" }).getByRole("listitem")).toHaveCount(2);
		// Real loss of access still clears everything, however it shows itself.
		await ui.tab("Tools").click();
		await ui.row("Translate").click();
		session.user = { id: "someone", role: 20 };
		await ui.button("Run").click();
		await expect(alert(page)).toContainText("Access changed.");
		await expect(ui.text("Text")).toHaveCount(0);
	});

	test("AI is blamed, and a charge suggested, only when AI answered", async ({ page }) => {
		const broken = ability("count", { label: "Count", execute: () => ({ text: 3 }) });
		const tight = ability("short", { label: "Short", input: z.strictObject({ text: z.string().max(20) }) });
		const services = {
			extensions: [shop(broken, tight)],
			workflows: { definitions: [one("bad-answer", broken), one("too-long", tight)], pure: [broken, tight], models: [] },
		};
		await mount(page, { services, start: "?studioView=tools&ability=shop/count" });
		const ui = view(page);
		const result = ui.region("Result");
		await ui.text("Text").fill(own);
		await ui.button("Run").click();
		await expect(result).toContainText("Something in the code behind this failed.");
		await expect(result).not.toContainText(/AI|charged/);
		// The diagnostics it mentions are one step away.
		await expect(result).toContainText("Open this run, copy its diagnostics and send them to the developer of Shop.");
		await ui.button("See this run").click();
		await expect(page.getByText("Copy the diagnostics below and send them to the developer of Shop.", { exact: false })).toBeVisible();
		await page.locator("summary").getByText("Diagnostics").click();
		await expect(ui.button("Copy sanitized diagnostics")).toBeVisible();

		await ui.tab("Workflows").click();
		await ui.row("bad-answer").click();
		await ui.text("Text").fill(own);
		await ui.button("Run").click();
		await expect(result).toContainText("Stopped at step 1");
		await expect(result).not.toContainText(/AI|charged/);
		await ui.tab("Workflows").click();
		await ui.row("too-long").click();
		await ui.text("Text").fill(own);
		await ui.button("Run").click();
		await expect(result).toContainText("What this step was given doesn’t fit what it needs.");
	});

	test("a failed run never says nothing was sent until it knows", async ({ page, runs }) => {
		const { site, calls } = await runs({ answer: () => ({ unexpected: true }) });
		await mount(page, { site, start: brief });
		const ui = view(page);
		await ui.button("Museum hours").click();
		await choice(page, "Real run, within limits I set").check();
		await ui.button("Review and start").click();
		await ui.button("Approve and start").click();
		await expect(ui.region("Result")).toContainText("Stopped at step 2");
		await expect(ui.region("What happened")).toBeVisible();
		expect(calls).toHaveLength(1);
		await expect(ui.region("Result")).not.toContainText("Nothing was sent");
		const held = Promise.withResolvers();
		await page.route("**/workflows/detail", async (route) => {
			await held.promise;
			await route.fallback();
		});
		await focus(page);
		await expect(page.getByText("Loading its steps")).toBeVisible();
		await expect(ui.region("Result")).not.toContainText("Nothing was sent");
		held.resolve();
	});

	test("no answer from AI is never called nothing sent", async ({ page, runs }) => {
		const { site, calls } = await runs({
			answer: () => {
				throw Object.assign(new Error("Unavailable"), { status: 500 });
			},
		});
		const held = Promise.withResolvers();
		await mount(page, { site, start: brief });
		const ui = view(page);
		await page.route("**/workflows/detail", async (route) => {
			await held.promise;
			await route.fallback();
		});
		await ui.button("Museum hours").click();
		await choice(page, "Real run, within limits I set").check();
		await ui.button("Review and start").click();
		await ui.button("Approve and start").click();
		// The same is true before its steps arrive and after.
		await expect(ui.region("Result")).toContainText("no answer came back");
		await expect(ui.region("Result")).not.toContainText("Nothing was sent");
		held.resolve();
		await expect(ui.region("What happened")).toBeVisible();
		await expect(ui.region("Result")).toContainText("no answer came back");
		await expect(ui.region("Result")).not.toContainText("Nothing was sent");
		expect(calls).toHaveLength(1);
	});

	test("examples that can't load don't stop a run", async ({ page }) => {
		let fail = true;
		await mount(page, {
			services: studio,
			start: brief,
			answer: ({ url }) => (fail && url.pathname.endsWith("workflows/describe") ? refusal(503, "STUDIO_FAILED") : null),
		});
		const ui = view(page);
		await expect(page.getByText("The examples couldn’t be loaded.")).toBeVisible();
		await ui.text("Text").fill(own);
		await expect(ui.button("Start test run")).toBeEnabled();
		fail = false;
		await ui.button("Try again").click();
		await expect(ui.button("Museum hours")).toBeVisible();
		await expect(ui.text("Text")).toHaveValue(own);
	});

	test("being told to reload comes with a warning that it clears your text", async ({ page, runs }) => {
		const { site } = await runs({});
		await mount(page, {
			site,
			start: brief,
			answer: ({ url }) => (url.pathname.endsWith("workflows/review-start") ? refusal(409, "PLAN_CHANGED") : null),
		});
		const ui = view(page);
		await ui.text("Text").fill(own);
		await choice(page, "Real run, ask me each time").check();
		await ui.button("Review and start").click();
		await expect(page.getByText("Copy anything you’ve typed, because reloading clears it.", { exact: false })).toBeVisible();
		await expect(page.getByText("Your text is still here")).toHaveCount(0);
	});
});

test.describe("approvals", () => {
	test("one left too long closes by itself, and nothing was sent", async ({ page }) => {
		await page.clock.install();
		const { site, paid, pass, act } = paying({ defaultModel: "one" });
		await pass("one");
		await act("activate");
		await mount(page, { site, start: draft });
		const ui = view(page);
		await ui.text("Content").fill(own);
		await ui.button("Review and send").click();
		await expect(ui.region("Ready to send?")).toBeVisible();
		await page.clock.fastForward("04:50");
		await expect(ui.region("Ready to send?")).toBeVisible();
		await page.clock.fastForward("00:15");
		await expect(ui.region("Ready to send?")).toHaveCount(0);
		await expect(alert(page)).toContainText("Five minutes passed, so this approval expired and nothing was sent.");
		await ui.tab("Runs").click();
		await expect(page.getByText("Tools and test runs you use appear here")).toBeVisible();
		expect(paid).toEqual(["studio/model-test"]);
	});

	for (const comeBack of ["returning to the window", "pressing Send"])
		test(`one that ran out while the device slept is closed by ${comeBack}`, async ({ page }) => {
			await page.clock.install();
			const { site, paid, pass, act } = paying({ defaultModel: "one" });
			await pass("one");
			await act("activate");
			await mount(page, { site, start: draft });
			const ui = view(page);
			await ui.text("Content").fill(own);
			await ui.button("Review and send").click();
			await expect(ui.region("Ready to send?")).toBeVisible();
			// Time moves on, but no timer runs.
			await page.clock.setSystemTime(Date.now() + 6 * 60 * 1000);
			if (comeBack === "pressing Send") await ui.button("Send").click();
			else await focus(page);
			await expect(ui.region("Ready to send?")).toHaveCount(0);
			await expect(alert(page)).toContainText("Five minutes passed, so this approval expired and nothing was sent.");
			expect(paid).toEqual(["studio/model-test"]);
		});

	test("a wrong clock on this device doesn't end one early", async ({ page, runs }) => {
		const { site } = await runs({});
		await page.addInitScript(() => {
			const real = Date.now.bind(Date);
			Date.now = () => real() + 6 * 60 * 1000;
		});
		await mount(page, { site, start: brief });
		const ui = view(page);
		await ui.button("Museum hours").click();
		await choice(page, "Real run, ask me each time").check();
		await ui.button("Review and start").click();
		await expect(ui.heading("Ready to start?")).toBeVisible();
		await ui.button("Start run").click();
		await ui.button("Review and send").click();
		await expect(ui.heading("Send step 2 to AI?")).toBeVisible();
	});
});

test.describe("background runs", () => {
	async function start(page, ui, text) {
		await ui.tab("Workflows").click();
		await ui.row("FAQ brief").click();
		await ui.text("Text").fill(text);
		await choice(page, "Real run, ask me each time").check();
		await ui.button("Review and start").click();
		await ui.button("Start run").click();
		await expect(ui.button("Review and send")).toBeVisible();
	}

	test("Back returns to the run that was open, and Stop stops that one", async ({ page, runs }) => {
		const { site, db } = await runs({});
		await mount(page, { site, start: brief });
		const ui = view(page);
		const [first, second] = ["First text about our library and its long opening hours.", "Second text about our museum and its short opening hours."];
		await start(page, ui, first);
		await start(page, ui, second);
		await ui.tab("Runs").click();
		const rows = page.getByRole("list", { name: "Waiting for you" }).getByRole("button");
		await expect(rows).toHaveCount(2);
		await rows.nth(1).click();
		await expect(page.getByText(first, { exact: true })).toBeVisible();
		await page.locator(".sp-back").click();
		await rows.nth(0).click();
		await expect(page.getByText(second, { exact: true })).toBeVisible();
		await page.goBack();
		await page.goBack();
		await expect(page.getByText(first, { exact: true })).toBeVisible();
		await ui.button("Stop").click();
		await expect(ui.region("Result")).toContainText("Stopped by you");
		const states = db.prepare("SELECT runId, state, payload FROM ms_runs WHERE runId IS NOT NULL").all();
		expect(states.find(({ payload }) => payload?.includes("Second text")).state).toBe("waiting_review");
		// The address and history name a run by a label that means nothing anywhere else.
		const saved = await kept(page);
		for (const { runId } of states) expect(saved).not.toContain(runId);
		await page.reload();
		await expect(ui.heading("Runs")).toBeVisible();
	});

	test("a run that can't continue yet, or is gone, says which", async ({ page, runs }) => {
		const { site, db } = await runs({});
		await mount(page, { site, start: brief });
		const ui = view(page);
		await start(page, ui, own);
		await expect(ui.region("Result")).toContainText("The run waits for you, and this page updates by itself.");
		await site.action("disable");
		await ui.button("Review and send").click();
		await expect(alert(page)).toContainText("Shared AI is off");
		await expect(ui.region("What happened")).toBeVisible();
		await expect(ui.button("Stop")).toBeVisible();
		db.exec("UPDATE ms_runs SET deleted = 1");
		await focus(page);
		await expect(alert(page)).toContainText("This isn’t here any more. It may have been deleted");
		await expect(ui.region("What happened")).toHaveCount(0);
	});

	test("a run that's gone keeps its explanation until someone leaves", async ({ page, runs }) => {
		const { site, db } = await runs({});
		await mount(page, { site, start: words });
		const ui = view(page);
		const answer = Promise.withResolvers();
		await page.route("**/count-words/run", async (route) => {
			await answer.promise;
			await route.fallback();
		});
		await ui.text("Text").fill(own);
		await ui.button("Run").click();
		await start(page, ui, own);
		db.exec("UPDATE ms_runs SET deleted = 1");
		await focus(page);
		await expect(alert(page)).toContainText("This isn’t here any more.");
		// Another run finishing at that moment doesn't take the page away.
		answer.resolve();
		await expect.poll(() => page.evaluate(() => document.querySelector(".sp-page h2").textContent)).toBe("FAQ brief");
		await page.waitForTimeout(300);
		await expect(alert(page)).toContainText("This isn’t here any more.");
		await ui.tab("Overview").click();
		await page.goBack();
		await expect(ui.heading("Runs")).toBeVisible();
	});

	test("a test run set to be kept goes back to an ordinary one if background runs stop", async ({ page, runs }) => {
		const plainJob = ability("tidy", { label: "Tidy" });
		const { definitions, pure, models } = studio.workflows;
		const { site } = await runs({
			catalog: {
				extensions: [...studio.extensions, shop(plainJob)],
				workflows: { definitions: [...definitions, one("tidy-up", plainJob)], pure: [...pure, plainJob], models },
			},
		});
		await mount(page, { site, start: brief });
		const ui = view(page);
		const keep = page.getByRole("checkbox", { name: /Keep it for 24 hours/ });
		await ui.text("Text").fill(own);
		await keep.check();
		await expect(ui.button("Review and start")).toBeEnabled();
		await ui.tab("Workflows").click();
		await ui.row("tidy-up").click();
		await ui.text("Text").fill("hello");
		await keep.check();
		await ui.tab("Settings").click();
		await ui.row("Background runs").click();
		await ui.button("Turn off").click();
		await ui.button("Confirm").click();
		await expect(ui.region("Background runs")).toContainText("Tested, not turned on");
		// A workflow without AI has no other way to run.
		await ui.tab("Workflows").click();
		await ui.row("tidy-up").click();
		await ui.button("Run").click();
		await expect(ui.region("Result")).toContainText("Finished");
		await ui.tab("Workflows").click();
		await ui.row("FAQ brief").click();
		await expect(ui.text("Text")).toHaveValue(own);
		await ui.button("Start test run").click();
		await expect(ui.region("Result")).toContainText("Test run finished");
	});

	test("a dropped connection clears its own message, and an outage is called one", async ({ page, runs }) => {
		const { site, outage } = await runs({});
		await mount(page, { site, start: brief });
		const ui = view(page);
		await start(page, ui, own);
		await page.route("**/workflows/status", (route) => route.abort());
		await focus(page);
		await expect(page.getByText("This page couldn’t check on the run just now.", { exact: false })).toBeVisible();
		await page.unroute("**/workflows/status");
		await focus(page);
		await expect(page.getByText("This page couldn’t check on the run just now.", { exact: false })).toHaveCount(0);
		outage();
		await focus(page);
		await expect(page.getByText("The background runner isn’t available, so this run’s text and result are hidden until it’s back.")).toBeVisible();
		await expect(page.getByText(own)).toHaveCount(0);
	});

	test("a failed test says why, and the next one can start", async ({ page, runs }) => {
		const { site, store, configure } = await runs({ on: false });
		await mount(page, { site, start: "?studioView=settings&studioPage=background" });
		await page.route(
			"**/workflows/test",
			async (route) => {
				// Exactly what a probe that never finished leaves behind.
				await configure({ probeId: null, probeTime: null, probeState: "failed", testedAt: null, generation: null });
				await route.fulfill(refusal(503, "PROBE_FAILED"));
			},
			{ times: 1 },
		);
		const ui = view(page);
		const panel = ui.region("Background runs");
		await ui.button("Test the connection").click();
		await ui.button("Confirm").click();
		await expect(panel.getByRole("alert")).toContainText("Background runs aren’t available right now.");
		expect((await store.control()).probeState).toBe("failed");
		await ui.button("Test the connection").click();
		await ui.button("Confirm").click();
		await expect(panel).toContainText("The test passed. Turn on background runs");
		await expect(panel.getByRole("alert")).toHaveCount(0);
	});

	test("records that a site keeps of each run are never denied", async ({ page, runs }) => {
		const events = [];
		const { site } = await runs({ catalog: { ...studio, onWorkflowEvent: (event) => events.push(event) } });
		await mount(page, { site, start: brief });
		const ui = view(page);
		await start(page, ui, own);
		expect(events.length).toBeGreaterThan(0);
		// They hold what ran and when, never the text.
		expect(JSON.stringify(events)).not.toContain("library");
		await ui.tab("Settings").click();
		await ui.row("Data, limits and access").click();
		await expect(page.getByText("It may keep its own for workflows.", { exact: false })).toBeVisible();
	});

	test("being on doesn't promise AI when shared AI is off", async ({ page, runs }) => {
		const { site } = await runs({});
		await site.action("disable");
		await mount(page, { site, start: "?studioView=settings&studioPage=background" });
		await expect(page.getByText("Runs that use AI also need shared AI.", { exact: false })).toBeVisible();
	});

	for (const chosen of ["reviewed", "unattended"])
		test(`the Playground never requests a mode it doesn't list, after ${chosen}`, async ({ page, runs }) => {
			const { site } = await runs({});
			const { bodies } = await mount(page, { site, start: "?studioView=playground&workflow=briefs/faq-brief" });
			const ui = view(page);
			const mode = page.getByLabel("Execution mode");
			await ui.button("Museum hours").click();
			await ui.button("Cloudflare Workflows").click();
			await mode.selectOption(chosen);
			await site.action("disable");
			await ui.tab("Settings").click();
			await ui.tab("Playground").click();
			await page.getByRole("link", { name: /FAQ brief/ }).click();
			await expect(mode).toHaveValue("mock");
			await ui.button("Review run").click();
			await expect(ui.heading("Ready to start?")).toBeVisible();
			expect(JSON.parse(bodies.filter(({ path }) => path === "workflows/review-start").at(-1).raw).mode).toBe("mock");
		});

	test("a run opened by keyboard keeps its place while the workflows load", async ({ page, runs }) => {
		const { site } = await runs({});
		await mount(page, { site, start: brief });
		const ui = view(page);
		await start(page, ui, own);
		await page.goto(home + "?studioView=runs");
		const held = Promise.withResolvers();
		await page.route("**/workflows/catalog", async (route) => {
			await held.promise;
			await route.fallback().catch(() => {});
		});
		await page.reload();
		await page.getByRole("list", { name: "Waiting for you" }).getByRole("button").press("Enter");
		await expect(ui.heading("Run")).toBeFocused();
		held.resolve();
		await expect(ui.heading("FAQ brief")).toBeFocused();
	});
});

test.describe("moving around", () => {
	for (const reports of [true, false])
		test("EmDash's own menu goes back to the start" + (reports ? "" : ", in a browser that doesn't report it"), async ({ page }) => {
			if (!reports) await page.addInitScript(() => Object.defineProperty(window, "navigation", { value: undefined }));
			await page.addInitScript(() => {
				// The menu is outside Model Studio, and its router changes the address without telling anyone.
				addEventListener("DOMContentLoaded", () => {
					const menu = document.body.appendChild(document.createElement("button"));
					menu.textContent = "EmDash menu";
					menu.addEventListener("click", () => Promise.resolve().then(() => history.pushState({}, "", location.pathname)));
				});
			});
			const { issues } = await mount(page, { services: studio, start: words });
			const ui = view(page);
			await ui.text("Text").fill(own);
			await ui.button("EmDash menu").click();
			await expect(ui.heading("Connect AI once. Build capabilities anywhere in EmDash.")).toBeVisible();
			await page.goBack();
			await expect(ui.text("Text")).toHaveValue(own);
			expect(issues).toEqual([]);
		});

	test("full: EmDash's own menu asks before it drops unsaved settings", async ({ page }) => {
		await mount(page, { kind: "full", services: studio, start: settings });
		const ui = view(page);
		await page.getByRole("switch", { name: "Enable Workers AI" }).click();
		await page.evaluate(() => history.pushState({}, "", location.pathname));
		const question = page.getByRole("dialog", { name: "Discard unsaved settings?" });
		await question.getByRole("button", { name: "Cancel" }).click();
		await expect(page.getByRole("switch", { name: "Enable Workers AI" })).not.toBeChecked();
		await page.evaluate(() => history.pushState({}, "", location.pathname));
		await question.getByRole("button", { name: "Discard" }).click();
		await expect(ui.heading("Connect AI once. Build capabilities anywhere in EmDash.")).toBeVisible();
	});

	test("an open question doesn't block a page that's hidden behind it", async ({ page }) => {
		await mount(page, { services: studio, start: draft });
		const ui = view(page);
		await ui.text("Content").fill(own);
		await ui.button("Use example text").click();
		const question = page.getByRole("dialog", { name: "Replace your text?" });
		await expect(question).toBeVisible();
		await page.route("**/playground", (route) => route.abort());
		await focus(page);
		await expect(page.getByText(/Your work is hidden until your access is checked/)).toBeVisible();
		await page.unroute("**/playground");
		await ui.button("Try again").click();
		// It comes back where it was, with the text still untouched.
		await question.getByRole("button", { name: "Cancel" }).click();
		await expect(ui.text("Content")).toHaveValue(own);
	});
});

test.describe("nothing is lost by accident", () => {
	test("clearing the list keeps a request that's still on its way", async ({ page }) => {
		const answer = Promise.withResolvers();
		const { site, pass, act } = paying({
			defaultModel: "one",
			provider: providerFor("platform", {
				async generateObject({ ability }) {
					if (ability === "studio/model-test") return { value: { ok: true } };
					await answer.promise;
					return { value: faq.playground.examples[0].output };
				},
			}),
		});
		await pass("one");
		await act("activate");
		await mount(page, { site, start: words });
		const ui = view(page);
		await ui.text("Text").fill(own);
		await ui.button("Run").click();
		await ui.tab("Tools").click();
		await ui.row("Generate FAQs").click();
		await ui.text("Content").fill(own);
		await ui.button("Review and send").click();
		await ui.button("Send").click();
		await ui.tab("Runs").click();
		const list = page.getByRole("list", { name: "This visit" });
		await expect(list.getByRole("listitem")).toHaveCount(2);
		await ui.button("Clear finished").click();
		await expect(list.getByRole("listitem")).toHaveCount(1);
		await expect(list).toContainText("Real run");
		answer.resolve();
		await ui.button("Generate FAQs").click();
		await expect(ui.region("Result")).toContainText("Written by AI");
	});

	test("using earlier text again asks before it replaces something newer", async ({ page }) => {
		await mount(page, { services: studio, start: words });
		const ui = view(page);
		await ui.text("Text").fill("First text.");
		await ui.button("Run").click();
		await expect(ui.region("Result")).toBeVisible();
		await ui.text("Text").fill(own);
		await ui.tab("Runs").click();
		await ui.button("Count words").click();
		await ui.button("Use this text again").click();
		const question = page.getByRole("dialog", { name: "Replace your text?" });
		await question.getByRole("button", { name: "Cancel" }).click();
		await ui.button("Use this text again").click();
		await question.getByRole("button", { name: "Replace" }).click();
		await expect(ui.text("Text")).toHaveValue("First text.");
		// Nothing newer, nothing to ask.
		await ui.tab("Runs").click();
		await ui.button("Count words").click();
		await ui.button("Use this text again").click();
		await expect(ui.text("Text")).toHaveValue("First text.");
	});

	test("using the text of a run you've just done doesn't ask", async ({ page }) => {
		const boxed = ability("boxed", {
			label: "Boxed",
			input: z.strictObject({ text: z.string().min(1), links: z.boolean(), limit: z.number().int().default(3) }),
		});
		await mount(page, { services: { extensions: [shop({ ...boxed, execute: ({ input }) => ({ text: input.text }) })] }, start: "?studioView=tools&ability=shop/boxed" });
		const ui = view(page);
		await ui.text("Text").fill("hello");
		await ui.button("Run").click();
		await ui.button("See this run").click();
		await ui.button("Use this text again").click();
		await expect(ui.text("Text")).toHaveValue("hello");
		await expect(page.getByRole("dialog")).toHaveCount(0);
	});

	test("checking for new registrations keeps what you typed and ran", async ({ page }) => {
		const extensions = [...studio.extensions];
		let added = false;
		const site = installed("platform", studio);
		const later = installed("platform", { extensions: [...extensions, shop(ability("fresh", { label: "Fresh" }))] });
		const { session } = await mount(page, {
			site,
			start: words,
			answer: async ({ url }) => {
				if (!added || !/\/(abilities|playground)$/.test(url.pathname)) return null;
				const [path] = url.pathname.match(/(abilities|playground)$/);
				const data = await later.call(path, {}, session.user);
				// The restarted site still knows this account.
				if (path === "playground") data.identity = (await site.call(path, {}, session.user)).identity;
				return { json: { success: true, data } };
			},
		});
		const ui = view(page);
		await ui.text("Text").fill(own);
		await ui.button("Run").click();
		await expect(ui.region("Result")).toContainText("Words: 13");
		await ui.tab("Playground").click();
		await page.getByRole("link", { name: /Build your own/ }).click();
		await expect(page.getByText("2 registered now.")).toBeVisible();
		added = true;
		await ui.button("Check again").click();
		await expect(page.getByText("Checked. 3 registered now.")).toBeVisible();
		await ui.tab("Runs").click();
		await expect(page.getByRole("list", { name: "This visit" }).getByRole("listitem")).toHaveCount(1);
		await ui.tab("Tools").click();
		await expect(ui.row("Fresh")).toBeVisible();
		await ui.row("Count words").click();
		await expect(ui.text("Text")).toHaveValue(own);
	});

	test("a test run still opens after its workflow changes", async ({ page }) => {
		let changed = false;
		const site = installed("platform", studio);
		await mount(page, {
			site,
			start: brief,
			answer: async ({ url }) => {
				if (!changed || !url.pathname.endsWith("workflows/catalog")) return null;
				const data = structuredClone(await site.call("workflows/catalog"));
				data.items[0].version = "1.0.1";
				return { json: { success: true, data } };
			},
		});
		const ui = view(page);
		await ui.text("Text").fill(own);
		await ui.button("Start test run").click();
		await expect(ui.region("Result")).toContainText("Test run finished");
		changed = true;
		await ui.tab("Runs").click();
		await ui.button("FAQ brief").click();
		await expect(ui.region("Result")).toContainText("This workflow has changed since, so its steps can’t be shown.");
		await expect(ui.region("Result")).toContainText("When does it open?");
	});
});

test.describe("the Playground", () => {
	test("its search box stays while you use it", async ({ page }) => {
		const jobs = Array.from({ length: 7 }, (_, i) => ability("job-" + i, { label: "Job " + i }));
		const services = { extensions: [shop(...jobs)], workflows: { definitions: [one("tidy", jobs[0], { label: "Tidy up" })], pure: [jobs[0]], models: [] } };
		await mount(page, { services, start: "?studioView=playground" });
		const side = page.getByRole("complementary", { name: "Registered abilities and workflows" });
		await expect(side.getByRole("link", { name: /Tidy up/ })).toBeVisible();
		const box = side.getByRole("searchbox");
		await box.pressSequentially("job 3");
		await expect(box).toHaveValue("job 3");
		await expect(box).toBeFocused();
		await expect(side.getByRole("link")).toHaveCount(1);
	});

	test("a link to a workflow says who can open it, or tries again", async ({ page }) => {
		const link = "?studioView=playground&workflow=briefs/faq-brief";
		let fail = true;
		const { session } = await mount(page, {
			services: studio,
			user: editor,
			start: link,
			answer: ({ url }) => (fail && url.pathname.endsWith("workflows/catalog") ? refusal(500, "STUDIO_FAILED") : null),
		});
		const ui = view(page);
		await expect(ui.heading("Workflows are for administrators")).toBeVisible();
		session.user = admin;
		await page.reload();
		await expect(ui.button("Try again")).toBeVisible();
		await expect(ui.heading("This isn’t registered here")).toHaveCount(0);
		fail = false;
		await ui.button("Try again").click();
		await expect(ui.heading("FAQ brief")).toBeVisible();
	});

	test("a saved example its developer renamed doesn't break the page", async ({ page }) => {
		let changed = false;
		const site = installed("platform", studio);
		const { issues } = await mount(page, {
			site,
			start: "?studioView=playground&ability=writing/generate-faq",
			answer: async ({ url }) => {
				if (!changed || !url.pathname.endsWith("playground/writing/generate-faq")) return null;
				const data = structuredClone(await site.call("playground/writing/generate-faq"));
				data.examples[0].id = "renamed";
				return { json: { success: true, data } };
			},
		});
		const ui = view(page);
		await expect(ui.button("Run mock")).toBeVisible();
		await ui.tab("Tools").click();
		changed = true;
		await ui.tab("Playground").click();
		await page.getByRole("link", { name: "Generate FAQs" }).click();
		await expect(ui.button("Run mock")).toBeVisible();
		await expect(page.getByLabel("Saved example")).toHaveValue("renamed");
		expect(issues).toEqual([]);
	});

	test("an ability without a page, or for another role, is explained", async ({ page }) => {
		const quiet = ability("quiet", { label: "Quiet job", playground: undefined });
		const special = ability("special", { label: "Special job", permission: "settings:manage" });
		const { session } = await mount(page, { services: { extensions: [shop(quiet)] } });
		const ui = view(page);
		await expect(ui.row("All tools")).toHaveAccessibleDescription("1 ability registered, without a page in Tools");
		await ui.tab("Tools").click();
		await expect(page.getByText("1 ability is registered without a page here. A developer can turn that on for each one.")).toBeVisible();
		await page.getByRole("link", { name: "See which" }).click();
		await expect(ui.row("Quiet job")).toBeVisible();
		session.user = editor;
		await page.unrouteAll();
		await mount(page, { user: editor, services: { extensions: [shop(special)] }, start: "?studioView=tools&ability=shop/special" });
		await expect(page.getByText("This tool needs the settings:manage permission. Ask an administrator if you need it.")).toBeVisible();
	});
});
