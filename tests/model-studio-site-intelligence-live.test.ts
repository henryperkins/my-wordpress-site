import assert from "node:assert/strict";
import test from "node:test";
import { hashPrefixedToken } from "@emdash-cms/auth";
import { POST } from "emdash/internal/routes/api/mcp";
import { createPlugin } from "../plugins/emdash-studio/index.mjs";
import { createLakefrontSiteIntelligence } from "../src/lib/model-studio-site-intelligence.ts";
import { buildConsistencyCheck } from "../plugins/emdash-studio/site-intelligence-consistency.mjs";
import { answerSiteQuestion } from "../plugins/emdash-studio/site-intelligence.mjs";
import {
	verifySiteReadToken,
	type SiteReadTokenDatabase,
} from "../src/lib/model-studio-site-intelligence-live.ts";

const origin = "https://example.test";
const user = { id: "fictional-editor", role: 40, email: "editor@example.test", name: "Editor" };
const token = "ec_pat_" + "a".repeat(43);
const expiredToken = "ec_pat_" + "b".repeat(43);
const otherOwnerToken = "ec_pat_" + "c".repeat(43);

interface TokenRow {
	user_id: string;
	scopes: string;
	expires_at: string | null;
	account_id?: string | null;
	role: number | null;
	disabled?: number | boolean | null;
}

function fakeDb(rows: Record<string, TokenRow>, options: { throws?: boolean } = {}): SiteReadTokenDatabase {
	const byHash = new Map(Object.entries(rows).map(([raw, row]) => [hashPrefixedToken(raw), row]));
	return {
		prepare(query: string) {
			assert.match(query, /FROM _emdash_api_tokens/);
			assert.match(query, /JOIN users/);
			return {
				bind(...values: unknown[]) {
					assert.equal(values.length, 1);
					const hash = String(values[0]);
					return {
						async first<T>() {
							if (options.throws) throw new Error("database unavailable");
							const row = byHash.get(hash);
							if (!row) return null;
							return {
								user_id: row.user_id,
								scopes: row.scopes,
								expires_at: row.expires_at,
								account_id: row.account_id === undefined ? row.user_id : row.account_id,
								role: row.role,
								disabled: row.disabled ?? 0,
							} as T;
						},
					};
				},
			};
		},
	};
}

function statusContext(url = origin + "/_emdash/api/plugins/model-studio/site-intelligence") {
	return { user, request: { url } };
}

function checkContext(
	url = origin + "/_emdash/api/plugins/model-studio/site-intelligence/check",
	phrase = "backups",
) {
	return { user, input: { phrase }, request: { url } };
}

test("site read tokens require the signed-in owner, content:read only, role access and an unexpired grant", async () => {
	const future = new Date(Date.now() + 60_000).toISOString();
	const past = new Date(Date.now() - 1_000).toISOString();
	const valid: TokenRow = {
		user_id: user.id,
		scopes: '["content:read"]',
		expires_at: future,
		role: 40,
		disabled: 0,
	};
	const db = fakeDb({ [token]: valid });
	assert.deepEqual(await verifySiteReadToken(db, token, user.id, Date.now()), { ok: true, token });
	assert.deepEqual(await verifySiteReadToken(fakeDb({ [token]: { ...valid, expires_at: null } }), token, user.id), {
		ok: true,
		token,
	});
	assert.deepEqual(await verifySiteReadToken(db, token, "other-user"), { ok: false, status: 403 });
	assert.deepEqual(await verifySiteReadToken(fakeDb({ [token]: { ...valid, expires_at: past } }), token, user.id), {
		ok: false,
		status: 401,
	});
	assert.deepEqual(
		await verifySiteReadToken(
			fakeDb({ [token]: { ...valid, scopes: '["content:read","content:write"]' } }),
			token,
			user.id,
		),
		{ ok: false, status: 403 },
	);
	assert.deepEqual(
		await verifySiteReadToken(fakeDb({ [token]: { ...valid, scopes: '["content:read"' } }), token, user.id),
		{ ok: false, status: 403 },
	);
	assert.deepEqual(await verifySiteReadToken(fakeDb({ [token]: { ...valid, role: 0 } }), token, user.id), {
		ok: false,
		status: 403,
	});
	assert.deepEqual(await verifySiteReadToken(fakeDb({ [token]: { ...valid, disabled: 1 } }), token, user.id), {
		ok: false,
		status: 403,
	});
	assert.deepEqual(
		await verifySiteReadToken(fakeDb({ [token]: { ...valid, account_id: null } }), token, user.id),
		{ ok: false, status: 403 },
	);
	assert.deepEqual(await verifySiteReadToken(db, "ec_pat_wrong", user.id), { ok: false, status: 401 });
	assert.deepEqual(await verifySiteReadToken(db, "not-a-pat", user.id), { ok: false, status: 401 });
	assert.deepEqual(await verifySiteReadToken(db, token, ""), { ok: false, status: 401 });
	assert.deepEqual(await verifySiteReadToken(fakeDb({ [token]: valid }, { throws: true }), token, user.id), {
		ok: false,
		status: 502,
	});
	assert.deepEqual(await verifySiteReadToken(undefined, token, user.id), { ok: false, status: 502 });
});

