import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks, createRequire } from "node:module";
import { createStudio } from "emdash-studio/platform";
import { studio, admin, brief, museum, short } from "./workflow-fixture.mjs";
import { bytes } from "../json.mjs";
import { checkWorkflowEnvelope } from "../workflow-values.mjs";
const hooks = registerHooks({
	resolve(specifier, ctx, next) {
		if (specifier === "virtual:emdash/build")
			return { url: "data:text/javascript,export const devServer=false", shortCircuit: true };
		if (specifier === "virtual:emdash/config")
			return { url: "data:text/javascript,export default {}", shortCircuit: true };
		return next(specifier, ctx);
	},
});
const { dispatchPluginApiRequest } = await import("emdash/internal/plugin-test-runtime").finally(() =>
	hooks.deregister(),
);

const identity = { name: brief.name, workflowProtocol: 1, version: brief.version };
const root = "/_emdash/api/plugins/model-studio/workflows/";
function site(options = studio) {
	const plugin = createStudio({}, options);
	const invoke = async (action, body, user = admin, csrf = true, tokenScopes) => {
		const path = "workflows/" + action;
		const request = new Request("https://test.invalid" + root + action, {
			method: body ? "POST" : "GET",
			headers: { "Content-Type": "application/json", ...(csrf ? { "X-EmDash-Request": "1" } : {}) },
			body: body ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
		});
		const runtime = {
			getPluginRouteMeta: () => plugin.routes[path],
			async handlePluginApiRoute(id, method, key, req, actor) {
				const route = plugin.routes[key];
				try {
					const input = method === "POST" ? await req.text() : undefined;
					const data = await route.handler({ user: actor, request: req, input });
					return { success: true, data };
				} catch (err) {
					return {
						success: false,
						status: err.status,
						error: { code: err.code, message: err.message, details: err.details },
					};
				}
			},
		};
		return dispatchPluginApiRequest({ runtime, pluginId: plugin.id, path, user, request, tokenScopes });
	};
	return { plugin, invoke, data: async (...args) => (await (await invoke(...args)).json()).data };
}
test("the EmDash dispatcher protects all workflow routes including reads and never exposes them to MCP", async () => {
	const { plugin, invoke, data } = site();
	assert.equal((await invoke("catalog", undefined, null)).status, 401);
	assert.equal((await invoke("catalog", undefined, admin, false)).status, 403);
	assert.equal((await invoke("catalog", undefined, { id: "editor", role: 40 })).status, 403);
	assert.equal((await invoke("catalog", undefined, admin, false, ["mcp:tools"])).status, 403);
	assert.ok([401, 403].includes((await invoke("catalog", undefined, null, false, ["admin"])).status));
	const success = await invoke("catalog", undefined, admin, false, ["admin"]);
	assert.equal(success.headers.get("cache-control"), "private, no-store");
	assert.deepEqual(
		(await success.json()).data.items.map((x) => x.name),
		[brief.name],
	);
	assert.deepEqual((await site({}).data("catalog")).items, []);
	assert.equal((await data("connection")).ready, false);
	assert.equal((await data("describe", identity)).examples[0].input.text, museum.text);
	assert.deepEqual(Object.keys(plugin.mcp?.tools ?? {}), []);
	assert.equal(Object.keys(plugin.routes).filter((r) => r.startsWith("workflows/")).length, 18);
});

test("local previews cannot touch bindings, settings, quota or an untrusted live mode", async () => {
	let calls = 0;
	const trap = () => {
		calls++;
		throw Error("SECRET");
	};
	const { invoke, data } = site({
		...studio,
		inspectConnection: trap,
		quota: trap,
		workflows: { ...studio.workflows, durable: trap },
	});
	const draft = { ...identity, mode: "mock", input: museum };
	assert.equal((await data("preview", draft)).result.answerWords, 4);
	assert.equal((await invoke("preview", { ...draft, mode: "unattended" })).status, 400);
	assert.equal((await invoke("preview", { ...draft, fixtures: { draft: {} } })).status, 400);
	assert.equal((await invoke("start", { ...draft, workflowProtocol: 2 })).status, 409);
	assert.equal((await invoke("preview", { ...draft, version: "1.1.0" })).status, 409);
	assert.equal((await invoke("preview", JSON.stringify(draft) + " ".repeat(16384))).status, 413);
	assert.equal((await invoke("preview", { ...draft, input: { text: "x".repeat(81920) } })).status, 413);
	assert.equal(calls, 0);
});
test("exact wrapper budget allows the maximum escaped input, then rejects one extra byte", () => {
	const input = { text: '📝"' + "x".repeat(81920 - bytes({ text: '📝"' })) };
	const body = { input, ref: "" };
	body.ref = "a".repeat(98304 - bytes(body));
	assert.equal(bytes(body), 98304);
	checkWorkflowEnvelope(body, JSON.stringify(body));
	for (const bigger of [{ ...body, ref: body.ref + "b" }, { input: { text: input.text + "b" } }])
		assert.throws(() => checkWorkflowEnvelope(bigger), { status: 413 });
});

