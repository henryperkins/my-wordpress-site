import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { AbilityError, createAbilityRegistry, createPlugin, modelStudio } from "../index.mjs";
import { draftRequest } from "../content.mjs";
import { baseTheme, themeFromLink, themeCSS } from "../theme.mjs";

const theme = {
	...baseTheme,
	canvas: "#fff9ee",
	ink: "#102434",
	link: "#184c20",
	type: "editorial",
	space: "compact",
};
const post = { title: "A first post", excerpt: "An introduction", body: "Opening.\r\n\r\n## Part one\n\nText." };

// Call resolved handlers with isolated plugin services. The EmDash server owns
// authentication, CSRF checks and enforcement of route-level permission metadata.
function fixture({ options, run, purge, registerAbilities } = {}) {
	const writes = [];
	let state = null;
	const kv = {
		get: async (key) => (state?.key === key ? state.value : null),
		getVersioned: async (key) => (state?.key === key ? state : null),
		compareAndSet: async (key, expected, value) => {
			if (expected !== (state?.revision ?? null)) return { applied: false };
			const revision = crypto.randomUUID();
			state = { key, value, revision };
			writes.push(state);
			return { applied: true, revision };
		},
	};
	const plugin = createPlugin(options, { getAI: () => (run ? { run } : null), purge, registerAbilities });
	return {
		plugin,
		writes,
		call: (name, input = {}) => plugin.routes["abilities/studio/" + name + "/run"].handler({ input, kv }),
		fragment: (path = "/") => plugin.hooks["page:fragments"].handler({ page: { path } }, { kv }),
	};
}

test("the native plugin only requests the page fragment capability", () => {
	const options = { model: "example" };
	const descriptor = modelStudio(options);
	const { plugin } = fixture({ options });
	assert.equal(descriptor.format, "native");
	assert.equal(descriptor.id, plugin.id);
	assert.equal(descriptor.version, plugin.version);
	assert.equal(descriptor.adminEntry, plugin.admin.entry);
	assert.deepEqual(JSON.parse(JSON.stringify(descriptor.options)), options);
	assert.deepEqual(plugin.capabilities, ["hooks.page-fragments:register"]);
});

test("discovery, categories, execution permissions and MCP consent metadata agree", async () => {
	const {
		plugin: { routes, mcp },
	} = fixture();
	const info = await routes.abilities.handler({});
	const content = await routes.abilities.handler({ input: { category: "content" } });
	assert.deepEqual(content.map((a) => a.name), [
		"studio/generate-post",
		"studio/suggest-excerpt",
		"studio/suggest-titles",
		"studio/suggest-page-metadata",
	]);
	assert.equal(routes["abilities/studio/create-draft/run"], undefined);
	assert.deepEqual(Object.keys(mcp.tools).sort(), [
		"studio__generate-post",
		"studio__generate-theme",
		"studio__get-theme",
		"studio__preview-theme",
		"studio__suggest-excerpt",
		"studio__suggest-titles",
	]);
	assert.deepEqual(await routes.abilities.handler({ input: { category: "missing" } }), []);
	const categories = await routes.categories.handler({});
	for (const category of categories) {
		assert.deepEqual(await routes["categories/" + category.slug].handler({}), category);
	}
	for (const route of Object.values(routes)) {
		assert.ok(!route.public);
		assert.ok(route.permission);
	}
	const permissions = {
		"generate-post": "plugins:manage",
		"generate-theme": "plugins:manage",
		"suggest-excerpt": "plugins:manage",
		"suggest-titles": "plugins:manage",
		"suggest-page-metadata": "plugins:manage",
		"get-theme": "plugins:read",
		"preview-theme": "plugins:read",
		"apply-theme": "plugins:manage",
		"reset-theme": "plugins:manage",
	};
	assert.equal(info.length, Object.keys(permissions).length);
	for (const ability of info) {
		const name = ability.name.split("/")[1];
		const detail = routes["abilities/" + ability.name];
		assert.deepEqual(detail.methods, ["GET"]);
		assert.deepEqual(await detail.handler({}), ability);
		assert.ok(categories.some((c) => c.slug === ability.category));
		const route = routes[ability.route];
		assert.equal(ability.permission, permissions[name]);
		assert.equal(route.permission, ability.permission);
		assert.deepEqual(route.methods, ["POST"]);
		assert.equal(route.request.body, "json");
		assert.equal(ability.input_schema.type, "object");
		assert.equal(ability.output_schema.type, "object");
		assert.equal(ability.annotations.destructive, /^(apply|reset|generate|suggest)-/.test(name));
		if (["apply-theme", "reset-theme", "suggest-page-metadata"].includes(name)) {
			assert.ok(!ability.tool);
			assert.ok(!Object.values(mcp.tools).some((t) => t.route === ability.route));
			continue;
		}
		const tool = mcp.tools[ability.tool];
		assert.equal(tool.route, ability.route);
		assert.equal(tool.destructive, ability.annotations.destructive);
		assert.deepEqual(z.toJSONSchema(tool.input, { target: "draft-7" }), ability.input_schema);
	}
});

