import { z } from "zod";
import { defineAbility, defineExtension, defineModelAbility } from "emdash-studio/sdk";
import { defineWorkflow } from "emdash-studio/workflows";
import writingExample, { faq } from "../../plugins/emdash-studio/examples/writing-tools/studio.mjs";
import { museum, studio } from "../../plugins/emdash-studio/tests/workflow-fixture.mjs";
import { brief, choice, draft, expect, focus, kept, own, steps, test, words } from "./studio-fixtures.mjs";
import { admin, editor, installed, modelFor, mount, providerFor, view } from "./studio-harness.mjs";

// The acceptance criteria in the design (A1 to A10, D1 to D11), as journeys through both installs.
// Whether the words make sense is judged separately, by a reader who hasn't seen the design.
const kinds = ["platform", "full"];
for (const kind of kinds) {
	test(`${kind} A3: run a tool on your own text with no AI connected`, async ({ page, copied }) => {
		const { issues, paths } = await mount(page, { kind, services: { ...studio, provider: undefined } });
		const ui = view(page);
		await expect(ui.heading("Connect AI once. Build capabilities anywhere in EmDash.")).toBeVisible();
		await expect(page.getByText("Shared AI isn’t connected yet.")).toBeVisible();
		await ui.row("All tools").click();
		await expect(ui.heading("Tools")).toBeFocused();
		await ui.row("Count words").click();
		await expect(page.getByText("Runs Writing tools’ code on your site. No AI.")).toBeVisible();
		// Pressing Run early points at the field and says why, without asking the server.
		await ui.button("Run").click();
		await expect(ui.text("Text")).toBeFocused();
		await expect(page.getByRole("alert")).toHaveCount(1);
		expect(paths.filter((path) => path.endsWith("/run"))).toEqual([]);
		await ui.text("Text").fill(own);
		await ui.button("Run").click();
		const result = ui.region("Result");
		await expect(result).toContainText("Words: 13");
		await expect(result).toContainText("Worked out on your site");
		await result.getByRole("button", { name: "Copy", exact: true }).click();
		expect((await copied())["text/plain"]).toBe("Words: 13");
		await ui.text("Text").fill(own + " Really.");
		await expect(result).toContainText("From before your changes");
		await ui.tab("Runs").click();
		await expect(ui.button("Count words")).toBeVisible();
		await expect(page.getByText("Finished, Words: 13 · Run without AI · Tools")).toBeVisible();
		expect(issues).toEqual([]);
	});

	test(`${kind} A4, D5: a saved example is never mistaken for a real answer`, async ({ page, runs }) => {
		const { site, calls } = await runs({ kind });
		const { issues } = await mount(page, { kind, site, start: draft });
		const ui = view(page);
		const result = ui.region("Result");
		await ui.text("Content").fill(own);
		await ui.button("See an example answer").click();
		await expect(result).toContainText("Example answer");
		await expect(result).toContainText("Saved example, not from your text");
		await expect(ui.text("Content")).toHaveValue(own);
		await ui.button("Use example text").click();
		await expect(page.getByRole("dialog", { name: "Replace your text?" })).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(ui.text("Content")).toHaveValue(own);
		await expect(ui.button("Use example text")).toBeFocused();
		await ui.tab("Workflows").click();
		await ui.row("FAQ brief").click();
		await ui.text("Text").fill(own);
		await ui.button("Start test run").click();
		await expect(result).toContainText("Test run finished");
		await expect(result).toContainText("AI steps show a saved example, so this won’t match your text");
		await expect(steps(page).nth(1)).toContainText("Saved example");
		expect(calls).toEqual([]);
		await page.goBack();
		await page.goBack();
		await ui.button("Review and send").click();
		await ui.button("Send").click();
		await expect(result).toContainText("Written by AI, check it before you use it");
		await expect(result).not.toContainText("Saved example");
		expect(calls).toHaveLength(1);
		expect(issues).toEqual([]);
	});

	test(`${kind} A5: turning on shared AI can fail or wait without a second paid test`, async ({ page }) => {
		const calls = [];
		let refuse = true;
		const site = installed(kind, {
			...studio,
			provider: providerFor(kind, {
				async generateObject({ ability }) {
					calls.push(ability);
					return { value: ability === faq.name ? faq.playground.examples[0].output : { ok: true } };
				},
			}),
		});
		const { issues, expected } = await mount(page, {
			kind,
			site,
			start: draft,
			answer: ({ url }) =>
				url.pathname.endsWith("connections/activate") && refuse
					? { status: 503, json: { success: false, error: { code: "PROVIDER_UNAVAILABLE", message: "Not now" } } }
					: null,
		});
		const ui = view(page);
		const setup = ui.region("Shared AI");
		await ui.text("Content").fill(own);
		await ui.button("Set up shared AI").click();
		if (kind === "platform") {
			await ui.button("Find models").click();
			await setup.getByLabel("Model").selectOption(modelFor(kind));
			await ui.button("Get the test ready").click();
		}
		await ui.button("Send test").click();
		await expect(setup).toContainText("Step 2 of 2: turn it on for this site");
		await ui.button("Turn on for this site").click();
		await expect(setup.getByRole("alert")).toContainText("Try again in a few minutes");
		await expect(ui.button("Turn on for this site")).toBeEnabled();
		await expect(ui.text("Content")).toHaveValue(own);
		expected(/Failed to load resource/);

		// Leaving and coming back picks up at the second step, from anywhere that offers it.
		await page.reload();
		await expect(ui.text("Content")).toHaveValue("");
		await ui.tab("Overview").click();
		await expect(page.getByText("The model passed its test. One step left.")).toBeVisible();
		await page.getByRole("link", { name: "Turn on shared AI" }).click();
		refuse = false;
		await ui.button("Turn on for this site").click();
		await expect(ui.heading("Shared AI is on")).toBeVisible();
		expect(calls).toEqual(["studio/model-test"]);
		await ui.tab("Overview").click();
		await expect(ui.row("Shared model")).toHaveAccessibleDescription(modelFor(kind) + ", on for your plugins");
		expect(issues).toEqual([]);
	});

	test(`${kind} A6, A7, A9: know what a run will do, then leave it, continue it, stop one and delete one`, async ({ page, runs }) => {
		const { site, calls } = await runs({ kind });
		const { issues, paths } = await mount(page, { kind, site, start: "?studioView=workflows" });
		const ui = view(page);
		await expect(ui.row("FAQ brief")).toHaveAccessibleDescription(/3 steps · Uses shared AI$/);
		await ui.row("FAQ brief").click();
		const plan = page.locator(".sp-flow li");
		await expect(plan).toHaveCount(3);
		await expect(plan.nth(1)).toContainText("Uses shared AI · Only runs if needed");
		await expect(choice(page, "Test run")).toHaveAccessibleDescription(/^No AI\./);
		await expect(choice(page, "Real run, ask me each time")).toHaveAccessibleDescription(/may be billed.*pauses before each AI step/);
		await expect(choice(page, "Real run, within limits I set")).toHaveAccessibleDescription(/without pausing, and may be billed/);

		await ui.button("Museum hours").click();
		await choice(page, "Real run, ask me each time").check();
		await ui.button("Review and start").click();
		await expect(ui.region("Review this run")).toContainText("Nothing goes to AI yet.");
		await expect(ui.region("Review this run")).toContainText("up to 1 request to");
		await expect(ui.region("Review this run")).toContainText("may bill it. Your text");
		await ui.button("Start run").click();
		await expect(ui.heading("FAQ brief")).toBeFocused();
		await expect(ui.region("Result")).toContainText("Step 2 of 3 is ready to send");

		// Leave Model Studio altogether. The run is still waiting, and the Overview says so.
		await page.reload();
		await expect(ui.heading("Runs")).toBeVisible();
		await ui.tab("Overview").click();
		await expect(ui.row("Waiting for you")).toHaveAccessibleDescription("1 run");
		await ui.row("Waiting for you").click();
		await expect(page.getByText("Ready to send step 2 to AI · Real run, asks each time")).toBeVisible();
		await ui.button("FAQ brief").click();
		await ui.button("Review and send").click();
		await expect(ui.region("Send step 2 to AI?")).toContainText(museum.text);
		expect(calls).toEqual([]);
		await ui.button("Send").click();
		await expect(ui.region("Result")).toContainText("When does it open?");
		await expect(steps(page).nth(1)).toContainText("Done");
		expect(calls).toHaveLength(1);

		// Within limits: approved once, then it doesn't stop to ask.
		await ui.button("Use this text again").click();
		await expect(ui.text("Text")).toHaveValue(museum.text);
		await choice(page, "Real run, within limits I set").check();
		// This workflow has one AI step, so there's no number to choose.
		await expect(ui.region("Run it")).toContainText("AI requests1Fixed for this workflow.");
		await page.getByLabel("Answer length, in tokens").fill("5");
		await ui.button("Review and start").click();
		await expect(page.getByRole("alert")).toContainText("inside the limits shown");
		await page.getByLabel("Answer length, in tokens").fill("800");
		await ui.button("Review and start").click();
		await expect(ui.region("Review this run")).toContainText("without asking you again");
		await expect(ui.region("Review this run")).toContainText("limited to 800 tokens in total");
		await ui.button("Approve and start").click();
		await expect(ui.region("Result")).toContainText("Written by AI");
		expect(calls).toHaveLength(2);

		// A page that's too short never reaches AI, even in a real run.
		await ui.tab("Workflows").click();
		await ui.row("FAQ brief").click();
		await ui.button("Short passage").click();
		await choice(page, "Real run, ask me each time").check();
		await ui.button("Review and start").click();
		await ui.button("Start run").click();
		await expect(ui.region("Result")).toContainText("No AI was used.");
		await expect(steps(page).nth(1)).toContainText("Skipped");
		expect(calls).toHaveLength(2);

		// Stop one that's waiting, then delete it.
		await ui.tab("Workflows").click();
		await ui.row("FAQ brief").click();
		await ui.button("Museum hours").click();
		await choice(page, "Real run, ask me each time").check();
		await ui.button("Review and start").click();
		await ui.button("Start run").click();
		await ui.button("Stop").click();
		await expect(ui.region("Result")).toContainText("Stopped by you");
		await ui.button("Delete").click();
		await expect(page.getByRole("dialog", { name: "Delete this run?" })).toContainText("removes its stored text and result now");
		await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
		await expect(ui.button("Delete")).toBeFocused();
		await ui.button("Delete").click();
		await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
		await expect(ui.heading("Runs")).toBeVisible();
		await expect(page.getByRole("list", { name: "Background runs" }).getByRole("listitem")).toHaveCount(3);
		expect(calls).toHaveLength(2);
		expect(paths).toContain("workflows/delete");
		expect(issues).toEqual([]);
	});

	test(`${kind} A8: read two FAQs and paste them somewhere else`, async ({ page, runs, copied }) => {
		const { site } = await runs({ kind });
		const { issues } = await mount(page, { kind, site, start: brief });
		const ui = view(page);
		await ui.button("Museum hours").click();
		await ui.button("Start test run").click();
		const result = ui.region("Result");
		await expect(result.getByRole("heading", { name: "When does it open?" })).toBeVisible();
		await result.getByRole("button", { name: "Copy all", exact: true }).click();
		const answer = await copied();
		expect(answer["text/plain"]).toMatch(/^When does it open\?\nAt noon/);
		if (answer["text/html"]) expect(answer["text/html"]).toMatch(/^<h3>When does it open\?<\/h3><p>/);
		await result.getByRole("button", { name: "Copy When does it open?", exact: true }).click();
		expect((await copied())["text/plain"]).not.toContain("cost");
		await expect(result.locator("pre")).toHaveCount(0);
		expect(issues).toEqual([]);
	});

	test(`${kind} A9: a runner outage hides text but still lets someone stop and delete`, async ({ page, runs }) => {
		const { site, outage, calls } = await runs({ kind });
		await mount(page, { kind, site, start: brief });
		const ui = view(page);
		await ui.text("Text").fill(own);
		await choice(page, "Real run, ask me each time").check();
		await ui.button("Review and start").click();
		await ui.button("Start run").click();
		await expect(ui.button("Review and send")).toBeVisible();
		outage();
		await ui.tab("Overview").click();
		await expect(ui.row("Background runs")).toHaveAccessibleDescription("Not available right now");
		await ui.tab("Runs").click();
		await expect(page.getByText(/background runner isn’t available. You can still see, stop and delete/)).toBeVisible();
		await ui.button("FAQ brief").click();
		await expect(page.getByText(/text and result are hidden until it’s back/)).toBeVisible();
		await expect(page.getByText(own)).toHaveCount(0);
		await expect(ui.button("Review and send")).toHaveCount(0);
		outage(false);
		await focus(page);
		await expect(page.getByText(own, { exact: true })).toBeVisible();
		await expect(ui.button("Review and send")).toBeVisible();
		outage();
		await ui.button("Stop").click();
		await expect(ui.region("Result")).toContainText("Stopped by you");
		await ui.button("Delete").click();
		await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
		await expect(page.getByRole("list", { name: "Background runs" })).toHaveCount(0);
		// It can be turned off during an outage too, and nothing new can start.
		await page.getByRole("link", { name: "See details" }).click();
		await ui.button("Turn off").click();
		await expect(page.getByText(/may still be billed/)).toBeVisible();
		await ui.button("Confirm").click();
		await expect(ui.button("Turn off")).toHaveCount(0);
		await expect(ui.button("Turn on")).toHaveCount(0);
		expect(calls).toEqual([]);
	});

	test(`${kind}: each state of background runs says what to do next`, async ({ page, runs }) => {
		const { site, store, configure, outage, overdue } = await runs({ kind, on: false });
		const { issues } = await mount(page, { kind, site, start: "?studioView=settings&studioPage=background" });
		const ui = view(page);
		const panel = ui.region("Background runs");
		await expect(panel).toContainText("Test the connection first");
		await ui.tab("Runs").click();
		await expect(page.getByText("Background runs need a test before new ones can start.")).toBeVisible();
		await page.getByRole("link", { name: "Test them" }).click();
		await ui.button("Test the connection").click();
		await expect(panel).toContainText("may add hosting costs. No AI is used.");
		await ui.button("Confirm").click();
		await expect(panel).toContainText("The test passed. Turn on background runs");
		await ui.button("Turn on").click();
		await ui.button("Confirm").click();
		await expect(panel).toContainText("Background runs are on");
		const limits = ui.region("Runs that don’t ask each time");
		await expect(limits).toContainText("Up to 1 AI request and 1,024 tokens of answer for each run.");
		await ui.button("Turn on runs that don’t ask").click();
		await limits.getByRole("button", { name: "Confirm" }).click();
		await expect(ui.button("Turn off runs that don’t ask")).toBeVisible();

		await overdue();
		await ui.button("Check again").click();
		await expect(panel).toContainText("New runs are paused");
		await ui.tab("Workflows").click();
		await ui.row("FAQ brief").click();
		await expect(choice(page, "Real run, ask me each time")).toBeDisabled();
		await expect(page.getByText("Needs background runs, which aren’t on.").first()).toBeVisible();
		await expect(choice(page, "Test run")).toBeEnabled();

		await configure({ heartbeat: Date.now() });
		outage();
		await ui.tab("Settings").click();
		await expect(ui.row("Background runs")).toHaveAccessibleDescription(/Not available right now$/);
		outage(false);
		await ui.row("Background runs").click();
		await ui.button("Disconnect").click();
		await expect(panel).toContainText("Disconnecting also clears the connection test.");
		await ui.button("Confirm").click();
		await expect(panel).toContainText("Test the connection first");
		expect((await store.control()).testedAt).toBeNull();
		expect(issues).toEqual([]);
	});

	test(`${kind} D6, D10: a failed run says where it stopped, why, and what to do`, async ({ page, runs, copied }) => {
		let reply = () => {
			throw Object.assign(new Error("SECRET upstream detail"), { status: 429 });
		};
		const { site, calls, db } = await runs({ kind, answer: (request) => reply(request) });
		const { issues, expected } = await mount(page, { kind, site, start: brief });
		const ui = view(page);
		async function runOnce() {
			await ui.tab("Workflows").click();
			await ui.row("FAQ brief").click();
			await ui.button("Museum hours").click();
			await choice(page, "Real run, within limits I set").check();
			await ui.button("Review and start").click();
			await ui.button("Approve and start").click();
		}
		const result = ui.region("Result");
		await runOnce();
		await expect(result).toContainText("Stopped at step 2");
		await expect(page.locator("body")).not.toContainText("SECRET");
		await expect(steps(page).nth(2)).toContainText("Not reached");

		reply = () => ({ unexpected: true });
		await runOnce();
		await expect(result).toContainText("The AI’s answer came back in a form this can’t use. You may have been charged.");
		await expect(result.getByRole("link", { name: "Open Settings" })).toBeVisible();
		await page.locator("summary").getByText("Diagnostics", { exact: true }).click();
		await expect(page.getByText("INVALID_OUTPUT").first()).toBeVisible();
		await ui.button("Copy sanitized diagnostics").click();
		expect((await copied())["text/plain"]).not.toMatch(/museum|admission|receipt|reviewKey/i);
		expect(calls).toHaveLength(2);

		// The first request may have arrived, so nobody is told it failed. Neither offers to send again.
		await ui.tab("Runs").click();
		await expect(page.getByText("Stopped at step 2 · Real run, within limits")).toHaveCount(1);
		await expect(page.getByText("Not sure if it finished · Real run, within limits")).toHaveCount(1);
		await expect(page.getByRole("button", { name: /retry/i })).toHaveCount(0);

		// Once a run's 24 hours are up, nothing on any screen still has its text.
		await ui.button("FAQ brief").first().click();
		await expect(page.getByText(museum.text, { exact: true })).toBeVisible();
		db.exec("UPDATE ms_runs SET expires = " + (Date.now() - 1));
		await focus(page);
		await expect(page.getByText(museum.text)).toHaveCount(0);
		await expect(page.getByRole("alert")).toBeVisible();
		await ui.tab("Runs").click();
		await expect(page.getByText("None in the last 24 hours.")).toBeVisible();
		await expect(ui.button("FAQ brief")).toHaveCount(0);
		expected(/Failed to load resource/);
		expect(issues).toEqual([]);
	});

	test(`${kind}: what you've done stays in memory, between tabs only`, async ({ page, runs }) => {
		const { site } = await runs({ kind });
		const { session, issues, expected } = await mount(page, { kind, site, start: words });
		const ui = view(page);
		await ui.text("Text").fill(own);
		await ui.button("Run").click();
		await expect(ui.region("Result")).toContainText("Words: 13");
		await ui.tab("Workflows").click();
		await ui.row("FAQ brief").click();
		await ui.text("Text").fill(own);
		await ui.button("Start test run").click();
		await expect(ui.region("Result")).toContainText("Test run finished");
		await choice(page, "Real run, ask me each time").check();
		await ui.button("Review and start").click();
		await ui.button("Start run").click();
		await expect(ui.button("Review and send")).toBeVisible();
		await ui.button("Review and send").click();
		await expect(ui.region("Send step 2 to AI?")).toBeVisible();

		// An approval belongs to the screen that asked for it. Coming back starts a new one.
		await ui.tab("Tools").click();
		await ui.row("Count words").click();
		await expect(ui.text("Text")).toHaveValue(own);
		await expect(ui.region("Result")).toContainText("Words: 13");
		await ui.tab("Runs").click();
		await expect(page.getByRole("list", { name: "This visit" }).getByRole("listitem")).toHaveCount(2);
		await expect(page.getByRole("list", { name: "Waiting for you" }).getByRole("listitem")).toHaveCount(1);
		expect(await kept(page)).not.toMatch(/library|nine every|reviewKey|admission|"visit-/);

		await page.getByRole("list", { name: "This visit" }).getByRole("button", { name: "Count words" }).click();
		await expect(page.getByText(own)).toBeVisible();
		await ui.button("Remove from this visit").click();
		await expect(page.getByRole("list", { name: "This visit" }).getByRole("listitem")).toHaveCount(1);
		await ui.button("Clear finished").click();
		await expect(page.getByRole("list", { name: "This visit" })).toHaveCount(0);

		// A dropped connection hides the work and keeps it. A different account gets none of it.
		await ui.tab("Tools").click();
		await ui.row("Count words").click();
		session.user = null;
		const routes = page.route("**/playground", (route) => route.abort());
		await routes;
		await focus(page);
		await expect(page.getByText(/Your work is hidden until your access is checked/)).toBeVisible();
		await expect(ui.text("Text")).toBeHidden();
		session.user = admin;
		await page.unroute("**/playground");
		await ui.button("Try again").click();
		await expect(ui.text("Text")).toHaveValue(own);
		session.user = { ...admin, id: "colleague" };
		await focus(page);
		await expect(ui.text("Text")).toHaveValue("");
		await ui.tab("Runs").click();
		await expect(page.getByText("Tools and test runs you use appear here")).toBeVisible();
		expected(/Failed to load resource/);
		expect(issues).toEqual([]);
	});

	test(`${kind}: losing access or leaving clears everything on screen`, async ({ page }) => {
		const { session, expected, issues } = await mount(page, { kind, services: studio, start: words });
		const ui = view(page);
		await ui.text("Text").fill(own);
		await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
		await expect(ui.text("Text")).toHaveCount(0);
		await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
		await expect(ui.text("Text")).toHaveValue("");
		await ui.text("Text").fill(own);
		session.user = { id: "someone", role: 20 };
		await ui.button("Run").click();
		await expect(page.getByRole("alert")).toContainText("Access changed");
		await expect(ui.tab("Tools")).toHaveCount(0);
		await ui.button("Try again").click();
		await expect(page.getByRole("alert")).toContainText("Model Studio is for editors and administrators.");
		expected(/Failed to load resource/);
		expect(issues).toEqual([]);
	});

	test(`${kind}: editors see what they can use and who can help with the rest`, async ({ page }) => {
		const { issues, paths } = await mount(page, { kind, services: studio, user: editor });
		const ui = view(page);
		await expect(page.getByText("An administrator manages shared AI, workflows and background runs for this site.")).toBeVisible();
		await expect(ui.region("Status")).toHaveCount(0);
		await ui.tab("Tools").click();
		await expect(ui.row("Generate FAQs")).toHaveAccessibleDescription(/Administrators$/);
		await ui.row("Generate FAQs").click();
		await expect(page.getByText("Only administrators can use this tool. Ask one if you need it.")).toBeVisible();
		await ui.tab("Workflows").click();
		await expect(page.getByText("Only administrators can see and run this site’s workflows.")).toBeVisible();
		await ui.tab("Runs").click();
		await expect(page.getByText("Only administrators can start or see background runs.")).toBeVisible();
		await ui.tab("Settings").click();
		await expect(page.getByText("Only administrators can change AI connections, models and background runs.")).toBeVisible();
		await ui.row("Data, limits and access").click();
		await expect(page.getByText("You see the text and approve it, each time or within limits you set.")).toBeVisible();
		await page.goto(page.url().replace(/\?.*/, "?studioView=settings&studioPage=ai"));
		await expect(page.getByText("Only administrators can change AI connections")).toBeVisible();
		expect(paths.filter((path) => /^(connections|workflows)/.test(path))).toEqual([]);
		expect(issues).toEqual([]);
	});

	test(`${kind} D2: nothing registered yet leads a developer to the first step`, async ({ page }) => {
		const { issues } = await mount(page, { kind, services: { provider: undefined } });
		const ui = view(page);
		await expect(ui.row("Browse abilities")).toHaveAccessibleDescription(
			kind === "full" ? /^9 abilities/ : /^0 abilities/,
		);
		await ui.tab("Tools").click();
		await expect(page.getByText(/appear here once a developer registers them/)).toBeVisible();
		await ui.tab("Workflows").click();
		await expect(page.getByText("Workflows appear here once a developer registers them.")).toBeVisible();
		await page.getByRole("link", { name: "How to build one" }).click();
		await expect(ui.heading("Build your own")).toBeVisible();
		await expect(page.getByText("Nothing is registered yet.")).toBeVisible();
		await ui.tab("Playground").click();
		await expect(ui.heading("Build your own")).toBeVisible();
		await ui.tab("Runs").click();
		await expect(page.getByText("Tools and test runs you use appear here")).toBeVisible();
		await ui.tab("Settings").click();
		await expect(ui.row("Connection and models")).toHaveAccessibleDescription(/Not connected$/);
		await expect(ui.row("Background runs")).toHaveAccessibleDescription(/No workflows yet$/);
		await ui.row("Connection and models").click();
		await expect(ui.region("Shared AI")).toContainText("This needs an AI provider in the site’s code.");
		// Setup is what's missing, so the detailed controls are already open.
		await expect(page.getByRole("region", { name: "Advanced connection controls" })).toBeVisible();
		expect(issues).toEqual([]);
	});
}

test("full: without the SDK, the built-in tools work and every tab says what a developer would add", async ({ page }) => {
	const { issues, paths } = await mount(page, { kind: "full" });
	const ui = view(page);
	await expect(page.getByText("Sharing AI with other plugins needs the SDK")).toBeVisible();
	await expect(ui.row("Write a post")).toBeVisible();
	await ui.tab("Tools").click();
	await expect(ui.row("Customize theme")).toBeVisible();
	await ui.tab("Workflows").click();
	await expect(page.getByText("Workflows need the SDK, which a developer adds to this site’s setup.")).toBeVisible();
	await page.getByRole("link", { name: "How to build one" }).click();
	await expect(page.getByText("This also adds the SDK to Model Studio, which this site doesn’t have yet.")).toBeVisible();
	await page.getByRole("link", { name: "Playground", exact: true }).first().click();
	await ui.tab("Settings").click();
	await ui.row("Connection and models").click();
	await expect(ui.region("Shared AI")).toContainText("needs the SDK");
	await expect(ui.heading("Models for Model Studio’s own tools")).toHaveCount(0);
	await expect(page.getByText("Models for Model Studio’s own tools")).toBeVisible();
	expect(paths.filter((path) => /^(connections|playground|workflows)/.test(path))).toEqual([]);
	expect(issues).toEqual([]);
});

test("another AI provider: its own name, notice and models, and no Cloudflare steps", async ({ page }) => {
	const { issues } = await mount(page, { services: { ...studio, inspectConnection: () => ({ transport: "fake", services: [{ id: "acme", status: "detected" }] }) }, start: "?studioView=settings&studioPage=ai" });
	const ui = view(page);
	await expect(ui.region("Connection")).toContainText("Acme AI");
	await expect(ui.region("Connection")).toContainText("Acme processes this text in its own data center.");
	await expect(ui.region("Shared AI")).toContainText("Finding models asks for a list. It sends none of your text.");
	await ui.button("Find models").click();
	await expect(page.getByText("This may not be every model.")).toBeVisible();
	await ui.region("Shared AI").getByLabel("Model").selectOption("two");
	await ui.button("Get the test ready").click();
	await expect(ui.region("Send a short test?")).toContainText("two through Acme AI");
	// This provider's own notice doesn't mention money, so Studio does.
	await expect(ui.region("Send a short test?")).toContainText("data center. Each request may be billed.");
	await ui.button("Send test").click();
	await ui.button("Turn on for this site").click();
	await expect(ui.region("Shared AI")).toContainText("two through Acme AI");
	await ui.tab("Settings").click();
	await ui.row("Data, limits and access").click();
	await expect(page.getByText("Acme processes this text in its own data center.")).toBeVisible();
	await expect(page.locator("body")).not.toContainText("Cloudflare");
	expect(issues).toEqual([]);
});

// Four unrelated plugins, the way an ecosystem would look.
const make = (id, name, label, run, permission = "plugins:read") => {
	const shared = {
		contractVersion: 1,
		description: "From " + name + ".",
		input: z.strictObject({ text: z.string().min(1).max(4000) }),
		output: z.strictObject({ text: z.string() }),
		playground: {
			enabled: true,
			examples: [{ id: "one", label: "One", input: { text: "A red lamp" }, output: { text: "Saved: a red lamp" } }],
		},
	};
	const ability = run
		? defineAbility({ ...shared, name: id + "/" + label.toLowerCase().replaceAll(" ", "-"), label, permission, execute: run })
		: defineModelAbility({
				...shared,
				name: id + "/" + label.toLowerCase().replaceAll(" ", "-"),
				label,
				permission: "plugins:manage",
				model: "default",
				instructions: "Describe this.",
			});
	return { ability, extension: defineExtension({ id, name, version: "2.1.0", abilities: [ability] }) };
};
const documents = make("documents", "Document tools", "Clean text", ({ input }) => ({ text: input.text.trim() }));
const products = make("products", "Product copy", "Describe product");
const search = make("search", "Site search", "Rank pages", ({ input }) => ({ text: input.text }));
const support = make("support", "Support desk", "Draft reply");

for (const kind of kinds)
	test(`${kind} D7, D8, D11: independent extensions share one approval, one workflow and one consuming plugin`, async ({ page, runs }) => {
		const flow = defineWorkflow({
			name: "shop/product-page",
			version: "1.0.0",
			label: "Product page",
			description: "Clean the notes, then describe the product.",
			whenToUse: "You have rough notes about a product.",
			outcome: "One paragraph for its page.",
			input: z.strictObject({ notes: z.string().min(1).max(4000) }),
			output: z.strictObject({ paragraph: z.string() }),
			examples: [{ id: "lamp", label: "Lamp", input: { notes: "  A red lamp " } }],
		})
			.step("clean", documents.ability, { summary: "Tidy your notes.", map: ({ input }) => ({ text: input.notes }) })
			.step("describe", products.ability, {
				summary: "Write a paragraph from them.",
				map: ({ steps }) => ({ text: steps.clean.text }),
				fixture: "one",
			})
			.finish(({ steps }) => ({ paragraph: steps.describe.text }));
		const catalog = {
			extensions: [documents.extension, products.extension, search.extension, support.extension, writingExample],
			workflows: { definitions: [flow], pure: [documents.ability], models: [products.ability] },
		};
		const answer = ({ body }) =>
			body.includes("museum") ? faq.playground.examples[0].output : { text: "A lamp that warms the room." };
		const { site, calls } = await runs({ kind, catalog, answer, service: kind === "full" ? "workers-ai" : "acme" });
		const { issues } = await mount(page, { kind, site, start: "?studioView=workflows" });
		const ui = view(page);
		await ui.row("Product page").click();
		await expect(page.getByText("You have rough notes about a product.")).toBeVisible();
		await expect(page.getByText("One paragraph for its page.")).toBeVisible();
		await expect(page.locator(".sp-flow li").nth(0)).toContainText("Tidy your notes.");
		await ui.button("Lamp").click();
		await choice(page, "Real run, ask me each time").check();
		await ui.button("Review and start").click();
		await ui.button("Start run").click();
		await ui.button("Review and send").click();
		await expect(ui.region("Send step 2 to AI?")).toContainText("Write a paragraph from them.");
		await ui.button("Send").click();
		await expect(ui.region("Result")).toContainText("A lamp that warms the room.");
		expect(calls).toHaveLength(1);

		// Each tool says which extension it comes from.
		await ui.tab("Tools").click();
		for (const [group, tool] of [
			["Document tools", "Clean text"],
			["Product copy", "Describe product"],
			["Site search", "Rank pages"],
			["Support desk", "Draft reply"],
		])
			await expect(page.getByRole("list", { name: group }).getByRole("link", { name: tool })).toBeVisible();

		// The same approval covers an ability used on its own, and one used by a separate plugin.
		await ui.row("Describe product").click();
		await ui.text("Text").fill("A blue chair");
		await ui.button("Review and send").click();
		await ui.button("Send").click();
		await expect(ui.region("Result")).toContainText("A lamp that warms the room.");
		await page.unrouteAll({ behavior: "ignoreErrors" });
		const consumer = await mount(page, { kind: "consumer", site });
		await ui.button("Load museum example").click();
		await ui.button("Review FAQ request").click();
		await ui.button("Generate FAQs").click();
		await expect(page.getByRole("heading", { name: "When does it open?" })).toBeVisible();
		expect(calls).toHaveLength(3);
		expect(consumer.paths.some((path) => path.startsWith("connections"))).toBe(false);
		expect(issues).toEqual([]);
	});

for (const kind of kinds)
	test(`${kind}: twenty extensions and 300 abilities stay easy to search`, async ({ page }) => {
		const extensions = Array.from({ length: 20 }, (_, i) =>
			defineExtension({
				id: "vendor-" + (i + 1),
				name: "Vendor " + (i + 1),
				version: "1.0.0",
				abilities: Array.from({ length: 15 }, (_, n) =>
					(n % 3 ? defineAbility : defineModelAbility)({
						name: `vendor-${i + 1}/job-${n + 1}`,
						contractVersion: 1,
						label: `Job ${n + 1} from vendor ${i + 1}`,
						description: n === 7 && i === 12 ? "Translate an invoice into Portuguese." : "One of many.",
						permission: n % 3 ? "plugins:read" : "plugins:manage",
						input: z.strictObject({ text: z.string().min(1).max(200) }),
						output: z.strictObject({ text: z.string() }),
						playground: { enabled: true, examples: [] },
						...(n % 3 ? { execute: ({ input }) => input } : { model: "default", instructions: "Do it." }),
					}),
				),
			}),
		);
		const { issues } = await mount(page, { kind, services: { extensions }, start: "?studioView=tools" });
		const ui = view(page);
		const height = () => page.evaluate(() => document.documentElement.scrollHeight);
		await expect(page.getByRole("heading", { name: /^Vendor 20/ })).toBeVisible();
		const filters = page.getByRole("search").locator("label");
		const rows = () => filters.evaluateAll((all) => new Set(all.map((label) => label.getBoundingClientRect().top)).size);
		expect(await rows()).toBe(1);
		await page.setViewportSize({ width: 390, height: 844 });
		expect(await rows()).toBe(2);
		await page.setViewportSize({ width: 1280, height: 720 });
		await expect(ui.row("Job 6 from vendor 1")).toHaveCount(0);
		await ui.button("Show all 15 from Vendor 1").click();
		await expect(ui.row("Job 15 from vendor 1")).toBeVisible();
		await page.getByRole("searchbox", { name: "Find a tool" }).fill("invoice portuguese");
		await expect(page.getByRole("status")).toContainText(/^1 of /);
		await expect(ui.row("Job 8 from vendor 13")).toBeVisible();
		await page.getByRole("searchbox", { name: "Find a tool" }).fill("");
		await page.getByLabel("Provided by").selectOption("vendor-7");
		await page.getByRole("combobox", { name: "AI", exact: true }).selectOption("yes");
		await expect(page.getByRole("list", { name: "Vendor 7" }).getByRole("listitem")).toHaveCount(5);
		await ui.row("Job 1 from vendor 7").click();
		await page.goBack();
		await expect(page.getByLabel("Provided by")).toHaveValue("vendor-7");

		await ui.tab("Playground").click();
		const side = page.getByRole("complementary", { name: "Registered abilities and workflows" });
		// It used to be one list about 13,800 pixels tall.
		expect(await height()).toBeLessThan(7000);
		await side.getByRole("searchbox").fill("invoice");
		await side.getByRole("link", { name: "Job 8 from vendor 13" }).click();
		await expect(page.getByRole("heading", { name: "Job 8 from vendor 13" })).toBeVisible();
		await expect(page.getByText(/This ability has no saved example/)).toBeVisible();
		await ui.fits();
		expect(issues).toEqual([]);
	});

test("addresses open the right place, and none of them carries what you typed", async ({ page }) => {
	const { issues } = await mount(page, { services: studio, start: "?studioView=connections" });
	const ui = view(page);
	await expect(ui.heading("Connection and models")).toBeVisible();
	for (const [search, heading] of [
		["?studioView=abilities", "Playground"],
		["?studioView=runs", "Runs"],
		["?studioView=runs&studioPage=run", "Runs"],
		["?studioView=tools&ability=nobody/here", "This tool isn’t here"],
		["?studioView=workflows&workflow=nobody/here", "This workflow isn’t here"],
		["?studioView=playground&ability=nobody/here", "This isn’t registered here"],
		["?studioView=%3Cscript%3E", "Connect AI once. Build capabilities anywhere in EmDash."],
	]) {
		await page.goto(page.url().replace(/\?.*/, "") + search);
		await expect(ui.heading(heading)).toBeVisible();
	}
	await ui.tab("Tools").click();
	await ui.row("Count words").click();
	await ui.text("Text").fill("a private sentence");
	await ui.tab("Settings").click();
	await page.goBack();
	await expect(ui.text("Text")).toHaveValue("a private sentence");
	await expect(ui.tab("Tools")).toHaveAttribute("aria-current", "page");
	await page.goForward();
	await expect(ui.heading("Settings")).toBeVisible();
	expect(page.url()).not.toContain("private");
	// A tab is a real link, so it can be opened in another browser tab.
	await expect(ui.tab("Runs")).toHaveAttribute("href", /\?studioView=runs$/);
	expect(issues).toEqual([]);
});

test("a workflow whose AI step has no saved example says so and offers a real run", async ({ page, runs }) => {
	const flow = defineWorkflow({
		name: "shop/no-example",
		version: "1.0.0",
		label: "No example",
		description: "One AI step without a saved example.",
		input: z.strictObject({ text: z.string().min(1).max(4000) }),
		output: z.strictObject({ text: z.string() }),
	})
		.step("describe", products.ability, { map: ({ input }) => input })
		.finish(({ steps }) => steps.describe);
	const { site } = await runs({
		service: "acme",
		catalog: { extensions: [products.extension], workflows: { definitions: [flow], models: [products.ability] } },
		answer: () => ({ text: "Done by AI" }),
	});
	const { issues } = await mount(page, { site, start: "?studioView=workflows&workflow=shop/no-example" });
	const ui = view(page);
	await expect(choice(page, "Test run")).toBeDisabled();
	await expect(choice(page, "Test run")).toHaveAccessibleDescription("Not available: step 1 has no saved example. Its developer can add one.");
	await choice(page, "Real run, ask me each time").check();
	await ui.text("Text").fill("A blue chair");
	await ui.button("Review and start").click();
	await ui.button("Start run").click();
	await ui.button("Review and send").click();
	await ui.button("Send").click();
	await expect(ui.region("Result")).toContainText("Done by AI");
	expect(issues).toEqual([]);
});

test("full: background runs say when the site's code names a different model", async ({ page, runs }) => {
	const { site, mismatch } = await runs({ kind: "full" });
	mismatch();
	const { issues } = await mount(page, { kind: "full", site, start: brief });
	await expect(choice(page, "Real run, ask me each time")).toBeDisabled();
	await expect(page.getByText("Background runs can’t use the shared model yet.").first()).toBeVisible();
	await page.getByRole("link", { name: "See what’s needed" }).first().click();
	await expect(page.getByText("must name the default model set in the site’s code")).toBeVisible();
	expect(issues).toEqual([]);
});

test("reach, run and stop everything with a keyboard", async ({ page, runs }) => {
	const { site } = await runs({ kind: "full" });
	const { issues } = await mount(page, { kind: "full", site });
	const ui = view(page);
	const on = () =>
		page.evaluate(() => {
			const { activeElement: node } = document;
			// A row draws its ring around the whole row, not only around its title.
			const styles = [getComputedStyle(node), getComputedStyle(node, "::after")];
			const ring = styles.some(
				(style) => style.content !== "none" && style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2,
			);
			return { name: node.textContent.trim().slice(0, 60), ring };
		});
	await expect(ui.tab("Overview")).toBeVisible();
	await page.keyboard.press("Tab");
	expect(await on()).toEqual({ name: "Overview", ring: true });
	await page.keyboard.press("Tab");
	await page.keyboard.press("Tab");
	await page.keyboard.press("Enter");
	await expect(ui.heading("Workflows")).toBeFocused();
	await page.keyboard.press("Tab");
	expect((await on()).ring).toBe(true);
	await page.keyboard.press("Enter");
	await expect(ui.heading("FAQ brief")).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(ui.text("Text")).toBeFocused();
	await page.keyboard.type(own);
	await ui.button("Start test run").focus();
	await page.keyboard.press("Enter");
	await expect(ui.region("Result")).toContainText("Test run finished");
	await ui.button("Museum hours").focus();
	await page.keyboard.press("Enter");
	await expect(page.getByRole("dialog", { name: "Replace your text?" })).toBeVisible();
	// Focus can't leave the question behind it.
	for (let i = 0; i < 5; i++) {
		await page.keyboard.press("Tab");
		expect(
			await page.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest("dialog")),
		).toBe(true);
	}
	await page.keyboard.press("Escape");
	await expect(ui.button("Museum hours")).toBeFocused();
	expect(issues).toEqual([]);
});

