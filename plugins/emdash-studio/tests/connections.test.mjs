import assert from "node:assert/strict";
import test from "node:test";
import { createPlugin } from "emdash-studio";
import { defaultModel } from "../generate.mjs";
import { fake, fixture, input, model, post, writing, store, admin } from "./sdk-fixture.mjs";

test("inspection is local, optional, admin only and does not publish unknown diagnostic values", async () => {
	let calls = 0;
	const provider = fake({
		listModels() {
			calls++;
		},
		generateObject() {
			calls++;
		},
	});
	const site = fixture({ provider });
	assert.equal((await site.status()).inspection.services[0].status, "unknown");
	await assert.rejects(site.status({ id: "e", role: 40 }), { status: 403 });
	await assert.rejects(site.call(post, input), { status: 403 });
	for (const report of [
		{
			transport: "fake",
			services: [{ id: provider.id, status: "detected", reason: "SECRET", apiToken: "SECRET" }],
		},
		{ transport: "fake", services: [{ id: "SECRET", status: "detected" }] },
		{ transport: "fake", services: [] },
		{ transport: "SECRET", services: [] },
		{ transport: "fake", services: [1, 2].map(() => ({ id: provider.id, status: "detected" })) },
		null,
	]) {
		const faulty = fixture({
			provider,
			inspectConnection() {
				if (!report) throw new Error("SECRET");
				return report;
			},
		});
		const status = await faulty.status();
		assert.doesNotMatch(JSON.stringify(status), /SECRET/);
		if (report?.services[0]?.reason) assert.equal(status.inspection.services[0].status, "detected");
		else {
			assert.equal(status.inspection.services[0].status, "unknown");
			await assert.rejects(faulty.action("enable"));
		}
	}
	assert.equal(calls, 0);
});

test("cold activation reuses the exact tested profile, ignores factory defaults and never discovers", async () => {
	const requests = [];
	const generateObject = async (req) => {
		requests.push(req);
		return { value: req.ability === "studio/model-test" ? { ok: true } : { text: "ready" } };
	};
	const a = fixture({ provider: fake({ generateObject }) });
	await a.activate();
	const b = fixture(
		{
			provider: fake({
				generateObject,
				listModels() {
					assert.fail("unexpected discovery");
				},
			}),
		},
		a.settings,
	);
	assert.equal((await b.status()).state, "active");
	assert.deepEqual(await b.call(post, input), { ok: true, result: { text: "ready" } });
	assert.equal(requests.length, 2);
	for (const req of requests) {
		assert.deepEqual(req.executionProfile, { version: 1, limits: [1, 256], named: true });
		assert.deepEqual(req.tuning, { max_tokens: 100 });
	}
	assert.doesNotMatch(JSON.stringify(await b.status()), /limits|executionProfile|Hello from|instructions/);
	for (const value of b.settings.entries.values())
		assert.doesNotMatch(value, /Hello from|instructions|Return the text/);
});

test("stale saves, a different actor, expired evidence and re-enablement cannot promote a candidate", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 0, 1) });
	const f = fixture();
	await f.check();
	assert.equal((await f.status()).state, "tested");
	await assert.rejects(f.action("activate", { revision: null }), { status: 409 });
	await assert.rejects(f.action("activate", {}, { id: "someone", role: 50 }), { status: 403 });
	t.mock.timers.tick(86400000);
	await assert.rejects(f.action("activate"), { status: 409 });
	await f.check();
	await f.action("disable");
	await f.action("enable");
	await assert.rejects(f.action("activate"));
	await f.activate();
	await f.action("disconnect");
	assert.equal((await f.status()).enabled, false);
	await assert.rejects(f.call(post, input));
});

test("malformed profiles cannot be selected or executed", async () => {
	for (const executionProfile of [
		null,
		undefined,
		[],
		{ bad: () => 1 },
		{ bad: Infinity },
		{ huge: "x".repeat(20000) },
	]) {
		const f = fixture({
			provider: fake({
				async listModels() {
					return { models: [model("one", { executionProfile })], completeness: "complete" };
				},
			}),
		});
		await assert.rejects(f.check());
	}
	const f = fixture();
	await f.activate();
	for (const [key, entry] of f.settings.entries)
		f.settings.entries.set(key, entry.replace('"named":true', '"named":false'));
	await assert.rejects(f.call(post, input));
});

