import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { POST } from "emdash/internal/routes/api/mcp";
import { connectExample } from "../src/lib/model-studio-example.ts";

const list = { name: "media_list", arguments: { mimeType: "image/", limit: 12 } };
const get = (id: string) => ({ name: "media_get", arguments: { id } });
function payload(reply) {
	assert.ok(!reply.isError);
	assert.equal(reply.content.length, 1);
	assert.equal(reply.content[0].type, "text");
	return JSON.parse(reply.content[0].text);
}

test("example media mirrors the installed read schemas", async (t) => {
	const external = t.mock.method(globalThis, "fetch", () => assert.fail("no network"));
	const userId = "fictional-editor";
	const { client } = await connectExample(userId);
	const calls = [];
	const native = new Client({ name: "contract", version: "1" });
	const url = new URL("https://test.invalid/_emdash/api/mcp");
	const locals = {
		user: { id: userId, role: 40 },
		tokenScopes: ["media:read"],
		emdash: {
			config: {},
			getEnabledPluginMcpTools: async () => [],
			async handleMediaList(args) {
				calls.push({ name: list.name, arguments: args });
				return { success: true, data: { items: [] } };
			},
			async handleMediaGet(id) {
				calls.push(get(id));
				return { success: true, data: { item: { id } } };
			},
		},
	};
	try {
		await native.connect(
			new StreamableHTTPClientTransport(url, {
				fetch: async (target, init) => {
					assert.equal(String(target), url.href);
					return POST({ request: new Request(url, init), locals });
				},
			}),
		);
		const inventory = (await native.listTools()).tools;
		const example = (await client.listTools()).tools;
		assert.ok(example.some((tool) => tool.name === "schema_get_collection"));
		assert.ok(
			payload(await client.callTool({ name: "schema_get_collection", arguments: { slug: "posts" } })).fields.length,
		);
		for (const name of ["media_list", "media_get"]) {
			const expected = inventory.find((tool) => tool.name === name);
			const actual = example.find((tool) => tool.name === name);
			assert.ok(actual, "missing " + name);
			const schema = (tool) =>
				JSON.parse(JSON.stringify(tool.inputSchema, (k, v) => (k === "description" ? undefined : v)));
			assert.deepEqual(schema(actual), schema(expected));
			assert.deepEqual(actual.annotations, expected.annotations);
			assert.equal(actual.annotations.readOnlyHint, true);
		}
		const page = payload(await client.callTool(list));
		assert.equal(page.items.length, 12);
		assert.ok(page.nextCursor);
		assert.equal(page.items.filter((i) => i.alt === null || (typeof i.alt === "string" && !i.alt.trim())).length, 3);
		assert.equal(page.items.filter((i) => !("alt" in i)).length, 1);
		assert.ok(page.items.every((i) => i.status === "ready" && i.mimeType.startsWith("image/")));
		assert.equal(new Set(page.items.map((i) => i.filename)).size, 11);
		const wide = page.items.filter((i) => i.width > i.height && /lake/i.test([i.alt, i.caption, i.filename].join(" ")));
		assert.deepEqual(
			wide.map((i) => i.filename),
			["shore.jpg", "lake-walk.webp"],
		);
		const second = payload(await client.callTool(get(wide[1].id)));
		assert.equal(second.item.filename, "lake-walk.webp");
		const next = payload(await client.callTool({ ...list, arguments: { ...list.arguments, cursor: page.nextCursor } }));
		assert.equal(next.items.length, 3);
		assert.equal(next.nextCursor, undefined);
		assert.equal(new Set([...page.items, ...next.items].map((i) => i.id)).size, 15);
		for (const id of ["pending", "missing"]) assert.equal((await client.callTool(get(id))).isError, true);
		for (const call of [list, get(wide[1].id)]) payload(await native.callTool(call));
		assert.deepEqual(
			calls.map((c) => c.name),
			["media_list", "media_get"],
		);
		locals.tokenScopes = ["schema:read"];
		for (const call of [list, get(wide[1].id)]) {
			const denied = await native.callTool(call);
			assert.equal(denied.isError, true);
			assert.equal(denied._meta?.code, "INSUFFICIENT_SCOPE");
		}
		assert.equal(calls.length, 2);
		assert.equal(external.mock.callCount(), 0);
	} finally {
		await Promise.all([client.close(), native.close()]);
	}
});

test("example selections last five minutes from issue, even across a clock boundary", async () => {
	const { exampleMedia } = await import("../src/lib/model-studio-example.ts");
	const context = { site: "https://site.invalid", userId: "editor-A", source: "example" as const, now: 299_999 };
	for (const target of [{ kind: "item", id: "s03" }, { kind: "page", page: 2, cursor: "s13" }] as const) {
		const ref = await exampleMedia.issue(context, target);
		const read = (age: number) => exampleMedia.resolve({ ...context, now: context.now + age }, ref, target.kind);
		assert.deepEqual(await read(1), target);
		assert.deepEqual(await read(299_999), target);
		assert.equal(await read(300_000), null);
		assert.equal(await read(-1), null);
	}
});

test("example references bind site, caller, source, time, position and operation", async () => {
	const { exampleMedia } = await import("../src/lib/model-studio-example.ts");
	const context = { site: "https://site.invalid", userId: "editor-A", now: 1234567, source: "example" };
	for (const target of [
		{ kind: "item", id: "s03" },
		{ kind: "page", page: 2, cursor: "s13" },
	]) {
		const ref = await exampleMedia.issue(context, target);
		assert.equal(ref, await exampleMedia.issue(context, target));
		assert.ok(!ref.includes("editor-A"));
		assert.deepEqual(await exampleMedia.resolve(context, ref, target.kind), target);
		for (const change of [
			{ site: "https://other.invalid" },
			{ userId: "editor-B" },
			{ source: "site" },
			{ now: context.now + 300000 },
		]) {
			assert.equal(await exampleMedia.resolve({ ...context, ...change }, ref, target.kind), null);
		}
		assert.equal(await exampleMedia.resolve(context, ref, target.kind === "item" ? "page" : "item"), null);
		assert.equal(await exampleMedia.resolve(context, "unknown", target.kind), null);
	}
	for (const invalid of [
		{ kind: "item", id: "pending" },
		{ kind: "item", id: "doc" },
		{ kind: "page", page: 3, cursor: "s13" },
	]) {
		await assert.rejects(exampleMedia.issue(context, invalid));
	}
});