test("a row opens wherever someone clicks it, and its link is only its title", async ({ page }) => {
	const { issues } = await mount(page, { services: studio, start: "?studioView=tools" });
	const ui = view(page);
	const row = page.getByRole("listitem").filter({ hasText: "Count words" });
	await expect(row.getByRole("link")).toHaveText("Count words");
	await expect(row.getByRole("link")).toHaveAccessibleDescription(/Counts the words in some text\./);
	const { x, y, width } = await row.boundingBox();
	await page.mouse.click(x + width - 70, y + 6);
	await expect(ui.heading("Count words")).toBeFocused();
	expect(issues).toEqual([]);
});

// A pressed button often disables or removes itself. The browser would drop focus to the top of the page.
test("the keyboard keeps its place when a button disappears", async ({ page, runs }) => {
	const { site } = await runs({ kind: "full" });
	const { issues } = await mount(page, { kind: "full", site, start: "?studioView=tools&ability=writing/generate-faq" });
	const ui = view(page);
	const enter = (name) => ui.button(name).press("Enter");
	await ui.text("Content").fill(own);
	await enter("See an example answer");
	await expect(ui.region("Result")).toContainText("Example answer");
	await expect(ui.button("See an example answer")).toBeFocused();
	await enter("Review and send");
	await expect(ui.heading("Ready to send?")).toBeFocused();
	// The earlier answer steps aside while there's a decision to make.
	await expect(ui.region("Result")).toHaveCount(0);
	await enter("Cancel");
	await expect(ui.button("Review and send")).toBeFocused();
	await expect(ui.region("Result")).toContainText("Example answer");
	await enter("Review and send");
	await enter("Send");
	await expect(ui.region("Result")).toContainText("Written by AI");
	// Focus never lands on a button that would send again.
	await expect(ui.region("Generate FAQs")).toBeFocused();

	await ui.tab("Workflows").press("Enter");
	await ui.row("FAQ brief").press("Enter");
	await ui.text("Text").fill(own);
	await choice(page, "Real run, ask me each time").check();
	await enter("Review and start");
	await expect(ui.heading("Ready to start?")).toBeFocused();
	await enter("Cancel");
	await expect(ui.button("Review and start")).toBeFocused();
	await enter("Review and start");
	await enter("Start run");
	await expect(ui.heading("FAQ brief")).toBeFocused();
	await enter("Review and send");
	await expect(ui.heading("Send step 2 to AI?")).toBeFocused();
	await enter("Not now");
	await expect(ui.button("Review and send")).toBeFocused();
	await enter("Check progress");
	await expect(ui.button("Check progress")).toBeFocused();
	await enter("Stop");
	await expect(ui.region("Result")).toContainText("Stopped by you");
	await expect(ui.heading("FAQ brief")).toBeFocused();

	await ui.tab("Settings").press("Enter");
	await ui.row("Connection and models").press("Enter");
	await enter("Turn off");
	await page.getByRole("dialog").getByRole("button", { name: "Turn off" }).press("Enter");
	await expect(ui.region("Shared AI")).toBeFocused();
	expect(issues).toEqual([]);
});
