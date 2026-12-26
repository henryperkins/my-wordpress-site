import test from "node:test";
import assert from "node:assert/strict";
import { recordingHost, budget, sample, name, model } from "./workflow-host.mjs";
import { createWorkersAI } from "emdash-studio/cloudflare";
import { epoch, host } from "./workflow-database.mjs";
import { admin } from "./sdk-fixture.mjs";

for (const field of ["max_tokens", "max_completion_tokens"])
	test(
		"direct unattended requests preserve exact " +
			field +
			" limits, earlier outputs and exactly one quota debit",
		async (t) => {
			const h = await recordingHost(t, { field });
			assert.equal(h.calls.length, 0);
			const { receipt, body } = await h.review();
			assert.deepEqual(
				receipt.calls.map((c) => c.limit),
				[640, 384],
			);
			assert.equal(receipt.target.model, model);
			const [a, b] = await Promise.all([h.invoke("start", body), h.invoke("start", body)]);
			assert.equal(a.runId, b.runId);
			const { runId } = a;
			await assert.rejects(h.invoke("start", { ...body, requestId: crypto.randomUUID() }), {
				code: "START_CONFLICT",
			});
			assert.equal((await h.progress(runId)).state, "ready_to_send");
			await Promise.all([h.engine.dispatch(runId, 0), h.engine.dispatch(runId, 0)]);
			assert.equal(h.calls.length, 1);
			const second = await h.progress(runId);
			assert.equal(second.cursor, 1);
			await h.engine.dispatch(runId, 0);
			assert.equal(h.calls.length, 1);
			await h.engine.dispatch(runId, 1);
			const done = await h.progress(runId);
			assert.equal(done.state, "succeeded");
			assert.deepEqual(done.payload.result, { text: "model 2" });
			assert.deepEqual(
				h.calls.map((c) => c.body[field]),
				[640, 384],
			);
			assert.deepEqual(
				h.calls.map((c) => JSON.parse(c.body.messages.at(-1).content)),
				[sample, { text: "model 1" }],
			);
			assert.equal(done.reservedTokens, 1024);
			assert.equal(done.reservedCalls, 2);
			assert.equal(done.attempts, 2);
			assert.deepEqual(done.usage, { inputTokens: 34, outputTokens: 42 });
			assert.deepEqual(
				h.quotas.map((x) => x.surface),
				["playground", "playground"],
			);
			assert.deepEqual(
				h.quotas.map((q) => q.runId),
				done.payload.steps.map((s) => s.invocationId),
			);
			assert.equal(new Set(h.quotas.map((q) => q.runId)).size, 2);
			assert.ok(h.events.length);
			assert.doesNotMatch(JSON.stringify(h.events), /synthetic test content|model 1|operator/);
			assert.deepEqual((await h.invoke("detail", { runId })).result, done.payload.result);
			assert.doesNotMatch(JSON.stringify(await h.invoke("status", { runId })), /model 2|synthetic/);
		},
	);

test("review waits bind exact input, revision, origin and expiry. A missed wake cannot resend", async (t) => {
	const h = await recordingHost(t);
	const { runId } = await h.start("reviewed", { text: "skip" });
	const wait = await h.progress(runId);
	assert.equal(wait.state, "waiting_review");
	const key = { runId, stepId: "draft", revision: wait.revision };
	await h.engine.dispatch(runId, 0);
	const review = await h.invoke("review", key);
	const payload = (review) => ({
		...key,
		input: review.input,
		reviewedAt: review.reviewedAt,
		reviewKey: review.reviewKey,
		confirmed: true,
	});
	for (const wrong of [
		{ input: sample },
		{ revision: 1 },
		{ stepId: "rewrite" },
		{ reviewedAt: epoch + 1 },
		{ confirmed: false },
	]) {
		await assert.rejects(h.invoke("confirm", { ...payload(review), ...wrong }), { code: "REVIEW_CHANGED" });
	}
	await assert.rejects(
		h.invoke("confirm", payload(review), { user: admin, request: new Request("https://foreign.invalid") }),
	);
	h.tick(300000);
	await assert.rejects(h.invoke("confirm", payload(review)), { code: "REVIEW_CHANGED" });
	assert.equal(h.calls.length, 0);
	const current = payload(await h.invoke("review", key));
	h.gate.drop = true;
	await Promise.allSettled([h.invoke("confirm", current), h.invoke("confirm", current)]);
	assert.equal(h.calls.length, 1);
	assert.equal(h.wakes.length, 1);
	h.gate.drop = false;
	await h.invoke("sync", { runId });
	assert.equal(h.wakes.length, 2);
	const done = await h.progress(runId);
	assert.equal(done.state, "succeeded");
	assert.equal(done.payload.steps[1].status, "skipped");
	assert.ok(done.payload.steps[0].confirmation);
	const visible = await h.invoke("detail", { runId });
	assert.equal(visible.redacted, false);
	assert.ok(!Object.hasOwn(visible.steps[0], "confirmation"));
	assert.equal(done.reservedCalls, 0);
	await h.invoke("confirm", current);
	assert.equal(h.calls.length, 1);
});