test("a changed profile invalidates approval on explicit refresh, without changing the model ID", async () => {
	let named = true;
	const provider = fake({
		async listModels() {
			return { models: [model("one", { executionProfile: { named } })], completeness: "complete" };
		},
	});
	const f = fixture({ provider });
	await f.activate();
	named = false;
	await f.action("discover");
	await assert.rejects(f.call(post, input));
	await f.activate();
	provider.configRevision = "2";
	await assert.rejects(f.call(post, input));
	assert.equal((await f.status()).state, "attention");
});

test("scheduled retirement survives storage, blocks dispatch and cannot be activated after expiry", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 0, 1) });
	const retiresAt = Date.now() + 25000;
	const provider = fake({
		async listModels() {
			return { models: [model("one", { retiresAt })], completeness: "complete" };
		},
	});
	const a = fixture({ provider });
	const b = fixture({ provider });
	await a.activate();
	await b.check();
	t.mock.timers.tick(25000);
	let calls = 0;
	provider.generateObject = async () => {
		calls++;
	};
	const cold = fixture({ provider }, a.settings);
	await assert.rejects(cold.call(post, input), { code: "MODEL_RETIRED", status: 410 });
	await assert.rejects(b.action("activate"), { code: "MODEL_RETIRED" });
	assert.notEqual((await cold.status()).state, "active");
	assert.equal(calls, 0);
});

test("provider retirement revokes only the matching active approval, even across an in-flight switch", async () => {
	const provider = fake();
	const f = fixture({ provider });
	await f.activate();
	const started = Promise.withResolvers(),
		delayed = Promise.withResolvers();
	const original = provider.generateObject;
	let calls = 0;
	provider.generateObject = (req) => {
		if (req.ability === "studio/model-test") return original(req);
		calls++;
		if (req.model === "one") {
			started.resolve();
			return delayed.promise;
		}
		throw { code: "MODEL_RETIRED", message: "SECRET" };
	};
	const first = f.call(post, input);
	await started.promise;
	await f.activate("two");
	delayed.reject({ code: "MODEL_RETIRED" });
	await assert.rejects(first, { code: "MODEL_RETIRED" });
	assert.equal((await f.status()).activeModel, "two");
	await assert.rejects(f.call(post, input), { code: "MODEL_RETIRED" });
	await assert.rejects(fixture({ provider }, f.settings).call(post, input));
	assert.equal(calls, 2);
});

test("a legacy disable vetoes SDK generation without modifying the original settings", async () => {
	const settings = store();
	const disabled = { enabled: false, model: null, overrides: {}, parameters: {} };
	await settings.compareAndSet("workers-ai", null, disabled);
	const sdk = { extensions: [writing], provider: fake({ id: "workers-ai" }) };
	const full = createPlugin({}, { sdk });
	await assert.rejects(
		full.routes["connections/enable"].handler({ settings, user: admin, input: { revision: null } }),
	);
	assert.deepEqual((await settings.getVersioned("workers-ai")).value, disabled);
});

test("a full install names the model whose approval a saved default would bring back", async () => {
	const settings = store();
	const ids = [defaultModel, "@cf/test/second"];
	const provider = fake({
		id: "workers-ai",
		listModels: async () => ({ models: ids.map((id) => model(id)), completeness: "complete" }),
	});
	const make = (extra) =>
		createPlugin({}, { sdk: { extensions: [writing], provider, ...extra } });
	let full = make();
	const call = (op = "", input = {}) =>
		full.routes["connections" + (op && "/" + op)].handler({ settings, user: admin, input });
	const act = async (op, input) => call(op, { revision: (await call()).revision, ...input });
	const choose = async (value) => {
		const { revision = null } = (await settings.getVersioned("workers-ai")) ?? {};
		await settings.compareAndSet("workers-ai", revision, { enabled: true, model: null, overrides: {}, parameters: {}, ...value });
	};
	const now = async () => {
		const { activeModel, pausedModel } = await call();
		return [activeModel, pausedModel];
	};
	assert.deepEqual(await now(), [null, null]);
	await act("enable");
	await act("select", { model: ids[0] });
	const { reviewedAt, reviewKey } = await act("review");
	await act("test", { reviewedAt, reviewKey, confirmed: true });
	// A passed test alone brings nothing back.
	await choose({ model: ids[1] });
	assert.deepEqual(await now(), [null, null]);
	await choose({});
	await act("activate");
	assert.deepEqual(await now(), [defaultModel, null]);
	await choose({ model: ids[1] });
	assert.deepEqual(await now(), [null, defaultModel]);
	await choose({ enabled: false });
	assert.deepEqual(await now(), [null, defaultModel]);
	// Reading it changed nothing, so the approval really does come back.
	await choose({});
	assert.deepEqual(await now(), [defaultModel, null]);
	// It's gone once it's turned off, once a new setup replaces it, or if the connection itself changed.
	await choose({ enabled: false });
	full = make({ provider: { ...provider, configRevision: "2" } });
	assert.deepEqual(await now(), [null, null]);
	full = make();
	await choose({ model: ids[1] });
	await act("enable");
	assert.deepEqual(await now(), [null, null]);
});