test("a trusted extension registers per instance, validates inputs and outputs, and checks both permission callbacks", async () => {
	const registry = createAbilityRegistry();
	const category = { slug: "example", label: "Example", description: "Example abilities." };
	const ability = {
		name: "example/double",
		category: category.slug,
		label: "Double",
		description: "Double a value.",
		permission: "plugins:read",
		input: z.strictObject({ n: z.number() }),
		output: z.strictObject({ result: z.number() }),
		canExecute: (ctx, input) => ctx.enabled && input.n > 0,
		execute: async (_, { n }) => ({ result: n * 2 }),
	};
	assert.throws(() => registry.registerAbility(ability));
	registry.registerCategory(category);
	assert.throws(() => registry.registerCategory(category));
	assert.throws(() => registry.registerAbility({ ...ability, name: "no-namespace" }));
	registry.registerAbility(ability);
	assert.throws(() => registry.registerAbility(ability));
	const invoke = (n, enabled = true, granted = "plugins:read") =>
		registry.execute(ability.name, { enabled }, { n }, (p) => p === granted);
	assert.deepEqual(await invoke(2), { result: 4 });
	await assert.rejects(invoke(2, true, "other"), /permission/i);
	await assert.rejects(invoke(2, false), /permission/i);
	await assert.rejects(invoke(-1), /permission/i);
	await assert.rejects(invoke("bad"), /input/i);
	assert.equal(registry.unregister(ability.name), true);
	await assert.rejects(invoke(2), /unknown/i);
	registry.registerAbility({ ...ability, execute: () => ({ result: "bad" }) });
	await assert.rejects(invoke(2), /output/i);

	const { plugin } = fixture({
		registerAbilities(r) {
			r.registerCategory(category);
			r.registerAbility(ability);
		},
	});
	assert.ok(plugin.routes["abilities/example/double/run"]);
	assert.ok(!fixture().plugin.routes["abilities/example/double/run"]);
	assert.ok(!Object.values(plugin.mcp.tools).some((t) => t.route === "abilities/example/double/run"));
});

test("Workers AI receives a structured request with provider defaults and returns unsaved suggestions", async () => {
	const requests = [];
	const { call, writes, plugin } = fixture({
		options: { model: "@cf/test", voice: "Use plain English." },
		run(model, input) {
			requests.push({ model, input });
			return { response: requests.length === 1 ? JSON.stringify(post) : theme };
		},
	});
	for (const [kind, expected] of [
		["post", post],
		["theme", theme],
	]) {
		const prompt = "Suggest a " + kind;
		const response = await call("generate-" + kind, { prompt });
		assert.deepEqual(response, { ok: true, result: expected });
		const tool = Object.values(plugin.mcp.tools).find((t) => t.route.endsWith("generate-" + kind + "/run"));
		assert.ok(tool.output.safeParse(response).success);
		const { model, input } = requests.at(-1);
		assert.equal(model, "@cf/test");
		assert.deepEqual(input.messages.at(-1), { role: "user", content: prompt });
		assert.equal(input.response_format.type, "json_schema");
		assert.deepEqual(input.response_format.json_schema.required.sort(), Object.keys(expected).sort());
		assert.equal("max_tokens" in input, false);
		assert.equal("max_completion_tokens" in input, false);
	}
	assert.match(requests[0].input.messages[0].content, /Use plain English/);
	const instructions = requests[0].input.messages[0].content;
	for (const marker of ["## ", "### ", "- ", "1. "]) assert.ok(instructions.includes('"' + marker + '"'));
	assert.match(instructions, /No HTML/);
	assert.deepEqual(writes, []);
});

