import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { POST } from "emdash/internal/routes/api/mcp";
import { createPlugin } from "../plugins/emdash-studio/index.mjs";

const origin = "https://example.test";
const user = { id: "fictional-editor", role: 40, email: "editor@example.test", name: "Editor" };

test("Site intelligence discovers the installed EmDash content tools and reads only eligible published entries", async (t) => {
	const external = t.mock.method(globalThis, "fetch", () => assert.fail("no network"));
	const listCalls: Array<{ collection: string; args: Record<string, unknown> }> = [];
	const getCalls: Array<{ collection: string; id: string }> = [];
	const now = Date.now();
	const current = new Date(now).toISOString();
	const future = new Date(now + 86_400_000).toISOString();
	const native = new Client({ name: "contract", version: "1" });
	const url = new URL("https://test.invalid/_emdash/api/mcp");
	const locals = {
		user: { id: user.id, role: 40 },
		tokenScopes: ["content:read"],
		emdash: {
			config: {},
			getEnabledPluginMcpTools: async () => [],
			async handleContentList(collection: string, args: Record<string, unknown>) {
				listCalls.push({ collection, args });
				return {
					success: true,
					data: {
						items: [
							{
								id: "page-services",
								slug: "services",
								locale: "en",
								status: "published",
								liveRevisionId: "rev-services",
								publishedAt: current,
							},
							{
								id: "page-future",
								slug: "future",
								locale: "en",
								status: "published",
								liveRevisionId: "rev-future",
								publishedAt: future,
							},
						],
						total: 2,
					},
				};
			},
			async handleContentGet(collection: string, id: string) {
				getCalls.push({ collection, id });
				const item =
					id === "page-services"
						? {
								id,
								slug: "services",
								locale: "en",
								status: "published",
								liveRevisionId: "rev-services",
								publishedAt: current,
								data: {
									title: "Services",
									summary: "Managed hosting",
									keywords: "hosting",
									passages: ["Daily backups and updates."],
								},
							}
						: {
								id,
								slug: "future",
								locale: "en",
								status: "published",
								liveRevisionId: "rev-future",
								publishedAt: future,
								data: { title: "Future", passages: ["Future backups."] },
							};
				return { success: true, data: { item, _rev: "rev" } };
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
		const adapter = {
			scope: {
				collection: "pages",
				locale: "en",
				fields: [
					{ key: "title", slug: "title", label: "Title", detailLabel: "Title" },
					{ key: "summary", slug: "summary", label: "Summary", detailLabel: "Summary" },
					{ key: "keywords", slug: "keywords", label: "Keywords", detailLabel: "Search keywords" },
				],
				description: "block pages in English",
				noun: "block pages",
			},
			readEntry(fields: Record<string, unknown>) {
				return {
					passages: (Array.isArray(fields.passages) ? fields.passages : []).map((text, index) => ({
						location: "Block " + (index + 1),
						field: "text",
						text,
					})),
				};
			},
			async connect(userId: string) {
				assert.equal(userId, user.id);
				return { userId, client: native };
			},
		};
		const plugin = createPlugin({}, { siteIntelligence: adapter });
		const result = await plugin.routes["site-intelligence/check"].handler({
			user,
			input: { phrase: "backups" },
			request: { url: origin + "/_emdash/api/plugins/model-studio/site-intelligence/check" },
		});
		assert.equal(result.status, "complete");
		assert.equal(result.counts.checked, 1);
		assert.equal(result.counts.skipped, 1);
		assert.deepEqual(
			result.entries.map((entry) => entry.label),
			["Services"],
		);
		assert.equal(listCalls.length, 1);
		assert.equal(listCalls[0].collection, "pages");
		assert.equal(listCalls[0].args.status, "published");
		assert.equal(listCalls[0].args.limit, 100);
		assert.equal(listCalls[0].args.locale, "en");
		assert.deepEqual(
			getCalls.map((call) => call.id),
			["page-services", "page-future"],
		);
		assert.equal(external.mock.callCount(), 0);
	} finally {
		await native.close();
	}
});