test("quota gates synthetic and approved calls, never receives content, and blocks drift during waits", async () => {
	let action = "allow",
		attempted = 0;
	const observed = [];
	const provider = fake();
	const generate = provider.generateObject;
	provider.generateObject = async (request) => {
		attempted++;
		return generate(request);
	};
	const f = fixture({
		provider,
		quota: async (req) => {
			observed.push(req);
			if (action === "deny") return { allow: false, retryAfterSeconds: 10 };
			if (action === "throw") throw new Error("secret");
			if (action === "change") provider.configRevision = "changed";
			return { allow: true };
		},
	});
	await f.activate();
	assert.equal(attempted, 1);
	assert.deepEqual(
		observed.map((r) => r.operation),
		["test"],
	);
	action = "deny";
	await assert.rejects(f.call(post, input), { status: 429 });
	action = "throw";
	await assert.rejects(f.call(post, input), { status: 503 });
	action = "change";
	await assert.rejects(f.call(post, input), { status: 409 });
	assert.equal(attempted, 1);
	assert.equal(observed.length, 4);
	assert.doesNotMatch(JSON.stringify(observed), /Hello|instructions|schema|Return the text/);
});

test("a retirement confirmed by a retest also blocks the same active selection", async () => {
	const provider = fake();
	const f = fixture({ provider });
	await f.activate();
	let calls = 0;
	provider.generateObject = async () => {
		calls++;
		throw { code: "MODEL_RETIRED" };
	};
	await assert.rejects(f.check(), { code: "MODEL_RETIRED" });
	await assert.rejects(f.call(post, input));
	assert.equal(calls, 1);
	assert.equal((await f.status()).activeModel, null);
});

test("a known retirement reached inside a quota check prevents the provider call", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 0, 1) });
	const retiresAt = Date.now() + 100;
	const f = fixture({
		provider: fake({
			async listModels() {
				return { models: [model("one", { retiresAt })], completeness: "complete" };
			},
		}),
		quota: async ({ operation }) => {
			if (operation === "generate") t.mock.timers.tick(100);
			return { allow: true };
		},
	});
	await f.activate();
	await assert.rejects(f.call(post, input), { code: "MODEL_RETIRED" });
	assert.equal((await f.status()).activeModel, null);
});

test("a transient provider error leaves the current verified profile active", async () => {
	const provider = fake();
	const f = fixture({ provider });
	await f.activate();
	provider.generateObject = async () => {
		throw { code: "TIMEOUT", message: "do not share" };
	};
	await assert.rejects(f.call(post, input), { code: "TIMEOUT", status: 504 });
	assert.equal((await f.status()).state, "active");
});

test("only sanitized synthetic outcomes are reported and malformed saved evidence fails closed", async () => {
	const events = [];
	const f = fixture({ onRun: (event) => events.push(event) });
	await f.activate();
	assert.equal(events.length, 1);
	assert.equal(events[0].ability, "studio/model-test");
	assert.equal(events[0].outcome, "success");
	assert.equal(events[0].mode, "test");
	assert.doesNotMatch(JSON.stringify(events), /Return a JSON|instructions|admin|executionProfile/);
	const key = "sdk-model-v1";
	const entry = JSON.parse(f.settings.entries.get(key));
	delete entry.value.active.grant;
	entry.value.lastTest.secret = "SECRET";
	f.settings.entries.set(key, JSON.stringify(entry));
	const status = await f.status();
	assert.equal(status.activeModel, null);
	assert.doesNotMatch(JSON.stringify(status), /SECRET/);
	await assert.rejects(f.call(post, input));
});