test("client invalidates late review responses and edited confirmations and sends only the compact approval", async (t) => {
	const { bindWorkflow } = await import("emdash-studio/workflows/client");
	const calls = [];
	const draft = { input: museum, mode: "mock" };
	const flow = bindWorkflow(brief.name, identity);
	const requestId = crypto.randomUUID(),
		admissionId = crypto.randomUUID(),
		runId = crypto.randomUUID();
	const { invoke } = site();
	t.mock.method(globalThis, "fetch", async (path, init) => {
		const action = path.slice(root.length);
		assert.equal(new Headers(init.headers).get("X-EmDash-Request"), "1");
		const b = JSON.parse(init.body);
		calls.push(b);
		if (action === "preview") return invoke(action, b);
		const data =
			action === "review-start"
				? { ...identity, admissionId, requestId, ...draft, instructions: "SECRET" }
				: action === "review"
					? {
							...identity,
							runId,
							stepId: "draft",
							revision: 3,
							reviewedAt: 99,
							reviewKey: "a".repeat(64),
							input: { content: museum.text },
							instructions: "SECRET",
						}
					: { ...identity, runId, state: "starting", revision: 1 };
		return Response.json({ success: true, data });
	});
	assert.equal((await flow.preview(short, { mode: "mock" })).result.faqs, null);
	const pending = flow.reviewStart(draft, requestId);
	flow.invalidate();
	await assert.rejects(pending, { code: "REVIEW_CHANGED" });
	const stale = await flow.reviewStart(draft, requestId);
	flow.invalidate();
	await assert.rejects(flow.start(stale, draft), { code: "REVIEW_CHANGED" });
	const edit = await flow.reviewStart(draft, requestId);
	await assert.rejects(flow.start(edit, { ...draft, input: short }), { code: "REVIEW_CHANGED" });
	const review = await flow.reviewStart(draft, requestId);
	assert.equal((await flow.start(review, draft)).runId, runId);
	assert.deepEqual(calls.at(-1), { ...identity, ...draft, requestId, admissionId, confirmed: true });
	const step = await flow.review(runId, "draft", 3);
	await assert.rejects(flow.confirm(step, { content: short.text }), { code: "REVIEW_CHANGED" });
	const fresh = await flow.review(runId, "draft", 3);
	await flow.confirm(fresh, fresh.input);
	assert.equal(calls.at(-1).confirmed, true);
	assert.ok(!("instructions" in calls.at(-1)));
	await assert.rejects(flow.confirm(fresh, fresh.input), { code: "REVIEW_CHANGED" });
	assert.equal(calls.filter((x) => x.confirmed).length, 2);
});

test("the independent admin bundle contains only the client and public view", async () => {
	const { build } = createRequire(import.meta.resolve("wrangler"))("esbuild");
	const result = await build({
		entryPoints: [new URL("../examples/briefs/admin.tsx", import.meta.url).pathname],
		bundle: true,
		external: ["react", "emdash/plugin-utils"],
		platform: "browser",
		metafile: true,
		write: false,
	});
	const names = Object.keys(result.metafile.inputs).join(" ");
	assert.match(names, /workflow-client/);
	assert.doesNotMatch(
		names,
		/sdk-runtime|workflow-evaluator|cloudflare|connections|writing-tools|studio\.mjs/,
	);
	assert.doesNotMatch(result.outputFiles[0].text, /Write two FAQs|STUDIO_RUNS|apiToken/);
});

test("each listed run carries the protocol version required by the typed client", async () => {
	const { data } = site({
		...studio,
		workflows: {
			...studio.workflows,
			durable: () => ({
				async handle() {
					return {
						items: [{ name: brief.name, version: brief.version, runId: crypto.randomUUID() }],
						cursor: null,
					};
				},
			}),
		},
	});
	const page = await data("list", identity);
	assert.equal(page.workflowProtocol, 1);
	assert.equal(page.items[0].workflowProtocol, 1);
});
