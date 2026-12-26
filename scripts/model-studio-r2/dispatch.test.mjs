import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as poll } from "node:timers/promises";
import { compileExtensions } from "../../plugins/emdash-studio/sdk-runtime.mjs";
import { fake, model, modelName, writing } from "../../plugins/emdash-studio/tests/sdk-fixture.mjs";
import { disposableSite } from "./local-site.mjs";
import { localRuns, draft, now, startOne } from "./local-runs.mjs";
import { requestFor } from "./local-model.mjs";
import { bindDirect } from "./provider.mjs";
import { readExecution } from "./authority.mjs";
import { createStore } from "./store.mjs";
import { createJob, dispatchStep } from "./dispatch.mjs";

async function fixture(t, worker) {
	const sample = requestFor();
	const provider = fake({
		id: sample.serviceId,
		transport: sample.transport,
		async listModels() {
			const { tuning, executionProfile, maxOutputTokens } = sample;
			return {
				models: [model(sample.model, { tuning, executionProfile, maxOutputTokens }), model("two")],
				completeness: "complete",
			};
		},
	});
	const site = await disposableSite(t, { provider, defaultModel: sample.model });
	const owner = site.owner.id;
	const runtime = await localRuns(t, worker);
	const { store } = runtime;
	const calls = [],
		quotas = [];
	let time = now;
	const host = {
		store,
		now: () => time,
		resolve: (id) => readExecution(site.db, id, site.services),
		ability: compileExtensions([writing]).get(modelName),
		plan: { workflow: draft.workflow, version: draft.version, steps: structuredClone(draft.steps) },
		policy: {
			enabled: true,
			noRetries: true,
			revision: draft.policy,
			workflow: draft.workflow,
			version: draft.version,
			model: sample.model,
			ability: modelName,
			serviceId: sample.serviceId,
			contractVersion: 1,
			steps: structuredClone(draft.steps),
			budget: structuredClone(draft.budget),
		},
		quota(ctx) {
			quotas.push(ctx);
			return { allow: true };
		},
		binding: {
			async run(name, body) {
				calls.push({ name, body });
				return {
					response: { text: "result " + calls.length },
					usage: { prompt_tokens: 23, completion_tokens: 211 },
				};
			},
		},
	};
	const recorder = host.binding;
	host.binding = Object.freeze({ run: (...args) => recorder.run(...args) });
	bindDirect(provider, host.binding);
	async function admit() {
		const job = await createJob(owner, draft.input, host);
		const runId = await startOne(store, job, owner, (user, input) => createJob(user, input, host));
		assert(await store.prepare(runId, job.input, time, await store.summary(owner, runId, time)));
		return { runId, cursor: 0 };
	}
	return {
		host,
		store,
		owner,
		site,
		runtime,
		admit,
		calls,
		quotas,
		recorder,
		advance(ms) {
			time += ms;
		},
	};
}
test("one claim per step, no authority from a cached checkpoint, two exact limits", async (t) => {
	const { host, site, owner, admit, calls, quotas, store } = await fixture(t);
	const ref = await admit();
	await site.site.action("select", { model: "two" });
	const forged = {
		...ref,
		actor: { role: 50 },
		prepared: { text: "forged" },
		claim: {},
		grant: {},
		limit: 5000,
	};
	await Promise.all([dispatchStep(forged, host), dispatchStep(ref, host)]);
	const first = await store.read(ref.runId, now);
	assert.equal(first.state, "running");
	assert.equal(first.cursor, 1);
	assert.deepEqual(first.payload.history[0].usage, { inputTokens: 23, outputTokens: 211 });
	assert.equal(quotas.length, 1);
	assert.equal(quotas[0].surface, "playground");
	assert.equal(quotas[0].runId, first.payload.history[0].invocation);
	assert.equal(quotas[0].actorId, owner);
	assert.equal(calls.length, 1);
	assert.equal(calls[0].body.max_tokens, 640);
	assert.match(JSON.stringify(calls[0].body.messages), /Synthetic museum/);
	assert.doesNotMatch(JSON.stringify(calls[0]), /forged/);
	assert(await store.prepare(ref.runId, first.payload.history[0].value, now, first));
	await dispatchStep(forged, host);
	assert.equal(calls.length, 1);
	const result = await dispatchStep({ ...ref, cursor: 1 }, host);
	assert.deepEqual(result, { state: "succeeded", cursor: 2 });
	assert.equal(calls.length, 2);
	assert.equal(calls[1].body.max_tokens, 384);
	assert.match(JSON.stringify(calls[1].body.messages), /result 1/);
	const stored = await store.read(ref.runId, now);
	assert.equal(stored.reservedCalls, 2);
	assert.equal(stored.reservedTokens, 1024);
	assert.equal(quotas.length, 2);
	assert.notEqual(quotas[0].runId, quotas[1].runId);
});
test("host policy must name the approved service and ability version", async (t) => {
	const { host, admit, calls } = await fixture(t);
	for (const [key, bad] of [
		["serviceId", "wrong"],
		["contractVersion", 2],
		["version", "*"],
		["workflow", "*"],
	]) {
		const old = host.policy[key];
		host.policy[key] = bad;
		await assert.rejects(admit, key);
		host.policy[key] = old;
	}
	assert.equal(calls.length, 0);
});
test("lost counters cannot restore allowance after a committed result", async (t) => {
	const { host, admit, runtime, store, calls } = await fixture(t);
	const ref = await admit();
	await dispatchStep(ref, host);
	const saved = await store.read(ref.runId, now);
	assert(await store.prepare(ref.runId, saved.payload.history[0].value, now, saved));
	await runtime.db
		.prepare("UPDATE runs SET reservedTokens=0, reservedCalls=0 WHERE runId=?")
		.bind(ref.runId)
		.run();
	assert.equal((await dispatchStep({ ...ref, cursor: 1 }, host)).state, "failed");
	assert.equal(calls.length, 1);
});
test("preflight fails closed, and a changed plan or corrupt balance cannot claim", async (t) => {
	const { host, admit, store, calls, quotas, runtime } = await fixture(t);
	const ref = await admit();
	host.policy.steps[0].limit = 639;
	assert.equal((await dispatchStep(ref, host)).state, "failed");
	assert.equal((await store.read(ref.runId, now)).reservedCalls, 0);
	host.policy.steps[0].limit = 640;
	const next = await admit();
	await runtime.db.prepare("UPDATE runs SET reservedTokens=385 WHERE runId=?").bind(next.runId).run();
	assert.equal((await dispatchStep(next, host)).state, "failed");
	host.policy.noRetries = false;
	await assert.rejects(admit);
	host.policy.noRetries = true;
	host.policy.steps[0].limit = 4096;
	await assert.rejects(admit);
	assert.equal(calls.length + quotas.length, 0);
});
test("quota, active grant, guard, owner and policy remain independent vetoes", async (t) => {
	const { host, admit, site, owner, store, calls } = await fixture(t);
	const allow = { allow: true };
	let guard = true;
	host.ability.canExecute = ({ actor, input }) =>
		guard && actor.id === owner && input.text === draft.input.text;
	for (const [reason, deny] of [
		["quota", () => ({ allow: false })],
		["invalid quota", () => ({})],
		[
			"guard",
			() => {
				guard = false;
				return allow;
			},
		],
		[
			"policy",
			() => {
				host.policy.revision = "v2";
				return allow;
			},
		],
		[
			"same model reapproved",
			async () => {
				await site.site.activate(host.policy.model);
				return allow;
			},
		],
		[
			"owner disabled",
			async () => {
				await site.auth.updateUser(owner, { disabled: true });
				return allow;
			},
		],
	]) {
		const ref = await admit();
		let quotaCalls = 0;
		host.quota = async () => {
			quotaCalls++;
			return deny();
		};
		assert.equal((await dispatchStep(ref, host)).state, "failed", reason);
		assert.equal(quotaCalls, 1, reason);
		const row = await store.read(ref.runId, now);
		assert.equal(row.reservedCalls, 1, reason);
		assert.equal(row.payload.history[0].delivery, "not_sent", reason);
		assert.equal(calls.length, 0, reason);
		guard = true;
	}
});
test("a late quota approval, changed binding or configuration cannot send", async (t) => {
	const { host, store, admit, calls, site } = await fixture(t);
	const original = host.binding;
	const late = Promise.withResolvers();
	for (const [reason, change] of [
		["timeout", () => late.promise],
		[
			"binding",
			() => {
				host.binding = { ...original };
				return { allow: true };
			},
		],
		[
			"revision",
			() => {
				site.services.provider.configRevision = "changed";
				return { allow: true };
			},
		],
	]) {
		const ref = await admit();
		host.quota = change;
		assert.equal((await dispatchStep(ref, host)).state, "failed", reason);
		const row = await store.read(ref.runId, now);
		assert.equal(row.payload.history[0].delivery, "not_sent", reason);
		if (reason === "timeout") {
			late.resolve({ allow: true });
			assert.equal(row.payload.history[0].error.code, "TIMEOUT");
		}
		assert.equal(calls.length, 0, reason);
		host.binding = original;
	}
});
test("cancellation before intent fences the claim, after intent blocks further steps", async (t) => {
	const { host, owner, store, admit, calls, recorder } = await fixture(t);
	const before = await admit();
	const quota = host.quota;
	host.quota = async () => {
		await store.cancel(owner, before.runId, now);
		return { allow: true };
	};
	assert.equal((await dispatchStep(before, host)).state, "canceled");
	host.quota = quota;
	const after = await admit();
	host.store = {
		...store,
		async intent(...args) {
			const ok = await store.intent(...args);
			await store.cancel(owner, after.runId, now);
			return ok;
		},
	};
	assert.equal((await dispatchStep(after, host)).state, "outcome_unknown");
	assert.equal(calls.length, 0);
	host.store = store;
	const during = await admit();
	const send = recorder.run;
	recorder.run = async (...args) => {
		const response = await send(...args);
		await store.cancel(owner, during.runId, now);
		return response;
	};
	for (let i = 0; i < 2; i++) assert.equal((await dispatchStep(during, host)).state, "outcome_unknown");
	assert.equal(calls.length, 1);
});
test("authority is re-read after D1 acknowledges intent", async (t) => {
	const { host, owner, store, admit, site, calls } = await fixture(t);
	const ref = await admit();
	host.store = {
		...store,
		async intent(...args) {
			const ok = await store.intent(...args);
			await site.auth.updateUser(owner, { role: 40 });
			return ok;
		},
	};
	assert.equal((await dispatchStep(ref, host)).state, "failed");
	assert.equal((await store.read(ref.runId, now)).payload.history[0].delivery, "not_sent");
	assert.equal(calls.length, 0);
});
test("dropped acknowledgements never authorize another send", async (t) => {
	const { host, store, admit, calls, advance } = await fixture(t);
	for (const [method, expected] of [
		["claim", "failed"],
		["intent", "outcome_unknown"],
		["settle", "running"],
	]) {
		const ref = await admit();
		host.store = {
			...store,
			async [method](...args) {
				await store[method](...args);
				throw Error("dropped acknowledgement");
			},
		};
		const observed = await dispatchStep(ref, host);
		assert.equal(observed.state, method === "settle" ? "running" : "dispatching");
		host.store = store;
		await dispatchStep(ref, host);
		advance(90001);
		assert.equal((await dispatchStep(ref, host)).state, expected);
		assert.equal(calls.length, method === "settle" ? 1 : 0);
		assert.equal((await store.read(ref.runId, host.now())).reservedCalls, 1);
	}
});
test("the ledger distinguishes transport failure, refusal, incomplete and invalid output", async (t) => {
	const { host, store, admit, recorder } = await fixture(t);
	const usage = { prompt_tokens: 0, completion_tokens: 2 };
	for (const [reply, code, delivery, reportsUsage = false] of [
		[
			() => {
				throw Error("private");
			},
			"PROVIDER_FAILED",
			"unknown",
		],
		[() => new Response("private"), "INVALID_OUTPUT", "responded"],
		[() => Response.json({ error: "private", usage }, { status: 500 }), "PROVIDER_FAILED", "responded", true],
		[() => ({ refusal: "private", usage }), "REFUSED", "responded", true],
		[() => ({ status: "incomplete", usage }), "INCOMPLETE", "responded", true],
		[() => ({ response: { extra: "private" }, usage }), "INVALID_OUTPUT", "responded", true],
		[() => Response.json({ error: "private" }, { status: 410 }), "MODEL_RETIRED", "responded"],
	]) {
		const ref = await admit();
		let attempts = 0;
		recorder.run = () => {
			attempts++;
			return reply();
		};
		await dispatchStep(ref, host);
		await dispatchStep(ref, host);
		const row = await store.read(ref.runId, now);
		assert.equal(row.state, delivery === "unknown" ? "outcome_unknown" : "failed");
		assert.equal(attempts, 1);
		const [event] = row.payload.history;
		assert.equal(event.delivery, delivery);
		assert.equal(event.error.code, code);
		assert.equal(row.reservedTokens, 640);
		assert.deepEqual(event.usage, reportsUsage ? { inputTokens: 0, outputTokens: 2 } : undefined);
		assert.doesNotMatch(JSON.stringify(event), /private/);
	}
	await assert.rejects(admit);
});
test("a second generation cannot execute or clean a run, including at cutover", async (t) => {
	const { host, store, admit, calls, quotas, runtime } = await fixture(t);
	const ref = await admit();
	const preview = createStore(runtime.db, { ...runtime.host, generation: "preview" });
	const snapshot = await store.read(ref.runId, now);
	assert.deepEqual(await dispatchStep(ref, { ...host, store: preview }), { state: "inert" });
	assert.equal(await preview.sweep(now + 86400000), 0);
	assert.deepEqual(await store.read(ref.runId, now), snapshot);
	assert.equal(quotas.length, 0);
	host.quota = async () => {
		await runtime.db.prepare("UPDATE controls SET generation='preview'").run();
		return { allow: true };
	};
	await dispatchStep(ref, host);
	assert.equal(calls.length, 0);
	assert.equal((await store.read(ref.runId, now)).intent, 0);
});
test("local Workflows restart at dispatch reuses earlier data and cannot resend unresolved intent", async (t) => {
	let host,
		entries = 0;
	const worker = {
		script: `import { WorkflowEntrypoint } from "cloudflare:workers";
  export class Replay extends WorkflowEntrypoint {
   async run(event,step){
    if(event.instanceId!==event.payload.runId) return {state:"inert"};
    const earlier=await step.do("earlier",async()=>crypto.randomUUID());
    const attempt=await step.do("dispatch",{retries:{limit:0,delay:"1 second"},timeout:"60 seconds"},async()=>{
      const ack=await this.env.RUN.fetch("https://example.invalid/",{method:"POST",body:event.payload.runId});
      return ack.json();
    });
    return {earlier,attempt};
   }
  }
  export default {}`,
		workflows: { TEST: { name: "replay", className: "Replay" } },
		serviceBindings: {
			RUN: async (req) => {
				const ref = { runId: await req.text(), cursor: 0 };
				return Response.json({ entry: ++entries, ...(await dispatchStep(ref, host)) });
			},
		},
	};
	const fx = await fixture(t, worker);
	const ref = await fx.admit();
	host = {
		...fx.host,
		store: {
			...fx.store,
			async settle() {
				throw Error("result lost before commit");
			},
		},
	};
	const env = await fx.runtime.emulator.getBindings("local");
	const foreign = await env.TEST.create({ id: crypto.randomUUID(), params: { runId: ref.runId } });
	async function finish(instance, entry) {
		for (let i = 0; i < 180; i++) {
			const state = await instance.status();
			if (state.status === "complete" && (!entry || state.output?.attempt?.entry === entry))
				return state.output;
			if (state.status === "errored") assert.fail(JSON.stringify(state.error));
			await poll(50);
		}
		assert.fail("Workflow did not reach the expected checkpoint");
	}
	assert.deepEqual(await finish(foreign), { state: "inert" });
	assert.equal(entries, 0);
	const instance = await env.TEST.create({ id: ref.runId, params: { runId: ref.runId } });
	const a = await finish(instance, 1);
	assert.equal(a.attempt.state, "dispatching");
	assert.equal((await fx.store.read(ref.runId, now)).intent, 1);
	host = fx.host;
	fx.advance(90001);
	await instance.restart({ from: { name: "dispatch" } });
	const b = await finish(instance, 2);
	assert.equal(b.earlier, a.earlier);
	assert.equal(b.attempt.state, "outcome_unknown");
	assert.equal(fx.calls.length, 1);
	assert.equal(fx.quotas.length, 1);
	assert.equal((await fx.store.read(ref.runId, host.now())).reservedTokens, 640);
});
test("a delayed preparation cannot assign an old value to the next step", async (t) => {
	const { host, store, admit, calls } = await fixture(t);
	const ref = await admit();
	const previous = await store.read(ref.runId, now);
	assert.equal((await dispatchStep(ref, host)).state, "running");
	const current = await store.read(ref.runId, now);
	const expected = current.payload.history[0].value;
	assert.equal(await store.prepare(ref.runId, draft.input, now, previous), false);
	assert.equal(await store.prepare(ref.runId, expected, now, previous), false);
	assert.equal(await store.prepare(ref.runId, draft.input, now, current), false);
	assert.equal(await store.prepare(ref.runId, { text: "different" }, now, current), false);
	assert.equal(
		await store.prepare(ref.runId, expected, now, { ...current, revision: current.revision - 1 }),
		false,
	);
	assert.equal(await store.prepare(ref.runId, expected, now, current), true);
	assert.equal((await dispatchStep({ ...ref, cursor: 1 }, host)).state, "succeeded");
	assert.equal(calls.length, 2);
	assert.match(JSON.stringify(calls[1].body.messages), /result 1/);
});
test("a replacement binding before dispatch cannot inherit an earlier approval", async (t) => {
	const { host, admit, calls, quotas, store } = await fixture(t);
	const ref = await admit();
	let sent = 0;
	host.binding = {
		run() {
			sent++;
			return { response: { text: "wrong destination" } };
		},
	};
	const status = await dispatchStep(ref, host);
	assert.equal(sent, 0);
	assert.equal(calls.length + quotas.length, 0);
	assert.equal(status.state, "failed");
	assert.equal((await store.read(ref.runId, now)).reservedCalls, 0);
});
test("retirement survives failed cleanup and blocks reuse of the same grant", async (t) => {
	const { host, admit, store, recorder } = await fixture(t);
	const ref = await admit(),
		another = await admit();
	let sent = 0;
	recorder.run = () => {
		sent++;
		return Response.json({ usage: { prompt_tokens: 7, completion_tokens: 0 } }, { status: 410 });
	};
	const read = host.resolve;
	host.resolve = async (id) => ({
		...(await read(id)),
		revoke: async () => {
			throw Error("sensitive cleanup error");
		},
	});
	await dispatchStep(ref, host);
	const row = await store.read(ref.runId, now);
	const [entry] = row.payload.history;
	assert.equal(entry.delivery, "responded");
	assert.equal(entry.error.code, "MODEL_RETIRED");
	assert.deepEqual(entry.usage, { inputTokens: 7, outputTokens: 0 });
	assert.equal(entry.revocation, "pending");
	assert.doesNotMatch(JSON.stringify(entry), /sensitive/);
	assert.equal(row.state, "failed");
	host.resolve = read;
	assert.equal((await dispatchStep(another, host)).state, "failed");
	await assert.rejects(admit);
	assert.equal(sent, 1);
});
test("an owner disabled after review cannot create a run at confirmation", async (t) => {
	const { host, store, site, owner, runtime, calls } = await fixture(t);
	const job = await createJob(owner, draft.input, host);
	const receipt = await store.review(owner, crypto.randomUUID(), job, now);
	await site.auth.updateUser(owner, { disabled: true });
	await assert.rejects(() =>
		store.start(owner, { ...receipt, confirmed: true }, job, now, () => createJob(owner, draft.input, host)),
	);
	assert.equal(
		await runtime.db.prepare("SELECT count(*) AS n FROM runs WHERE runId IS NOT NULL").first("n"),
		0,
	);
	assert.equal(calls.length, 0);
});
test("a retirement reply after cutover cannot revoke the new generation's grant", async (t) => {
	const { host, admit, site, runtime, recorder, owner } = await fixture(t);
	const ref = await admit();
	const before = await readExecution(site.db, owner, site.services);
	recorder.run = async () => {
		await runtime.db.prepare("UPDATE controls SET generation='next'").run();
		return new Response("", { status: 410 });
	};
	await dispatchStep(ref, host);
	const current = await readExecution(site.db, owner, site.services);
	assert.equal(current.grantKey, before.grantKey);
	assert.equal(await host.store.blocked(before.grantKey), false);
});
