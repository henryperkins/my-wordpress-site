import test from "node:test";
import assert from "node:assert/strict";
import { createTestStudio, runProviderConformance } from "emdash-studio/testing";
import { createStudio } from "emdash-studio/platform";
import { independent } from "../examples/independent-provider.mjs";
import writing, { faq } from "../examples/writing-tools/studio.mjs";
import { faqPlugin, createPlugin } from "../examples/faq-plugin/index.mjs";

test("an independent synthetic provider passes the published contract offline", async (t) => {
	t.mock.method(globalThis, "fetch", () => {
		throw new Error("network");
	});
	const passed = await runProviderConformance(independent);
	for (const expected of [
		"success",
		"no-usage",
		"invalid-output",
		"ABORTED",
		"REFUSED",
		"MODEL_RETIRED",
		"unknown-error",
		"wrong-revision",
		"wrong-profile",
		"retired",
		"cancelled",
	])
		assert.ok(passed.includes(expected), expected);
	assert.equal(globalThis.fetch.mock.callCount(), 0);
});

test("conformance fails by scenario for incorrect output, extra calls or missing normalized errors", async () => {
	await assert.rejects(
		runProviderConformance((scenario) => {
			const result = independent(scenario);
			if (scenario === "success") result.provider.generateObject = async () => ({ value: { ok: "wrong" } });
			if (scenario === "no-usage") result.calls.push("unexpected");
			if (scenario === "REFUSED")
				result.provider.generateObject = async () => {
					throw new Error("PRIVATE");
				};
			return result;
		}),
		(error) => {
			assert.match(error.message, /success.*no-usage.*REFUSED/);
			assert.doesNotMatch(error.message, /PRIVATE/);
			return true;
		},
	);
});

test("two independent packages share the declared extension and no MCP defaults", async () => {
	const host = createStudio({}, { extensions: [writing] });
	const consumer = createPlugin();
	assert.equal(consumer.id, faqPlugin().id);
	assert.notEqual(consumer.id, host.id);
	assert.equal(consumer.admin.entry, faqPlugin().adminEntry);
	assert.equal(consumer.admin.pages[0].path, "/faq");
	assert.deepEqual(Object.keys(host.mcp.tools), []);
	assert.equal(faq.permission, "plugins:manage");
	assert.ok(host.routes["playground/" + faq.name + "/review"]);
	assert.ok(!createStudio().routes["playground/" + faq.name + "/review"]);
	const example = faq.playground.examples[0];
	const actor = { id: "admin", role: 50 };
	const studio = createTestStudio({
		actor,
		permissions: ["plugins:read", "plugins:manage"],
		extensions: [writing],
		fixtures: { [faq.name]: example.output },
	});
	assert.deepEqual(await studio.run("writing/count-words", { text: "Hello from Model Studio" }), { words: 4 });
	assert.deepEqual(await studio.run("writing/count-words", { text: "  \n" }), { words: 0 });
	assert.equal((await studio.run(faq.name, example.input)).items.length, 2);
	await assert.rejects(studio.run(faq.name, { content: "few" }), { code: "INVALID_INPUT" });
	assert.equal(studio.calls.length, 1);
	assert.throws(() => createStudio({}, { extensions: [writing, writing] }));
});

test("the FAQ admin bundles only the reviewed browser client and a type-only definition", async () => {
	const { createRequire } = await import("node:module");
	const { build } = createRequire(import.meta.resolve("wrangler"))("esbuild");
	const { fileURLToPath } = await import("node:url");
	const buildResult = await build({
		entryPoints: [fileURLToPath(new URL("../examples/faq-plugin/admin.tsx", import.meta.url))],
		bundle: true,
		metafile: true,
		outdir: "preview",
		write: false,
		platform: "browser",
		external: ["react"],
	});
	const paths = Object.keys(buildResult.metafile.inputs).join("\n");
	assert.match(paths, /emdash-studio\/client\.mjs/);
	assert.doesNotMatch(
		paths,
		/writing-tools|cloudflare|sdk-runtime|emdash-studio\/(cloudflare|sdk|platform|connections|ai-.*|index)\.mjs/,
	);
	const js = buildResult.outputFiles.find((file) => file.path.endsWith(".js")).text;
	assert.doesNotMatch(js, /apiToken|accountId|writing-tools|Write two FAQs supported|\/abilities\//);
});
