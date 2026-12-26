import assert from "node:assert/strict";
import test from "node:test";
import { bindAbility } from "emdash-studio/client";
import { admin, fake, fixture, input, modelName } from "./sdk-fixture.mjs";

const versions = { protocolVersion: 1, contractVersion: 1 };
const bind = () => bindAbility(modelName, versions);
const changed = { code: "REVIEW_CHANGED" };
const incompatible = { code: "CLIENT_INCOMPATIBLE" };
const url = "/_emdash/api/plugins/model-studio/playground/" + modelName;

async function mount(t) {
	const calls = [];
	const provider = fake();
	const f = fixture({ provider });
	await f.activate();
	const generate = t.mock.method(provider, "generateObject");
	const app = { calls, generate, user: admin, transform: (value) => value };
	t.mock.method(globalThis, "fetch", async (path, init) => {
		calls.push(path);
		assert.ok([url + "/review", url + "/run"].includes(path), path);
		const req = new Request("https://site.test" + path, init);
		assert.equal(req.headers.get("X-EmDash-Request"), "1");
		assert.equal(req.method, "POST");
		assert.equal(req.credentials, "same-origin");
		let data;
		try {
			data = await f.call(
				path.slice("/_emdash/api/plugins/model-studio/".length),
				await req.json(),
				app.user,
				req,
			);
		} catch (error) {
			return Response.json(
				{ success: false, error: { code: error.code, message: error.message } },
				{ status: error.status || 500 },
			);
		}
		return Response.json({ success: true, data: await app.transform(data) });
	});
	return app;
}

test("the client consumes one current review before dispatch and never retries", async (t) => {
	const { calls, generate } = await mount(t);
	const handle = bind();
	const approved = await handle.review(input);
	const first = handle.runReviewed(approved, { ...input });
	await assert.rejects(handle.runReviewed(approved, input), changed);
	assert.deepEqual((await first).result, { text: "OK" });
	assert.deepEqual(calls, [url + "/review", url + "/run"]);
	assert.equal(generate.mock.callCount(), 1);
	await assert.rejects(handle.runReviewed(approved, input), changed);
});

test("changed, edited back, foreign, mutated and switched-account confirmations do not run", async (t) => {
	const app = await mount(t);
	const handle = bind();
	const doc = { ...input };
	const first = await handle.review(doc);
	doc.text += "!";
	await assert.rejects(handle.runReviewed(first, doc), changed);
	await assert.rejects(handle.runReviewed(first, input), changed);
	const second = await handle.review(input);
	handle.invalidate();
	await assert.rejects(handle.runReviewed(second, input), changed);
	const third = await handle.review(input);
	await assert.rejects(bind().runReviewed(third, input), changed);
	assert.throws(() => {
		third.input.text = "anything";
	}, TypeError);
	app.user = { ...admin, id: "other" };
	await assert.rejects(handle.runReviewed(third, input), changed);
	assert.equal(app.generate.mock.callCount(), 0);
});

test("invalidate rejects both late successes and errors even if the network ignores abort", async (t) => {
	const app = await mount(t);
	for (const ok of [true, false]) {
		const gate = Promise.withResolvers();
		const started = Promise.withResolvers();
		app.transform = () => {
			started.resolve();
			return gate.promise;
		};
		const handle = bind();
		const pending = handle.review(input);
		await started.promise;
		handle.invalidate();
		ok ? gate.resolve({}) : gate.reject(new Error("never display this raw error"));
		await assert.rejects(pending, changed);
	}
	assert.equal(app.generate.mock.callCount(), 0);
});

test("missing and mismatched response versions are incompatible without fallback", async (t) => {
	const app = await mount(t);
	const handle = bind();
	for (const field of ["name", "protocolVersion", "contractVersion", "extensionVersion"]) {
		app.transform = (value) => ({ ...value, [field]: undefined });
		await assert.rejects(handle.review(input), incompatible);
	}
	app.transform = (value) =>
		value.meta ? { ...value, meta: { ...value.meta, extensionVersion: "2.0.0" } } : value;
	await assert.rejects(handle.runReviewed(await handle.review(input), input), incompatible);
	assert.equal(app.generate.mock.callCount(), 1);
	assert.equal(app.calls.length, 6);
	assert.throws(() => bindAbility("../other", versions), incompatible);
	assert.throws(() => bindAbility(modelName, { protocolVersion: 2, contractVersion: 1 }), incompatible);
});

test("comparison preserves omissions, nested values and array order, ignoring object key order", async (t) => {
	const original = { foo: { on: false, count: 0 }, items: [1, 2] };
	const calls = [];
	t.mock.method(globalThis, "fetch", async (path, init) => {
		calls.push(path);
		const metadata = { name: modelName, ...versions, extensionVersion: "1.0.0" };
		const data = path.endsWith("/review")
			? { ...metadata, input: JSON.parse(init.body).input, reviewKey: "x".repeat(64), reviewedAt: Date.now() }
			: { ok: true, result: {}, meta: metadata };
		return Response.json({ success: true, data });
	});
	const handle = bind();
	for (const value of [
		{ foo: { count: 0 }, items: [1, 2] },
		{ ...original, items: [2, 1] },
		{ ...original, foo: { on: true, count: 0 } },
	]) {
		await assert.rejects(handle.runReviewed(await handle.review(original), value), changed);
	}
	await handle.runReviewed(await handle.review(original), { items: [1, 2], foo: { count: 0, on: false } });
	assert.equal(calls.filter((url) => url.endsWith("/run")).length, 1);
});

test("a lost EmDash role is distinct from a provider denial and never gets a retry", async (t) => {
	const app = await mount(t);
	const handle = bind();
	const review = await handle.review(input);
	app.user = { id: "admin", role: 40 };
	await assert.rejects(handle.runReviewed(review, input), { status: 403, code: "PERMISSION_DENIED" });
	assert.equal(app.generate.mock.callCount(), 0);
});
