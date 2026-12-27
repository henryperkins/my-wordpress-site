import { expect, test, type Page, type Request } from "@playwright/test";

const root = "/_emdash/api/plugins/model-studio/";
const headers = { "X-EmDash-Request": "1" };

// Use a populated local EmDash dev server. These tests never enable MCP or submit a theme change.
test.beforeEach(async ({ baseURL }) => {
	test.skip(!baseURL || !["127.0.0.1", "localhost"].includes(new URL(baseURL).hostname), "Local EmDash only");
	test.setTimeout(150_000);
});

test("only authenticated, CSRF-protected requests can inspect and run Studio abilities", async ({ request }) => {
	const metadata = root + "abilities/studio/suggest-page-metadata/run";
	const malformed = { draft: { body: "" } };
	expect([401, 403]).toContain((await request.post(metadata, { data: malformed, headers })).status());
	const denied = await request.get(root + "abilities");
	expect([401, 403]).toContain(denied.status());
	await request.get("/_emdash/api/auth/dev-bypass");
	expect((await request.post(metadata, { data: malformed })).status()).toBe(403);
	expect((await request.post(metadata, { data: malformed, headers })).status()).toBe(400);
	expect((await request.get(root + "abilities")).status()).toBe(403);
	const response = await request.get(root + "abilities?category=appearance", { headers });
	const { data } = await response.json();
	expect(data).toHaveLength(5);
	const content = await request.get(root + "abilities?category=content", { headers });
	expect((await content.json()).data.map((item: { name: string }) => item.name)).toEqual([
		"studio/generate-post",
		"studio/suggest-excerpt",
		"studio/suggest-titles",
		"studio/suggest-page-metadata",
	]);
	const preview = data.find((item: { name: string }) => item.name === "studio/preview-theme");
	const invalid = await request.post(root + preview.route, { headers, data: { css: "body{}" } });
	expect(invalid.status()).toBe(400);
	const valid = await request.post(root + preview.route, {
		headers,
		data: { canvas: "#ffffff", ink: "#123456", link: "#234567", space: "compact", type: "site" },
	});
	const result = (await valid.json()).data.result;
	expect(result.css).toContain("--section-y:72px");
	expect(result.reviewPath).toContain("/_emdash/admin/plugins/model-studio/studio?studioPreview=");
});

async function openStudio(page: Page, query = "") {
	await page.request.get("/_emdash/api/auth/dev-bypass", { maxRetries: 1 });
	await page.goto("/_emdash/admin/plugins/model-studio/studio" + query, { timeout: 60_000 });
	const studio = page.locator(".sp-shell");
	const nav = studio.getByRole("navigation", { name: "Model Studio" });
	const tab = (name: string) => nav.getByRole("link", { name, exact: true });
	const row = (name: string) => studio.getByRole("listitem").getByRole("link", { name, exact: true });
	const fold = (name: string) => studio.locator("summary").filter({ hasText: name });
	const button = (name: string) =>
		studio.getByRole(["Desktop", "Mobile"].includes(name) ? "tab" : "button", { name, exact: true });
	const welcome = page.getByRole("button", { name: "Get Started" });
	await expect(welcome.or(nav).first()).toBeVisible({ timeout: 100_000 });
	if (await welcome.isVisible()) await welcome.click();
	await expect(nav).toBeVisible({ timeout: 30_000 });
	async function tool(name: string) {
		await tab("Tools").click();
		await row(name).click();
		await expect(studio.getByRole("heading", { name, exact: true, level: 2 })).toBeVisible();
	}
	async function settings() {
		await tab("Settings").click();
		await row("Connection and models").click();
	}
	return { studio, button, tab, row, fold, tool, settings };
}