test("missing or broadened policy, unsafe caps, changed plan and unapproved providers cannot authorize", async (t) => {
	const h = await recordingHost(t);
	for (const bad of [
		{ maxCalls: 1 },
		{ maxRequestedOutputTokens: 1023 },
		{ maxCalls: 3 },
		{ maxRequestedOutputTokens: Number.MAX_SAFE_INTEGER + 1 },
	]) {
		await assert.rejects(h.review("unattended", sample, { budget: { ...budget, ...bad } }), {
			code: "BUDGET_EXCEEDED",
		});
	}
	const { body } = await h.review();
	await assert.rejects(h.invoke("start", { ...body, input: { text: "new" } }), { code: "START_CONFLICT" });
	h.tick(300000);
	await assert.rejects(h.invoke("start", body), { code: "START_CONFLICT" });
	const saved = structuredClone(h.policy);
	for (const change of [
		(p) => p.grants[0].steps.pop(),
		(p) => (p.grants[0].steps[0].maxOutputTokens = 2049),
		(p) => (p.grants[0].steps[1].ability = "*"),
		(p) => (p.grants[0].modelId = "other"),
		(p) => (p.grants[0].version = "1.0.1"),
		(p) => p.grants.push(p.grants[0]),
		(p) => (p.revision = "other"),
	]) {
		const p = structuredClone(saved);
		change(p);
		h.env.unattended = p;
		await assert.rejects(h.review());
	}
	h.env.unattended = null;
	await assert.rejects(h.review());
	h.env.unattended = saved;
	h.env.noRetries = false;
	await assert.rejects(h.review());
	h.env.noRetries = true;
	h.services.provider = createWorkersAI({ ...h.providerOptions, gateway: { id: "test" } }).provider;
	await assert.rejects(h.review());
	assert.equal(h.calls.length, 0);
	const other = await recordingHost(t, { noPolicy: true, cap: 384 });
	await assert.rejects(other.engine.preflight(admin.id), { code: "LIMIT_UNSUPPORTED" });
	assert.equal(other.calls.length, 0);
});

test("owner-only visibility, candidate edits, guard revocation and role changes", async (t) => {
	const h = await recordingHost(t);
	const { runId } = await h.start();
	const other = { user: { ...admin, id: "other" }, request: new Request(host.origin) };
	await assert.rejects(h.invoke("status", { runId }, other), { code: "NOT_FOUND" });
	await h.progress(runId);
	await h.site.action("select", { model: "@cf/test/other" });
	await h.engine.dispatch(runId, 0);
	assert.equal(h.calls.length, 1);
	await h.progress(runId);
	h.gate.allowed = false;
	assert.equal((await h.invoke("detail", { runId })).redacted, true);
	await h.engine.dispatch(runId, 1);
	assert.equal((await h.read(runId)).state, "failed");
	assert.equal(h.calls.length, 1);
	const x = await recordingHost(t);
	const id = (await x.start()).runId;
	await x.progress(id);
	x.owner.role = 40;
	await x.engine.dispatch(id, 0);
	assert.equal((await x.read(id)).state, "failed");
	assert.equal(x.calls.length, 0);
});

