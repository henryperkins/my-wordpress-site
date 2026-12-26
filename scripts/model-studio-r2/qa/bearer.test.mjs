// Run the installed EmDash authentication middleware with a local fixture
// token, then re-read the owner at each workflow boundary. Never uses or
// accepts a credential from the environment.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { generatePrefixedToken } from "@emdash-cms/auth";
import { createEmDashWorkflowAccess } from "emdash-studio/cloudflare/workflows";
import { disposableSite } from "../local-site.mjs";
import { recordingHost, name, sample, version } from "../../../plugins/emdash-studio/tests/workflow-host.mjs";

async function middleware() {
	const virtual = {
		"astro:middleware": "export const defineMiddleware=f=>f",
		"virtual:emdash/build": "export const devServer=false",
		"virtual:emdash/config": "export default {}",
		"virtual:emdash/auth": "export const authenticate = undefined",
	};
	const target = import.meta.resolve("emdash/internal/middleware/auth");
	const hooks = registerHooks({
		resolve(s, ctx, next) {
			return Object.hasOwn(virtual, s)
				? { url: "data:text/javascript," + encodeURIComponent(virtual[s]), shortCircuit: true }
				: next(s, ctx);
		},
		load(url, ctx, next) {
			const module = next(url, ctx);
			if (url !== target) return module;
			return { ...module, source: "import.meta.env={DEV:false};\n" + module.source };
		},
	});
	try {
		return (await import("emdash/internal/middleware/auth")).onRequest;
	} finally {
		hooks.deregister();
	}
}
test("an expired initiating EmDash token loses HTTP access while an admitted mock continues under the current owner", async (t) => {
	const guard = await middleware();
	const { db, owner } = await disposableSite(t);
	const h = await recordingHost(t);
	h.env.resolveOwner = createEmDashWorkflowAccess(db);
	const { raw, hash, prefix } = generatePrefixedToken("ec_pat_");
	const id = crypto.randomUUID();
	const expiry = (offset) => new Date(Date.now() + offset).toISOString();
	await db
		.insertInto("_emdash_api_tokens")
		.values({
			id,
			user_id: owner.id,
			name: "Isolated mock",
			token_hash: hash,
			prefix,
			scopes: JSON.stringify(["admin"]),
			expires_at: expiry(60000),
		})
		.execute();
	const request = async (action, fields) => {
		const url = new URL("/_emdash/api/plugins/model-studio/workflows/" + action, h.env.origin);
		const body = { name, version, workflowProtocol: 1, ...fields };
		const request = new Request(url, {
			method: "POST",
			headers: { Authorization: "Bearer " + raw, "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});
		const locals = { emdash: { db, config: {} } };
		return guard({ url, request, locals }, async () => {
			assert.equal(locals.user.id, owner.id);
			assert.deepEqual(locals.tokenScopes, ["admin"]);
			return Response.json(await h.engine.handle(action, { request, user: locals.user }, body));
		});
	};
	const draft = { mode: "mock", input: sample, requestId: crypto.randomUUID() };
	const approved = await request("review-start", draft);
	assert.equal(approved.status, 200);
	const { admissionId } = await approved.json();
	const started = await request("start", { ...draft, confirmed: true, admissionId });
	assert.equal(started.status, 200);
	const { runId } = await started.json();
	await db
		.updateTable("_emdash_api_tokens")
		.set({ expires_at: expiry(-10000) })
		.where("id", "=", id)
		.execute();
	const denied = await request("status", { runId });
	assert.equal(denied.status, 401);
	assert.equal((await h.progress(runId)).state, "succeeded");
	assert.equal(h.calls.length, 0);
	assert.ok(!JSON.stringify(await h.read(runId)).includes(raw));
});
