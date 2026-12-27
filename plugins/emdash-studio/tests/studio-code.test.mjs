import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { z } from "zod";
import { defineAbility, defineExtension, defineModelAbility } from "../sdk.mjs";
import { defineWorkflow } from "../workflows.mjs";
import { createPlugin } from "../index.mjs";
import { sample } from "../form.mjs";
import { abilityCode, callKind, httpExample, providerCode, schemaType, setupCode, workflowCode } from "../plugin-code.mjs";
import { admin, fake, fixture } from "./sdk-fixture.mjs";
import { studio } from "./workflow-fixture.mjs";

const here = fileURLToPath(new URL("./", import.meta.url));
const require = createRequire(import.meta.url);
const ts = createRequire(require.resolve("@astrojs/check"))("typescript");
const { build } = createRequire(import.meta.resolve("wrangler"))("esbuild");

// Library types don't change between checks, so parse each one once.
const parsed = new Map();
// Check the exact text a developer copies, under the strict settings a new project uses.
function problems(files) {
	const options = {
		strict: true,
		noEmit: true,
		skipLibCheck: true,
		module: ts.ModuleKind.NodeNext,
		moduleResolution: ts.ModuleResolutionKind.NodeNext,
		target: ts.ScriptTarget.ES2023,
		lib: ["lib.es2023.d.ts", "lib.dom.d.ts"],
		allowImportingTsExtensions: true,
		types: [],
	};
	const host = ts.createCompilerHost(options);
	const { readFile, fileExists } = host;
	const virtual = new Map(Object.entries(files).map(([name, code]) => [here + name, code]));
	host.fileExists = (name) => virtual.has(name) || fileExists(name);
	host.readFile = (name) => virtual.get(name) ?? readFile(name);
	host.getSourceFile = (name, target) => {
		if (parsed.has(name)) return parsed.get(name);
		const text = host.readFile(name);
		if (text === undefined) return undefined;
		const file = ts.createSourceFile(name, text, target);
		if (!virtual.has(name)) parsed.set(name, file);
		return file;
	};
	return ts
		.getPreEmitDiagnostics(ts.createProgram([...virtual.keys()], options, host))
		.map((item) => ts.flattenDiagnosticMessageText(item.messageText, "\n"));
}

// Bundle the copied text as it stands and point EmDash's fetch at the simulated site.
async function load(code, call, extra = {}) {
	const { outputFiles } = await build({
		stdin: { contents: code, loader: "ts", resolveDir: here },
		bundle: true,
		format: "esm",
		platform: "neutral",
		write: false,
		plugins: [
			{
				name: "site",
				setup(it) {
					it.onResolve({ filter: /^emdash\/plugin-utils$/ }, () => ({ path: "utils", namespace: "site" }));
					it.onLoad({ filter: /.*/, namespace: "site" }, () => ({
						contents: `export const apiFetch = (url, init) => globalThis.studioTestFetch(url, init);
							export async function parseApiResponse(response) {
								const body = await response.json();
								if (!response.ok) throw new Error(body.error.message);
								return body.data;
							}`,
					}));
					it.onResolve({ filter: /^\.\/(events|workflow)$/ }, ({ path }) => ({ path: path.slice(2), namespace: "written" }));
					it.onLoad({ filter: /.*/, namespace: "written" }, ({ path }) => ({ contents: extra[path], loader: "ts", resolveDir: here }));
				},
			},
		],
	});
	globalThis.studioTestFetch = async (url, init) => {
		const path = String(url).replace("/_emdash/api/plugins/model-studio/", "");
		try {
			const raw = path.startsWith("workflows/") ? init.body : JSON.parse(init.body ?? "{}");
			return Response.json({ success: true, data: await call(path, raw) });
		} catch (error) {
			return Response.json({ success: false, error: { code: error.code, message: error.message } }, { status: error.status ?? 500 });
		}
	};
	return import("data:text/javascript," + encodeURIComponent(outputFiles[0].text) + "#" + Math.random());
}