for (const stop of ["quota", "policy", "cancel", "model", "provider", "user", "guard", "approval", "binding"])
	test("a " + stop + " change during quota blocks dispatch without refunding a claim", async (t) => {
		const h = await recordingHost(t);
		const { runId } = await h.start();
		await h.progress(runId);
		h.gate.quota = async () => {
			if (stop === "quota") return { allow: false };
			if (stop === "policy") await h.store.configure(2, { policyGeneration: null });
			if (stop === "cancel") await h.invoke("cancel", { runId, revision: (await h.read(runId)).revision });
			if (stop === "model") h.env.unattended.grants[0].modelId = "other";
			if (stop === "provider")
				h.services.provider = createWorkersAI({ ...h.providerOptions, configRevision: "next" }).provider;
			if (stop === "user") h.owner.disabled = true;
			if (stop === "guard") h.gate.allowed = false;
			if (stop === "approval") {
				const settings = h.site.settings.entries;
				const [k, v] = [...settings][0],
					record = JSON.parse(v);
				record.value.active.grant = crypto.randomUUID();
				settings.set(k, JSON.stringify(record));
			}
			if (stop === "binding")
				h.services.provider = createWorkersAI({ ...h.providerOptions, binding: { ...h.binding } }).provider;
			return { allow: true };
		};
		await h.engine.dispatch(runId, 0);
		const after = await h.read(runId);
		assert.equal(after.state, stop === "cancel" ? "canceled" : "failed");
		assert.equal(after.reservedTokens, 640);
		assert.equal(after.attempts, 0);
		assert.equal(h.calls.length, 0);
	});

for (const [code, reply] of Object.entries({
	OUTCOME_UNKNOWN: () => {
		throw Error("network lost");
	},
	INVALID_OUTPUT: () => new Response("not json"),
	PROVIDER_FAILED: () =>
		Response.json(
			{ error: { code: 500 }, usage: { prompt_tokens: 0, completion_tokens: 1 } },
			{ status: 500 },
		),
	REFUSED: () => ({ refusal: "not permitted", usage: { prompt_tokens: 0, completion_tokens: 1 } }),
	INCOMPLETE: () => ({ finish_reason: "length", usage: { prompt_tokens: 0, completion_tokens: 1 } }),
	MODEL_RETIRED: () =>
		Response.json(
			{ errors: [{ code: 5028 }], usage: { prompt_tokens: 0, completion_tokens: 1 } },
			{ status: 410 },
		),
}))
	test("delivery evidence for " + code + " survives replay and sanitizes the journal", async (t) => {
		const h = await recordingHost(t);
		const { runId } = await h.start();
		await h.progress(runId);
		h.gate.response = reply;
		await h.engine.dispatch(runId, 0);
		await h.engine.dispatch(runId, 0);
		const row = await h.read(runId);
		assert.equal(row.code, code);
		assert.equal(row.state, code === "OUTCOME_UNKNOWN" ? "outcome_unknown" : "failed");
		assert.equal(h.calls.length, 1);
		assert.equal(row.reservedTokens, 640);
		if (!["OUTCOME_UNKNOWN", "INVALID_OUTPUT"].includes(code))
			assert.deepEqual(row.usage, { inputTokens: 0, outputTokens: 1 });
		assert.doesNotMatch(JSON.stringify(row), /network lost|not json|not permitted/);
		if (code === "MODEL_RETIRED") assert.ok(!(await h.site.status()).activeModel);
	});

test("lost intent acknowledgement never sends or reclaims. Lost result commit is recovered by invocation", async (t) => {
	for (const stage of ["claim", "intent", "result"]) {
		const h = await recordingHost(t);
		const { runId } = await h.start();
		await h.progress(runId);
		let lost = 0;
		h.d1.lose = (q) =>
			q.includes("UPDATE ms_runs SET revision") &&
			q.includes(
				{ claim: "claimedAt=?", intent: "SET revision=revision+1,updated=?,intent=?", result: "usage=?" }[
					stage
				],
			) &&
			lost++ === 0;
		await h.engine.dispatch(runId, 0).catch(() => {});
		await h.engine.dispatch(runId, 0);
		assert.ok(lost, stage);
		h.tick(90000);
		await h.store.sweep(h.now());
		const row = await h.read(runId);
		assert.equal(row.state, { claim: "failed", intent: "outcome_unknown", result: "running" }[stage], stage);
		assert.equal(h.calls.length, Number(stage === "result"));
	}
});