test("generation fails closed on malformed model responses, unavailable AI, secrets and untrusted input", async () => {
	const input = { prompt: "A brief" };
	let calls = 0;
	const { call, writes } = fixture({
		run() {
			calls++;
			throw new Error("PRIVATE_CREDENTIAL");
		},
	});
	for (const prompt of [" ", "a".repeat(3001)]) {
		await assert.rejects(call("generate-post", { prompt }), AbilityError);
	}
	assert.equal(calls, 0);
	await assert.rejects(fixture().call("generate-theme", input), AbilityError);
	await assert.rejects(
		call("generate-theme", input),
		(error) => error instanceof AbilityError && error.status === 502 && !error.message.includes("PRIVATE_CREDENTIAL"),
	);
	assert.deepEqual(writes, []);
	for (const [kind, response] of [
		["post", "{bad JSON"],
		["post", { ...post, status: "published" }],
		["post", { ...post, body: "<script>alert(1)</script>" }],
		["theme", { ...theme, css: "body{}" }],
		["theme", { ...theme, link: "url(https://example.org)" }],
	]) {
		const bad = fixture({ run: () => ({ response }) });
		await assert.rejects(bad.call("generate-" + kind, input), AbilityError);
		assert.deepEqual(bad.writes, []);
	}
});

test("the admin sends only reviewed fields and keyed Portable Text to EmDash as a draft", async () => {
	const { plugin, writes } = fixture();
	const route = plugin.routes["post-target"];
	assert.deepEqual(route.methods, ["GET"]);
	assert.equal(route.permission, "plugins:read");
	const target = await route.handler({});
	assert.equal(target.collection, "posts");
	for (const invalid of [
		{ ...post, title: " " },
		{ ...post, status: "published" },
		{ ...post, body: "<img src=x>" },
	]) {
		assert.throws(() => draftRequest(target, invalid), /plain text/i);
	}
	const request = draftRequest(target, post);
	assert.deepEqual(Object.keys(request).sort(), ["data", "status"]);
	assert.equal(request.status, "draft");
	const { data } = request;
	assert.deepEqual(Object.keys(data).sort(), ["content", "excerpt", "title"]);
	assert.equal(data.title, post.title);
	assert.equal(data.excerpt, post.excerpt);
	assert.deepEqual(
		data.content.map((block) => [block.style, block.children[0].text]),
		[
			["normal", "Opening."],
			["h2", "Part one"],
			["normal", "Text."],
		],
	);
	const keys = new Set();
	for (const block of data.content) {
		assert.equal(block._type, "block");
		assert.deepEqual(block.markDefs, []);
		assert.equal(block.children[0]._type, "span");
		assert.deepEqual(block.children[0].marks, []);
		for (const key of [block._key, block.children[0]._key]) {
			assert.ok(key && !keys.has(key));
			keys.add(key);
		}
	}
	assert.deepEqual(writes, []);
});

test("only the configured collection and field names are sent to the browser", async () => {
	const mapping = { collection: "news", titleField: "name", bodyField: "body", excerptField: null };
	const { plugin } = fixture({ options: { ...mapping, voice: "Private instructions" } });
	const target = await plugin.routes["post-target"].handler({});
	assert.deepEqual(target, mapping);
	const { data } = draftRequest(target, { ...post, excerpt: "" });
	assert.deepEqual(Object.keys(data).sort(), ["body", "name"]);
	assert.equal(data.name, post.title);
	assert.equal(data.body[1].style, "h2");
});