test("previewing and inspecting abilities leave the public theme alone", async ({ page }) => {
	const { studio, button, tab, tool } = await openStudio(page, "?studioPreview=fff9ee-34251f-884016-editorial-compact");
	await expect(studio.getByRole("heading", { name: "Customize theme", exact: true })).toBeVisible();
	await expect(studio.getByText("Shared preview loaded.", { exact: false })).toBeVisible();
	await expect(studio.getByText("#FFF9EE", { exact: true })).toBeVisible();
	await button("Try example").click();
	const home = page.frameLocator('iframe[title="Homepage preview"]');
	await expect
		.poll(() => home.locator("html").evaluate((el) => getComputedStyle(el).getPropertyValue("--section-y").trim()), {
			timeout: 20_000,
		})
		.toBe("120px");
	await button("Mobile").click();
	await expect(studio.locator("iframe")).toHaveCSS("width", "390px");
	await button("Apply theme").click();
	await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
	await button("Discard").click();
	await expect(button("Apply theme")).toBeDisabled();
	await tab("Playground").click();
	await studio.getByRole("link", { name: "All abilities" }).click();
	await expect(studio.locator(".sp-rows > li")).toHaveCount(11);
	await expect(studio.locator(".sp-item-tag").filter({ hasText: "MCP" })).toHaveCount(6);
	await studio.getByRole("link", { name: "Preview theme", exact: true }).click();
	const contract = studio.getByRole("region", { name: "Contract" });
	await expect(contract).toContainText("POST /_emdash/api/plugins/model-studio/abilities/studio/preview-theme/run");
	await expect(contract).toContainText("model-studio__studio__preview-theme");
	await contract.getByText("Inspect schema").click();
	await expect(contract.locator("pre").first()).toContainText("canvas");
	await tool("Customize theme");
	await page.setViewportSize({ width: 390, height: 844 });
	await expect.poll(() => studio.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test("only an explicit save sends reviewed text to EmDash's draft endpoint", async ({ page }) => {
	const saves: Request[] = [];
	await page.route(
		/\/_emdash\/api\/(content\/|plugins\/model-studio\/abilities\/studio\/create-draft\/run)/,
		(route) => {
			if (route.request().method() !== "POST") return route.continue();
			saves.push(route.request());
			return saves.length === 1
				? route.fulfill({ status: 403, json: { success: false, error: { message: "Draft creation denied" } } })
				: route.fulfill({
						status: 201,
						json: { success: true, data: { item: { id: "example-id", status: "draft" } } },
					});
		},
	);
	const { studio, button, tool } = await openStudio(page);
	await tool("Write a post");
	await button("Try example").click();
	const title = studio.getByLabel("Title");
	const save = button("Save as draft");
	await title.fill("A draft under review");
	await studio.getByLabel("Excerpt").fill("Reviewed summary");
	await studio.getByLabel("Body").fill("## Reviewed heading\nReviewed paragraph");
	expect(saves).toHaveLength(0);
	await save.click();
	await expect(studio.getByText("Draft creation denied")).toBeVisible();
	await expect(title).toHaveValue("A draft under review");
	await save.click();
	await expect(studio.getByRole("link", { name: "Open saved draft" })).toHaveAttribute(
		"href",
		"/_emdash/admin/content/posts/example-id",
	);
	expect(saves).toHaveLength(2);
	const block = (style: string, text: string) =>
		expect.objectContaining({ style, children: [expect.objectContaining({ text })] });
	for (const request of saves) {
		expect(new URL(request.url()).pathname).toBe("/_emdash/api/content/posts");
		expect(request.headers()["x-emdash-request"]).toBe("1");
		expect(request.postDataJSON()).toEqual({
			status: "draft",
			data: {
				title: "A draft under review",
				excerpt: "Reviewed summary",
				content: [block("h2", "Reviewed heading"), block("normal", "Reviewed paragraph")],
			},
		});
	}
});

test("the assistant accepts questions only from a signed-in caller with CSRF protection", async ({ request }) => {
	const path = root + "assistant/ask";
	const data = { question: "Which fields does a blog post have?" };
	expect([401, 403]).toContain((await request.post(path, { data, headers })).status());
	await request.get("/_emdash/api/auth/dev-bypass");
	expect((await request.post(path, { data })).status()).toBe(403);
	const injected = await request.post(path, { data: { ...data, tool: "content_publish", slug: "pages" }, headers });
	expect(injected.status()).toBe(400);
	const settings = await request.get(root + "assistant", { headers });
	expect((await settings.json()).data.source).toBe("example");
});

test("ask about post fields and follow up on the mock schema without writing", async ({ page }) => {
	const { studio, button, tool } = await openStudio(page);
	const requests: Request[] = [];
	await page.route("**/_emdash/api/**", (route) => {
		const request = route.request();
		const path = new URL(request.url()).pathname;
		if (request.method() !== "GET" || path === "/_emdash/api/mcp") {
			requests.push(request);
			if (path !== root + "assistant/ask") return route.abort();
		}
		return route.continue();
	});
	await tool("Ask about your site");
	await expect(studio.getByText(/mock MCP server/)).toBeVisible();
	const question = studio.getByRole("textbox", { name: "Question" });
	const log = studio.getByRole("log");
	await expect(button("Send")).toBeDisabled();
	await question.fill("Which fields does a blog post have?");
	await question.press("Enter");
	await expect(log.getByText("Only Title is required.")).toBeVisible({ timeout: 30000 });
	await expect(log.locator("dt")).toHaveCount(6);
	await expect(log.getByText("Featured image", { exact: true })).toBeVisible();
	await expect(log.getByText("schema_get_collection")).toBeVisible();
	await expect(question).toBeFocused();
	await button("Required").click();
	await expect(log.getByText("Required fields (1)")).toBeVisible();
	await question.fill("And the others?");
	await button("Send").click();
	await expect(log.getByText("Optional fields (5)")).toBeVisible();
	await button("Draft fields").click();
	await expect(log.getByText("Fields Studio fills in a draft (3)")).toBeVisible();
	await question.fill("Publish the post");
	await question.press("Enter");
	await expect(log.getByText(/I can’t make changes/)).toBeVisible();
	expect(requests).toHaveLength(5);
	expect(requests[2].postDataJSON()).toEqual({ question: "And the others?", previousView: "required" });
	for (const request of requests) {
		expect(new URL(request.url()).pathname).toBe(root + "assistant/ask");
		expect(request.headers()["x-emdash-request"]).toBe("1");
		expect(request.headers().authorization).toBeUndefined();
	}
	await button("Clear chat").click();
	await expect(log.locator("dt")).toHaveCount(0);
	await expect(question).toHaveValue("");
});

test("mobile assistant keeps denied questions editable and the existing examples available", async ({ page }) => {
	const { studio, button, tab, tool } = await openStudio(page);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
	await tool("Ask about your site");
	await expect(tab("Settings")).toBeInViewport();
	await page.route(
		"**/model-studio/assistant/ask",
		(route) => route.fulfill({ status: 403, json: { success: false, error: { message: "Schema access denied" } } }),
		{ times: 1 },
	);
	const example = "Which fields does a blog post have?";
	await button(example).click();
	await expect(studio.getByRole("alert")).toHaveText("Schema access denied");
	await expect(studio.getByRole("textbox", { name: "Question" })).toHaveValue(example);
	await button("Send").click();
	await expect(studio.getByText("Blog post fields (6)")).toBeVisible({ timeout: 30000 });
	await expect(studio.getByRole("alert")).toHaveCount(0);
	expect(await studio.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
	await tool("Write a post");
	await button("Try example").click();
	await expect(studio.getByLabel("Title")).not.toHaveValue("");
});

test("production Assistant keeps field copy and topic when image browsing is unavailable", async ({ page }) => {
	const asks: Request[] = [];
	await page.route("**/model-studio/assistant**", (route) => {
		const request = route.request();
		const path = new URL(request.url()).pathname;
		if (path.endsWith("/assistant")) {
			return route.fulfill({
				json: {
					success: true,
					data: { source: "example", mediaSource: null, accessKey: "production", canUseAI: false },
				},
			});
		}
		if (path.endsWith("/assistant/ask")) {
			asks.push(request);
			const { question } = request.postDataJSON();
			return route.fulfill({
				json: {
					success: true,
					data:
						question === "Publish the post"
							? { view: "unsupported" }
							: {
									source: "example",
									collection: "posts",
									tool: "schema_get_collection",
									view: "required",
									fields: [
										{
											slug: "title",
											label: "Title",
											type: "string",
											required: true,
											mapped: "title",
										},
									],
								},
				},
			});
		}
		return route.continue();
	});
	const { studio, tool } = await openStudio(page);
	await tool("Ask about your site");
	await expect(studio.getByText("Example library", { exact: true })).toHaveCount(0);
	const question = studio.getByRole("textbox", { name: "Question" });
	const log = studio.getByRole("log");
	await question.fill("Show post fields and images");
	await question.press("Enter");
	await expect(log.getByText(/Ask about post fields only/)).toBeVisible();
	await expect(log.getByText(/Choose one topic/)).toHaveCount(0);
	await question.fill("Recent images");
	await question.press("Enter");
	await expect(log.getByText(/Image browsing isn’t connected\. Use the Media Library/)).toBeVisible();
	await expect(studio.getByRole("heading", { name: "Post fields", exact: true })).toBeVisible();
	await question.fill("Which ones are required?");
	await question.press("Enter");
	await expect(log.getByText("Required fields (1)")).toBeVisible();
	expect(asks).toHaveLength(1);
	await question.fill("Publish the post");
	await question.press("Enter");
	await expect(log.getByText(/I can explain post fields\. I can’t make changes\./)).toBeVisible();
	await expect(log.getByText(/help find images/)).toHaveCount(0);
});

test("AI interpretation is opt-in and a disconnected assistant never offers site reads", async ({ page }) => {
	// Simulate availability and intercept inference before the page loads. No quota is used.
	await page.route("**/model-studio/ai/status", async (route) => {
		const response = await route.fetch();
		const json = await response.json();
		json.data.ready = true;
		await route.fulfill({ response, json });
	});
	const ai: Request[] = [];
	await page.route("**/model-studio/assistant/ask-ai", (route) => {
		ai.push(route.request());
		return route.fulfill({ json: { success: true, data: { view: "unsupported" } } });
	});
	const { studio, button, tool } = await openStudio(page);
	await tool("Ask about your site");
	const toggle = studio.getByRole("switch", { name: /Use Workers AI/ });
	await expect(toggle).not.toBeChecked();
	await toggle.click();
	await expect(studio.getByText(/use inference quota/)).toBeVisible();
	expect(ai).toHaveLength(0);
	await studio.getByRole("textbox", { name: "Question" }).fill("Change the theme");
	await button("Send").click();
	await expect(studio.getByText(/I can’t make changes/)).toBeVisible();
	expect(ai).toHaveLength(1);
	expect(ai[0].postDataJSON()).toEqual({ question: "Change the theme" });
	await tool("Write a post");
	// Allowing AI to read a question is a choice for one sitting. It's off again on the way back.
	await tool("Ask about your site");
	await expect(toggle).not.toBeChecked();
	await tool("Write a post");
	await page.route("**/model-studio/assistant", (route) =>
		route.fulfill({ json: { success: true, data: { source: null, canUseAI: false } } }),
	);
	await tool("Ask about your site");
	await expect(studio.getByText(/Nothing is connected for this yet/)).toBeVisible();
	await expect(button("Send")).toHaveCount(0);
});

test("Workers AI configuration requires a session and CSRF protection and rejects arbitrary inputs", async ({
	request,
}) => {
	const settings = root + "settings/ai";
	for (const path of [settings, settings + "/models", settings + "/model?name=%40cf%2Fmeta%2Ftest"]) {
		expect([401, 403]).toContain((await request.get(path, { headers })).status());
	}
	await request.get("/_emdash/api/auth/dev-bypass");
	const current = await request.get(settings, { headers });
	expect(current.ok()).toBe(true);
	const { data } = await current.json();
	expect(data).toHaveProperty("siteModel");
	expect(data).not.toHaveProperty("token");
	expect((await request.get(settings)).status()).toBe(403);
	for (const [path, body] of [
		["test", { model: data.siteModel, task: "post", confirmed: false, parameters: {}, prompt: "do not run" }],
		["save", { revision: data.revision, value: { ...data.value, endpoint: "example.invalid" } }],
	] as const) {
		const url = settings + "/" + path;
		expect((await request.post(url, { data: body })).status()).toBe(403);
		expect((await request.post(url, { data: body, headers })).status()).toBe(400);
	}
	expect((await (await request.get(settings, { headers })).json()).data.revision).toBe(data.revision);
});

const siteModel = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const selectedModel = "@hf/nousresearch/hermes-2-pro-mistral-7b";
const candidate = "@cf/example/new-chat";
const imageModel = "@cf/example/image";
const initial = { enabled: true, model: null, overrides: {}, parameters: {} };

async function mockDashboard(
	page: Page,
	{
		admin = true,
		connected = true,
		conflict = false,
		failSecondTest = false,
		staleRefresh = false,
		discovery = false,
		invalid = false,
		initialValue = initial,
		catalogOnly = false,
		failInspectionTimes = 0,
	} = {},
) {
	let revision = "first";
	let value = initialValue;
	let invalidStored = invalid;
	let checks = {};
	let tested = 0;
	let inspectionFailures = failInspectionTimes;
	const requests: Request[] = [];
	const capabilities = {
		format: "named",
		tokens: "max_completion_tokens",
		reasoning: { choices: ["low", "high"], mandatory: true, automatic: "low" },
	};
	const controls = ["top_k", "max_tokens", "reasoning_effort"];
	const ranges = { top_k: [1, 40], max_tokens: [1, 512] };
	const models = [siteModel, selectedModel, candidate, imageModel].map((name, index) => ({
		name,
		author: name.split("/")[1],
		tags: [],
		task: index === 3 ? "Text-to-Image" : "Text Generation",
		support: ["supported", "supported", "test", "unsupported"][index],
		requiresPaidAccess: name === candidate,
		vision: discovery && name === candidate,
		controls:
			index < 2
				? ["temperature", "top_p", "frequency_penalty", "presence_penalty", "max_tokens"]
				: [],
	}));
	await page.route("**/model-studio/ai/status", (route) =>
		route.fulfill({
			json: {
				success: true,
				data: {
					canManage: admin,
					ready: connected,
					enabled: value.enabled,
					models: { assistant: siteModel, theme: siteModel, post: siteModel },
				},
			},
		}),
	);
	// The account's role comes from here, and each built-in tool's AI access from the status above.
	if (!admin)
		await page.route("**/model-studio/playground", async (route) => {
			const response = await route.fetch();
			const json = await response.json();
			json.data.canManage = false;
			await route.fulfill({ response, json });
		});
	// Intercept every settings request. No account, configuration or inference is touched.
	await page.route("**/model-studio/settings/ai**", async (route) => {
		const request = route.request();
		requests.push(request);
		const url = new URL(request.url());
		const action = url.pathname.slice((root + "settings/ai").length);
		const json = (data: unknown) => route.fulfill({ json: { success: true, data } });
		if (action === "/models")
			return json({
				source: "binding",
				models: connected ? models : [],
				updated: connected ? Date.now() : null,
				issue: !connected ? "offline" : staleRefresh && url.searchParams.has("refresh") ? "denied" : null,
				stale: staleRefresh && url.searchParams.has("refresh"),
			});
		if (action === "/model") {
			if (url.searchParams.get("name") === candidate) {
				if (inspectionFailures > 0) {
					inspectionFailures--;
					return route.fulfill({
						status: 503,
						json: { success: false, error: { message: "Inspection unavailable" } },
					});
				}
				if (catalogOnly) return json({ controls: [], capabilities, schemaFound: false });
				return json({ controls, ranges, capabilities, schemaFound: true, vision: true });
			}
			return json({ controls: [] });
		}
		if (action === "/test") {
			const { model, task, parameters } = request.postDataJSON();
			const passed = !(failSecondTest && ++tested === 2);
			const sample = {
				model,
				task,
				parameters,
				contract: discovery
					? JSON.stringify([capabilities.format, capabilities.tokens, capabilities.reasoning, controls, ranges, null])
					: undefined,
				source: "binding",
				passed,
				elapsed: 127,
				at: Date.now(),
			};
			checks = { ...checks, [task]: sample };
			if (!passed)
				return route.fulfill({
					status: 502,
					json: { success: false, error: { message: "Invalid structured output." } },
				});
			return json(sample);
		}
		if (action === "/save") {
			if (conflict)
				return route.fulfill({
					status: 409,
					json: { success: false, error: { message: "A different admin saved first." } },
				});
			value = request.postDataJSON().value;
			revision = "next";
			invalidStored = false;
			return json({ value, revision });
		}
		return json({
			value,
			revision,
			siteModel,
			checks,
			canInspect: discovery,
			source: connected ? "binding" : "offline",
			...(invalidStored ? { invalid: true } : {}),
		});
	});
	const ui = await openStudio(page);
	const writes = () => requests.filter((r) => r.method() === "POST");
	return { ...ui, requests, writes };
}

test("an unseen model exposes only detected controls and sends the selected reasoning level for review", async ({
	page,
}) => {
	const { studio, button, writes, settings } = await mockDashboard(page, { discovery: true });
	await settings();
	const slot = studio.getByRole("region", { name: "Post-field questions" });
	await slot.getByRole("button", { name: "Change" }).click();
	const dialog = page.getByRole("dialog");
	await dialog.getByRole("button", { name: "Choose " + candidate, exact: true }).click();
	await expect(slot).toContainText("Named JSON schema");
	await expect(slot).toContainText("Reasoning required");
	await expect(slot).toContainText("Vision");
	await slot.getByText("Advanced controls").click();
	await expect(slot.getByLabel("Maximum tokens")).toHaveAttribute("max", "512");
	await slot.getByLabel("Maximum tokens").fill("513");
	await expect(slot.getByRole("button", { name: "Test model" })).toBeDisabled();
	await slot.getByLabel("Maximum tokens").fill("320");
	await expect(slot.getByLabel("Temperature")).toHaveCount(0);
	await expect(slot.getByLabel("Top-k")).toHaveAttribute("max", "40");
	await slot.getByLabel("Top-k").fill("18");
	await slot.getByText("Automatic · Low").click();
	await expect(page.getByRole("option", { name: "Off", exact: true })).toHaveCount(0);
	await page.getByRole("option", { name: "High", exact: true }).click();
	expect(writes()).toHaveLength(0);
	await slot.getByRole("button", { name: "Test model" }).click();
	await expect(dialog).toContainText("320 tokens, including any reasoning");
	await dialog.getByRole("button", { name: "Run test" }).click();
	await expect(slot.getByText(/Sample passed/)).toBeVisible();
	expect(writes()[0].postDataJSON().parameters).toEqual({ top_k: 18, reasoning_effort: "high", max_tokens: 320 });
	await expect(button("Save settings")).toBeEnabled();
	await slot.getByLabel("Top-k").fill("19");
	await expect(button("Save settings")).toBeDisabled();
	await expect(slot.getByText(/Sample passed/)).toHaveCount(0);
	expect(writes()).toHaveLength(1);
});

test("discover models, test a post override with approval and save reviewed settings", async ({ page }) => {
	const { studio, button, requests, writes, settings, tool } = await mockDashboard(page);
	await settings();
	const save = button("Save settings");
	const post = studio.getByRole("region", { name: "Writing", exact: true });
	const theme = studio.getByRole("region", { name: "Design", exact: true });
	const dialog = page.getByRole("dialog");
	await expect(save).toBeDisabled();
	await button("Refresh catalog").click();
	await expect.poll(() => requests.some((r) => r.url().endsWith("models?refresh=1"))).toBe(true);
	await button("Browse models").click();
	await expect(dialog.getByRole("button", { name: "Choose " + imageModel })).toBeDisabled();
	await dialog.getByLabel("Search models").fill("nousresearch");
	await expect(dialog.getByRole("listitem")).toHaveCount(1);
	await dialog.getByRole("button", { name: "Choose " + selectedModel }).click();
	await expect(theme.getByText(selectedModel)).toBeVisible();
	await theme.getByText("Advanced controls").click();
	await theme.getByLabel("Temperature").fill("0.3");
	await theme.getByLabel("Maximum tokens").fill("200");
	await post.getByRole("button", { name: "Change" }).click();
	await expect(dialog.getByText("Paid access required")).toBeVisible();
	await dialog.getByRole("button", { name: "Choose " + candidate }).click();
	await expect(save).toBeDisabled();
	await post.getByRole("button", { name: "Test model" }).click();
	await expect(dialog.getByText(/uses inference quota/)).toBeVisible();
	await expect(dialog.getByText(/Workers Paid or prepaid AI Gateway credits/)).toBeVisible();
	await dialog.getByRole("button", { name: "Cancel" }).click();
	expect(writes()).toHaveLength(0);
	await post.getByRole("button", { name: "Test model" }).click();
	await dialog.getByRole("button", { name: "Run test" }).click();
	await expect(post.getByText(/Sample passed/)).toBeVisible();
	expect(writes()).toHaveLength(1);
	expect(writes()[0].postDataJSON()).toEqual({ model: candidate, task: "post", parameters: {}, confirmed: true });
	await save.click();
	await expect(studio.getByText(/Settings saved/)).toBeVisible();
	expect(writes()).toHaveLength(2);
	expect(writes()[1].postDataJSON()).toEqual({
		revision: "first",
		value: {
			enabled: true,
			model: selectedModel,
			overrides: { post: candidate },
			parameters: { theme: { temperature: 0.3, max_tokens: 200 } },
		},
	});
	for (const request of requests) expect(request.headers()["x-emdash-request"]).toBe("1");
	await tool("Write a post");
	await expect(studio.getByText(/Cloudflare Workers AI, using new-chat\./)).toBeVisible();
	await settings();
	await expect(post.getByText(candidate)).toBeVisible();
	await expect(post.getByText(/Sample passed/)).toBeVisible();
	await post.getByRole("button", { name: "Use the default model" }).click();
	await expect(post.getByText(selectedModel)).toBeVisible();
	await button("Discard").click();
	await expect(post.getByText(candidate)).toBeVisible();
	await button("Restore defaults").click();
	await expect(post.getByText(siteModel)).toBeVisible();
	expect(writes()).toHaveLength(2);
	await save.click();
	await expect(studio.getByText(/Settings saved/)).toBeVisible();
	expect(writes().at(-1)?.postDataJSON()).toEqual({ revision: "next", value: initial });
});

test("mobile settings preserve unsaved work through cancel and a revision conflict", async ({ page }) => {
	const { studio, button, writes, settings, tab } = await mockDashboard(page, { conflict: true });
	await page.setViewportSize({ width: 390, height: 844 });
	await settings();
	await button("Browse models").click();
	const dialog = page.getByRole("dialog");
	await expect(dialog.getByText(/Browse all Workers AI models/)).toBeVisible();
	await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
	await dialog.getByRole("button", { name: "Choose " + selectedModel }).click();
	await tab("Tools").click();
	await expect(dialog.getByText("Discard unsaved settings?")).toBeVisible();
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await expect(tab("Settings")).toHaveAttribute("aria-current", "page");
	// The browser's own Back button asks too.
	await page.goBack();
	await expect(dialog.getByText("Discard unsaved settings?")).toBeVisible();
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await expect(studio.getByRole("region", { name: "Default model" })).toContainText(selectedModel);
	expect(writes()).toHaveLength(0);
	await button("Save settings").click();
	await expect(studio.getByRole("alert")).toContainText("A different admin saved first.");
	await expect(studio.getByRole("region", { name: "Default model" })).toContainText(selectedModel);
	await button("Reload settings").click();
	await expect(studio.getByRole("region", { name: "Default model" })).toContainText(siteModel);
	await expect(button("Save settings")).toBeDisabled();
	await expect.poll(() => studio.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
	expect(writes()).toHaveLength(1);
});

test("offline settings allow disabling AI without losing manual edits or examples", async ({ page }) => {
	const { studio, button, writes, settings, tool } = await mockDashboard(page, { connected: false });
	await tool("Write a post");
	await button("Try example").click();
	await studio.getByLabel("Title").fill("Keep this");
	await settings();
	await expect(studio.getByText("Not connected", { exact: true })).toBeVisible();
	await expect(button("Browse models")).toBeDisabled();
	await expect(button("Test model").first()).toBeDisabled();
	await studio.getByRole("switch", { name: "Enable Workers AI" }).click();
	await button("Save settings").click();
	await expect(studio.getByText(/Settings saved/)).toBeVisible();
	expect(writes()).toHaveLength(1);
	expect(writes()[0].postDataJSON().value).toEqual({ ...initial, enabled: false });
	await tool("Write a post");
	await expect(studio.getByLabel("Title")).toHaveValue("Keep this");
	await studio.getByLabel("Article brief").fill("Check");
	await expect(button("Generate post")).toBeDisabled();
	await expect(button("Try example")).toBeEnabled();
});

test("the dashboard is hidden without the native manage permission", async ({ page }) => {
	const { studio, button, requests, tool } = await mockDashboard(page, { admin: false });
	await tool("Customize theme");
	// Change something, so that only the role can be what keeps Apply off.
	await button("Try example").click();
	await expect(studio.getByText(/Example loaded/)).toBeVisible();
	await expect(button("Apply theme")).toBeDisabled();
	await expect(button("Discard")).toBeEnabled();
	await expect(studio.getByText(/Only administrators can apply a theme/)).toBeVisible();
	if (await button("Restore original theme").count())
		await expect(button("Restore original theme")).toBeDisabled();
	await tool("Write a post");
	await studio.getByLabel("Article brief").fill("An example");
	await expect(button("Generate post")).toBeDisabled();
	await expect(studio.getByText(/Only administrators can generate with AI/)).toBeVisible();
	expect(requests).toHaveLength(0);
});

test("numeric controls preserve decimal and negative keystrokes", async ({ page }) => {
	const { studio, button, writes, settings } = await mockDashboard(page);
	await settings();
	const theme = studio.getByRole("region", { name: "Design", exact: true });
	await theme.getByText("Advanced controls").click();
	const temperature = theme.getByLabel("Temperature");
	await temperature.click();
	await temperature.pressSequentially("0.05");
	await expect(temperature).toHaveValue("0.05");
	const topP = theme.getByLabel("Top-p");
	await topP.click();
	await topP.pressSequentially("0.05");
	await expect(topP).toHaveValue("0.05");
	const frequency = theme.getByLabel("Frequency penalty");
	await frequency.click();
	await frequency.pressSequentially("-0.5");
	await expect(frequency).toHaveValue("-0.5");
	const presence = theme.getByLabel("Presence penalty");
	await presence.click();
	await presence.pressSequentially("-0.05");
	await expect(presence).toHaveValue("-0.05");
	await expect(theme.getByText(/9,007,199,254,740,991/)).toHaveCount(0);
	await button("Save settings").click();
	await expect(studio.getByText(/Settings saved/)).toBeVisible();
	expect(writes().at(-1)?.postDataJSON().value.parameters.theme).toEqual({
		temperature: 0.05,
		top_p: 0.05,
		frequency_penalty: -0.5,
		presence_penalty: -0.05,
	});
});

test("invalid stored settings keep Save available without no-op reset buttons", async ({ page }) => {
	const { studio, button, writes, settings } = await mockDashboard(page, { invalid: true });
	await settings();
	await expect(studio.getByRole("alert")).toContainText(/invalid/i);
	await expect(button("Save settings")).toBeEnabled();
	await expect(button("Discard")).toBeDisabled();
	await expect(button("Restore defaults")).toBeDisabled();
	await button("Save settings").click();
	await expect(studio.getByText(/Settings saved/)).toBeVisible();
	expect(writes()[0].postDataJSON()).toEqual({ revision: "first", value: initial });
});

test("Restore defaults inspects the site model when it was not selected", async ({ page }) => {
	const { studio, button, requests, settings } = await mockDashboard(page, {
		discovery: true,
		initialValue: { ...initial, model: selectedModel },
	});
	await settings();
	const siteModelCalls = () =>
		requests.filter(
			(request) =>
				new URL(request.url()).pathname.endsWith("/settings/ai/model") &&
				new URL(request.url()).searchParams.get("name") === siteModel,
		);
	await expect(button("Restore defaults")).toBeEnabled();
	expect(siteModelCalls()).toHaveLength(0);
	await button("Restore defaults").click();
	await expect.poll(() => siteModelCalls().length).toBe(1);
	await expect(studio.getByRole("region", { name: "Default model" })).toContainText(siteModel);
});

test("catalog-only inspection is shown once without refetching on reselection", async ({ page }) => {
	const { studio, requests, settings } = await mockDashboard(page, {
		discovery: true,
		catalogOnly: true,
	});
	await settings();
	const assistant = studio.getByRole("region", { name: "Post-field questions" });
	const candidateCalls = () =>
		requests.filter(
			(request) =>
				new URL(request.url()).pathname.endsWith("/settings/ai/model") &&
				new URL(request.url()).searchParams.get("name") === candidate,
		);
	const choose = async (name: string) => {
		await assistant.getByRole("button", { name: "Change" }).click();
		await page.getByRole("dialog").getByRole("button", { name: "Choose " + name }).click();
	};
	await choose(candidate);
	await expect(assistant).toContainText("Catalog information only");
	expect(candidateCalls()).toHaveLength(1);
	await choose(selectedModel);
	await expect(assistant).toContainText(selectedModel);
	await choose(candidate);
	await expect(assistant).toContainText("Catalog information only");
	expect(candidateCalls()).toHaveLength(1);
});

test("network inspection failures do not look like catalog-only and retry after a passing test", async ({
	page,
}) => {
	const { studio, requests, settings } = await mockDashboard(page, {
		discovery: true,
		failInspectionTimes: 1,
	});
	await settings();
	const slot = studio.getByRole("region", { name: "Post-field questions" });
	await slot.getByRole("button", { name: "Change" }).click();
	await page.getByRole("dialog").getByRole("button", { name: "Choose " + candidate }).click();
	await expect(slot).not.toContainText("Catalog information only");
	const candidateCalls = () =>
		requests.filter(
			(request) =>
				new URL(request.url()).pathname.endsWith("/settings/ai/model") &&
				new URL(request.url()).searchParams.get("name") === candidate,
		);
	expect(candidateCalls()).toHaveLength(1);
	await slot.getByRole("button", { name: "Test model" }).click();
	await page.getByRole("dialog").getByRole("button", { name: "Run test" }).click();
	await expect(slot.getByText(/Sample passed/)).toBeVisible();
	await expect.poll(() => candidateCalls().length).toBe(2);
	await expect(slot).toContainText("Named JSON schema");
});

test("a failed retest or a stale catalog cannot approve a changed assignment", async ({ page }) => {
	const { studio, button, writes, tab, row } = await mockDashboard(page, { failSecondTest: true, staleRefresh: true });
	await tab("Settings").focus();
	await page.keyboard.press("Enter");
	await row("Connection and models").focus();
	await page.keyboard.press("Enter");
	const assistant = studio.getByRole("region", { name: "Post-field questions", exact: true });
	await assistant.getByRole("button", { name: "Change" }).click();
	const dialog = page.getByRole("dialog");
	await dialog.getByRole("combobox", { name: /Author/i }).click();
	await page.getByRole("option", { name: "example", exact: true }).click();
	await expect(dialog.getByRole("listitem")).toHaveCount(2);
	await dialog.getByRole("button", { name: "Choose " + candidate }).click();
	const run = async () => {
		await assistant.getByRole("button", { name: "Test model" }).click();
		await dialog.getByRole("button", { name: "Run test" }).click();
	};
	await run();
	await expect(button("Save settings")).toBeEnabled();
	await run();
	await expect(studio.getByRole("alert")).toContainText("Invalid structured output");
	await expect(assistant.getByText(/Sample failed/)).toBeVisible();
	await expect(button("Save settings")).toBeDisabled();
	await run();
	await expect(button("Save settings")).toBeEnabled();
	await button("Refresh catalog").click();
	await expect(studio.getByText(/denied catalog access/)).toBeVisible();
	await expect(assistant.getByText(candidate)).toBeVisible();
	await expect(assistant.getByRole("button", { name: "Test model" })).toBeDisabled();
	await expect(button("Save settings")).toBeDisabled();
	await button("Browse models").click();
	await expect(dialog.getByRole("button", { name: "Choose " + selectedModel })).toBeDisabled();
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);
	expect(writes()).toHaveLength(3);
	expect(writes().every((r) => r.url().endsWith("/test"))).toBe(true);
});

const mediaPath = root + "assistant/media";

async function mediaSession(page: Page, ai = false) {
	if (ai)
		await page.route("**/model-studio/ai/status", async (route) => {
			const response = await route.fetch();
			const json = await response.json();
			json.data.ready = true;
			await route.fulfill({ response, json });
		});
	const { studio, button, tool } = await openStudio(page);
	const mediaPosts: Request[] = [],
		inferenceRequests: Request[] = [],
		mutations: Request[] = [];
	await page.route("**/*", (route) => {
		const request = route.request();
		const path = new URL(request.url()).pathname;
		if (path === mediaPath && request.method() === "POST") {
			mediaPosts.push(request);
			return route.continue();
		}
		if (/\/(ask-ai|generate-|suggest-|ai\/run)/.test(path)) inferenceRequests.push(request);
		else if (
			!["GET", "HEAD"].includes(request.method()) ||
			path.startsWith("/_emdash/api/mcp") ||
			path.startsWith("/_emdash/api/media/")
		)
			mutations.push(request);
		else return route.fallback();
		return route.abort();
	});
	await tool("Ask about your site");
	await expect(studio.getByText("Example library", { exact: true }).first()).toBeVisible();
	if (ai) await studio.getByRole("switch", { name: /Use Workers AI/ }).click();
	const box = studio.getByRole("textbox", { name: "Question", exact: true });
	async function ask(text: string) {
		await box.fill(text);
		await box.press("Enter");
		await expect(box).toHaveValue("");
	}
	function check(actions: string[]) {
		expect(mediaPosts.map((r) => r.postDataJSON().action)).toEqual(actions);
		for (const r of mediaPosts) {
			expect(r.headers()["x-emdash-request"]).toBe("1");
			expect(r.headers().authorization).toBeUndefined();
			expect(Object.keys(r.postDataJSON()).sort()).toEqual(
				r.postDataJSON().action === "recent" ? ["action"] : ["action", "ref"],
			);
		}
		expect(inferenceRequests).toHaveLength(0);
		expect(mutations).toHaveLength(0);
	}
	return {
		studio,
		button,
		tool,
		box,
		ask,
		check,
		counts: studio.locator(".ms-media [role=status]"),
		details: studio.getByRole("button", { name: /Details for/ }),
	};
}

test("media assistant shows partial results and inspects the visible selection", async ({ page }, info) => {
	await page.emulateMedia({ colorScheme: "light" });
	await page.setViewportSize({ width: 1440, height: 1024 });
	const { studio, button, box, ask, check, counts, details } = await mediaSession(page);
	const initial = page.url();
	await button("Recent images").click();
	await expect(counts).toContainText(/12 matches.*12 checked.*More images/i, { timeout: 20000 });
	await expect(details).toHaveCount(12);
	await ask("Which have blank alt text?");
	await expect(counts).toContainText(/3 matches.*12 checked.*1 unknown/);
	await expect(details).toHaveCount(3);
	await ask("Show landscape images about the lake from those 12.");
	await expect(details).toHaveCount(2);
	await expect(studio.getByText(/Caption mentions lake/)).toBeVisible();
	await expect(studio.getByText(/Filename mentions lake/)).toBeVisible();
	await expect(details.nth(1)).toHaveAccessibleName(/lake-walk\.webp/);
	if (process.env.STUDIO_EVIDENCE && info.project.name === "chromium")
		await page.screenshot({ path: process.env.STUDIO_EVIDENCE + "/matches.png" });
	await ask("Show me the second one.");
	const panel = studio.getByRole("region", { name: "Image details" });
	await expect(panel).toContainText("lake-walk.webp");
	await expect(panel).toContainText("1600 × 1200");
	await expect(panel).toContainText("A path beside the water");
	await expect(box).toBeFocused();
	await expect(panel.getByRole("img")).toHaveCount(0);
	await expect(panel.getByRole("heading")).toHaveCSS("color", await panel.evaluate((el) => getComputedStyle(el).color));
	await expect.poll(() => studio.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
	expect(page.url()).toBe(initial);
	await button("Preview").click();
	await expect(panel.getByRole("img")).toBeVisible();
	await expect
		.poll(() => panel.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth))
		.toBeGreaterThan(0);
	if (process.env.STUDIO_EVIDENCE && info.project.name === "chromium")
		await page.screenshot({ path: process.env.STUDIO_EVIDENCE + "/preview.png" });
	await ask("Use this as my featured image.");
	await expect(studio.getByText(/native picker/i)).toBeVisible();
	const link = studio.getByRole("link", { name: "Open Media Library" });
	await expect(link).toHaveAttribute("href", "/_emdash/admin/media");
	await expect(link).toHaveAttribute("target", "_blank");
	check(["recent", "details"]);
});

test("media assistant stays local with AI enabled", async ({ page }, info) => {
	const { studio, button, box, ask, check, counts, details } = await mediaSession(page, true);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
	await ask("Show post fields and images");
	await expect(studio.getByText(/one topic/i)).toBeVisible();
	check([]);
	await button("Review blank alt text").press("Enter");
	await expect(counts).toContainText("3 matches", { timeout: 15000 });
	await ask("What else can you tell me?");
	await expect(studio.getByText(/one topic/i)).toHaveCount(2);
	await ask("Show required fields and the second result");
	await ask("Can I use it in a post field?");
	await ask("Show the featured_image and alt_text fields");
	await expect(studio.getByText(/one topic/i)).toHaveCount(5);
	check(["recent"]);
	await button("Clear filters").press("Enter");
	const search = studio.getByRole("searchbox", { name: "Filter images" });
	await search.fill("steps");
	await expect(details).toHaveCount(2);
	await details.nth(1).focus();
	await page.keyboard.press("Enter");
	const panel = studio.getByRole("region", { name: "Image details" });
	await expect(panel).toContainText("Stone steps in a garden");
	await expect(panel.getByRole("heading")).toHaveCSS("color", await panel.evaluate((el) => getComputedStyle(el).color));
	await expect(panel).toContainText(/preview unavailable/i);
	await expect(box).toBeFocused();
	await expect.poll(() => studio.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
	if (process.env.STUDIO_EVIDENCE && info.project.name === "chromium")
		await page.screenshot({ path: process.env.STUDIO_EVIDENCE + "/mobile.png" });
	await ask("Show more details for the second one");
	await expect(panel).toContainText("Stone steps in a garden");
	check(["recent", "details", "details"]);
	await button("More images").click();
	await expect(counts).toContainText(/15 checked.*No more pages/);
	await expect(button("More images")).toHaveCount(0);
	await ask("More images");
	await search.fill("koala");
	await expect(counts).toContainText("0 matches");
	await expect(details).toHaveCount(0);
	check(["recent", "details", "details", "more"]);
});

test("media assistant finishes a page on its way while you look at another tool", async ({ page }) => {
	const { studio, button, details, tool } = await mediaSession(page);
	const asked: string[] = [];
	page.on("request", (request) => {
		if (new URL(request.url()).pathname === mediaPath) asked.push(request.postDataJSON().action);
	});
	const started = Promise.withResolvers<void>();
	const answer = Promise.withResolvers<void>();
	await page.route(
		"**/assistant/media",
		async (route) => {
			const response = await route.fetch();
			started.resolve();
			await answer.promise;
			await route.fulfill({ response });
		},
		{ times: 1 },
	);
	await button("Recent images").click();
	await started.promise;
	await tool("Write a post");
	await tool("Ask about your site");
	await expect(studio.getByText("Checking images…")).toBeVisible();
	await tool("Write a post");
	answer.resolve();
	await tool("Ask about your site");
	await expect(studio.getByText("shore.jpg", { exact: true })).toBeVisible();
	await expect(details).not.toHaveCount(0);
	// Coming back shows the answer to the one request. It doesn't ask again.
	expect(asked).toEqual(["recent"]);
});

test("media assistant ignores a late page after clearing it, or for another account or library", async ({ page }) => {
	const { studio, button, details } = await mediaSession(page);
	for (const action of ["clear", "identity", "source"]) {
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		let held!: () => void;
		const waiting = new Promise<void>((resolve) => {
			held = resolve;
		});
		await page.route(
			"**/assistant/media",
			async (route) => {
				const response = await route.fetch();
				held();
				await gate;
				await route.fulfill({ response }).catch(() => {
					/* aborted on reset */
				});
			},
			{ times: 1 },
		);
		await button("Recent images").click();
		await waiting;
		await expect(studio.getByText("Checking images…")).toBeVisible();
		if (action === "clear") await button("Clear chat").click();
		else {
			const accessStarted = Promise.withResolvers<void>();
			const accessResponse = Promise.withResolvers<void>();
			await page.route(
				"**/model-studio/assistant",
				async (route) => {
					const response = await route.fetch();
					const json = await response.json();
					if (action === "identity") {
						json.data.accessKey = "different";
						accessStarted.resolve();
						await accessResponse.promise;
					} else json.data.mediaSource = null;
					await route.fulfill({ response, json });
				},
				{ times: 1 },
			);
			await page.evaluate(() => window.dispatchEvent(new Event("focus")));
			if (action === "identity") {
				await accessStarted.promise;
				try {
					release();
					await expect(studio.getByText("Checking images…")).toHaveCount(0);
					await expect(details).toHaveCount(0);
					await expect(studio.getByText("Checking access…")).toBeVisible();
				} finally {
					accessResponse.resolve();
				}
				await expect(button("Recent images")).toBeVisible();
			}
		}
		await expect(studio.getByText("Checking images…")).toHaveCount(0);
		release();
		await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
		await expect(details).toHaveCount(0);
		await expect(studio.getByText("shore.jpg", { exact: true })).toHaveCount(0);
	}
	await expect(button("Recent images")).toHaveCount(0);
	await expect(button("Which fields does a blog post have?")).toBeVisible();
});

test("media assistant keeps failed searches recoverable and never reuses stale selections", async ({ page }) => {
	const { studio, button, box, counts, details } = await mediaSession(page);
	function fail(status: number) {
		return page.route(
			"**/assistant/media",
			(route) =>
				route.fulfill({ status, json: { success: false, error: { message: "Internal error must stay private" } } }),
			{ times: 1 },
		);
	}
	const alert = studio.getByRole("alert");
	await fail(403);
	await button("Recent images").click();
	await expect(alert).toContainText(/denied/i);
	await expect(button("Retry")).toBeVisible();
	await expect(box).toHaveValue("Recent images");
	await button("Retry").click();
	await expect(counts).toContainText("12 checked");
	await fail(502);
	await details.first().click();
	await expect(details.first()).toBeDisabled();
	await expect(button("More images")).toBeEnabled();
	await expect(counts).toContainText(/12 checked.*More images available/);
	await fail(502);
	await button("More images").click();
	await expect(counts).toContainText(/12 checked.*partial/i);
	await expect(details.first()).toBeDisabled();
	await button("Retry").click();
	await expect(counts).toContainText("15 checked");
	for (const [status, message] of [
		[404, /no longer available/i],
		[409, /expired/i],
	] as const) {
		await fail(status);
		await details.first().click();
		await expect(alert).toContainText(message);
		await expect(details.first()).toBeDisabled();
		if (status === 404) {
			await expect(counts).toContainText(/15 checked.*No more pages/);
			await expect(details.nth(1)).toBeEnabled();
		}
		await button("Recent images").click();
		await expect(details.first()).toBeEnabled();
	}
	await fail(503);
	await button("Recent images").click();
	await expect(alert).toContainText(/connect/i);
	await expect(details).toHaveCount(0);
	await page.route(
		"**/assistant/media",
		(route) =>
			route.fulfill({
				json: {
					success: true,
					data: { source: "example", items: [], nextRef: null, moreAvailable: false, canInspect: false },
				},
			}),
		{ times: 1 },
	);
	await button("Retry").click();
	await expect(counts).toContainText("0 checked");
	await expect(studio.getByText(/no images returned/i)).toBeVisible();
	await page.route("**/assistant/ask", (route) => route.continue());
	await button("All fields").click();
	await expect(studio.getByText("Blog post fields (6)")).toBeVisible();
});

test("media assistant requires EmDash authorization and CSRF", async ({ request }) => {
	const data = { action: "recent" };
	expect([401, 403]).toContain((await request.post(mediaPath, { data, headers })).status());
	await request.get("/_emdash/api/auth/dev-bypass");
	expect((await request.post(mediaPath, { data })).status()).toBe(403);
	for (const injected of [{ id: "invented" }, { tool: "media_list" }, { userId: "other" }, { cursor: "raw" }])
		expect((await request.post(mediaPath, { data: { ...data, ...injected }, headers })).status()).toBe(400);
	const allowed = await request.post(mediaPath, { data, headers });
	expect(allowed.status()).toBe(200);
	expect(allowed.headers()["cache-control"]).toMatch(/private,\s*no-store/);
	const page = (await allowed.json()).data;
	expect(page.source).toBe("example");
	expect(page.items).toHaveLength(12);
	for (const item of page.items) {
		expect(item).not.toHaveProperty("id");
		expect(item).not.toHaveProperty("url");
	}
});

test("media assistant leaves the saved-post sidebar and embedded blocks alone", async ({ page }) => {
	const { button, ask, counts, check } = await mediaSession(page);
	const draft = await page.evaluateHandle(
		async (path) => (await import(path)).mount(),
		"/tests/browser/fixtures/model-studio-sidebar.jsx",
	);
	const panel = page.getByRole("complementary", { name: "Mock saved post" });
	const choose = async () => {
		await panel.getByRole("button", { name: "Try example" }).click();
		await panel.getByText("Review title", { exact: true }).click();
	};
	const replace = panel.getByRole("button", { name: "Replace selected" });
	await choose();
	await button("Recent images").click();
	await expect(counts).toContainText("12 checked");
	await ask("Use this as my featured image.");
	expect(await draft.evaluate((d) => d.calls)).toEqual([]);
	await draft.evaluate((d) => d.snapshot.revision++);
	await replace.click();
	await expect(panel.getByRole("alert")).toContainText("post changed");
	expect(await draft.evaluate((d) => d.calls)).toEqual([]);
	await choose();
	await draft.evaluate((d) => (d.snapshot.readOnly = true));
	await replace.click();
	await expect(panel.getByRole("alert")).toContainText("read-only");
	expect(await draft.evaluate((d) => d.calls)).toEqual([]);
	await draft.evaluate((d) => (d.snapshot.readOnly = false));
	await choose();
	await replace.click();
	await expect(panel.getByRole("status")).toContainText("updated");
	expect(await draft.evaluate((d) => d.calls)).toEqual([
		{ operations: [expect.objectContaining({ field: "title", op: "set" })], options: { expectedRevision: 2 } },
	]);
	expect(await draft.evaluate((d) => d.snapshot.content)).toEqual([{ _type: "image", asset: "fixture" }]);
	check(["recent"]);
});

test("saved-post sidebar re-reads the revision after a stale patch race", async ({ page }) => {
	await openStudio(page);
	const draft = await page.evaluateHandle(
		async (path) => (await import(path)).mount(),
		"/tests/browser/fixtures/model-studio-sidebar.jsx",
	);
	const panel = page.getByRole("complementary", { name: "Mock saved post" });
	await panel.getByRole("button", { name: "Try example" }).click();
	await panel.getByText("Review title", { exact: true }).click();
	await draft.evaluate((d) => (d.snapshot.staleOnPatch = true));
	await panel.getByRole("button", { name: "Replace selected" }).click();
	await expect(panel.getByRole("alert")).toContainText("post changed");
	expect(await draft.evaluate((d) => d.snapshot.revision)).toBe(2);
	await panel.getByText("Review title", { exact: true }).click();
	await panel.getByRole("button", { name: "Replace selected" }).click();
	await expect(panel.getByRole("status")).toContainText("updated");
	expect(await draft.evaluate((d) => d.calls[1].options)).toEqual({ expectedRevision: 2 });
});

test("media assistant separates field context and asks again after the visible order changes", async ({ page }) => {
	const { studio, button, box, ask, details, check } = await mediaSession(page);
	const questions: Request[] = [];
	await page.route("**/assistant/ask", (route) => {
		questions.push(route.request());
		return route.continue();
	});
	await button("Which fields does a blog post have?").click();
	await expect(studio.getByText("Blog post fields (6)")).toBeVisible();
	await button("Recent images").click();
	await expect(details).toHaveCount(12);
	await box.fill("Show me the second one.");
	await studio.getByRole("searchbox", { name: "Filter images" }).fill("lake");
	await expect(details).toHaveCount(2);
	await box.press("Enter");
	await expect(studio.getByText(/Choose a current result/)).toBeVisible();
	await ask("Which post fields are required?");
	await expect(studio.getByText("Required fields (1)")).toBeVisible();
	expect(questions.map((q) => q.postDataJSON())).toEqual([
		{ question: "Which fields does a blog post have?" },
		{ question: "Which post fields are required?", previousView: "all" },
	]);
	for (let i = 0; i < 10; i++) await ask("Show fields and images");
	await expect(studio.getByRole("log").locator(".ms-turn")).toHaveCount(10);
	await expect(studio.getByText("Blog post fields (6)")).toHaveCount(0);
	await button("Clear chat").click();
	await expect(details).toHaveCount(0);
	check(["recent"]);
});

test("draft-aware sidebar writes an excerpt and suggests titles with per-entry consent and preserves inline media", async ({
	page,
}) => {
	const requests: Request[] = [];
	await page.route("**/model-studio/ai/status", (route) =>
		route.fulfill({
			json: {
				success: true,
				data: {
					canManage: true,
					ready: true,
					enabled: true,
					models: { assistant: siteModel, theme: siteModel, post: siteModel },
				},
			},
		}),
	);
	await page.route(/\/model-studio\/abilities\/studio\/suggest-(excerpt|titles)\/run$/, (route) => {
		const request = route.request();
		requests.push(request);
		if (request.url().includes("suggest-excerpt")) {
			return route.fulfill({
				json: {
					success: true,
					data: {
						ok: true,
						result: {
							excerpt: "Your contact form says the message was sent. Did it actually reach your inbox?",
						},
					},
				},
			});
		}
		return route.fulfill({
			json: {
				success: true,
				data: {
					ok: true,
					result: {
						titles: [
							{ angle: "Direct", title: "Test your website contact form before busy season" },
							{ angle: "Question-led", title: "Are website enquiries actually reaching your inbox?" },
							{ angle: "Benefit-focused", title: "Catch missed customer enquiries with a quick phone check" },
						],
					},
				},
			},
		});
	});
	await openStudio(page);
	const bodyBlocks = [
		{ _type: "image", asset: "fixture-hero" },
		{
			_type: "block",
			style: "h2",
			markDefs: [],
			children: [{ _type: "span", marks: [], text: "Send a test message" }],
		},
		{
			_type: "block",
			style: "normal",
			markDefs: [],
			children: [{ _type: "span", marks: [], text: "Try your contact form on a phone before busy season." }],
		},
	];
	const draft = await page.evaluateHandle(
		async ({ path, blocks }) =>
			(await import(path)).mount({
				fields: {
					title: "Check your contact form",
					excerpt: "A short test on your phone can catch a missed enquiry.",
					content: blocks,
				},
			}),
		{ path: "/tests/browser/fixtures/model-studio-sidebar.jsx", blocks: bodyBlocks },
	);
	const panel = page.getByRole("complementary", { name: "Mock saved post" });
	await expect(panel.getByRole("combobox", { name: "Action" })).toContainText("Write an excerpt");
	const consent = panel.getByRole("checkbox", { name: /Send this draft’s text/ });
	const generateExcerpt = panel.getByRole("button", { name: "Generate suggestion" });
	await expect(consent).not.toBeChecked();
	await expect(generateExcerpt).toBeDisabled();
	expect(requests).toHaveLength(0);

	// Offline example works without sending draft text or enabling consent.
	await panel.getByRole("button", { name: "Try example" }).click();
	await expect(panel.getByText("A short test on your phone can catch a missed enquiry.")).toBeVisible();
	await expect(panel.getByLabel("Suggested excerpt")).toHaveValue(/busy season/);
	await panel.getByRole("button", { name: "Discard" }).click();
	expect(requests).toHaveLength(0);

	// Explicit consent enables live excerpt generation.
	await consent.click();
	await expect(generateExcerpt).toBeEnabled();
	await panel.getByLabel("Instructions (optional)").fill("Keep it conversational.");
	await generateExcerpt.click();
	await expect(panel.getByLabel("Suggested excerpt")).toHaveValue(
		"Your contact form says the message was sent. Did it actually reach your inbox?",
	);
	expect(requests).toHaveLength(1);
	expect(requests[0].postDataJSON()).toEqual({
		draft: {
			title: "Check your contact form",
			excerpt: "A short test on your phone can catch a missed enquiry.",
			body: "## Send a test message\n\nTry your contact form on a phone before busy season.",
		},
		instructions: "Keep it conversational.",
	});

	// Plain-text validation catches HTML before patching; edited plain text patches only excerpt.
	await panel.getByLabel("Suggested excerpt").fill("<b>Do not patch HTML</b>");
	await panel.getByRole("button", { name: "Use excerpt" }).click();
	await expect(panel.getByRole("alert")).toContainText(/Plain text only/i);
	expect(await draft.evaluate((d) => d.calls)).toHaveLength(0);

	await panel.getByLabel("Suggested excerpt").fill("Edited excerpt ready for readers.");
	await panel.getByRole("button", { name: "Use excerpt" }).click();
	await expect(panel.getByRole("status")).toContainText("Excerpt updated");
	expect(await draft.evaluate((d) => d.calls)).toEqual([
		{
			operations: [{ op: "set", field: "excerpt", value: "Edited excerpt ready for readers." }],
			options: { expectedRevision: 1 },
		},
	]);
	expect(await draft.evaluate((d) => d.snapshot.fields.content)).toEqual(bodyBlocks);

	// Switching actions on the same entry preserves consent.
	await panel.getByRole("combobox", { name: "Action" }).click();
	await page.getByRole("option", { name: "Suggest titles", exact: true }).click();
	await expect(consent).toBeChecked();
	await panel.getByRole("button", { name: "Generate suggestions" }).click();
	await expect(panel.getByText("Question-led", { exact: true })).toBeVisible();
	await panel.getByRole("radio", { name: /Are website enquiries actually reaching your inbox/ }).click();
	await expect(panel.getByLabel("Selected title")).toHaveValue("Are website enquiries actually reaching your inbox?");
	await panel.getByLabel("Selected title").fill("Are customer enquiries reaching your inbox?");

	// Stale revision updates current title preview without discarding the user's edited suggestion.
	await draft.evaluate((d) => {
		d.snapshot.fields.title = "Updated elsewhere";
		d.snapshot.staleOnPatch = true;
	});
	await panel.getByRole("button", { name: "Use title" }).click();
	await expect(panel.getByRole("alert")).toContainText("post changed");
	await expect(panel.getByText("Updated elsewhere")).toBeVisible();
	await expect(panel.getByLabel("Selected title")).toHaveValue("Are customer enquiries reaching your inbox?");
	await panel.getByRole("button", { name: "Use title" }).click();
	await expect(panel.getByRole("status")).toContainText("Title updated");
	expect(await draft.evaluate((d) => d.calls.at(-1))).toEqual({
		operations: [{ op: "set", field: "title", value: "Are customer enquiries reaching your inbox?" }],
		options: { expectedRevision: 2 },
	});
	expect(await draft.evaluate((d) => d.snapshot.fields.content)).toEqual(bodyBlocks);

	// Consent resets when switching entries, changing locales, or reopening the editor.
	await draft.evaluate((d) => d.render("second-post", "en"));
	await expect(panel.getByRole("checkbox", { name: /Send this draft’s text/ })).not.toBeChecked();
	await panel.getByRole("checkbox", { name: /Send this draft’s text/ }).click();
	await expect(panel.getByRole("checkbox", { name: /Send this draft’s text/ })).toBeChecked();
	await draft.evaluate((d) => d.render("second-post", "es"));
	await expect(panel.getByRole("checkbox", { name: /Send this draft’s text/ })).not.toBeChecked();
	await panel.getByRole("checkbox", { name: /Send this draft’s text/ }).click();
	await draft.evaluate((d) => d.unmount());

	const reopened = await page.evaluateHandle(
		async ({ path, blocks }) =>
			(await import(path)).mount({
				fields: { title: "Reopened", excerpt: "", content: blocks },
				entryId: "second-post",
				locale: "es",
			}),
		{ path: "/tests/browser/fixtures/model-studio-sidebar.jsx", blocks: bodyBlocks },
	);
	await expect(panel.getByRole("checkbox", { name: /Send this draft’s text/ })).not.toBeChecked();
	await reopened.evaluate((d) => d.unmount());
});

test("draft-aware sidebar defaults to Suggest titles when no excerpt field is configured", async ({ page }) => {
	await openStudio(page);
	const draft = await page.evaluateHandle(
		async (path) =>
			(await import(path)).mount({
				panelOptions: { excerptField: null },
				fieldDefinitions: [
					{ slug: "title", label: "Headline", type: "string" },
					{ slug: "content", label: "Body", type: "portableText" },
				],
				fields: {
					title: "Existing headline",
					content: [
						{
							_type: "block",
							style: "normal",
							markDefs: [],
							children: [{ _type: "span", marks: [], text: "A populated body paragraph." }],
						},
					],
				},
			}),
		"/tests/browser/fixtures/model-studio-sidebar.jsx",
	);
	const panel = page.getByRole("complementary", { name: "Mock saved post" });
	const action = panel.getByRole("combobox", { name: "Action" });
	await expect(action).toContainText("Suggest titles");
	await action.click();
	await expect(page.getByRole("option", { name: "Write an excerpt" })).toHaveCount(0);
	await expect(page.getByRole("option", { name: "Suggest titles" })).toBeVisible();
	await expect(page.getByRole("option", { name: "Draft from brief" })).toBeVisible();
	await page.keyboard.press("Escape");

	await panel.getByRole("button", { name: "Try example" }).click();
	await expect(panel.getByText("Existing headline")).toBeVisible();
	await expect(panel.getByText("Direct", { exact: true })).toBeVisible();
	await panel.getByLabel("Selected title").fill("Internal\nlinks   guide");
	await panel.getByRole("button", { name: "Use title" }).click();
	await expect(panel.getByRole("status")).toContainText("Title updated");
	expect(await draft.evaluate((d) => d.calls)).toEqual([
		{
			operations: [{ op: "set", field: "title", value: "Internal links guide" }],
			options: { expectedRevision: 1 },
		},
	]);
});

test("draft-aware sidebar waits for custom field mapping and reports lookup failures before enabling actions", async ({
	page,
}) => {
	await openStudio(page);
	const targetStarted = Promise.withResolvers<void>();
	const releaseTarget = Promise.withResolvers<void>();
	let targetCalls = 0;
	await page.route("**/model-studio/post-target", async (route) => {
		targetCalls++;
		if (targetCalls === 1) {
			targetStarted.resolve();
			await releaseTarget.promise;
			return route.fulfill({
				status: 500,
				json: { success: false, error: { message: "Field mapping unavailable" } },
			});
		}
		return route.fulfill({
			json: {
				success: true,
				data: {
					collection: "posts",
					titleField: "headline",
					excerptField: "summary",
					bodyField: "story",
				},
			},
		});
	});
	const draft = await page.evaluateHandle(
		async (path) =>
			(await import(path)).mount({
				fieldDefinitions: [
					{ slug: "title", label: "Default title", type: "string" },
					{ slug: "excerpt", label: "Default excerpt", type: "text" },
					{ slug: "content", label: "Default content", type: "portableText" },
					{ slug: "headline", label: "Story headline", type: "string" },
					{ slug: "summary", label: "Story summary", type: "text" },
					{ slug: "story", label: "Story body", type: "portableText" },
				],
				fields: {
					title: "Default title text",
					excerpt: "Default excerpt must not be reviewed",
					content: [
						{
							_type: "block",
							style: "normal",
							markDefs: [],
							children: [{ _type: "span", marks: [], text: "Default content text." }],
						},
					],
					headline: "Custom headline text",
					summary: "Current custom summary",
					story: [
						{
							_type: "block",
							style: "normal",
							markDefs: [],
							children: [{ _type: "span", marks: [], text: "Custom story body text." }],
						},
					],
				},
			}),
		"/tests/browser/fixtures/model-studio-sidebar.jsx",
	);
	const panel = page.getByRole("complementary", { name: "Mock saved post" });

	// While /post-target is pending, no draft actions can start against default fields.
	await targetStarted.promise;
	await expect(panel.getByText(/Loading field settings/)).toBeVisible();
	await expect(panel.getByRole("button", { name: "Try example" })).toHaveCount(0);
	await expect(panel.getByRole("combobox", { name: "Action" })).toHaveCount(0);

	// A failed /post-target lookup reports an alert and never falls back to default mappings.
	releaseTarget.resolve();
	await expect(panel.getByRole("alert")).toContainText("Field mapping unavailable");
	await expect(panel.getByRole("button", { name: "Try example" })).toHaveCount(0);

	// Retrying loads the custom mapping and binds review and patching strictly to summary.
	await panel.getByRole("button", { name: "Retry" }).click();
	await expect(panel.getByRole("combobox", { name: "Action" })).toContainText("Write an excerpt");
	await panel.getByRole("button", { name: "Try example" }).click();
	await expect(panel.getByText("Current custom summary")).toBeVisible();
	await expect(panel.getByText("Default excerpt must not be reviewed")).toHaveCount(0);
	await panel.getByRole("button", { name: "Use excerpt" }).click();
	await expect(panel.getByRole("status")).toContainText("Excerpt updated");
	expect(await draft.evaluate((d) => d.calls)).toEqual([
		{
			operations: [expect.objectContaining({ op: "set", field: "summary" })],
			options: { expectedRevision: 1 },
		},
	]);
	expect(await draft.evaluate((d) => d.snapshot.fields.excerpt)).toBe("Default excerpt must not be reviewed");
});

const richBody = [
	{
		_key: "start",
		_type: "block",
		style: "normal",
		markDefs: [{ _type: "link", _key: "url", href: "https://example.org/private-link" }],
		children: [
			{ _type: "span", _key: "intro", text: "Original introduction", marks: ["url", "strong"] },
			{ _type: "image", _key: "inline", alt: "Private alt" },
		],
	},
	{ _type: "image", _key: "photo", asset: { _ref: "private-media" } },
	{ _type: "custom", _key: "card", data: { url: "private-embed" } },
];

async function openBrief(page: Page, options: Record<string, unknown> = {}) {
	await openStudio(page);
	const draft = await page.evaluateHandle(async ({ path, options }) => (await import(path)).mount(options), {
		path: "/tests/browser/fixtures/model-studio-sidebar.jsx",
		options,
	});
	const panel = page.getByRole("complementary", { name: "Mock saved post" });
	const action = panel.getByRole("combobox", { name: "Action" });
	await action.click();
	await page.getByRole("option", { name: "Draft from brief" }).click();
	const button = (name: string) => panel.getByRole("button", { name, exact: true });
	const choose = (name: string) => panel.getByRole("checkbox", { name, exact: true });
	const body = panel.getByRole("textbox", { name: "Suggested body" });
	const append = panel.getByRole("radio", { name: "Append to body" });
	const replace = panel.getByRole("radio", { name: "Replace body" });
	return { draft, panel, button, choose, body, append, replace };
}

test("brief review previews and appends edited blocks in one atomic patch with no inference", async ({ page }) => {
	const sent: Request[] = [];
	page.on("request", (request) => {
		if (/\/model-studio\/abilities\/studio\/(generate-|suggest-)/.test(request.url())) sent.push(request);
	});
	const { draft, panel, button, choose, body, append } = await openBrief(page, {
		fields: { title: "Original title", excerpt: "Original excerpt", content: richBody },
	});
	await button("Try example").click();
	await expect(panel.getByText("Original title")).toBeVisible();
	await expect(panel.getByText("Original excerpt")).toBeVisible();
	await expect(panel.getByText("Original introduction")).toBeVisible();
	await expect(panel.getByText(/3 blocks · 3 embedded items/)).toBeVisible();
	await expect(panel).not.toContainText(/private/i);
	await expect(panel.getByRole("checkbox", { checked: true })).toHaveCount(0);
	await expect(button("Apply selected")).toBeDisabled();

	await choose("Review title").click();
	await panel.getByLabel("Suggested title").fill("Edited\n  title");
	await choose("Review body").press("Space");
	await expect(append).toBeChecked();
	await expect(panel.getByText("Replace title · Append to body")).toBeVisible();
	await body.fill("<img src='invalid'>");
	await button("Apply selected").click();
	await expect(panel.getByRole("alert")).toContainText("Plain text only");
	expect(await draft.evaluate((d) => d.calls)).toEqual([]);

	await body.fill("### Checklist\n- One\n- Two\n1. First\n2. Second");
	const preview = panel.locator("summary");
	await preview.press("Enter");
	await expect(panel.getByRole("heading", { name: "Checklist", level: 3 })).toBeVisible();
	await expect(panel.locator("ul li")).toHaveText(["One", "Two"]);
	await expect(panel.locator("ol li")).toHaveText(["First", "Second"]);
	await button("Apply selected").click();
	await expect(panel.getByRole("status")).toContainText("updated");
	const calls = await draft.evaluate((d) => d.calls);
	expect(calls).toHaveLength(1);
	expect(calls[0].options).toEqual({ expectedRevision: 1 });
	expect(calls[0].operations).toEqual([
		{ op: "set", field: "title", value: "Edited title" },
		{
			op: "set",
			field: "content",
			value: [
				...richBody,
				expect.objectContaining({ style: "h3", children: [expect.objectContaining({ text: "Checklist" })] }),
				expect.objectContaining({ listItem: "bullet", level: 1 }),
				expect.objectContaining({ listItem: "bullet", level: 1 }),
				expect.objectContaining({ listItem: "number", level: 1 }),
				expect.objectContaining({ listItem: "number", level: 1 }),
			],
		},
	]);
	expect(await draft.evaluate((d) => d.snapshot.fields.excerpt)).toBe("Original excerpt");
	expect(sent).toHaveLength(0);
});

test("brief review replaces an image-only body only after an explicit choice and resets on discard", async ({
	page,
}) => {
	const { draft, panel, button, choose, body, append, replace } = await openBrief(page);
	await button("Try example").click();
	const check = choose("Review body");
	await check.click();
	await expect(append).toBeChecked();
	await expect(panel.getByText(/1 block · 1 embedded item/)).toBeVisible();
	await replace.click();
	await expect(panel.getByText(/removes the entire current body/)).toBeVisible();
	await check.click();
	await check.click();
	await expect(append).toBeChecked();
	await replace.click();
	await button("Discard").click();
	await expect(body).toHaveCount(0);
	expect(await draft.evaluate((d) => d.calls)).toHaveLength(0);
	await button("Try example").click();
	await expect(check).not.toBeChecked();
	await check.click();
	await expect(append).toBeChecked();
	await replace.click();
	await body.fill("One new paragraph.");
	await button("Replace selected").click();
	await expect(panel.getByRole("status")).toContainText("updated");
	expect(await draft.evaluate((d) => d.snapshot.fields.content)).toEqual([
		expect.objectContaining({ _type: "block", children: [expect.objectContaining({ text: "One new paragraph." })] }),
	]);
});

test("brief review refreshes current values and resets replacement after both kinds of stale revision", async ({
	page,
}) => {
	const { draft, panel, choose, button, body, append, replace } = await openBrief(page, {
		fields: { title: "Before review", content: richBody },
	});
	await button("Try example").click();
	await body.fill("Keep this edit through both changes.");
	await choose("Review body").click();
	await replace.click();
	await draft.evaluate((d) => {
		d.snapshot.fields.title = "Revised title";
		d.snapshot.fields.content.push({ _type: "image", _key: "important" });
		d.snapshot.revision++;
	});
	await button("Replace selected").click();
	await expect(panel.getByRole("alert")).toContainText("post changed");
	await expect(panel.getByText("Revised title")).toBeVisible();
	await expect(panel.getByText(/4 blocks · 4 embedded items/)).toBeVisible();
	await expect(choose("Review body")).not.toBeChecked();
	expect(await draft.evaluate((d) => d.calls)).toHaveLength(0);
	await choose("Review body").click();
	await expect(append).toBeChecked();
	await draft.evaluate((d) => {
		d.snapshot.fields.excerpt = "Concurrent update";
		d.snapshot.staleOnPatch = true;
	});
	await button("Append to body").click();
	await expect(panel.getByRole("alert")).toContainText("post changed");
	await expect(panel.getByText("Concurrent update")).toBeVisible();
	await expect(choose("Review body")).not.toBeChecked();
	await expect(body).toHaveValue("Keep this edit through both changes.");
	await choose("Review body").click();
	await button("Append to body").click();
	await expect(panel.getByRole("status")).toContainText("updated");
	expect(await draft.evaluate((d) => d.calls.at(-1))).toEqual({
		operations: [
			{
				op: "set",
				field: "content",
				value: [
					...richBody,
					{ _type: "image", _key: "important" },
					expect.objectContaining({
						children: [expect.objectContaining({ text: "Keep this edit through both changes." })],
					}),
				],
			},
		],
		options: { expectedRevision: 3 },
	});
});

test("brief review sends only the brief and appends to the mapped body beyond the clipped preview", async ({
	page,
}) => {
	const requests: Request[] = [];
	await page.route("**/model-studio/ai/status", (route) =>
		route.fulfill({ json: { success: true, data: { canManage: true, ready: true, models: { post: siteModel } } } }),
	);
	await page.route("**/model-studio/abilities/studio/generate-post/run", (route) => {
		requests.push(route.request());
		if (requests.length === 1) {
			return route.fulfill({ json: { success: true, data: { result: { title: "Incomplete" } } } });
		}
		return route.fulfill({
			json: {
				success: true,
				data: { result: { title: "Alternative", excerpt: "Summary", body: "## Final check\nRead it aloud." } },
			},
		});
	});
	const story = [
		{ _type: "block", _key: "long", children: [{ _type: "span", text: "A long paragraph. ".repeat(1100) }] },
		...richBody,
	];
	const { draft, panel, button, choose, append } = await openBrief(page, {
		panelOptions: { titleField: "headline", excerptField: null, bodyField: "story" },
		fieldDefinitions: [
			{ slug: "headline", label: "Headline", type: "string" },
			{ slug: "story", label: "Story", type: "portableText" },
			{ slug: "content", label: "Wrong field", type: "portableText" },
		],
		fields: { headline: "Private headline", story, content: [] },
	});
	await panel.getByLabel("Post brief").fill("  Add a final check  ");
	await button("Generate suggestion").click();
	await expect(panel.getByRole("alert")).toContainText("incomplete or invalid");
	await expect(panel.getByText("Review changes")).toHaveCount(0);
	expect(await draft.evaluate((d) => d.calls)).toHaveLength(0);
	await button("Generate suggestion").click();
	await expect(panel.getByText(/Only the start of the body/)).toBeVisible();
	await expect(panel.getByText("Private headline")).toBeVisible();
	await expect(panel.getByLabel("Suggested excerpt")).toHaveCount(0);
	await expect(choose("Wrong field")).toHaveCount(0);
	expect(requests).toHaveLength(2);
	for (const request of requests) expect(request.postDataJSON()).toEqual({ prompt: "Add a final check" });
	await choose("Story").click();
	await expect(append).toBeChecked();
	await button("Append to body").click();
	await expect(panel.getByRole("status")).toContainText("updated");
	const fields = await draft.evaluate((d) => d.snapshot.fields);
	expect(fields.story.slice(0, -2)).toEqual(story);
	expect(fields.story.at(-2).style).toBe("h2");
	expect(fields.story.at(-1).children[0].text).toBe("Read it aloud.");
	expect(fields.headline).toBe("Private headline");
	expect(fields.content).toEqual([]);
});

test("brief review handles empty and unsupported bodies and rejects a changed field definition", async ({ page }) => {
	const { draft, panel, button, choose, body, replace } = await openBrief(page, { fields: { content: [] } });
	await button("Try example").click();
	await expect(panel.getByText("No body yet.")).toBeVisible();
	await choose("Review body").click();
	await expect(replace).toHaveCount(0);
	await body.fill("   ");
	await button("Insert body").click();
	await expect(panel.getByRole("alert")).toContainText("Enter plain text");
	await body.fill("Start here.");
	await button("Insert body").click();
	await expect(panel.getByRole("status")).toContainText("updated");
	expect(await draft.evaluate((d) => d.snapshot.fields.content[0].children[0].text)).toBe("Start here.");

	await draft.evaluate((d) => {
		d.snapshot.fields.content = "Invalid serialized content";
		d.snapshot.revision++;
	});
	await button("Try example").click();
	await expect(choose("Review body")).toBeDisabled();
	await expect(panel.getByText(/can’t read this body format/)).toBeVisible();
	await expect(choose("Review title")).toBeEnabled();
	await button("Discard").click();
	await draft.evaluate((d) => {
		d.snapshot.fields.content = [];
		d.snapshot.revision++;
	});
	await button("Try example").click();
	await choose("Review body").click();
	await draft.evaluate((d) => (d.snapshot.fieldDefinitions[2].type = "text"));
	await button("Insert body").click();
	await expect(panel.getByRole("alert")).toContainText("field types");
	expect(await draft.evaluate((d) => d.calls)).toHaveLength(1);
});

const draftPageFields = {
	title: "Working draft",
	slug: "private-page",
	template: "blocks",
	summary: "Saved summary.",
	keywords: "",
	content: [
		{ _type: "lf_page_intro", headline: "Useful headings", image: { src: "/private-image" } },
		{
			_type: "lf_card_grid",
			layout: "columns",
			cards: [{ text: "Copy on a card", benefit: "Private benefit from the old layout", link_url: "/private-url" }],
		},
		{ _type: "lf_enquiry", subject: "Private subject", notes_placeholder: "Personal details" },
	],
	body: richBody,
	"seo.description": "Separate SEO text",
};

const pageSuggestion = { summary: "A clearer summary.", keywords: "website care, contact form" };
const pageRoute = "**/model-studio/abilities/studio/suggest-page-metadata/run";

async function openPagePanel(page: Page, options: Record<string, unknown> = {}, available = true) {
	await page.route("**/model-studio/ai/status", (route) =>
		route.fulfill({
			json: {
				success: true,
				data: { canManage: true, ready: available, enabled: available, models: { post: siteModel } },
			},
		}),
	);
	await openStudio(page);
	const draft = await page.evaluateHandle(async ({ path, options }) => (await import(path)).mount(options), {
		path: "/tests/browser/fixtures/model-studio-sidebar.jsx",
		options: {
			fields: draftPageFields,
			fieldDefinitions: [
				{ slug: "title", type: "string" },
				{ slug: "summary", type: "text" },
				{ slug: "keywords", type: "text" },
				{ slug: "content", type: "blocks" },
				{ slug: "body", type: "portableText" },
				{ slug: "seo.description", type: "text" },
			],
			pageOptions: {},
			...options,
		},
	});
	const panel = page.getByRole("complementary", { name: "Mock saved page" });
	const button = (name: string) => panel.getByRole("button", { name, exact: true });
	const check = (name: string) => panel.getByRole("checkbox", { name, exact: true });
	const consent = check("Send this page’s text to Cloudflare Workers AI");
	const summary = panel.getByRole("textbox", { name: "Suggested summary" });
	const keywords = panel.getByRole("textbox", { name: "Suggested keywords" });
	await button("Check page").click();
	return { draft, panel, button, check, consent, summary, keywords };
}

test("page search checks and examples stay local and update only the selected fields", async ({ page }) => {
	const attempts: Request[] = [];
	await page.route(pageRoute, (route) => {
		attempts.push(route.request());
		return route.abort();
	});
	const { draft, panel, button, check, summary, keywords } = await openPagePanel(page, {}, false);
	await expect(panel.getByText("Add search keywords.")).toBeVisible();
	await expect(button("Generate suggestions")).toHaveCount(0);
	await button("Try example").press("Enter");
	await expect(panel.getByRole("heading", { name: "Review search text" })).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(check("Summary")).toBeFocused();
	await expect(check("Summary")).not.toBeChecked();
	await expect(check("Search keywords")).not.toBeChecked();
	await expect(button("Apply selected")).toBeDisabled();
	await expect(panel.getByText("Saved summary.")).toBeVisible();
	await check("Summary").click();
	await summary.fill("<b>Not plain text</b>");
	await expect(panel.getByRole("alert")).toContainText("Plain text");
	await expect(button("Apply selected")).toBeDisabled();
	await summary.fill("Reviewed\nsummary.");
	await check("Search keywords").click();
	await keywords.fill("Care,  CARE");
	await expect(panel.getByRole("alert")).toContainText("duplicate");
	await expect(button("Apply selected")).toBeDisabled();
	await keywords.fill("Website care,contact  form");
	await button("Apply selected").click();
	await expect(panel.getByText("All checks passed")).toBeVisible();
	expect(await draft.evaluate((d) => d.calls)).toEqual([
		{
			operations: [
				{ op: "set", field: "summary", value: "Reviewed summary." },
				{ op: "set", field: "keywords", value: "Website care, contact form" },
			],
			options: { expectedRevision: 1 },
		},
	]);
	expect(await draft.evaluate((d) => d.snapshot.fields)).toMatchObject({
		...draftPageFields,
		summary: "Reviewed summary.",
		keywords: "Website care, contact form",
	});
	await button("Try example").click();
	await button("Discard").click();
	expect(await draft.evaluate((d) => d.calls.length)).toBe(1);
	expect(attempts).toEqual([]);
});

test("page search sends only reviewed copy after consent and rejects sending changed text", async ({ page }) => {
	const requests: unknown[] = [];
	await page.route(pageRoute, (route) => {
		requests.push(route.request().postDataJSON());
		return route.fulfill({ json: { success: true, data: { ok: true, result: pageSuggestion } } });
	});
	const { draft, panel, button, check, consent, keywords } = await openPagePanel(page);
	await expect(consent).not.toBeChecked();
	await expect(button("Generate suggestions")).toBeDisabled();
	await panel.getByText("Page text to send").click();
	const preview = panel.getByRole("region", { name: "Page text preview" });
	await expect(preview).toContainText("Copy on a card");
	await expect(preview).not.toContainText(/private|personal|Saved summary|Original introduction|Separate SEO/i);
	await consent.click();
	await draft.evaluate((d) => {
		d.snapshot.fields.content[0].headline = "Updated headline";
		d.snapshot.revision++;
	});
	await button("Generate suggestions").click();
	await expect(panel.getByRole("alert")).toContainText("page changed");
	await expect(consent).not.toBeChecked();
	await expect(preview).toContainText("Updated headline");
	expect(requests).toEqual([]);
	await panel.getByLabel("Instructions (optional)").fill("Be specific.");
	await consent.click();
	await button("Generate suggestions").click();
	await expect(keywords).toHaveValue(pageSuggestion.keywords);
	expect(requests).toEqual([
		{
			draft: { title: "Working draft", body: "Updated headline\n\nCopy on a card" },
			instructions: "Be specific.",
		},
	]);
	await check("Search keywords").click();
	await keywords.fill("site care, draft checks");
	await button("Apply selected").click();
	await expect(panel.getByText("Selected fields updated in the editor.")).toBeVisible();
	expect(await draft.evaluate((d) => d.calls)).toEqual([
		{
			operations: [{ op: "set", field: "keywords", value: "site care, draft checks" }],
			options: { expectedRevision: 2 },
		},
	]);
	await consent.click();
	await draft.evaluate((d) => d.render("fictional", "fr"));
	await button("Check page").click();
	await expect(consent).not.toBeChecked();
	await expect(panel.getByLabel("Instructions (optional)")).toHaveValue("");
	await consent.click();
	await draft.evaluate((d) => d.render("other", "fr"));
	await button("Check page").click();
	await expect(consent).not.toBeChecked();
});

test("page search keeps edits but clears approvals on stale revisions and mid-patch races", async ({ page }) => {
	const { draft, panel, button, check, summary } = await openPagePanel(page);
	await button("Try example").click();
	await summary.fill("Keep this edit.");
	await check("Summary").click();
	await draft.evaluate((d) => {
		d.snapshot.revision++;
		d.snapshot.fields.summary = "New current text";
	});
	await button("Apply selected").click();
	await expect(panel.getByRole("alert")).toContainText("page changed");
	await expect(panel.getByText("New current text")).toBeVisible();
	await expect(summary).toHaveValue("Keep this edit.");
	await expect(check("Summary")).not.toBeChecked();
	expect(await draft.evaluate((d) => d.calls)).toEqual([]);
	await check("Summary").click();
	await draft.evaluate((d) => {
		d.snapshot.staleOnPatch = true;
	});
	await button("Apply selected").click();
	await expect(check("Summary")).not.toBeChecked();
	await expect(button("Apply selected")).toBeDisabled();
	await expect(summary).toHaveValue("Keep this edit.");
	await check("Summary").click();
	await button("Apply selected").click();
	await expect(panel.getByText("Selected fields updated in the editor.")).toBeVisible();
	expect(await draft.evaluate((d) => d.calls.map((c) => c.options.expectedRevision))).toEqual([2, 3]);
	expect(await draft.evaluate((d) => d.snapshot.fields.summary)).toBe("Keep this edit.");
});

test("page search checks active legal copy and handles schema changes and read-only drafts", async ({ page }) => {
	const { draft, panel, button, check, summary, keywords } = await openPagePanel(page, {
		fields: { ...draftPageFields, template: "legal", intro: "Present", "seo.title": "Private" },
		fieldDefinitions: [
			{ slug: "title", type: "string" },
			{ slug: "intro", type: "text", validation: { maxLength: 20 } },
			{ slug: "seo.title", type: "string" },
		],
		pageOptions: { summaryField: "intro", keywordsField: "seo.title" },
	});
	await expect(panel.getByText(/table of contents/)).toBeVisible();
	await expect(panel.getByText(/legal page introduction/)).toBeVisible();
	await panel.getByText("Page text to send").click();
	const preview = panel.getByRole("region");
	await expect(preview).toContainText("Original introduction");
	await expect(preview).not.toContainText(/card|private|inbox|image|media/i);
	await button("Try example").click();
	await expect(keywords).toHaveCount(0);
	await check("Summary").click();
	await expect(button("Apply selected")).toBeDisabled();
	await summary.fill("Updated.");
	await draft.evaluate((d) => {
		d.snapshot.fieldDefinitions[1].type = "repeater";
	});
	await button("Apply selected").click();
	await expect(panel.getByText(/no compatible/)).toBeVisible();
	await expect(button("Try example")).toHaveCount(0);
	await draft.evaluate((d) => {
		d.snapshot.fieldDefinitions[1].type = "text";
	});
	await button("Check again").click();
	await button("Try example").click();
	await check("Summary").click();
	await summary.fill("Fewer words.");
	await draft.evaluate((d) => {
		d.snapshot.readOnly = true;
	});
	await button("Apply selected").click();
	await expect(panel.getByText(/read-only/)).toBeVisible();
	expect(await draft.evaluate((d) => d.calls)).toEqual([]);
});

test("page search reviews current values if the page changes while generation is running", async ({ page }) => {
	const { promise, resolve } = Promise.withResolvers<void>();
	await page.route(pageRoute, async (route) => {
		await promise;
		await route.fulfill({ json: { success: true, data: { ok: true, result: pageSuggestion } } });
	});
	const { draft, panel, button, check, consent, summary } = await openPagePanel(page);
	await consent.click();
	const sent = page.waitForRequest(pageRoute);
	await button("Generate suggestions").click();
	await sent;
	await expect(button("Check again")).toBeDisabled();
	await draft.evaluate((d) => {
		d.snapshot.revision++;
		d.snapshot.fields.summary = "Updated during generation";
	});
	resolve();
	await expect(panel.getByRole("alert")).toContainText("page changed");
	await expect(panel.getByText("Updated during generation")).toBeVisible();
	await expect(summary).toHaveValue(pageSuggestion.summary);
	await expect(check("Summary")).not.toBeChecked();
	await expect(button("Apply selected")).toBeDisabled();
	await button("Discard").click();
	await expect(consent).not.toBeChecked();
	expect(await draft.evaluate((d) => d.calls)).toEqual([]);
});

test("page search fails closed on malformed suggestions and never sends an empty or unbounded draft", async ({
	page,
}) => {
	const received: string[] = [];
	await page.route(pageRoute, (route) => {
		received.push(route.request().postDataJSON().draft.body);
		return route.fulfill({
			json: {
				success: true,
				data: { ok: true, result: { ...pageSuggestion, summary: "<i>Bad response</i>" } },
			},
		});
	});
	const { draft, panel, button, consent } = await openPagePanel(page, {
		fields: { ...draftPageFields, content: [{ _type: "image", alt: "Private image" }] },
	});
	await expect(panel.getByText(/No supported page text/)).toBeVisible();
	await expect(button("Generate suggestions")).toHaveCount(0);
	await draft.evaluate((d) => {
		d.snapshot.fields.content = [{ _type: "lf_page_intro", headline: "a".repeat(15999) + "😀" + "private end" }];
		d.snapshot.revision++;
	});
	await button("Check again").click();
	await expect(panel.getByText(/has been shortened/)).toBeVisible();
	await consent.click();
	await button("Generate suggestions").click();
	await expect(panel.getByRole("alert")).toContainText("incomplete or invalid");
	await expect(button("Apply selected")).toHaveCount(0);
	expect(received).toEqual(["a".repeat(15999)]);
	expect(await draft.evaluate((d) => d.calls)).toEqual([]);
});

test("page search loads in the native saved-page sidebar without using inference or writing", async ({ page }) => {
	await openStudio(page);
	const list = await page.request.get("/_emdash/api/content/pages?limit=50", { headers });
	const entries = (await list.json()).data.items;
	const entry = entries.find((item: { slug: string }) => item.slug === "services");
	expect(entry).toBeTruthy();
	const attempts: string[] = [];
	await page.route(pageRoute, (route) => {
		attempts.push("generate");
		return route.abort();
	});
	await page.route("**/_emdash/api/content/pages/" + entry.id, (route) => {
		if (route.request().method() === "GET") return route.continue();
		attempts.push(route.request().method());
		return route.abort();
	});
	await page.goto("/_emdash/admin/content/pages/" + entry.id);
	const panel = page.locator(".ms-page-search");
	await expect(panel).toBeVisible({ timeout: 30_000 });
	await panel.getByRole("button", { name: "Check page" }).click();
	await panel.getByText("Page text to send").click();
	await expect(panel.getByRole("region")).toContainText(entry.data.content[0].headline);
	await panel.getByRole("button", { name: "Try example" }).click();
	await expect(panel.getByText(entry.data.summary, { exact: true })).toBeVisible();
	await expect(panel.getByRole("button", { name: "Apply selected" })).toBeDisabled();
	await panel.getByRole("button", { name: "Discard" }).click();
	expect(attempts).toEqual([]);
});

test("expanded theme controls update preview tokens, harmonize surfaces, check WCAG contrast and enforce brand guardrails", async ({
	page,
}) => {
	const { studio, button, tool, fold } = await openStudio(page);
	await tool("Customize theme");
	for (const name of ["More colors", "Fonts", "Shape and spacing"]) await fold(name).click();
	const home = page.frameLocator('iframe[title="Homepage preview"]');
	const cssVar = (name: string) =>
		home.locator("html").evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop).trim(), name);

	// Default Lakefront policy keeps action and night colors protected.
	await expect(studio.getByText(/Primary action and night-section colors follow this site/)).toBeVisible();
	await expect(studio.getByLabel("Primary button", { exact: true })).toHaveCount(0);
	await expect(studio.getByLabel("Night canvas", { exact: true })).toHaveCount(0);

	// Example applies cohesive daylight surfaces, borders, muted text, typography weight, corners and spacing.
	await button("Try example").click();
	await expect.poll(() => cssVar("--surface-canvas"), { timeout: 20_000 }).toBe("#fff9ee");
	await expect.poll(() => cssVar("--surface-sunken")).toBe("#f5ebd8");
	await expect.poll(() => cssVar("--border-default")).toBe("#dbc9ad");
	await expect.poll(() => cssVar("--text-muted")).toBe("#655249");
	await expect.poll(() => cssVar("--radius-lg")).toBe("8px");
	await expect.poll(() => cssVar("--fw-extrabold")).toBe("600");
	await expect.poll(() => cssVar("--section-y")).toBe("120px");
	// Primary action button stays untouched under default policy.
	expect((await cssVar("--action-primary-bg")).toLowerCase()).toBe("#f26b5b");

	// Adjust typography scale, heading weight and corners directly.
	const choose = async (label: string, option: string) => {
		await studio.getByRole("combobox", { name: label }).click();
		await page.getByRole("option", { name: option, exact: true }).click();
	};
	await choose("Type scale", "Large");
	await choose("Heading weight", "Strong");
	await choose("Corners", "Sharp");
	await expect.poll(() => cssVar("--fs-body")).toBe("1.125rem");
	await expect.poll(() => cssVar("--fw-extrabold")).toBe("800");
	await expect.poll(() => cssVar("--radius-lg")).toBe("4px");

	// Low-contrast secondary text triggers WCAG alert, disables Apply theme, and appears in Contrast check.
	await studio.getByLabel("Secondary text", { exact: true }).fill("#b0b0b0");
	await expect(studio.getByRole("alert")).toContainText("Secondary text");
	await expect(button("Apply theme")).toBeDisabled();
	await studio.locator("summary").filter({ hasText: "Contrast check" }).click();
	await expect(studio.locator(".ms-contrast__list")).toContainText("Fail");

	// Match surfaces derives accessible companion surfaces and restores passing AA contrast.
	await button("Match surfaces").click();
	await expect(studio.getByRole("alert")).toHaveCount(0);
	await expect(studio.locator("summary").filter({ hasText: "Contrast check" })).toContainText("Passes AA");
	await expect(button("Apply theme")).toBeEnabled();

	await button("Discard").click();
	await expect(button("Apply theme")).toBeDisabled();
});

test("preview links with disallowed action or night segments are rejected under default policy", async ({ page }) => {
	const { studio } = await openStudio(
		page,
		"?studioPreview=v2-fff9ee-ffffff-f5ebd8-dbc9ad-34251f-655249-884016-editorial-regular-refined-subtle-generous-a-e59a3c-2a1d15",
	);
	await expect(studio.getByRole("alert")).toContainText("Invalid preview link");
	await expect(studio.getByText("#F7FAF9", { exact: true })).toBeVisible();
});

test("opt-in theme policy unlocks primary action and night-section controls in the Theme tab", async ({ page }) => {
	await page.route("**/model-studio/abilities/studio/get-theme/run", async (route) => {
		const response = await route.fetch();
		const body = await response.json();
		body.data.result.policy = { allowActions: true, allowNight: true, nightSelector: '[data-theme="night"]' };
		body.data.result.base = {
			...body.data.result.base,
			action: "#f26b5b",
			actionInk: "#082a3a",
			nightCanvas: "#082a3a",
			nightSurface: "#0e394c",
			nightInk: "#e3eef1",
			nightLink: "#73afbc",
		};
		return route.fulfill({ response, json: body });
	});

	const { studio, button, tool, fold } = await openStudio(page);
	await tool("Customize theme");
	await fold("More colors").click();
	const home = page.frameLocator('iframe[title="Homepage preview"]');
	const cssVar = (name: string) =>
		home.locator("html").evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop).trim(), name);

	await expect(studio.getByLabel("Primary button", { exact: true })).toBeVisible();
	await expect(studio.getByLabel("Button label", { exact: true })).toBeVisible();
	await expect(studio.getByLabel("Night canvas", { exact: true })).toBeVisible();
	await expect(studio.getByLabel("Night cards", { exact: true })).toBeVisible();
	await expect(studio.getByLabel("Night text", { exact: true })).toBeVisible();
	await expect(studio.getByLabel("Night links", { exact: true })).toBeVisible();
	await expect(studio.getByText(/follow this site’s theme policy/)).toHaveCount(0);

	await button("Try example").click();
	await expect.poll(() => cssVar("--action-primary-bg"), { timeout: 20_000 }).toBe("#e59a3c");
	await expect.poll(() => cssVar("--action-primary-fg")).toBe("#2a1d15");
	await expect
		.poll(() => home.locator("#model-studio-theme").textContent())
		.toContain('[data-theme="night"]{--surface-canvas:#1e1612;');

	// Low-contrast button label fails contrast audit and Match surfaces fixes it.
	await studio.getByLabel("Button label", { exact: true }).fill("#ffffff");
	await expect(studio.getByRole("alert")).toContainText("Button label");
	await expect(button("Apply theme")).toBeDisabled();
	await button("Match surfaces").click();
	await expect(studio.getByRole("alert")).toHaveCount(0);
	await expect(button("Apply theme")).toBeEnabled();
});

test("multi-page preview switches between discovered pages and generates a working copyable review link", async ({
	page,
}) => {
	const { studio, button, tool } = await openStudio(page);
	await tool("Customize theme");
	const home = page.frameLocator('iframe[title="Homepage preview"]');

	// Wait for the homepage iframe to load and populate discovered pages.
	await expect
		.poll(() => home.locator("html").evaluate((el) => getComputedStyle(el).getPropertyValue("--surface-canvas").trim()), {
			timeout: 20_000,
		})
		.toBe("#f7faf9");

	await button("Try example").click();
	await expect.poll(() => home.locator("html").evaluate((el) => getComputedStyle(el).getPropertyValue("--surface-canvas").trim())).toBe("#fff9ee");

	// Switch to Services discovered from site navigation and verify preview CSS injects into the new page.
	await studio.getByRole("combobox", { name: "Preview page" }).click();
	await page.getByRole("option", { name: "Services · /services", exact: true }).click();

	const servicesFrame = page.frameLocator('iframe[title="Services preview"]');
	await expect(studio.locator('iframe[title="Services preview"]')).toHaveAttribute("src", "/services");
	await expect
		.poll(
			() =>
				servicesFrame
					.locator("html")
					.evaluate((el) => getComputedStyle(el).getPropertyValue("--surface-canvas").trim()),
			{ timeout: 20_000 },
		)
		.toBe("#fff9ee");
	await expect(studio.getByText("Services (/services) at 1280px", { exact: false })).toBeVisible();

	// Review link carries both the v2 theme tokens and the selected previewPage.
	const shareInput = studio.getByLabel("Review link", { exact: true });
	await expect(shareInput).toHaveValue(/studioPreview=v2-fff9ee-/);
	await expect(shareInput).toHaveValue(/previewPage=%2Fservices/);
	const reviewUrlText = await shareInput.inputValue();
	const reviewUrl = new URL(reviewUrlText);
	expect(reviewUrl.pathname).toBe("/_emdash/admin/plugins/model-studio/studio");
	expect(reviewUrl.searchParams.get("previewPage")).toBe("/services");

	// Copying the review link announces success without modifying the live site.
	await button("Copy link").click();
	await expect(studio.getByRole("status")).toContainText("Preview link copied.");

	// Check zero horizontal overflow at 390px with the page switcher and review link bar visible.
	await page.setViewportSize({ width: 390, height: 844 });
	await expect.poll(() => studio.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
	await page.setViewportSize({ width: 1280, height: 900 });

	// Opening the copied review link restores both the theme tokens and the /services preview page.
	await openStudio(page, reviewUrl.search);
	await expect(studio.getByText("Shared preview loaded.", { exact: false })).toBeVisible();
	await expect(studio.locator('iframe[title="Services preview"]')).toHaveAttribute("src", "/services");
	await expect
		.poll(
			() =>
				page
					.frameLocator('iframe[title="Services preview"]')
					.locator("html")
					.evaluate((el) => getComputedStyle(el).getPropertyValue("--surface-canvas").trim()),
			{ timeout: 20_000 },
		)
		.toBe("#fff9ee");

	// Public /services page remains untouched because nothing was applied.
	await page.goto("/services", { timeout: 60_000 });
	await expect(page.locator("#model-studio-theme")).toHaveCount(0);
});

test("invalid previewPage query parameters fail closed and keep the preview on the homepage", async ({ page }) => {
	const { studio } = await openStudio(page, "?previewPage=%2F_emdash%2Fadmin");
	await expect(studio.getByRole("alert")).toContainText("Invalid preview page link");
	await expect(studio.locator('iframe[title="Homepage preview"]')).toHaveAttribute("src", "/");
});

const siteIntelligencePath = root + "site-intelligence";
const siteFields = [
	{ key: "title", slug: "title", label: "Title", detailLabel: "Title" },
	{ key: "summary", slug: "summary", label: "Summary", detailLabel: "Summary" },
	{ key: "keywords", slug: "keywords", label: "Keywords", detailLabel: "Search keywords" },
];
const siteScope = {
	description: "block pages in English",
	noun: "block pages",
	excludes: "Excludes legal pages and posts",
	compareWith: "Title, summary and search keywords",
	exampleCount: 8,
};
const liveSiteScope = {
	...siteScope,
	collection: "pages",
	locale: "en",
	fields: siteFields,
	site: "https://lakefront.example",
};
const liveSiteStatus = {
	accessKey: "a".repeat(64),
	configured: true,
	example: true,
	live: true,
	site: "https://lakefront.example",
	account: { name: "Editor", email: "editor@example.org" },
	collection: "pages",
	locale: "en",
	fields: siteFields,
	scope: siteScope,
	labels: { example: "Lakefront Digital sample content", live: "Published content" },
};

function sitePassage(text: string, phrase: string, location: string, field = "text") {
	const lower = text.toLowerCase();
	const needle = phrase.toLowerCase();
	const matches = [];
	let index = lower.indexOf(needle);
	while (index !== -1) {
		const before = index > 0 ? text[index - 1] : "";
		const after = text[index + needle.length] ?? "";
		if (!/[A-Za-z0-9]/.test(before) && !/[A-Za-z0-9]/.test(after))
			matches.push({ start: index, end: index + needle.length });
		index = lower.indexOf(needle, index + needle.length);
	}
	return { location, field, text, matches };
}

function liveEntry(overrides: Record<string, unknown> = {}) {
	return {
		id: "page-services",
		label: "Services",
		slug: "services",
		version: "rev-1",
		fingerprint: "a".repeat(64),
		checkedAt: "2026-12-18T10:00:00.000Z",
		incomplete: false,
		skippedDetails: [],
		copy: { count: 0, passages: [] },
		fields: {
			title: { state: "absent", value: "Services" },
			summary: { state: "absent", value: "Summary for Services" },
			keywords: { state: "absent", value: "hosting, services" },
		},
		searchFields: [],
		copyOnly: true,
		matched: true,
		...overrides,
	};
}

function liveCheckedEntry(overrides: Record<string, unknown> = {}) {
	return {
		id: "page-services",
		label: "Services",
		slug: "services",
		copyCount: 0,
		matched: false,
		incomplete: false,
		fingerprint: "a".repeat(64),
		...overrides,
	};
}

function liveCheckResult(overrides: Record<string, unknown> = {}) {
	return {
		phrase: "backups",
		source: "live",
		sourceLabel: "Published content",
		scope: liveSiteScope,
		status: "complete",
		partialReason: null,
		startedAt: "2026-12-18T10:00:00.000Z",
		checkedAt: "2026-12-18T10:00:01.000Z",
		counts: { checked: 0, skipped: 0, incomplete: 0, matching: 0, mentions: 0 },
		total: 0,
		remaining: 0,
		entries: [],
		checked: [],
		...overrides,
	};
}

const partialLiveCheck = liveCheckResult({
	status: "partial",
	partialReason: "connection",
	counts: { checked: 4, skipped: 1, incomplete: 1, matching: 2, mentions: 2 },
	total: 6,
	remaining: 2,
	entries: [
		liveEntry({
			incomplete: true,
			skippedDetails: ["Block 7 uses unsupported content"],
			copy: {
				count: 1,
				passages: [
					sitePassage(
						"WordPress hosting, updates, backups and monitoring.",
						"backups",
						"Block 5 · More ways we can help · Hosting and ongoing care",
						"cards[1].text",
					),
				],
			},
			fields: {
				title: { state: "absent", value: "Services" },
				summary: { state: "absent", value: "Websites and stores for small businesses." },
				keywords: { state: "absent", value: "hosting, apps" },
			},
		}),
		liveEntry({
			id: "page-hosting",
			label: "Hosting",
			slug: "hosting",
			version: "rev-hosting",
			fingerprint: "b".repeat(64),
			copyOnly: false,
			searchFields: ["summary", "keywords"],
			copy: {
				count: 1,
				passages: [
					sitePassage(
						"Jetpack runs daily backups and Cloudflare blocks attacks.",
						"backups",
						"Block 3 · What our WordPress hosting includes · Security and backups",
						"specs[2].text",
					),
				],
			},
			fields: {
				title: { state: "absent", value: "Hosting" },
				summary: { state: "present", value: "Managed hosting with daily backups" },
				keywords: { state: "unknown", value: "" },
			},
		}),
	],
	checked: [
		liveCheckedEntry({ copyCount: 1, matched: true, incomplete: true }),
		liveCheckedEntry({
			id: "page-hosting",
			label: "Hosting",
			slug: "hosting",
			copyCount: 1,
			matched: true,
			fingerprint: "b".repeat(64),
		}),
		liveCheckedEntry({
			id: "page-contact",
			label: "Contact",
			slug: "contact",
			fingerprint: "c".repeat(64),
		}),
		liveCheckedEntry({ id: "page-blog", label: "Blog", slug: "blog", fingerprint: "d".repeat(64) }),
	],
});

test("Site intelligence example compares starter pages, inspects evidence and supports review", async ({ page }) => {
	const { studio, button, tool, fold } = await openStudio(page);
	await tool("Find a phrase");
	await expect(studio.getByText("Checks example pages, because this site’s published pages aren’t connected.")).toBeVisible();
	await fold("What gets checked").click();
	await expect(studio.getByRole("radio", { name: /Lakefront Digital sample content/ })).toBeChecked();
	await expect(studio.getByRole("radio", { name: /Published content/ })).toBeDisabled();
	await expect(studio.getByText("Not connected", { exact: true })).toBeVisible();
	await expect(button("Check pages")).toBeDisabled();

	await button("Try example").click();
	await expect(studio.getByRole("heading", { name: /3 pages mention “backups”/ })).toBeVisible({
		timeout: 20_000,
	});
	await expect(studio.getByText("Complete", { exact: true })).toBeVisible();
	await expect(studio.getByText(/8 block pages checked · 0 skipped · 0 incomplete · 6 mentions in page copy/)).toBeVisible();
	await expect(studio.getByText(/Source: Lakefront Digital sample content/)).toBeVisible();

	const rows = studio.locator(".ms-si-table tbody tr");
	await expect(rows).toHaveCount(3);
	expect(await rows.nth(0).locator("th, td").allTextContents()).toEqual(["Home", "3", "Absent", "Absent", "Absent"]);
	expect(await rows.nth(1).locator("th, td").allTextContents()).toEqual([
		"Services",
		"2",
		"Absent",
		"Absent",
		"Absent",
	]);
	expect(await rows.nth(2).locator("th, td").allTextContents()).toEqual([
		"Hosting",
		"1",
		"Absent",
		"Absent",
		"Present",
	]);
	await expect(
		studio.getByText("No match in Growth, About, Contact, Website Consultation or Guides to getting found online."),
	).toBeVisible();
	await expect(studio.getByText(/Only Hosting includes “backups” in its search fields/)).toBeVisible();

	const checkedPages = studio.locator(".ms-si-checked");
	await checkedPages.locator("summary").click();
	await expect(checkedPages.locator("li")).toHaveCount(8);
	await expect(checkedPages.locator("li").filter({ hasText: "Contact" })).toContainText("No match");

	await studio.getByRole("button", { name: "Inspect Services" }).click();
	const inspectHeading = studio.getByRole("heading", { name: "Services", exact: true });
	await expect(inspectHeading).toBeFocused();
	await expect(studio.getByText("Page copy only", { exact: true })).toBeVisible();
	await expect(studio.getByText("Match 1 of 2 in page copy")).toBeVisible();
	await expect(studio.getByText("Block 2 · Where are you starting from? · An existing WordPress site")).toBeVisible();
	await expect(studio.locator(".ms-si-mark.is-current")).toHaveText("backups");
	await studio.getByRole("button", { name: "Next match" }).click();
	await expect(studio.getByText("Match 2 of 2 in page copy")).toBeVisible();
	await expect(studio.getByText("Block 4 · Services · A new WordPress site or store")).toBeVisible();
	await expect(studio.locator(".ms-si-mark.is-current")).toHaveText("backups");
	await expect(studio.getByText(/then handle hosting, updates and backups\./)).toBeVisible();
	await studio.getByRole("button", { name: "Previous match" }).click();
	await expect(studio.getByText("Match 1 of 2 in page copy")).toBeVisible();
	await studio.getByRole("button", { name: "Next match" }).click();
	await expect(studio.getByText("Match 2 of 2 in page copy")).toBeVisible();

	const fields = studio.locator(".ms-si-fields");
	await expect(fields.locator(".ms-si-field-row").nth(0)).toContainText("Title");
	await expect(fields.locator(".ms-si-field-row").nth(0)).toContainText("Services");
	await expect(fields.locator(".ms-si-field-row").nth(1)).toContainText("Summary");
	await expect(fields.locator(".ms-si-field-row").nth(1)).toContainText("We build websites and stores");
	await expect(fields.locator(".ms-si-field-row").nth(2)).toContainText("Search keywords");
	await expect(fields.locator(".ms-si-field-row").nth(2)).toContainText("ongoing care");
	await expect(studio.getByText("Search preview (illustration)")).toBeVisible();
	await expect(studio.getByText("Illustration of how the title and summary could appear. Not an actual search result.")).toBeVisible();
	await expect(studio.getByText(/Source version: Starter seed/)).toBeVisible();

	await button("Keep as is").click();
	await expect(studio.getByText("Review “backups” · 1 of 3 reviewed")).toBeVisible();
	await expect(studio.getByText("Services marked reviewed. No content changed.")).toBeVisible();
	await expect(rows.nth(1).getByText("Reviewed", { exact: true })).toBeVisible();
	await expect(studio.getByRole("button", { name: "Inspect Services" })).toBeFocused();
	await button("Undo").click();
	await expect(studio.getByText("Review “backups” · 1 of 3 reviewed")).toHaveCount(0);
	await expect(rows.nth(1).getByText("Reviewed", { exact: true })).toHaveCount(0);

	const initialUrl = page.url();
	await studio.getByRole("button", { name: "Inspect Services" }).click();
	await button("Open in EmDash").click();
	await expect(studio.getByText("Simulated handoff", { exact: true })).toBeVisible();
	await expect(studio.getByText("Draft example", { exact: true })).toBeVisible();
	await expect(studio.getByText("EmDash / pages / Services")).toBeVisible();
	await expect(studio.getByText("Published check")).toBeVisible();
	await expect(studio.getByText(/Opening the entry may show newer unpublished changes/)).toBeVisible();
	expect(page.url()).toBe(initialUrl);
	await studio.getByRole("button", { name: "Back to evidence" }).first().click();
	await expect(studio.getByRole("heading", { name: "Services", exact: true })).toBeFocused();
	await button("Back to results").click();
	await expect(studio.getByRole("button", { name: "Inspect Services" })).toBeFocused();

	await button("Change phrase").click();
	const phraseInput = studio.getByLabel("Word, phrase or year");
	await expect(phraseInput).toBeFocused();
	await expect(phraseInput).toHaveValue("backups");
	await expect(studio.getByText("Last completed check")).toBeVisible();
	await phraseInput.fill("backup");
	await button("Check pages").click();
	await expect(studio.getByRole("heading", { name: /1 page mentions “backup”/ })).toBeVisible();
	await expect(studio.getByText(/8 block pages checked · 0 skipped · 0 incomplete · 2 mentions in page copy/)).toBeVisible();
	await expect(studio.locator(".ms-si-table tbody tr")).toHaveCount(1);
	await expect(studio.locator(".ms-si-table tbody tr").first()).toContainText("Hosting");
	await expect(studio.locator(".ms-si-table tbody tr").first()).not.toContainText("Services");
	await expect(
		studio.getByText("No match in Home, Services, Growth, About, Contact, Website Consultation or Guides to getting found online."),
	).toBeVisible();
	await rows.getByRole("button", { name: "Inspect Hosting" }).click();
	await expect(studio.getByText("Block 3 · What our WordPress hosting includes · Backup and recovery")).toBeVisible();
	await expect(studio.locator(".ms-si-mark.is-current")).toHaveText("Backup");
	await studio.getByRole("button", { name: "Next match" }).click();
	await expect(studio.getByText("Match 2 of 2 in page copy")).toBeVisible();
	await expect(studio.locator(".ms-si-passage")).toHaveText("We can restore your site from a daily backup.");
	await expect(studio.locator(".ms-si-mark.is-current")).toHaveText("backup");
	await button("Back to results").click();

	await button("New check").click();
	await expect(phraseInput).toBeFocused();
	await phraseInput.fill("sasquatch");
	await button("Check pages").click();
	await expect(studio.getByRole("heading", { name: "No matches in the 8 block pages checked." })).toBeVisible();
	await expect(studio.getByText(/8 block pages checked · 0 skipped · 0 incomplete · 0 mentions in page copy/)).toBeVisible();
	await expect(studio.getByText(/Phrase: “sasquatch” · block pages in English · Excludes legal pages and posts/)).toBeVisible();
	await expect(studio.locator(".ms-si-table")).toHaveCount(0);
	await expect(studio.getByText(/No match in/)).toHaveCount(0);
	await button("Check another phrase").click();
	await expect(phraseInput).toBeFocused();

	await phraseInput.fill("migration");
	await button("Check pages").click();
	await expect(studio.getByRole("heading", { name: "2 pages match “migration”" })).toBeVisible();
	await expect(studio.getByText(/8 block pages checked · 0 skipped · 0 incomplete · 0 mentions in page copy/)).toBeVisible();
	await expect(
		studio.getByText("No match in Home, Services, Growth, About, Website Consultation or Guides to getting found online."),
	).toBeVisible();
	const migrationRows = studio.locator(".ms-si-table tbody tr");
	await expect(migrationRows).toHaveCount(2);
	expect(await migrationRows.nth(0).locator("th, td").allTextContents()).toEqual([
		"Contact",
		"0",
		"Absent",
		"Absent",
		"Present",
	]);
	expect(await migrationRows.nth(1).locator("th, td").allTextContents()).toEqual([
		"Hosting",
		"0",
		"Absent",
		"Absent",
		"Present",
	]);
	const migrationChecked = studio.locator(".ms-si-checked");
	await expect(migrationChecked.locator("li").filter({ hasText: "Contact" })).toContainText("Search fields only");
	await expect(migrationChecked.locator("li").filter({ hasText: "Hosting" })).toContainText("Search fields only");
	await expect(migrationChecked.locator("li").filter({ hasText: "Contact" })).not.toContainText("No match");
	await expect(migrationChecked.locator("li").filter({ hasText: "Home" })).toContainText("No match");
});

test("Site intelligence keeps structured field lines readable and aligned with EmDash", async ({ page }) => {
	const { studio, button, tool } = await openStudio(page);
	await tool("Find a phrase");
	await button("Try example").click();
	await expect(studio.getByRole("heading", { name: /3 pages mention “backups”/ })).toBeVisible({
		timeout: 20_000,
	});
	// Home keeps the four hosting facts together in one field.
	await studio.locator(".ms-si-table").getByRole("button", { name: "Inspect Home" }).click();
	for (let i = 1; i < 3; i++) await studio.getByRole("button", { name: "Next match" }).click();
	await expect(studio.getByText("Match 3 of 3 in page copy")).toBeVisible();
	const facts = studio.locator(".ms-si-passage-list li");
	await expect(facts).toHaveText([
		"Hosting | AWS", "Backups | Daily", "Monitoring | 24/7 alerts", "Uptime target | 99.9%",
	]);
	await expect(facts.nth(1).locator("mark.is-current")).toHaveText("Backups");
	await expect(facts.nth(1).locator("mark.is-current")).toBeVisible();
	await button("Back to results").click();
	await studio.locator(".ms-si-table").getByRole("button", { name: "Inspect Hosting" }).click();
	await expect(studio.getByText("Block 1 · Who looks after my site after launch? · Daily backups")).toBeVisible();
	await expect(studio.locator(".ms-si-mark.is-current")).toHaveText("backups");
	await expect(studio.getByText("Match 1 of 1 in page copy")).toBeVisible();
	await expect(studio.getByRole("button", { name: "Next match" })).toBeDisabled();
	await button("Back to results").click();
	const checkedPages = studio.locator(".ms-si-checked");
	await checkedPages.locator("summary").click();
	await expect(checkedPages.locator("li").filter({ hasText: "Guides to getting found online" })).toContainText("No match");
});

test("Site intelligence example stacks rows on mobile in dark mode and returns focus", async ({ page }) => {
	const { studio, button, tab, tool } = await openStudio(page);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
	await tool("Find a phrase");
	await expect(tab("Tools")).toBeInViewport();
	await expect(tab("Settings")).toBeInViewport();
	await button("Try example").click();
	await expect(studio.getByRole("heading", { name: /3 pages mention “backups”/ })).toBeVisible({
		timeout: 20_000,
	});
	await expect(studio.getByText(/Scope: block pages in English/)).toBeVisible();
	await expect.poll(() => studio.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);

	const firstRow = studio.locator(".ms-si-table tbody tr").first();
	expect(await firstRow.evaluate((el) => getComputedStyle(el).display)).toBe("block");
	expect(await studio.locator(".ms-si-table thead").evaluate((el) => getComputedStyle(el).position)).toBe("absolute");
	const pageLabel = await firstRow
		.locator("th")
		.first()
		.evaluate((el) => getComputedStyle(el, "::before").content);
	const mentionsLabel = await firstRow
		.locator("td")
		.first()
		.evaluate((el) => getComputedStyle(el, "::before").content);
	expect(pageLabel).toContain("Page");
	expect(mentionsLabel).toContain("Mentions");

	const inspect = studio.getByRole("button", { name: "Inspect Services" });
	await inspect.focus();
	await page.keyboard.press("Enter");
	await expect(studio.getByRole("heading", { name: "Services", exact: true })).toBeFocused();
	await expect(studio.locator(".ms-si-mark").first()).toBeVisible();
	await expect
		.poll(() =>
			studio
				.locator(".ms-si-mark")
				.first()
				.evaluate((el) => getComputedStyle(el).backgroundColor),
		)
		.not.toBe("rgba(0, 0, 0, 0)");
	await expect.poll(() => studio.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
	await studio.getByRole("button", { name: "Back to results" }).click();
	await expect(studio.getByRole("button", { name: "Inspect Services" })).toBeFocused();
	await expect.poll(() => studio.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test("Site intelligence private routes require authorization and CSRF and keep live disconnected", async ({ request }) => {
	const validEntry = [{ id: "page-services", fingerprint: "a".repeat(64) }];
	const validCollectionEntry = [{ collection: "pages", id: "page-services", fingerprint: "a".repeat(64) }];
	for (const [path, method, data] of [
		[siteIntelligencePath, "get", undefined],
		[siteIntelligencePath + "/example", "get", undefined],
		[siteIntelligencePath + "/check", "post", { phrase: "backups" }],
		[siteIntelligencePath + "/revalidate", "post", { phrase: "backups", entries: validEntry }],
		[siteIntelligencePath + "/links/example", "get", undefined],
		[siteIntelligencePath + "/links/destinations", "post", {}],
		[siteIntelligencePath + "/links/check", "post", { destination: { collection: "pages", id: "page-hosting" } }],
		[siteIntelligencePath + "/links/revalidate", "post", { entries: validCollectionEntry }],
		[siteIntelligencePath + "/consistency/example", "get", undefined],
		[siteIntelligencePath + "/consistency/check", "post", {}],
		[siteIntelligencePath + "/consistency/revalidate", "post", { entries: validCollectionEntry }],
		[root + "assistant/site", "post", { question: "Where do we mention backups?", source: "example" }],
	] as const) {
		const response =
			method === "get"
				? await request.get(path, { headers })
				: await request.post(path, { data, headers });
		expect([401, 403]).toContain(response.status());
	}
	await request.get("/_emdash/api/auth/dev-bypass");
	expect((await request.get(siteIntelligencePath)).status()).toBe(403);
	expect((await request.post(siteIntelligencePath + "/check", { data: { phrase: "backups" } })).status()).toBe(403);
	expect((await request.get(siteIntelligencePath + "/links/example")).status()).toBe(403);
	expect((await request.post(siteIntelligencePath + "/consistency/check", { data: {} })).status()).toBe(403);

	const statusResponse = await request.get(siteIntelligencePath, { headers });
	expect(statusResponse.ok()).toBe(true);
	expect(statusResponse.headers()["cache-control"]).toMatch(/private,\s*no-store/);
	const status = (await statusResponse.json()).data;
	expect(status).toMatchObject({ configured: true, example: true, live: false, collection: "pages", locale: "en" });
	expect(status.links).toMatchObject({ configured: true, example: true, live: false });
	expect(status.links.collections.map((item: { collection: string }) => item.collection)).toEqual(["pages", "posts"]);
	expect(status.consistency).toMatchObject({
		configured: true,
		example: true,
		live: false,
		label: "Lakefront Digital owner-approved reference",
		version: "2026-12-26",
	});
	expect(status.scope).toMatchObject(siteScope);
	expect(status.labels.example).toBe("Lakefront Digital sample content");
	expect(status.fields.map((field: { key: string }) => field.key)).toEqual(["title", "summary", "keywords"]);
	expect(status.accessKey).toMatch(/^[a-f0-9]{64}$/);
	expect(status.account.email).toBeTruthy();

	const exampleResponse = await request.get(siteIntelligencePath + "/example", { headers });
	expect(exampleResponse.ok()).toBe(true);
	expect(exampleResponse.headers()["cache-control"]).toMatch(/private,\s*no-store/);
	const example = (await exampleResponse.json()).data;
	expect(example.source).toBe("example");
	expect(example.entries.map((entry: { label: string }) => entry.label)).toEqual([
		"Home",
		"Services",
		"Hosting",
		"Growth",
		"About",
		"Contact",
		"Website Consultation",
		"Guides to getting found online",
	]);

	const linksExampleResponse = await request.get(siteIntelligencePath + "/links/example", { headers });
	expect(linksExampleResponse.ok()).toBe(true);
	const linksExample = (await linksExampleResponse.json()).data;
	expect(linksExample.source).toBe("example");
	expect(linksExample.entries.map((entry: { collection: string }) => entry.collection)).toContain("posts");
	expect(linksExample.entries.find((entry: { label: string }) => entry.label === "Home").aliases).toEqual(["/home"]);
	const consistencyExampleResponse = await request.get(siteIntelligencePath + "/consistency/example", { headers });
	expect(consistencyExampleResponse.ok()).toBe(true);
	const consistencyExample = (await consistencyExampleResponse.json()).data;
	expect(consistencyExample.reference.label).toBe("Lakefront Digital owner-approved reference");
	expect(consistencyExample.entries).toHaveLength(12);

	const assistantSite = await request.post(root + "assistant/site", {
		headers,
		data: { question: "Where do we mention backups?", source: "example" },
	});
	expect(assistantSite.ok()).toBe(true);
	expect((await assistantSite.json()).data).toMatchObject({ kind: "phrase", source: "example" });

	const disconnected = await request.post(siteIntelligencePath + "/check", { headers, data: { phrase: "backups" } });
	expect(disconnected.status()).toBe(503);
	expect(JSON.stringify(await disconnected.json())).toContain("Published content isn’t connected");
	const revalidate = await request.post(siteIntelligencePath + "/revalidate", {
		headers,
		data: { phrase: "backups", entries: validEntry },
	});
	expect(revalidate.status()).toBe(503);
	for (const [path, data] of [
		[siteIntelligencePath + "/links/destinations", {}],
		[siteIntelligencePath + "/links/check", { destination: { collection: "pages", id: "page-hosting" } }],
		[siteIntelligencePath + "/links/revalidate", { entries: validCollectionEntry }],
		[siteIntelligencePath + "/consistency/check", {}],
		[siteIntelligencePath + "/consistency/revalidate", { entries: validCollectionEntry }],
	] as const) {
		expect((await request.post(path, { headers, data })).status()).toBe(503);
	}

	for (const [path, data] of [
		[siteIntelligencePath + "/check", { phrase: "backups", collection: "posts" }],
		[siteIntelligencePath + "/check", { phrase: "backups", userId: "other" }],
		[siteIntelligencePath + "/check", { phrase: "!!!" }],
		[siteIntelligencePath + "/check", { phrase: "a".repeat(81) }],
		[siteIntelligencePath + "/revalidate", { phrase: "backups", entries: [] }],
		[siteIntelligencePath + "/revalidate", { phrase: "backups", entries: [{ id: "a", fingerprint: "bad" }] }],
		[siteIntelligencePath + "/links/check", { destination: { collection: "pages" } }],
		[siteIntelligencePath + "/links/check", { destination: { collection: "pages", id: "page-hosting" }, userId: "other" }],
		[siteIntelligencePath + "/links/revalidate", { entries: [] }],
		[siteIntelligencePath + "/links/revalidate", { entries: [{ collection: "pages", id: "a", fingerprint: "bad" }] }],
		[siteIntelligencePath + "/consistency/check", { phrase: "backups" }],
		[siteIntelligencePath + "/consistency/revalidate", { entries: [] }],
		[root + "assistant/site", { question: "Where do we mention backups?" }],
		[root + "assistant/site", { question: "Where do we mention backups?", source: "example", userId: "other" }],
	] as const) {
		expect((await request.post(path, { headers, data })).status()).toBe(400);
	}

	const abilities = await request.get(root + "abilities", { headers });
	const abilityList = JSON.stringify((await abilities.json()).data);
	expect(abilityList).not.toContain("site-intelligence");
	expect(abilityList).not.toContain("assistant__site");
});

test("Site intelligence live check shows partial results, incomplete entries and fresh checks", async ({ page }) => {
	let checkCalls = 0;
	const checkRequests: Request[] = [];
	const liveScopeChecks: Request[] = [];
	await page.route("**/model-studio/site-intelligence**", (route) => {
		const request = route.request();
		const path = new URL(request.url()).pathname;
		if (path.endsWith("/site-intelligence") && request.method() === "GET") {
			return route.fulfill({ json: { success: true, data: liveSiteStatus } });
		}
		if (path.endsWith("/site-intelligence/check") && request.method() === "POST") {
			checkCalls++;
			checkRequests.push(request);
			if (checkCalls === 1) return route.fulfill({ json: { success: true, data: partialLiveCheck } });
			const fresh = liveCheckResult({
				counts: { checked: 6, skipped: 0, incomplete: 0, matching: 1, mentions: 1 },
				total: 6,
				entries: [
					liveEntry({
						copy: {
							count: 1,
							passages: [
								sitePassage(
									"WordPress hosting, updates, backups and monitoring.",
									"backups",
									"Block 5 · More ways we can help · Hosting and ongoing care",
									"cards[1].text",
								),
							],
						},
					}),
				],
				checked: [
					liveCheckedEntry({ copyCount: 1, matched: true }),
					liveCheckedEntry({
						id: "page-hosting",
						label: "Hosting",
						slug: "hosting",
						fingerprint: "b".repeat(64),
					}),
					liveCheckedEntry({
						id: "page-contact",
						label: "Contact",
						slug: "contact",
						fingerprint: "c".repeat(64),
					}),
					liveCheckedEntry({
						id: "page-consultation",
						label: "Website Consultation",
						slug: "consultation",
						fingerprint: "d".repeat(64),
					}),
					liveCheckedEntry({ id: "page-blog", label: "Blog", slug: "blog", fingerprint: "e".repeat(64) }),
					liveCheckedEntry({ id: "page-home", label: "Home", slug: "home", fingerprint: "f".repeat(64) }),
				],
			});
			return route.fulfill({ json: { success: true, data: fresh } });
		}
		if (!path.endsWith("/site-intelligence") && request.method() !== "GET") liveScopeChecks.push(request);
		return route.fallback();
	});
	const { studio, button, tool, fold } = await openStudio(page);
	await tool("Find a phrase");
	// Published pages are the default once they're connected, and nothing is read until someone asks.
	await expect(studio.getByText("Checks your published pages. Drafts stay out of the results.")).toBeVisible();
	await fold("What gets checked").click();
	await expect(studio.getByRole("radio", { name: /Published content/ })).toBeChecked();
	const access = studio.locator(".ms-si-access-list");
	await expect(access).toContainText("https://lakefront.example");
	await expect(access).toContainText("editor@example.org");
	await expect(access).toContainText("Published block pages in English");
	await expect(access).toContainText("Legal pages and posts");
	await expect(access).toContainText("Title, summary and search keywords");
	await expect(access.getByText("pages", { exact: true })).toBeVisible();
	await expect(access).toContainText("Read only, and only after you start the check");
	expect(checkCalls).toBe(0);

	const phrase = studio.getByLabel("Word, phrase or year");
	await phrase.fill("backups");
	await button("Check pages").click();
	await expect(studio.getByText("Partial check", { exact: true })).toBeVisible();
	await expect(studio.getByText("Partial check. 4 block pages checked.")).toBeVisible();
	await expect(studio.getByText(/The connection stopped\. Showing confirmed observations with their scope only\./)).toBeVisible();
	await expect(studio.getByText(/4 of 6 block pages checked · 1 skipped · 1 incomplete · 2 mentions in page copy/)).toBeVisible();
	await expect(studio.getByText("Some text was skipped. Counts cover readable page copy only.")).toBeVisible();
	await expect(studio.getByText(/No match in/)).toHaveCount(0);
	await expect(studio.getByText(/No matches in/)).toHaveCount(0);
	await expect(button("Start a fresh check")).toBeVisible();

	const rows = studio.locator(".ms-si-table tbody tr");
	await expect(rows).toHaveCount(2);
	await expect(rows.nth(0)).toContainText("Services");
	await expect(rows.nth(0).getByText("Incomplete", { exact: true })).toBeVisible();
	await expect(rows.nth(1)).toContainText("Hosting");
	await expect(rows.nth(1)).toContainText("Present");
	await expect(rows.nth(1)).toContainText("Unknown");

	await studio.locator(".ms-si-table").getByRole("button", { name: "Inspect Services" }).click();
	await expect(studio.getByRole("heading", { name: "Services", exact: true })).toBeFocused();
	await expect(studio.getByText("Incomplete", { exact: true })).toBeVisible();
	await expect(studio.getByText(/Some text was skipped\. Counts cover readable copy only\. Block 7 uses unsupported content\./)).toBeVisible();
	await expect(studio.getByText("Block 5 · More ways we can help · Hosting and ongoing care")).toBeVisible();
	await expect(studio.locator(".ms-si-mark.is-current")).toHaveText("backups");
	const openEntry = studio.getByRole("link", { name: "Open in EmDash" });
	await expect(openEntry).toHaveAttribute("href", "/_emdash/admin/content/pages/page-services");
	await expect(openEntry).toHaveAttribute("target", "_blank");
	await expect(openEntry).toHaveAttribute("rel", "noopener noreferrer");
	await expect(studio.getByText(/Source version: rev-1/)).toBeVisible();

	await button("Back to results").click();
	await studio.locator(".ms-si-table").getByRole("button", { name: "Inspect Hosting" }).click();
	await expect(studio.getByText("Also in search fields", { exact: true })).toBeVisible();
	await expect(studio.locator(".ms-si-fields")).toContainText("Search keywords");
	await expect(studio.locator(".ms-si-fields")).toContainText("Unavailable");
	await expect(studio.getByText("Search preview (illustration)")).toBeVisible();
	await expect(studio.locator(".ms-si-preview")).toContainText("Hosting");
	await expect(studio.locator(".ms-si-preview")).toContainText("Managed hosting with daily backups");
	await button("Back to results").click();

	await button("Start a fresh check").click();
	await expect(studio.getByRole("heading", { name: /1 page mentions “backups”/ })).toBeVisible({ timeout: 20_000 });
	await expect(studio.getByText("Complete", { exact: true })).toBeVisible();
	await expect(studio.locator(".ms-si-partial")).toHaveCount(0);
	await expect(studio.getByText(/6 block pages checked · 0 skipped · 0 incomplete · 1 mention in page copy/)).toBeVisible();
	await expect(studio.getByText("No match in Hosting, Contact, Website Consultation, Blog or Home.")).toBeVisible();
	expect(checkCalls).toBe(2);
	expect(checkRequests.map((request) => request.postDataJSON())).toEqual([{ phrase: "backups" }, { phrase: "backups" }]);
	for (const request of checkRequests) {
		expect(request.headers()["x-emdash-request"]).toBe("1");
		expect(request.headers().authorization).toBeUndefined();
	}
	expect(liveScopeChecks).toHaveLength(0);
});

test("Site intelligence live checks stop on request, fail closed on access loss and discard late results", async ({ page }) => {
	let mode: "hold" | "deny" | "success" = "hold";
	let holdStarted!: () => void;
	let releaseHold!: () => void;
	const started = new Promise<void>((resolve) => {
		holdStarted = resolve;
	});
	const held = new Promise<void>((resolve) => {
		releaseHold = resolve;
	});
	const paths: string[] = [];
	const lateResult = liveCheckResult({
		counts: { checked: 1, skipped: 0, incomplete: 0, matching: 1, mentions: 1 },
		total: 1,
		entries: [
			liveEntry({
				label: "Late page",
				copy: {
					count: 1,
					passages: [sitePassage("Late backups passage.", "backups", "Block 1 · Late page")],
				},
			}),
		],
		checked: [liveCheckedEntry({ label: "Late page", copyCount: 1, matched: true })],
	});
	const successResult = liveCheckResult({
		counts: { checked: 1, skipped: 0, incomplete: 0, matching: 1, mentions: 1 },
		total: 1,
		entries: [
			liveEntry({
				copy: {
					count: 1,
					passages: [sitePassage("Daily backups.", "backups", "Block 1 · Services")],
				},
			}),
		],
		checked: [liveCheckedEntry({ copyCount: 1, matched: true })],
	});
	await page.route("**/model-studio/site-intelligence**", async (route) => {
		const request = route.request();
		const path = new URL(request.url()).pathname;
		paths.push(path);
		if (path.endsWith("/site-intelligence") && request.method() === "GET") {
			return route.fulfill({ json: { success: true, data: liveSiteStatus } });
		}
		if (path.endsWith("/site-intelligence/check") && request.method() === "POST") {
			if (mode === "hold") {
				holdStarted();
				await held;
				return route.fulfill({ json: { success: true, data: lateResult } }).catch(() => {});
			}
			if (mode === "deny") {
				return route.fulfill({ status: 403, json: { success: false, error: { message: "Access denied" } } });
			}
			return route.fulfill({ json: { success: true, data: successResult } });
		}
		return route.fallback();
	});
	const { studio, button, tool, fold } = await openStudio(page);
	await tool("Find a phrase");
	await fold("What gets checked").click();
	const phrase = studio.getByLabel("Word, phrase or year");
	await phrase.fill("backups");
	await button("Check pages").click();
	await started;
	await expect(studio.getByText(/Checking published pages for “backups”…/)).toBeVisible();
	await button("Stop").click();
	await expect(studio.getByText("Check stopped.")).toBeVisible();
	releaseHold();
	await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
	await expect(studio.locator(".ms-si-table")).toHaveCount(0);
	await expect(studio.getByText("Late page")).toHaveCount(0);
	await expect(studio.getByRole("radio", { name: /Published content/ })).toBeChecked();
	await expect(phrase).toHaveValue("backups");

	mode = "deny";
	await button("Check pages").click();
	await expect(studio.getByRole("alert")).toContainText("Access changed. Reconnect to check again.");
	await expect(studio.locator(".ms-si-table")).toHaveCount(0);
	await expect(studio.getByText("Late page")).toHaveCount(0);
	await expect(studio.getByText("Services", { exact: true })).toHaveCount(0);
	await expect(studio.getByRole("button", { name: /^Inspect / })).toHaveCount(0);
	await expect(studio.getByRole("radio", { name: /Published content/ })).toBeChecked();
	await expect(phrase).toHaveValue("backups");

	mode = "success";
	await button("Check pages").click();
	await expect(studio.getByRole("heading", { name: /1 page mentions “backups”/ })).toBeVisible({ timeout: 20_000 });
	await expect(studio.getByRole("alert")).toHaveCount(0);
	await expect(studio.locator(".ms-si-table tbody tr")).toHaveCount(1);
	expect(paths.filter((path) => path.endsWith("/site-intelligence/example"))).toHaveLength(0);
});

test("Site intelligence revalidates published versions and clears changed reviews", async ({ page }) => {
	let checkCalls = 0;
	let revalidateCalls = 0;
	let revalidateMode: "same" | "changed" | "deny" = "same";
	const revalidateBodies: unknown[] = [];
	const revalidateRequests: Request[] = [];
	const initialResult = liveCheckResult({
		counts: { checked: 3, skipped: 0, incomplete: 0, matching: 2, mentions: 2 },
		total: 3,
		entries: [
			liveEntry({
				copy: {
					count: 1,
					passages: [
						sitePassage(
							"WordPress hosting, updates, backups and monitoring.",
							"backups",
							"Block 5 · More ways we can help · Hosting and ongoing care",
							"cards[1].text",
						),
					],
				},
			}),
			liveEntry({
				id: "page-hosting",
				label: "Hosting",
				slug: "hosting",
				version: "rev-hosting",
				fingerprint: "b".repeat(64),
				copyOnly: false,
				searchFields: ["summary", "keywords"],
				copy: {
					count: 1,
					passages: [
						sitePassage(
							"Jetpack runs daily backups and Cloudflare blocks attacks.",
							"backups",
							"Block 3 · What our WordPress hosting includes · Security and backups",
							"specs[2].text",
						),
					],
				},
				fields: {
					title: { state: "absent", value: "Hosting" },
					summary: { state: "present", value: "Managed hosting with daily backups" },
					keywords: { state: "present", value: "hosting, backups" },
				},
			}),
		],
		checked: [
			liveCheckedEntry({ copyCount: 1, matched: true }),
			liveCheckedEntry({
				id: "page-hosting",
				label: "Hosting",
				slug: "hosting",
				copyCount: 1,
				matched: true,
				fingerprint: "b".repeat(64),
			}),
			liveCheckedEntry({
				id: "page-contact",
				label: "Contact",
				slug: "contact",
				fingerprint: "c".repeat(64),
			}),
		],
	});
	const freshResult = liveCheckResult({
		counts: { checked: 3, skipped: 0, incomplete: 0, matching: 1, mentions: 1 },
		total: 3,
		entries: [
			liveEntry({
				version: "rev-2",
				fingerprint: "e".repeat(64),
				copy: {
					count: 1,
					passages: [
						sitePassage(
							"WordPress hosting, updates, backups and monitoring.",
							"backups",
							"Block 5 · More ways we can help · Hosting and ongoing care",
							"cards[1].text",
						),
					],
				},
			}),
		],
		checked: [
			liveCheckedEntry({ copyCount: 1, matched: true, fingerprint: "e".repeat(64) }),
			liveCheckedEntry({
				id: "page-hosting",
				label: "Hosting",
				slug: "hosting",
				fingerprint: "f".repeat(64),
			}),
			liveCheckedEntry({
				id: "page-contact",
				label: "Contact",
				slug: "contact",
				fingerprint: "c".repeat(64),
			}),
		],
	});
	await page.route("**/model-studio/site-intelligence**", (route) => {
		const request = route.request();
		const path = new URL(request.url()).pathname;
		if (path.endsWith("/site-intelligence") && request.method() === "GET") {
			return route.fulfill({ json: { success: true, data: liveSiteStatus } });
		}
		if (path.endsWith("/site-intelligence/check") && request.method() === "POST") {
			checkCalls++;
			return route.fulfill({ json: { success: true, data: checkCalls === 1 ? initialResult : freshResult } });
		}
		if (path.endsWith("/site-intelligence/revalidate") && request.method() === "POST") {
			revalidateCalls++;
			revalidateBodies.push(request.postDataJSON());
			revalidateRequests.push(request);
			if (revalidateMode === "deny") {
				return route.fulfill({ status: 403, json: { success: false, error: { message: "Access denied" } } });
			}
			if (revalidateMode === "changed") {
				return route.fulfill({
					json: {
						success: true,
						data: {
							changed: true,
							changedIds: ["page-services"],
							unverified: false,
							checkedAt: "2026-12-18T10:05:00.000Z",
						},
					},
				});
			}
			return route.fulfill({
				json: {
					success: true,
					data: {
						changed: false,
						changedIds: [],
						unverified: false,
						checkedAt: "2026-12-18T10:05:00.000Z",
					},
				},
			});
		}
		return route.fallback();
	});
	const { studio, button, tool } = await openStudio(page);
	await tool("Find a phrase");
	await studio.getByLabel("Word, phrase or year").fill("backups");
	await button("Check pages").click();
	await expect(studio.getByRole("heading", { name: /2 pages mention “backups”/ })).toBeVisible({ timeout: 20_000 });
	await studio.locator(".ms-si-table").getByRole("button", { name: "Inspect Services" }).click();
	await button("Keep as is").click();
	await expect(studio.getByText("Review “backups” · 1 of 2 reviewed")).toBeVisible();
	await expect(studio.locator(".ms-si-table tbody tr").nth(0)).toContainText("Reviewed");

	await page.evaluate(() => window.dispatchEvent(new Event("focus")));
	await expect.poll(() => revalidateCalls).toBe(1);
	await expect(studio.getByRole("heading", { name: /2 pages mention “backups”/ })).toBeVisible();
	await expect(studio.getByText("Review “backups” · 1 of 2 reviewed")).toBeVisible();
	expect(revalidateBodies[0]).toEqual({
		phrase: "backups",
		entries: [
			{ id: "page-services", fingerprint: "a".repeat(64) },
			{ id: "page-hosting", fingerprint: "b".repeat(64) },
			{ id: "page-contact", fingerprint: "c".repeat(64) },
		],
	});
	expect(revalidateRequests[0].headers()["x-emdash-request"]).toBe("1");
	expect(revalidateRequests[0].headers().authorization).toBeUndefined();

	revalidateMode = "changed";
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));
	await expect.poll(() => revalidateCalls).toBe(2);
	await expect(studio.getByText("This page changed since the check.")).toBeVisible();
	await expect(studio.locator(".ms-si-table")).toHaveCount(0);
	await expect(studio.getByText(/Review “backups”/)).toHaveCount(0);
	await expect(studio.getByRole("button", { name: /^Inspect / })).toHaveCount(0);
	await expect(studio.getByText("Checks your published pages. Drafts stay out of the results.")).toBeVisible();
	await expect(studio.getByLabel("Word, phrase or year")).toHaveValue("backups");
	await expect(studio.locator(".ms-si-stale").getByRole("button", { name: "Check again" })).toBeVisible();

	await studio.locator(".ms-si-stale").getByRole("button", { name: "Check again" }).click();
	await expect(studio.getByRole("heading", { name: /1 page mentions “backups”/ })).toBeVisible({ timeout: 20_000 });
	await expect(studio.getByText("This page changed since the check.")).toHaveCount(0);
	await expect(studio.locator(".ms-si-table tbody tr")).toHaveCount(1);
	expect(checkCalls).toBe(2);

	revalidateMode = "deny";
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));
	await expect.poll(() => revalidateCalls).toBe(3);
	await expect(studio.getByRole("alert")).toContainText("Access changed. Reconnect to check again.");
	await expect(studio.locator(".ms-si-table")).toHaveCount(0);
	await expect(studio.getByText(/Services/)).toHaveCount(0);
	await expect(studio.getByRole("button", { name: /^Inspect / })).toHaveCount(0);
	await expect(studio.getByText("This page changed since the check.")).toHaveCount(0);
});

test("Site intelligence internal links example shows destination, suppression and candidate passages", async ({ page }) => {
	const reads: string[] = [];
	page.on("request", (request) => {
		if (/site-intelligence\/links\//.test(request.url())) reads.push(request.url());
	});
	const { studio, button, tool } = await openStudio(page);
	await tool("Find places to add links");
	// Opening it lists nothing. A button that says what it reads does.
	await expect(button("Load example pages")).toBeVisible();
	await expect(studio.getByRole("combobox", { name: "Destination" })).toHaveCount(0);
	expect(reads).toEqual([]);
	await button("Try example").click();
	await expect(studio.getByRole("heading", { name: /No link suggestions for “Hosting”/ })).toBeVisible({
		timeout: 20_000,
	});
	await expect(studio.getByText(/12 pages and articles checked · 2 already link · 1 destination skipped/)).toBeVisible();
	await expect(studio.locator(".ms-si-destination")).toContainText("Hosting");
	await expect(studio.locator(".ms-si-destination")).toContainText("/hosting");
	const checked = studio.locator(".ms-si-checked");
	await checked.locator("summary").click();
	await expect(checked.locator("li").filter({ hasText: "Home" })).toContainText("Already links");
	await expect(checked.locator("li").filter({ hasText: "Services" })).toContainText("Already links");
	await expect(checked.locator("li").filter({ hasText: "Hosting" })).toContainText("Destination itself");

	await button("Change destination").click();
	const destination = studio.getByRole("combobox", { name: "Destination" });
	await destination.click();
	await page.getByRole("option", { name: /Keyword research/ }).click();
	await expect(studio.getByLabel("Topic phrase")).toHaveValue("Keyword research");
	await button("Check link opportunities").click();
	await expect(studio.getByRole("heading", { name: /1 entry could link to “Keyword research”/ })).toBeVisible();
	const candidate = studio.locator(".ms-si-candidate");
	await expect(candidate).toHaveCount(1);
	await expect(candidate).toContainText("Guides to getting found online");
	await expect(candidate).toContainText("Pages");
	await expect(candidate.locator("mark")).toHaveText(/keyword research/i);
	await expect(studio.locator(".ms-si-destination")).toContainText("Keyword research");
	await expect(studio.getByText(/Source: Lakefront Digital sample content/)).toBeVisible();

	await page.setViewportSize({ width: 390, height: 844 });
	await expect.poll(() => studio.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test("Site intelligence editorial consistency example compares copy with the approved reference", async ({ page }) => {
	const { studio, button, tool } = await openStudio(page);
	await tool("Compare with approved wording");
	await expect(studio.getByText(/It can’t tell you whether a fact is true/)).toBeVisible();
	await expect(studio.locator(".ms-si-reference")).toContainText("Lakefront Digital owner-approved reference");
	await expect(studio.locator(".ms-si-reference")).toContainText("2026-12-26");
	await button("Try example").click();
	await expect(studio.getByRole("heading", { name: "No contradictions in 12 pages and articles" })).toBeVisible({
		timeout: 20_000,
	});
	await expect(studio.getByText(/12 pages and articles checked · 0 contradictory · 0 missing qualifier/)).toBeVisible();
	await studio.locator("details.ms-si-reference summary").click();
	await expect(studio.locator("details.ms-si-reference")).toContainText("Only the first consultation is free. It lasts 30 minutes.");
	const checked = studio.locator(".ms-si-checked");
	await checked.locator("summary").click();
	await expect(checked.locator("li")).toHaveCount(12);
	await expect(checked.locator("li").filter({ hasText: "Hosting" })).toContainText("No findings");
});

test("Site intelligence editorial consistency renders cited findings from a live check", async ({ page }) => {
	const liveStatus = {
		accessKey: "a".repeat(64),
		configured: true,
		example: true,
		live: true,
		site: "https://lakefront.example",
		account: { name: "Editor", email: "editor@example.org" },
		collection: "pages",
		locale: "en",
		fields: siteFields,
		scope: siteScope,
		labels: { example: "Lakefront Digital sample content", live: "Published content" },
		links: { configured: false, example: false, live: false, collections: [] },
		consistency: {
			configured: true,
			example: true,
			live: true,
			label: "Owner-approved reference",
			version: "v1",
			collections: [
				{ collection: "pages", noun: "pages", label: "Pages" },
				{ collection: "posts", noun: "articles", label: "Articles" },
			],
		},
	};
	const result = {
		mode: "consistency",
		reference: {
			label: "Owner-approved reference",
			version: "v1",
			approvedText: "Only the first consultation is free.",
			rules: [{ id: "free", label: "Only the first consultation is free", kind: "claim", approved: "Only the first consultation is free." }],
			prohibited: [],
		},
		source: "live",
		sourceLabel: "Published content",
		scope: {
			...siteScope,
			site: "https://lakefront.example",
			noun: "pages and articles",
			collections: [
				{ collection: "pages", noun: "pages", label: "Pages" },
				{ collection: "posts", noun: "articles", label: "Articles" },
			],
		},
		status: "complete",
		partialReason: null,
		startedAt: "2026-12-18T10:00:00.000Z",
		checkedAt: "2026-12-18T10:00:01.000Z",
		counts: { checked: 1, skipped: 0, incomplete: 0, findings: 1, contradictions: 0, missingQualifiers: 1, unsupported: 0, consistent: 0, entriesWithFindings: 1 },
		total: 1,
		remaining: 0,
		checked: [
			{
				id: "page-services",
				collection: "pages",
				path: "/services",
				label: "Services",
				slug: "services",
				fingerprint: "a".repeat(64),
				incomplete: false,
				findings: 1,
				contradictions: 0,
				missingQualifiers: 1,
				unsupported: 0,
			},
		],
		findings: [
			{
				entry: { id: "page-services", collection: "pages", path: "/services", label: "Services", slug: "services", version: "rev-1" },
				location: "Block 2 · Services",
				field: "cards[0].text",
				status: "missing-qualifier",
				rule: { id: "free", label: "Only the first consultation is free", approved: "Only the first consultation is free." },
				term: "free consultation",
				message: "Add the approved qualifier: first.",
				text: "Book a free consultation today.",
				matches: [{ start: 7, end: 24 }],
			},
		],
	};
	await page.route("**/model-studio/site-intelligence**", (route) => {
		const request = route.request();
		const path = new URL(request.url()).pathname;
		if (path.endsWith("/site-intelligence") && request.method() === "GET")
			return route.fulfill({ json: { success: true, data: liveStatus } });
		if (path.endsWith("/site-intelligence/consistency/check") && request.method() === "POST")
			return route.fulfill({ json: { success: true, data: result } });
		return route.fallback();
	});
	const { studio, button, tool } = await openStudio(page);
	await tool("Compare with approved wording");
	await expect(studio.getByText("Checks your published pages. Drafts stay out of the results.")).toBeVisible();
	await button("Check wording").click();
	await expect(studio.getByRole("heading", { name: /1 finding in 1 entry/ })).toBeVisible();
	const finding = studio.locator(".ms-si-finding");
	await expect(finding).toHaveCount(1);
	await expect(finding).toContainText("Needs qualifier");
	await expect(finding).toContainText("Only the first consultation is free");
	await expect(finding).toContainText("Add the approved qualifier: first.");
	await expect(finding).toContainText("Services · Pages · Block 2 · Services · cards[0].text");
	await expect(finding.locator("mark")).toHaveText("free consultation");
	await expect(finding.getByRole("link", { name: "Open in EmDash" })).toHaveAttribute(
		"href",
		"/_emdash/admin/content/pages/page-services",
	);
});

test("Assistant answers bounded site questions from the chosen source", async ({ page }) => {
	await page.route("**/model-studio/assistant", (route) => {
		const request = route.request();
		if (request.method() === "GET")
			return route.fulfill({
				json: {
					success: true,
					data: {
						source: "example",
						mediaSource: null,
						accessKey: "a".repeat(64),
						canUseAI: false,
						site: {
							configured: true,
							phrase: true,
							example: true,
							live: false,
							links: true,
							consistency: true,
							labels: { example: "Lakefront Digital sample content", live: "Published content" },
						},
					},
				},
			});
		return route.fallback();
	});
	const { studio, tool } = await openStudio(page);
	await tool("Ask about your site");
	const log = studio.getByRole("log");
	await expect(studio.getByRole("combobox", { name: "Site source" })).toBeVisible();
	await studio.getByRole("button", { name: "Where do we mention backups?" }).click();
	await expect(log.getByText("Phrase check", { exact: true })).toBeVisible({ timeout: 20_000 });
	await expect(log).toContainText("Phrase: “backups”");
	await expect(log).toContainText("Hosting");
	await expect(log).toContainText("Services");
	await expect(log.locator("mark").first()).toHaveText("backups");
	await expect(log).toContainText("Read only · no AI requests · no content changes.");

	const question = studio.getByRole("textbox", { name: "Question" });
	await question.fill("Does our copy match the approved wording?");
	await question.press("Enter");
	await expect(log.getByText("Compared with approved wording", { exact: true })).toBeVisible();
	await expect(log).toContainText("Lakefront Digital owner-approved reference");
	await question.fill("Add a link to Hosting");
	await question.press("Enter");
	await expect(log.getByText(/I can’t make changes\. I can check where a word or phrase appears/)).toBeVisible();
	await expect(studio.getByRole("button", { name: "Which articles could link to Hosting?" })).toBeVisible();
});

test("this site's own tools, workflow and contracts work without calling a model", async ({ page }) => {
	const { studio, button, tab, row, tool } = await openStudio(page);
	const result = studio.getByRole("region", { name: "Result", exact: true });
	await tool("Draft FAQs");
	await button("See an example answer").click();
	await expect(result).toContainText("It lasts 30 minutes.");
	await expect(result).toContainText("Saved example, not from your text");

	await tool("Count words");
	await button("Use example text").click();
	await button("Run").click();
	await expect(result).toContainText("14 words");
	await expect(result).toContainText("Worked out on your site");

	await tab("Workflows").click();
	await row("Draft FAQs from a page").click();
	await expect(studio.getByText("You want FAQs, and the page’s length checked first.", { exact: false })).toBeVisible();
	await button("First consultation").click();
	await button("Start test run").click();
	await expect(result).toContainText("14 words on the page");
	await expect(result).toContainText("12 words in the answers");
	await button("Too short").click();
	await button("Start test run").click();
	await expect(result).toContainText("No AI was used. The page has fewer than eight words.");

	await tab("Runs").click();
	await expect(studio.getByRole("list", { name: "This visit" }).getByRole("listitem")).toHaveCount(4);
	await tab("Playground").click();
	await studio.getByRole("link", { name: "Draft FAQs", exact: true }).click();
	await expect(studio.getByText(/Writing tools · version 1\.0\.0 · Contract 1/)).toBeVisible();
	await expect(studio.getByRole("region", { name: "Contract" })).toContainText("abilities/lakefront/draft-faqs/run");
});

test("every Model Studio tab is in reach on a phone and underlined when selected", async ({ page }) => {
	const { studio, tab } = await openStudio(page);
	await page.setViewportSize({ width: 390, height: 844 });
	const tabs = studio.getByRole("navigation", { name: "Model Studio" }).getByRole("link");
	await expect(tabs).toHaveText(["Overview", "Tools", "Workflows", "Playground", "Runs", "Settings"]);
	// Check before clicking: Playwright scrolls to a clipped tab, which a visitor cannot do.
	for (const item of await tabs.all()) await expect(item).toBeInViewport({ ratio: 0.9 });
	const line = (name: string) => tab(name).evaluate((el) => getComputedStyle(el).borderBottomColor);
	for (const name of ["Settings", "Tools"]) {
		await tab(name).click();
		await expect(tab(name)).toHaveAttribute("aria-current", "page");
		expect(await line(name)).not.toBe(await line("Overview"));
	}
	await expect.poll(() => studio.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});
