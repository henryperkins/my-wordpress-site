import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { registerHooks } from "node:module";
import { createPlugin } from "emdash-studio";
import { createStudio, studioPlatform } from "emdash-studio/platform";
import { defineAbility, defineModelAbility, defineExtension } from "emdash-studio/sdk";

// Astro supplies the build flag and site config through Vite.
const buildFlag = registerHooks({
	resolve(specifier, context, next) {
		if (specifier === "virtual:emdash/build")
			return { url: "data:text/javascript,export const devServer=false", shortCircuit: true };
		if (specifier === "virtual:emdash/config")
			return { url: "data:text/javascript,export default {}", shortCircuit: true };
		return next(specifier, context);
	},
});
const { dispatchPluginApiRequest } = await import("emdash/internal/plugin-test-runtime").finally(() =>
	buildFlag.deregister(),
);

const editor = { id: "editor", role: 40 };
const count = defineAbility({
	name: "writing/count-words",
	contractVersion: 1,
	permission: "plugins:read",
	label: "Count words",
	description: "Count words in text.",
	mcp: true,
	input: z.strictObject({ text: z.string(), increment: z.number().default(0) }),
	output: z.strictObject({ words: z.number() }),
	execute: ({ input }) => ({ words: (input.text.match(/\S+/gu)?.length ?? 0) + input.increment }),
});
const generate = defineModelAbility({
	name: "writing/faq",
	contractVersion: 1,
	permission: "plugins:manage",
	label: "FAQ",
	description: "Generate FAQs.",
	instructions: "PRIVATE",
	model: "default",
	mcp: true,
	input: z.strictObject({ text: z.string() }),
	output: z.strictObject({ faq: z.string() }),
});
const writing = defineExtension({
	id: "writing",
	name: "Writing",
	version: "1.0.0",
	abilities: [count, generate],
});
const services = { extensions: [writing] };
const path = "abilities/writing/count-words/run";

test("platform descriptors and registries are isolated and omit editorial defaults", async () => {
	const descriptor = studioPlatform({ entrypoint: "/src/studio/runtime.ts" });
	assert.equal(descriptor.entrypoint, "/src/studio/runtime.ts");
	assert.equal(descriptor.adminEntry, "emdash-studio/platform/admin");
	const first = createStudio({}, services);
	const empty = createStudio();
	assert.equal(first.admin.entry, descriptor.adminEntry);
	assert.equal(first.id, "model-studio");
	assert.deepEqual(first.capabilities, []);
	assert.ok(!first.routes["post-target"]);
	assert.deepEqual(await empty.routes.abilities.handler({ user: editor }), []);
	assert.deepEqual(Object.keys(empty.mcp?.tools ?? {}), []);
	const list = await first.routes.abilities.handler({ user: editor });
	assert.equal(list.length, 2);
	assert.equal(list[0].contractVersion, 1);
	assert.equal(list[0].extensionVersion, "1.0.0");
	assert.deepEqual(list[0].input_schema.required, ["text"]);
	assert.equal(list[1].permission, "plugins:manage");
	assert.doesNotMatch(JSON.stringify(list), /PRIVATE/);
	const tool = first.mcp.tools["writing__count-words"];
	assert.equal(tool.route, path);
	assert.equal(first.mcp.tools.writing__faq.destructive, true);
	assert.deepEqual(z.toJSONSchema(tool.input, { target: "draft-7" }), list[0].input_schema);
	const input = tool.input.parse({ text: "Hello from Model Studio" });
	assert.deepEqual(input, { text: "Hello from Model Studio" });
	const result = await first.routes[path].handler({ user: editor, input });
	assert.deepEqual(tool.output.parse(result), { ok: true, result: { words: 4 } });
	await assert.rejects(first.routes[path].handler({ input }), { status: 403 });
	await assert.rejects(first.routes[path].handler({ user: editor, input: { ...input, extra: false } }), {
		status: 400,
	});
	await assert.rejects(first.routes["abilities/writing/faq/run"].handler({ user: editor, input }), {
		status: 403,
	});
});

test("EmDash private HTTP policy guards SDK routes and returns the expected envelope", async () => {
	const plugin = createStudio({}, services);
	const route = plugin.routes[path];
	let invocations = 0;
	// Use the installed production HTTP dispatcher, with the resolved route in place of the CMS database.
	const runtime = {
		getPluginRouteMeta: () => route,
		async handlePluginApiRoute(_plugin, _method, _path, request, user) {
			invocations++;
			const input = route.input.parse(await request.json());
			return { success: true, data: await route.handler({ user, input, request }) };
		},
	};
	const call = (user, csrf = true, tokenScopes) =>
		dispatchPluginApiRequest({
			runtime,
			pluginId: plugin.id,
			path,
			user,
			tokenScopes,
			request: new Request("https://site.test/_emdash/api/plugins/model-studio/" + path, {
				method: "POST",
				headers: { "content-type": "application/json", ...(csrf && { "X-EmDash-Request": "1" }) },
				body: JSON.stringify({ text: "Hello from Model Studio" }),
			}),
		});
	assert.equal((await call(null)).status, 401);
	assert.equal((await call(editor, false)).status, 403);
	assert.equal((await call({ ...editor, role: 30 })).status, 403);
	assert.equal((await call({ id: "a", role: 50 }, false, ["mcp:tools"])).status, 403);
	assert.equal(invocations, 0);
	const success = await call(editor);
	assert.equal(success.headers.get("cache-control"), "private, no-store");
	assert.deepEqual(await success.json(), { success: true, data: { ok: true, result: { words: 4 } } });
});

test("full mode opt-in retains existing abilities and rejects collisions", async () => {
	const full = createPlugin({}, { sdk: services });
	const original = createPlugin();
	assert.equal((await full.routes.abilities.handler({})).length, 11);
	assert.equal((await original.routes.abilities.handler({})).length, 9);
	assert.equal(Object.keys(original.mcp.tools).length, 6);
	assert.deepEqual(await full.routes[path].handler({ user: editor, input: { text: "Some words" } }), {
		ok: true,
		result: { words: 2 },
	});
	assert.throws(
		() =>
			createPlugin(
				{},
				{
					sdk: services,
					registerAbilities(registry) {
						registry.registerCategory({ slug: "writing", label: "Other", description: "Legacy category." });
					},
				},
			),
		/duplicate/i,
	);
});