test("a revoked principal loses summaries as well as stored details, with no inference", async (t) => {
	const h = await recordingHost(t);
	const { runId } = await h.start("mock");
	await h.progress(runId);
	h.owner.disabled = true;
	for (const action of ["status", "list", "detail"])
		await assert.rejects(h.invoke(action, { runId }), { code: "PERMISSION_DENIED" });
	assert.equal(h.calls.length, 0);
});
test("a conditional skip spends nothing and a partial usage total keeps zero", async (t) => {
	const h = await recordingHost(t);
	const skipped = (await h.start("unattended", { text: "skip" })).runId;
	await h.progress(skipped);
	await h.engine.dispatch(skipped, 0);
	const done = await h.progress(skipped);
	assert.equal(done.reservedCalls, 1);
	assert.equal(done.reservedTokens, 640);
	assert.equal(done.attempts, 1);
	const id = (await h.start()).runId;
	h.gate.response = () => ({
		response: { text: "value" },
		usage: h.calls.length === 2 ? { prompt_tokens: 0, completion_tokens: 13 } : { completion_tokens: 1 },
	});
	await h.progress(id);
	await h.engine.dispatch(id, 0);
	await h.progress(id);
	await h.engine.dispatch(id, 1);
	const second = await h.progress(id);
	assert.deepEqual(second.usage, { partial: true, inputTokens: 0, outputTokens: 14 });
	assert.equal(h.calls.length, 3);
});
test("invalid structured replies keep trusted usage and the field path, never the raw value", async (t) => {
	const h = await recordingHost(t);
	const { runId } = await h.start();
	await h.progress(runId);
	h.gate.response = () => ({
		response: { text: ["NEVER ECHO"] },
		usage: { prompt_tokens: 4, completion_tokens: 6 },
	});
	await h.engine.dispatch(runId, 0);
	const row = await h.read(runId);
	assert.equal(row.code, "INVALID_OUTPUT");
	assert.equal(row.attempts, 1);
	assert.equal(row.usage.outputTokens, 6);
	assert.deepEqual(row.payload.steps[0].error.path, ["text"]);
	assert.doesNotMatch(JSON.stringify(row), /NEVER ECHO/);
});
test("disabling a policy after preparation and enabling it again never revives the old run", async (t) => {
	const h = await recordingHost(t);
	const { runId } = await h.start();
	await h.progress(runId);
	await h.store.configure(2, { policyGeneration: null });
	await h.store.configure(3, { policyGeneration: crypto.randomUUID() });
	await h.engine.dispatch(runId, 0);
	assert.equal((await h.read(runId)).state, "failed");
	assert.equal(h.calls.length, 0);
});

test("a run advancing after the first summary never returns newer content with a stale revision", async (t) => {
	const h = await recordingHost(t);
	const { runId } = await h.start("mock");
	const starting = await h.invoke("status", { runId });
	const read = h.store.read;
	let first = true;
	h.store.read = async (...args) => {
		if (first) {
			first = false;
			await h.progress(runId);
		}
		return read(...args);
	};
	const current = await h.invoke("detail", { runId });
	assert.ok(current.revision > starting.revision);
	assert.equal(current.redacted, false);
	assert.equal(current.state, "succeeded");
	assert.ok(current.result);
});

test("recompiling without a dependency guard redacts the old plan and cannot dispatch", async (t) => {
	const { compileWorkflows } = await import("emdash-studio/workflows");
	const h = await recordingHost(t);
	const { runId } = await h.start();
	await h.progress(runId);
	h.gate.allowed = false;
	const { canExecute, ...unguarded } = h.services.workflows.models[0];
	assert.equal(typeof canExecute, "function");
	const original = h.services.workflows.definitions[0];
	const replacement = { ...original, steps: original.steps.map((s) => ({ ...s, ability: unguarded })) };
	const rebuilt = compileWorkflows({
		...h.services,
		extensions: [{ ...h.services.extensions[0], abilities: [unguarded] }],
		workflows: { definitions: [replacement], models: [unguarded] },
	});
	h.plans.set(name, rebuilt.get(name));
	const detail = await h.invoke("detail", { runId });
	await h.engine.dispatch(runId, 0);
	assert.equal(h.calls.length, 0);
	assert.equal(detail.redacted, true);
	assert.equal((await h.read(runId)).code, "PLAN_CHANGED");
});

test("reviewing a scheduled retirement rejects it without changing the approved settings", async (t) => {
	const { selection } = await import("../model-policy.mjs");
	const h = await recordingHost(t);
	const { runId } = await h.start("reviewed");
	const r = await h.progress(runId);
	const entries = h.site.settings.entries;
	const value = JSON.parse(entries.get("sdk-model-v1"));
	const a = value.value.active;
	Object.assign(a, await selection({ ...a.model, retiresAt: Date.now() - 1 }, value.value.source));
	const before = JSON.stringify(value);
	entries.set("sdk-model-v1", before);
	await assert.rejects(h.invoke("review", { runId, stepId: r.stepId, revision: r.revision }), {
		code: "MODEL_RETIRED",
	});
	assert.equal(h.calls.length, 0);
	assert.ok(before === entries.get("sdk-model-v1"), "settings changed on a read-only review");
});