test("Lakefront live adapter verifies the token then calls only the same Worker MCP endpoint through loopback", async (t) => {
	const external = t.mock.method(globalThis, "fetch", () => assert.fail("no network"));
	const now = Date.now();
	const current = new Date(now).toISOString();
	const listCalls: Array<{ collection: string; args: Record<string, unknown> }> = [];
	const getCalls: Array<{ collection: string; id: string }> = [];
	const mcpRequests: Request[] = [];
	const db = fakeDb({
		[token]: {
			user_id: user.id,
			scopes: '["content:read"]',
			expires_at: null,
			role: 40,
			disabled: 0,
		},
	});
	const loopback = {
		async fetch(request: Request) {
			mcpRequests.push(request);
			assert.equal(request.url, origin + "/_emdash/api/mcp");
			assert.equal(request.headers.get("authorization"), "Bearer " + token);
			assert.equal(request.headers.get("cookie"), null);
			return POST({
				request,
				locals: {
					user: { id: user.id, role: 40 },
					tokenScopes: ["content:read"],
					tokenId: "token-1",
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
									],
									total: 1,
								},
							};
						},
						async handleContentGet(collection: string, id: string) {
							getCalls.push({ collection, id });
							return {
								success: true,
								data: {
									item: {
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
											content: [{ _type: "lf_hero", headline: "Daily backups and updates." }],
										},
									},
									_rev: "rev",
								},
							};
						},
					},
				},
			});
		},
	};
	const adapter = createLakefrontSiteIntelligence({
		token,
		db,
		loopback,
		siteUrl: "https://other.example",
		now: () => now,
	});
	const plugin = createPlugin({}, { siteIntelligence: adapter });
	const status = await plugin.routes["site-intelligence"].handler(statusContext());
	assert.equal(status.live, true);
	assert.equal(mcpRequests.length, 0);

	const result = await plugin.routes["site-intelligence/check"].handler(checkContext());
	assert.equal(result.status, "complete");
	assert.equal(result.counts.checked, 1);
	assert.equal(result.entries[0].label, "Services");
	assert.equal(result.entries[0].copy.count, 1);
	assert.equal(listCalls.length, 1);
	assert.equal(listCalls[0].args.status, "published");
	assert.equal(listCalls[0].args.locale, "en");
	assert.equal(listCalls[0].args.limit, 100);
	assert.deepEqual(getCalls, [{ collection: "pages", id: "page-services" }]);
	assert.ok(mcpRequests.length >= 3);
	assert.doesNotMatch(JSON.stringify(result), new RegExp(token));

	const revalidate = await plugin.routes["site-intelligence/revalidate"].handler({
		user,
		input: {
			phrase: "backups",
			entries: result.checked.map(({ id, fingerprint }: { id: string; fingerprint: string }) => ({
				id,
				fingerprint,
			})),
		},
		request: { url: origin + "/_emdash/api/plugins/model-studio/site-intelligence/revalidate" },
	});
	assert.deepEqual(revalidate.changed, false);
	assert.deepEqual(revalidate.changedIds, []);
	assert.equal(revalidate.unverified, false);
	assert.equal(getCalls.length, 2);
	assert.equal(external.mock.callCount(), 0);
});

test("Lakefront live adapter stays disconnected without configuration and fails closed for invalid grants", async (t) => {
	const external = t.mock.method(globalThis, "fetch", () => assert.fail("no network"));
	let loopbackCalls = 0;
	const loopback = {
		async fetch() {
			loopbackCalls++;
			return new Response("unexpected", { status: 500 });
		},
	};

	const missing = createLakefrontSiteIntelligence({ siteUrl: origin });
	assert.equal(await missing.liveAvailable(user.id, { site: origin }), false);
	assert.equal(await missing.connect(user.id, { site: origin }), null);
	const missingPlugin = createPlugin({}, { siteIntelligence: missing });
	const missingStatus = await missingPlugin.routes["site-intelligence"].handler(statusContext());
	assert.equal(missingStatus.configured, true);
	assert.equal(missingStatus.example, true);
	assert.equal(missingStatus.live, false);
	await assert.rejects(
		missingPlugin.routes["site-intelligence/check"].handler(checkContext()),
		(error: { status?: number; message?: string }) =>
			error.status === 503 && /Published content isn’t connected/.test(error.message ?? ""),
	);

	const expiredDb = fakeDb({
		[expiredToken]: {
			user_id: user.id,
			scopes: '["content:read"]',
			expires_at: new Date(Date.now() - 1_000).toISOString(),
			role: 40,
			disabled: 0,
		},
	});
	const expired = createLakefrontSiteIntelligence({ token: expiredToken, db: expiredDb, loopback, siteUrl: origin });
	assert.equal(await expired.liveAvailable(user.id, { site: origin }), false);
	const expiredPlugin = createPlugin({}, { siteIntelligence: expired });
	const expiredStatus = await expiredPlugin.routes["site-intelligence"].handler(statusContext());
	assert.equal(expiredStatus.live, false);
	await assert.rejects(
		expiredPlugin.routes["site-intelligence/check"].handler(checkContext()),
		(error: { status?: number; message?: string }) =>
			error.status === 401 && error.message === "Access changed. Reconnect to check again.",
	);

	const ownerDb = fakeDb({
		[otherOwnerToken]: {
			user_id: "someone-else",
			scopes: '["content:read"]',
			expires_at: null,
			role: 40,
			disabled: 0,
		},
	});
	const wrongOwner = createLakefrontSiteIntelligence({
		token: otherOwnerToken,
		db: ownerDb,
		loopback,
		siteUrl: origin,
	});
	assert.equal(await wrongOwner.liveAvailable(user.id, { site: origin }), false);
	const wrongPlugin = createPlugin({}, { siteIntelligence: wrongOwner });
	await assert.rejects(
		wrongPlugin.routes["site-intelligence/check"].handler(checkContext()),
		(error: { status?: number; message?: string }) =>
			error.status === 403 && error.message === "Access changed. Reconnect to check again.",
	);

	assert.equal(loopbackCalls, 0);
	assert.equal(external.mock.callCount(), 0);
});