const input = z.strictObject({ page_text: z.string().min(1), tone: z.enum(["plain", "warm"]).optional() });
const output = z.strictObject({
	suggestions: z.array(z.strictObject({ question: z.string(), "short-answer": z.string().nullable() })),
});
const example = { id: "one", label: "One", input: { page_text: "Hi" }, output: { suggestions: [] } };
const model = (name, enabled) =>
	defineModelAbility({
		name,
		contractVersion: 3,
		label: "Draft",
		description: "Drafts.",
		permission: "plugins:manage",
		model: "default",
		instructions: "Draft.",
		input,
		output,
		playground: { enabled, examples: [example] },
	});
const local = defineAbility({
	name: "tools/delete",
	contractVersion: 1,
	label: "Delete spaces",
	description: "Tidies.",
	permission: "plugins:read",
	input,
	output,
	execute: ({ input }) => ({ suggestions: [{ question: input.page_text, "short-answer": null }] }),
});
const tools = defineExtension({
	id: "tools",
	name: "Tools",
	version: "2.0.0",
	abilities: [model("tools/draft-faqs", true), model("tools/quiet", false), local],
});
const answer = { suggestions: [{ question: "Open?", "short-answer": "Yes" }] };
const site = () =>
	fixture({
		extensions: [tools],
		provider: fake({ generateObject: async (req) => ({ value: req.ability === "studio/model-test" ? { ok: true } : answer }) }),
	});

test("a schema becomes the type its developer would have written", () => {
	const type = (schema, io = "input") => schemaType(z.toJSONSchema(schema, { target: "draft-7", io }));
	assert.equal(type(input), '{ page_text: string; tone?: "plain" | "warm" }');
	assert.equal(type(output), '{ suggestions: Array<{ question: string; "short-answer": string | null }> }');
	assert.equal(type(z.strictObject({})), "Record<string, never>");
	assert.equal(type(z.strictObject({ a: z.literal(1), b: z.boolean() })), "{ a: 1; b: boolean }");
	assert.equal(type(z.strictObject({ tokens: z.record(z.string(), z.array(z.string())) })), "{ tokens: Record<string, Array<string>> }");
	assert.equal(schemaType({}), "unknown");
});

test("a made-up request is one the server would accept", () => {
	const input = z.strictObject({
		email: z.email(),
		site: z.url(),
		day: z.iso.date(),
		id: z.uuid(),
		copies: z.int().positive(),
		share: z.number().gt(0).lt(1),
		year: z.int().min(1900),
		tags: z.array(z.string().min(2)).min(3),
		server: z.ipv4(),
		network: z.ipv6(),
		phone: z.e164(),
		lasts: z.iso.duration(),
		below: z.number().negative(),
		between: z.number().min(-9).max(-3),
		dozens: z.number().min(13).multipleOf(12),
	});
	const made = sample(z.toJSONSchema(input, { target: "draft-7", io: "input" }));
	assert.deepEqual(input.safeParse(made).error?.issues ?? [], []);
	// Nothing can make up text for a pattern only the developer knows, so say to replace it.
	const note = (type) =>
		abilityCode({
			name: "a/b",
			extension: "a",
			extensionName: "A",
			kind: "local",
			route: "abilities/a/b/run",
			input_schema: z.toJSONSchema(z.strictObject({ code: type }), { target: "draft-7", io: "input" }),
			output_schema: {},
		}).http.note;
	for (const type of [z.string().regex(/^AB-\d+$/), z.ulid(), z.array(z.base64()), z.number().min(1).max(2).multipleOf(7)])
		assert.match(note(type), /follow a pattern, so replace it/);
	for (const type of [z.email(), z.e164(), z.number().multipleOf(5), z.string().regex(/^A/).optional()])
		assert.match(note(type), /The input is made up\.$/);
});