for (const mode of ["unattended", "reviewed"])
	test("replacing the method on the same binding vetoes " + mode + " dispatch", async (t) => {
		const h = await recordingHost(t);
		const { runId } = await h.start(mode);
		const r = await h.progress(runId);
		const invoked = [];
		h.gate.quota = () => {
			h.binding.run = async (...args) => {
				invoked.push(args);
				return { response: { text: "replacement" } };
			};
			return { allow: true };
		};
		if (mode === "reviewed") {
			const receipt = await h.invoke("review", { runId, stepId: r.stepId, revision: r.revision });
			await h.invoke("confirm", { ...receipt, confirmed: true });
		} else await h.engine.dispatch(runId, 0);
		assert.equal(invoked.length, 0);
		assert.equal(h.calls.length, 0);
		const row = await h.read(runId);
		assert.equal(row.state, "failed");
		assert.equal(row.attempts, 0);
	});

for (const reason of ["cancel", "recover"])
	test("uncertain second call preserves per-step debit and partial usage on " + reason, async (t) => {
		const h = await recordingHost(t);
		const { runId } = await h.start();
		await h.progress(runId);
		await h.engine.dispatch(runId, 0);
		const next = await h.progress(runId);
		const invocationId = crypto.randomUUID();
		assert.equal(await h.store.commit(runId, next, { type: "claim", invocationId, now: h.now() }), "applied");
		assert.equal(
			await h.store.commit(runId, await h.read(runId), { type: "intent", now: h.now() }),
			"applied",
		);
		if (reason === "recover") {
			h.tick(90000);
			await h.store.sweep(h.now());
		} else await h.invoke("cancel", { runId, revision: (await h.read(runId)).revision });
		const row = await h.invoke("detail", { runId });
		assert.equal(row.state, "outcome_unknown");
		assert.equal(row.attempts, 2);
		assert.deepEqual(row.usage, { partial: true, inputTokens: 17, outputTokens: 21 });
		assert.equal(row.prepared, undefined);
		assert.equal(row.steps.length, 2);
		const unknown = row.steps.at(-1);
		assert.equal(unknown.invocationId, invocationId);
		assert.equal(unknown.attempts, 1);
		assert.equal(unknown.delivery, "unknown");
		assert.equal(unknown.status, "failed");
		assert.equal(unknown.reserved, 384);
		assert.equal(unknown.error.code, "OUTCOME_UNKNOWN");
		assert.equal(row.reservedTokens, 1024);
		await h.engine.dispatch(runId, 1);
		assert.equal(h.calls.length, 1);
	});