test("Lakefront example exposes link and consistency reviews without connecting live content", async () => {
	const adapter = createLakefrontSiteIntelligence({ siteUrl: origin });
	const plugin = createPlugin({}, { siteIntelligence: adapter });
	const status = await plugin.routes["site-intelligence"].handler(statusContext());
	assert.equal(status.configured, true);
	assert.equal(status.example, true);
	assert.equal(status.scope.exampleCount, 8);
	assert.equal(status.live, false);
	assert.equal(status.links.configured, true);
	assert.equal(status.links.example, true);
	assert.equal(status.links.live, false);
	assert.equal(status.consistency.configured, true);
	assert.equal(status.consistency.example, true);
	assert.equal(status.consistency.label, "Lakefront Digital owner-approved reference");

	const linksExample = await plugin.routes["site-intelligence/links/example"].handler(statusContext());
	assert.equal(linksExample.source, "example");
	assert.equal(linksExample.entries.length, 12);
	const pages = linksExample.entries.filter((entry: { collection: string }) => entry.collection === "pages");
	assert.equal(pages.length, status.scope.exampleCount);
	for (const path of ["/growth", "/about"]) assert.ok(pages.some((entry: { path: string }) => entry.path === path));
	const hosting = linksExample.entries.find((entry: { label: string }) => entry.label === "Hosting");
	assert.equal(hosting.collection, "pages");
	assert.equal(hosting.path, "/hosting");
	const home = linksExample.entries.find((entry: { label: string }) => entry.label === "Home");
	assert.deepEqual(home.aliases, ["/home"]);
	const article = linksExample.entries.find((entry: { collection: string }) => entry.collection === "posts");
	assert.equal(article.path, "/blog/" + article.slug);
	assert.ok(article.links.length > 0);

	await assert.rejects(
		plugin.routes["site-intelligence/links/check"].handler({
			user,
			input: { destination: { collection: "pages", id: hosting.id }, topic: "backups" },
			request: { url: origin + "/_emdash/api/plugins/model-studio/site-intelligence/links/check" },
		}),
		(error: { status?: number }) => error.status === 503,
	);
	const answer = await answerSiteQuestion(adapter, {
		question: "Which articles could link to Hosting?",
		source: "example",
		userId: user.id,
		origin,
	});
	assert.equal(answer.kind, "links");
	assert.equal(answer.destination.label, "Hosting");
	assert.equal(answer.counts.suppressedExisting, 2);
	assert.equal(answer.counts.suppressedSelf, 1);
	assert.equal(answer.counts.skipped, 0);
	assert.equal(answer.interpreted.topic, "Hosting");

	const consistencyExample = await plugin.routes["site-intelligence/consistency/example"].handler(statusContext());
	assert.equal(consistencyExample.reference.label, "Lakefront Digital owner-approved reference");
	assert.equal(consistencyExample.entries.length, 12);
	assert.equal(consistencyExample.reference.rules[0].detect, undefined);
	const sample = await buildConsistencyCheck(consistencyExample);
	assert.deepEqual(sample.findings.map((finding: { term: string }) => finding.term), []);
	const changed = structuredClone(consistencyExample);
	changed.entries[0].passages = [{ location: "Lead", text: "The first consultation takes 45 minutes." }];
	const drift = await buildConsistencyCheck(changed);
	assert.deepEqual(drift.findings.map((finding: { term: string }) => finding.term), ["45 minutes"]);
	await assert.rejects(
		plugin.routes["site-intelligence/consistency/check"].handler({
			user,
			input: {},
			request: { url: origin + "/_emdash/api/plugins/model-studio/site-intelligence/consistency/check" },
		}),
		(error: { status?: number }) => error.status === 503,
	);
});