test("test reporting cannot turn a rejected candidate into success or disclose provider failures", async () => {
	const events = [];
	const f = fixture({
		provider: fake({
			async generateObject() {
				throw new Error("SECRET");
			},
		}),
		onRun(event) {
			events.push(event);
			throw new Error("SECRET");
		},
	});
	await assert.rejects(f.check(), { code: "PROVIDER_FAILED" });
	assert.equal(events.length, 1);
	assert.equal(events[0].outcome, "error");
	assert.equal(events[0].code, "PROVIDER_FAILED");
	assert.doesNotMatch(JSON.stringify(events), /SECRET|admin/);
	assert.equal((await f.status()).canActivate, false);
});

test("a queued approval with an invalid stored timestamp or actor cannot authorize dispatch", async () => {
	for (const change of [{ passed: false }, { actor: "" }, { at: null }, { grant: null }]) {
		const f = fixture();
		await f.activate();
		const key = "sdk-model-v1";
		const entry = JSON.parse(f.settings.entries.get(key));
		Object.assign(entry.value.active, change);
		f.settings.entries.set(key, JSON.stringify(entry));
		await assert.rejects(f.call(post, input));
	}
});

test("the final deadline check revokes approval if a model expires just after the asynchronous recheck", async (t) => {
	const { dispatchModel } = await import("../execution.mjs");
	t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 0, 1) });
	let calls = 0,
		revoked = 0;
	const provider = fake({
		async generateObject() {
			calls++;
		},
	});
	const state = {
		service: provider,
		model: model("one", { retiresAt: Date.now() + 10 }),
		async recheck() {
			t.mock.timers.tick(10);
		},
		async revoke() {
			revoked++;
		},
	};
	await assert.rejects(
		dispatchModel({ user: admin }, { provider }, state, { ability: writing.abilities[0], input, surface: "http" }),
		{ code: "MODEL_RETIRED" },
	);
	assert.equal(calls, 0);
	assert.equal(revoked, 1);
});

test("a quota hook that outlives its five-second budget fails closed without late dispatch", async (t) => {
	const waiting = Promise.withResolvers(),
		pending = Promise.withResolvers();
	let sent = 0;
	const f = fixture({
		provider: fake({
			async generateObject() {
				sent++;
				return { value: { ok: true } };
			},
		}),
		quota: async ({ operation, signal }) => {
			if (operation === "test") return { allow: true };
			waiting.resolve(signal);
			return pending.promise;
		},
	});
	await f.activate();
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const operation = f.call(post, input);
	const signal = await waiting.promise;
	t.mock.timers.tick(5000);
	await assert.rejects(operation, { status: 503 });
	assert.equal(signal.aborted, true);
	pending.resolve({ allow: true });
	await new Promise((resolve) => setImmediate(resolve));
	assert.equal(sent, 1);
});

test("retiring the active model leaves the already tested replacement visible and actionable after restart", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 0, 1) });
	const retiresAt = Date.now() + 100;
	let tests = 0;
	const provider = fake({
		async listModels() {
			return { models: [model("one", { retiresAt }), model("two")], completeness: "complete" };
		},
		async generateObject({ ability }) {
			assert.equal(ability, "studio/model-test");
			tests++;
			return { value: { ok: true } };
		},
	});
	const f = fixture({ provider });
	await f.activate("one");
	await f.check("two");
	const before = await f.status();
	assert.equal(before.activeModel, "one");
	assert.equal(before.candidate, "two");
	assert.equal(before.canActivate, true);
	t.mock.timers.tick(100);
	const cold = fixture({ provider }, f.settings);
	const state = await cold.status();
	assert.equal(state.revision, before.revision, "inspection is read-only");
	assert.equal(state.activeModel, null);
	assert.equal(state.candidate, "two");
	assert.equal(state.canActivate, true);
	assert.equal(state.state, "tested");
	assert.equal((await cold.status({ id: "someone", role: 50 })).canActivate, false);
	assert.equal((await cold.action("activate", { revision: state.revision })).activeModel, "two");
	assert.equal(tests, 2);
});