async function fullHost(t) {
	const { createPlugin } = await import("emdash-studio");
	const { createCloudflareRunner } = await import("emdash-studio/cloudflare/workflows");
	const h = await recordingHost(t, { noPolicy: true });
	t.mock.method(Date, "now", h.now);
	const settings = h.site.settings;
	const env = {
		STUDIO_RUNS: h.d1,
		STUDIO_WORKFLOWS: {
			create: async () => {},
			get: async () => {
				throw Error("absent");
			},
		},
	};
	const sdk = {
		...h.services,
		workflows: { ...h.services.workflows, durable: () => createCloudflareRunner({ host: h.env, env }) },
	};
	const plugin = createPlugin({ model }, { sdk });
	const call = (path, input) => {
		const route = plugin.routes[path];
		return route.handler({
			user: h.owner,
			settings,
			request: new Request(host.origin),
			input: route.input ? route.input.parse(input) : input,
		});
	};
	const act = async (op, params = {}) =>
		call("connections/" + op, { revision: (await call("connections")).revision, ...params });
	const setMaster = (enabled) =>
		settings.entries.set(
			"workers-ai",
			JSON.stringify({
				revision: crypto.randomUUID(),
				value: { enabled, model: null, overrides: {}, parameters: {} },
			}),
		);
	return { h, call, act, setMaster, sdk, env };
}
test("the full installation never treats an old platform approval as inherited authority", async (t) => {
	const { h, call, setMaster } = await fullHost(t);
	setMaster(false);
	assert.equal((await call("connections")).enabled, false);
	assert.equal((await call("workflows/connection")).target, null);
	h.env.fullPluginModel = model;
	assert.equal((await call("workflows/connection")).target, null);
	assert.equal(h.calls.length, 0);
});
test("the full installation shares a current approval across HTTP and background and rechecks its master switch", async (t) => {
	const { runStudioWorkflow } = await import("emdash-studio/cloudflare/workflows");
	const { h, call, act, setMaster, sdk, env } = await fullHost(t);
	h.env.fullPluginModel = model;
	await act("enable");
	await act("select", { model });
	const { reviewedAt, reviewKey } = await act("review");
	await act("test", { confirmed: true, reviewedAt, reviewKey });
	await act("activate");
	assert.equal((await call("workflows/connection")).target?.model, model);
	const { key } = await h.engine.preflight(h.owner.id);
	await h.store.configure((await h.store.control()).revision, { policyKey: key });
	const body = {
		workflowProtocol: 1,
		name,
		version: "1.0.0",
		mode: "unattended",
		input: sample,
		budget,
		requestId: crypto.randomUUID(),
	};
	const receipt = await call("workflows/review-start", JSON.stringify(body));
	const { runId } = await call(
		"workflows/start",
		JSON.stringify({ ...body, admissionId: receipt.admissionId, confirmed: true }),
	);
	// Recompile a separate Worker instance without the request's top-level plugin.
	h.gate.quota = () => {
		if (h.calls.length) setMaster(false);
		return { allow: true };
	};
	await runStudioWorkflow({
		event: { instanceId: runId, payload: { runId } },
		step: { do: async (n, o, f) => f() },
		env,
		host: { ...h.env },
		catalog: { ...sdk },
	});
	assert.equal(h.calls.length, 1);
	assert.equal((await h.read(runId)).state, "failed");
	assert.equal((await call("workflows/connection")).target, null);
});

test("retirement writes the exact grant block and known usage before external revocation", async (t) => {
	const h = await recordingHost(t);
	const { runId } = await h.start();
	const before = await h.progress(runId);
	const key = before.payload.draft.pin.grantKey;
	h.gate.response = () =>
		Response.json(
			{ errors: [{ code: 5028 }], usage: { prompt_tokens: 7, completion_tokens: 0 } },
			{ status: 410 },
		);
	const revoking = Promise.withResolvers(),
		release = Promise.withResolvers();
	h.site.settings.compareAndSet = async () => {
		revoking.resolve();
		await release.promise;
		throw Error("settings unavailable");
	};
	const dispatch = h.engine.dispatch(runId, 0);
	try {
		await Promise.race([revoking.promise, dispatch]);
		const after = await h.read(runId);
		assert.equal(after.code, "MODEL_RETIRED");
		assert.equal(after.state, "failed");
		assert.deepEqual(after.usage, { inputTokens: 7, outputTokens: 0 });
		assert.equal(await h.store.blocked(key), true);
		assert.equal((await h.store.pending())[0].grantKey, key);
	} finally {
		release.resolve();
		await dispatch;
	}
	assert.equal(h.calls.length, 1);
	await assert.rejects(h.start(), { code: "MODEL_RETIRED" });
});
test("retirement writes survive an unavailable standalone grant write and an uncertain settlement acknowledgement", async (t) => {
	const h = await recordingHost(t);
	const { runId } = await h.start();
	const before = await h.progress(runId);
	const key = before.payload.draft.pin.grantKey;
	h.gate.response = () =>
		Response.json(
			{ errors: [{ code: 5028 }], usage: { prompt_tokens: 17, completion_tokens: 2 } },
			{ status: 410 },
		);
	h.store.blockGrant = async () => {
		throw Error("lost separate write");
	};
	h.d1.lose = (q) => q.includes("usage=?");
	h.site.settings.compareAndSet = async () => {
		throw Error("revocation offline");
	};
	await h.engine.dispatch(runId, 0);
	const after = await h.read(runId);
	assert.equal(after.code, "MODEL_RETIRED");
	assert.deepEqual(after.usage, { inputTokens: 17, outputTokens: 2 });
	assert.equal(await h.store.blocked(key), true);
	assert.equal((await h.store.pending())[0].grantKey, key);
	assert.equal(h.calls.length, 1);
	await h.invoke("delete", { runId, revision: after.revision });
	assert.equal(await h.store.blocked(key), true);
});