test("preview does not write, confirmation is required, stale revisions fail, and reset removes public styles", async () => {
	let purged = 0;
	const { call, fragment, writes } = fixture({
		purge() {
			purged++;
		},
	});
	assert.equal(await fragment(), null);
	const original = (await call("get-theme")).result;
	assert.equal(original.active, null);
	assert.equal(original.revision, null);
	assert.equal(original.ready, false);
	const preview = (await call("preview-theme", theme)).result;
	assert.equal(preview.problem, null);
	const review = new URL(preview.reviewPath, "https://example.org");
	assert.equal(review.pathname, "/_emdash/admin/plugins/model-studio/studio");
	assert.deepEqual(themeFromLink(review.searchParams.get("studioPreview")), theme);
	assert.equal(themeFromLink("ffffff-000000-000000-editorial-compact-unsafe"), null);
	assert.match(preview.css, /--surface-canvas:#fff9ee/);
	assert.match(preview.css, /--font-display:Georgia/);
	assert.match(preview.css, /--section-y:72px/);
	assert.match(preview.css, /--section-y-sm:48px/);
	assert.doesNotMatch(preview.css, /action-primary|data-theme|@import|url\(/);
	const apply = { theme, revision: null, confirmed: true };
	for (const input of [
		{ theme, revision: null },
		{ ...apply, confirmed: false },
		{ theme, confirmed: true },
	]) {
		await assert.rejects(call("apply-theme", input), AbilityError);
	}
	assert.deepEqual(writes, []);
	assert.equal(purged, 0);
	const { revision } = (await call("apply-theme", apply)).result;
	await assert.rejects(call("apply-theme", apply), AbilityError);
	assert.deepEqual((await call("get-theme")).result.active, theme);
	assert.equal(await fragment("/_emdash/admin"), null);
	const output = await fragment("/blog");
	assert.equal(output.kind, "html");
	assert.equal(output.placement, "head");
	assert.ok(output.html.includes(preview.css));
	await assert.rejects(call("reset-theme", { revision, confirmed: false }), AbilityError);
	await assert.rejects(call("reset-theme", { revision: null, confirmed: true }), AbilityError);
	assert.equal(purged, 1);
	assert.equal((await call("reset-theme", { revision, confirmed: true })).ok, true);
	assert.equal(await fragment(), null);
	assert.equal((await call("get-theme")).result.active, null);
	assert.equal(writes.length, 2);
	assert.equal(purged, 2);
});

test("unsafe tokens, CSS insertion and insufficient contrast never reach the public page", async () => {
	const { call, writes, plugin } = fixture();
	for (const override of [
		{ ink: "#ffffff" },
		{ link: "#eeeeee" },
		{ canvas: "#000000" },
		{ space: "__proto__" },
		{ type: "constructor" },
		{ link: "#000000;</style><script>" },
		{ ink: ["#000000"] },
	]) {
		const unsafe = { ...theme, ...override };
		await assert.rejects(call("apply-theme", { revision: null, confirmed: true, theme: unsafe }), AbilityError);
		const stored = await plugin.hooks["page:fragments"].handler(
			{ page: { path: "/" } },
			{ kv: { get: () => unsafe } },
		);
		assert.equal(stored, null);
	}
	assert.deepEqual(writes, []);
	assert.throws(() => themeCSS(theme, { ink: ["--text}</style>"] }));
});

test("cache purge failure reports a warning without losing the committed revision", async () => {
	const { call } = fixture({
		purge() {
			throw new Error("offline");
		},
	});
	const result = await call("apply-theme", { theme, confirmed: true, revision: null });
	assert.ok(result.ok);
	assert.ok(result.result.warning);
	assert.equal((await call("get-theme")).result.revision, result.result.revision);
});