test("the AI provider files compile for a Worker and for any other host", () => {
	const declared = 'declare const process: { env: Record<string, string | undefined> }\n';
	assert.deepEqual(
		problems({
			"workers.d.ts": 'declare module "cloudflare:workers" { export const env: { AI: never } }',
			"ai-binding.ts": providerCode.binding,
			"ai-rest.ts": declared + providerCode.rest,
			"runtime-ai.ts": `import { createStudio } from "emdash-studio/platform"
import { ai } from "./ai-binding.ts"
import events from "./events-ai.ts"
export const plugin = (options = {}) => ${providerCode.use("platform")}`,
			"events-ai.ts": setupCode("platform").ability,
		}),
		[],
	);
	assert.match(providerCode.use("full"), /^sdk: \{ \.\.\.ai, /);
});

test("copied code compiles, runs and matches what each ability really supports", async () => {
	const it = site();
	await it.activate("one");
	const items = await it.call("abilities");
	const by = (name) => items.find((item) => item.name === name);
	const [reviewed, quiet, plain] = ["tools/draft-faqs", "tools/quiet", "tools/delete"].map(by);
	assert.deepEqual([reviewed, quiet, plain].map(callKind), ["reviewed", "direct-ai", "direct"]);
	const written = Object.fromEntries([reviewed, quiet, plain].map((item, i) => ["copied-" + i + ".ts", abilityCode(item).code]));
	assert.deepEqual(problems(written), []);

	const client = await load(written["copied-0.ts"], it.call);
	const review = await client.reviewDraftFaqs({ page_text: "Hours" });
	assert.equal(review.provider, "Test provider");
	assert.equal(review.processingNotice, "Test only");
	assert.deepEqual(await client.sendDraftFaqs(review, { page_text: "Hours" }), answer);
	// A review is good for one send, and never for different text.
	await assert.rejects(client.sendDraftFaqs(review, { page_text: "Hours" }));
	const second = await client.reviewDraftFaqs({ page_text: "Hours" });
	await assert.rejects(client.sendDraftFaqs(second, { page_text: "Other" }));

	// The reviewed client can't reach this one, so it gets a direct call and a plain warning.
	assert.ok(!it.plugin.routes["playground/tools/quiet/review"]);
	assert.match(abilityCode(quiet).code, /runs at once[^]*may be billed/i);
	assert.match(abilityCode(quiet).note, /playground: \{ enabled: true \}/);
	assert.deepEqual(await (await load(written["copied-1.ts"], it.call)).runQuiet({ page_text: "Hours" }), answer);

	const direct = await load(written["copied-2.ts"], it.call);
	assert.deepEqual(await direct.runDelete({ page_text: "Hours" }), { suggestions: [{ question: "Hours", "short-answer": null }] });
	assert.doesNotMatch(written["copied-2.ts"], /billed/);
	assert.match(httpExample(plain), /^POST \/_emdash\/api\/plugins\/model-studio\/abilities\/tools\/delete\/run\n/);
});

test("Studio's own abilities get code for the route they really have", async () => {
	const full = createPlugin({}, {});
	const items = await full.routes.abilities.handler({ user: admin });
	const code = Object.fromEntries(items.map((item, i) => ["built-in-" + i + ".ts", abilityCode(item).code]));
	assert.deepEqual(problems(code), []);
	const apply = abilityCode(items.find((item) => item.name === "studio/apply-theme"));
	assert.match(apply.note, /changes your site/);
});

test("an ability that doesn't say whether it uses AI is never called free of it", () => {
	const plain = {
		name: "shop/import",
		label: "Import",
		route: "abilities/shop/import/run",
		input_schema: { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false },
		output_schema: { type: "object", properties: {}, additionalProperties: false },
	};
	const warning = /doesn’t say whether it uses AI\. Check the plugin that registers it before you send any data\./;
	const alike = { ...plain, name: "studio/summarize", route: "abilities/studio/summarize/run" };
	for (const item of [plain, alike, { ...plain, annotations: { destructive: true } }]) {
		const { code, note, http } = abilityCode(item);
		assert.deepEqual(problems({ "unknown.ts": code }), []);
		for (const text of [code, note, http.note]) {
			assert.match(text, warning);
			assert.doesNotMatch(text, /no AI/i);
		}
	}
	assert.match(abilityCode({ ...plain, annotations: { destructive: true } }).http.note, /changes your site/);
	// One that does say keeps its own words.
	const local = { ...plain, kind: "local", extension: "shop", extensionName: "Shop", extensionVersion: "1.0.0" };
	assert.match(abilityCode(local).http.note, /It uses no AI\./);
	assert.doesNotMatch(abilityCode(local).note, warning);
});

test("copied workflow code compiles and runs, with or without a saved example", async () => {
	const it = fixture(studio);
	const [brief] = (await it.call("workflows/catalog")).items;
	const { code } = workflowCode(brief);
	const bare = defineWorkflow({ name: "tools/bare", version: "1.0.0", label: "Bare", description: "No example.", input, output })
		.step("draft", tools.abilities[0], { map: ({ input }) => input })
		.finish(({ steps }) => steps.draft);
	const quick = defineWorkflow({ name: "tools/quick", version: "1.0.0", label: "Quick", description: "No AI.", input, output })
		.step("tidy", local, { map: ({ input }) => input })
		.finish(({ steps }) => steps.tidy);
	const other = fixture({
		extensions: [tools],
		workflows: { definitions: [bare, quick], pure: [local], models: [tools.abilities[0]] },
	});
	const [missing, noAI] = (await other.call("workflows/catalog")).items;
	assert.deepEqual(
		problems({ "flow-0.ts": code, "flow-1.ts": workflowCode(missing).code, "flow-2.ts": workflowCode(noAI).code }),
		[],
	);
	const flow = await load(code, it.call);
	assert.deepEqual((await flow.testFaqBrief({ text: "The museum opens at noon. Entry costs five dollars." })).sourceWords, 9);
	assert.doesNotMatch(workflowCode(missing).code, /function test/);
	assert.match(workflowCode(missing).note, /draft/);
	assert.doesNotMatch(workflowCode(noAI).code, /reviewed/);
	const quickly = await load(workflowCode(noAI).code, other.call);
	assert.equal((await quickly.runQuick({ page_text: "Hours" })).suggestions[0].question, "Hours");
});

for (const kind of ["platform", "full"])
	test("the " + kind + " guide's files compile, register and run as copied", async () => {
		const { ability, withAI, workflow, register, registerAll, config } = setupCode(kind);
		assert.deepEqual(
			problems({
				"events.ts": ability,
				"runtime.ts": register.replace('"./events"', '"./events.ts"'),
				// Node's own types aren't part of this check, and only two of its calls are used.
				"config.ts": config.replace('import { fileURLToPath } from "node:url"', "declare function fileURLToPath(url: URL): string\ndeclare global { interface ImportMeta { url: string } }"),
			}),
			[],
		);
		assert.deepEqual(
			problems({
				"events.ts": withAI,
				"workflow.ts": workflow.replace('"./events"', '"./events.ts"'),
				"runtime.ts": registerAll.replace('"./events"', '"./events.ts"').replace('"./workflow"', '"./workflow.ts"'),
			}),
			[],
		);
		// Take the copied services out of the copied file, then hand them to the real plugin.
		const capture = (code) =>
			code
				.replace(/import \{[^}]*\} from "emdash-studio(\/platform)?"\n/, "")
				.replace(/(createStudio|studio)\(options, /, "((_, services) => services)(options, ")
				.replace(": PlatformOptions", "");
		for (const [file, events, flow] of [
			[register, ability, undefined],
			[registerAll, withAI, workflow],
		]) {
			const { createPlugin: services } = await load(capture(file), null, { events, workflow: flow });
			const given = services({});
			const sdk = kind === "full" ? given.sdk : given;
			const it = fixture(sdk, undefined, kind === "full" ? (options, services) => createPlugin(options, { sdk: services }) : undefined);
			const items = (await it.call("abilities")).filter((item) => item.extension === "events");
			assert.equal(items.length, flow ? 2 : 1);
			for (const definition of sdk.extensions[0].abilities) {
				const [saved] = definition.playground.examples;
				if (definition.kind !== "local") continue;
				const { result } = await it.call("abilities/" + definition.name + "/run", saved.input);
				assert.deepEqual(result, saved.output, "the guide's example shows the real answer");
			}
			if (!flow) continue;
			const [manifest] = (await it.call("workflows/catalog")).items;
			assert.ok(manifest.whenToUse && manifest.outcome && manifest.steps.every((step) => step.summary));
			const [sample] = sdk.workflows.definitions[0].examples;
			const run = await it.call(
				"workflows/preview",
				JSON.stringify({ workflowProtocol: 1, name: manifest.name, version: manifest.version, mode: "mock", input: sample.input }),
			);
			assert.equal(run.ok, true, JSON.stringify(run.error));
			assert.ok(run.result.title.length <= 40);
		}
	});