test("a retired candidate cannot hide a working approved model or offer activation", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 0, 1) });
	const retiresAt = Date.now() + 100;
	const f = fixture({
		provider: fake({
			async listModels() {
				return { models: [model("one"), model("two", { retiresAt })], completeness: "complete" };
			},
		}),
	});
	await f.activate("one");
	await f.check("two");
	t.mock.timers.tick(100);
	const state = await f.status();
	assert.equal(state.activeModel, "one");
	assert.equal(state.candidate, null);
	assert.equal(state.state, "active");
	assert.equal(state.canActivate, false);
	await assert.rejects(f.action("activate"), { code: "MODEL_RETIRED" });
	assert.equal((await f.status()).activeModel, "one");
});

test("late retirement follows a retested grant from candidate to active and leaves the next candidate intact", async () => {
	const provider = fake();
	const first = fixture({ provider });
	await first.activate("one");
	await first.check("two");
	const second = fixture({ provider }, first.settings);
	const started = Promise.withResolvers();
	const pending = Promise.withResolvers();
	const generate = provider.generateObject;
	let calls = 0;
	provider.generateObject = (req) => {
		calls++;
		if (calls === 1) {
			started.resolve();
			return pending.promise;
		}
		return generate(req);
	};
	const { reviewKey, reviewedAt } = await first.action("review");
	const retest = first.action("test", { reviewKey, reviewedAt, confirmed: true });
	await started.promise;
	assert.equal((await second.action("activate")).activeModel, "two");
	await second.check("one");
	pending.reject({ code: "MODEL_RETIRED" });
	await assert.rejects(retest, { code: "MODEL_RETIRED" });

	const cold = fixture({ provider }, first.settings);
	const after = await cold.status();
	assert.equal(after.activeModel, null);
	assert.equal(after.candidate, "one");
	assert.equal(after.canActivate, true);
	assert.equal(after.lastTest.model, "one");
	await assert.rejects(cold.call(post, input));
	assert.equal((await cold.action("activate")).activeModel, "one");
	assert.equal(calls, 2, "only the retest and the new candidate's test can dispatch");
});

test("only an omitted inspector permits testing without inspection", async () => {
	const provider = fake();
	const state = await fixture({ provider }).status();
	assert.equal(state.inspection.services[0].reason, "inspection-unavailable");
	assert.equal(state.ready, true);
	for (const inspectConnection of [null, false, 0, "", {}]) {
		const site = fixture({ provider, inspectConnection });
		const report = await site.status();
		assert.equal(report.inspection.services[0].reason, "inspection-failed");
		assert.equal(report.ready, false);
		await assert.rejects(site.action("enable"));
	}
});

test("a rejected inspector fails closed without leaking an unhandled provider error", async () => {
	const provider = fake();
	const site = fixture({ provider });
	await site.activate();
	let attempts = 0;
	provider.generateObject = provider.listModels = () => {
		attempts++;
		throw new Error("unexpected call");
	};
	for (const inspectConnection of [
		async () => {
			throw new Error("PRIVATE_DIAGNOSTIC");
		},
		() => ({
			then(_resolve, reject) {
				reject(new Error("PRIVATE_DIAGNOSTIC"));
			},
		}),
		async () => ({ transport: "fake", services: [{ id: provider.id, status: "detected" }] }),
	]) {
		const faulty = fixture({ provider, inspectConnection }, site.settings);
		const state = await faulty.status();
		assert.equal(state.inspection.services[0].reason, "inspection-failed");
		assert.equal(state.ready, false);
		assert.equal(state.activeModel, null);
		assert.doesNotMatch(JSON.stringify(state), /PRIVATE_DIAGNOSTIC/);
		await assert.rejects(faulty.call(post, input));
		await assert.rejects(faulty.action("discover"));
	}
	// An unobserved provider rejection would fail the Node test on the next turn.
	await new Promise((resolve) => setImmediate(resolve));
	assert.equal(attempts, 0);
});
