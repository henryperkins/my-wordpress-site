import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { defineAbility, defineExtension, defineModelAbility } from "emdash-studio/sdk";
import { createTestStudio } from "emdash-studio/testing";
import { compileSchema } from "../sdk-schema.mjs";

const actor = { id: "author", role: 50, secret: "never" };
const item = z.strictObject({ count: z.number().int().default(0), pin: z.boolean().default(false) });
const input = z.strictObject({
	html: z.string().min(1),
	selector: z.enum(["auto", "main"]).default("auto"),
	format: z.enum(["markdown", "text"]).default("markdown"),
	options: item.optional(),
	rows: z.array(item).max(2).optional(),
});
const definition = {
	name: "example/inspect",
	contractVersion: 1,
	label: "Inspect",
	description: "Test schema parity.",
	permission: "plugins:read",
	input,
	output: z.strictObject({ text: z.string(), complete: z.boolean().default(true) }),
	mcp: true,
	canExecute: ({ input }) => input.html !== "deny",
	execute({ input, actor, signal }) {
		assert.deepEqual(Object.keys(actor).sort(), ["id", "role"]);
		assert.ok(signal instanceof AbortSignal);
		return { text: JSON.stringify(input) };
	},
};
const ext = (...abilities) => defineExtension({ id: "example", name: "Example", version: "1.0.0", abilities });
const config = { actor, permissions: ["plugins:read"], extensions: [ext(defineAbility(definition))] };

test("wire input and MCP consent preserve omission, nested arrays, zero and false", async () => {
	const harness = createTestStudio(config);
	const [info] = harness.list();
	assert.deepEqual(info.input_schema.required, ["html"]);
	assert.deepEqual(info.output_schema.required, ["text", "complete"]);
	const { wire } = compileSchema(input, "input");
	const consent = z.toJSONSchema(wire, { target: "draft-7" });
	assert.deepEqual(consent, info.input_schema);
	assert.equal(consent.properties.rows.maxItems, 2);
	const server = new McpServer({ name: "studio", version: "1" });
	const client = new Client({ name: "example", version: "1" });
	const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
	let received;
	server.registerTool("inspect", { inputSchema: wire }, async (value) => {
		received = value;
		return { content: [{ type: "text", text: (await harness.run(definition.name, value)).text }] };
	});
	try {
		await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
		const { tools } = await client.listTools();
		assert.deepEqual(tools[0].inputSchema, consent);
		const body = { html: "x", rows: [{}, { count: 0, pin: false }], options: {} };
		const result = await client.callTool({ name: "inspect", arguments: body });
		assert.deepEqual(received, body);
		assert.deepEqual(JSON.parse(result.content[0].text), {
			html: "x",
			selector: "auto",
			format: "markdown",
			rows: [
				{ count: 0, pin: false },
				{ count: 0, pin: false },
			],
			options: { count: 0, pin: false },
		});
		for (const bad of [{ html: "x", rows: [{ extra: "key" }] }, { html: "" }, { html: "x", format: null }]) {
			assert.ok((await client.callTool({ name: "inspect", arguments: bad })).isError);
			await assert.rejects(harness.run(definition.name, bad), { code: "INVALID_INPUT" });
		}
	} finally {
		await Promise.all([client.close(), server.close()]);
	}
});

test("a local run validates both directions and requires role, identity, grants and guard", async () => {
	const studio = createTestStudio(config);
	const result = await studio.run(definition.name, { html: "x" });
	assert.equal(result.complete, true);
	assert.deepEqual(JSON.parse(result.text), { html: "x", selector: "auto", format: "markdown" });
	for (const changes of [{ actor: { id: "a", role: 30 } }, { actor: null }, { permissions: [] }]) {
		await assert.rejects(createTestStudio({ ...config, ...changes }).run(definition.name, { html: "x" }), {
			status: 403,
		});
	}
	await assert.rejects(studio.run(definition.name, { html: "deny" }), { status: 403 });
	const broken = defineAbility({ ...definition, execute: () => ({ text: 2 }) });
	await assert.rejects(
		createTestStudio({ ...config, extensions: [ext(broken)] }).run(definition.name, { html: "x" }),
		{ code: "INVALID_OUTPUT" },
	);
	assert.deepEqual(studio.calls, []);
});

test("incompatible schemas, invalid examples, duplicate and reserved names fail registration", () => {
	for (const invalid of [
		z.object({ html: z.string() }),
		z.strictObject({ model: z.object({}) }),
		z.strictObject({ x: z.number().min(1).default(0) }),
		z.strictObject({ x: item.default({}) }),
		z.strictObject({ x: z.string().trim() }),
		z.strictObject({ x: z.string().transform(String) }),
		z.strictObject({ x: z.coerce.number() }),
		z.strictObject({ x: z.string().refine((s) => s !== "x") }),
		z.strictObject({ x: z.number().optional() }).passthrough(),
	])
		assert.throws(() => createTestStudio({ extensions: [ext(defineAbility({ ...definition, input: invalid }))] }));
	for (const changes of [
		{ name: "other/task" },
		{ name: "studio/read" },
		{ permission: "invalid:role" },
		{ contractVersion: 0 },
		{ playground: { enabled: true, examples: [{ id: "demo", label: "Demo", input: {}, output: {} }] } },
	])
		assert.throws(() => createTestStudio({ extensions: [ext(defineAbility({ ...definition, ...changes }))] }));
	const ability = defineAbility(definition);
	assert.throws(() => createTestStudio({ extensions: [ext(ability, ability)] }));
	assert.throws(() => createTestStudio({ extensions: [ext(ability), ext(ability)] }));
});

test("fixtures are isolated from credentials, validation failures and duplicate instances", async () => {
	const model = defineModelAbility({
		name: "example/faq",
		contractVersion: 1,
		label: "FAQ",
		description: "FAQ",
		permission: "plugins:manage",
		model: "default",
		instructions: "Private instructions",
		input,
		output: z.strictObject({ text: z.string() }),
	});
	const instance = (fixtures) =>
		createTestStudio({
			actor,
			permissions: ["plugins:manage"],
			extensions: [ext(model)],
			fixtures,
			get provider() {
				throw new Error("no live resolution");
			},
		});
	const valid = instance({ [model.name]: { text: "OK" } });
	assert.deepEqual(await valid.run(model.name, { html: "x" }), { text: "OK" });
	assert.equal(valid.calls.length, 1);
	assert.ok(!JSON.stringify(valid.list()).includes("Private instructions"));
	const missing = instance({});
	await assert.rejects(missing.run(model.name, { html: "x" }), { code: "MISSING_FIXTURE" });
	await assert.rejects(instance({ [model.name]: { text: false } }).run(model.name, { html: "x" }), {
		code: "INVALID_OUTPUT",
	});
	assert.equal(valid.calls.length, 1);
});
