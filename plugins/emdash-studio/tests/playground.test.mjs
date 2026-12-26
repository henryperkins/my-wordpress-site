import test from "node:test";
import assert from "node:assert/strict";
import { fixture, fake, admin, input, modelName, post, writing } from "./sdk-fixture.mjs";

const panel = "playground/" + modelName;
const run = panel + "/run";
const review = panel + "/review";
const versions = { protocolVersion: 1, contractVersion: 1 };
const editor = { id: "editor", role: 40 };
const confirm = ({ reviewKey, reviewedAt }, value = input) => ({
	mode: "live",
	input: value,
	confirmed: true,
	reviewKey,
	reviewedAt,
	...versions,
});

test("examples, local and mock runs never contact the provider or invoke a model", async () => {
	let calls = 0;
	const provider = fake({
		listModels() {
			calls++;
		},
		generateObject() {
			calls++;
		},
	});
	const f = fixture({ provider });
	const detail = await f.call(panel);
	assert.equal(detail.examples[0].id, "short");
	assert.equal(detail.live, false);
	for (const mode of ["example", "mock"]) {
		const { result, meta } = await f.call(run, { mode, exampleId: "short" });
		assert.deepEqual(result, { text: "fixture" });
		assert.equal(meta.mode, mode);
		assert.equal(meta.transport, null);
		assert.deepEqual(
			meta.stages.map((step) => step.status),
			["passed", mode === "example" ? "skipped" : "passed", "passed"],
		);
		await assert.rejects(f.call(run, { mode, exampleId: "short", input }));
		await assert.rejects(f.call(run, { mode, exampleId: "short" }, editor), { status: 403 });
	}
	assert.deepEqual((await f.call("playground/writing/local/run", { mode: "local", input }, editor)).result, input);
	await assert.rejects(f.call(run, { mode: "local", input }));
	await assert.rejects(f.call(panel, {}, editor), { status: 403 });
	assert.equal(calls, 0);
	assert.deepEqual(Object.keys(f.plugin.mcp.tools), ["writing__answer"]);
});

test("a reviewed run binds the normalized document, actor, operation, time and current contract", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 1, 1) });
	const calls = [],
		events = [];
	const provider = fake();
	const execute = provider.generateObject;
	provider.generateObject = async (args) => {
		calls.push(args);
		return { ...(await execute(args)), usage: { inputTokens: 0, secret: "SECRET" } };
	};
	const f = fixture({
		provider,
		onRun(event) {
			events.push(event);
			throw new Error("not a reason to retry");
		},
	});
	await f.activate();
	assert.equal(calls.length, 1);
	await assert.rejects(f.call(review, { input, ...versions, contractVersion: 2 }), {
		code: "CLIENT_INCOMPATIBLE",
	});
	await assert.rejects(f.call(review, { input }), { code: "CLIENT_INCOMPATIBLE" });
	const approved = await f.call(review, { input, ...versions });
	assert.equal(approved.model, "one");
	assert.equal(approved.name, modelName);
	assert.deepEqual(approved.input, input);
	assert.equal(approved.instructions, "Return the text.");
	await assert.rejects(f.call(run, confirm(approved, { text: "different" })), { code: "REVIEW_CHANGED" });
	await assert.rejects(f.call(run, confirm(approved), { ...admin, id: "other" }), { code: "REVIEW_CHANGED" });
	await assert.rejects(f.call(run, { ...confirm(approved), protocolVersion: 2 }), { code: "CLIENT_INCOMPATIBLE" });
	await assert.rejects(f.call(run, { ...confirm(approved), reviewKey: "a".repeat(64) }), { status: 409 });
	assert.equal(calls.length, 1);
	const { result, meta } = await f.call(run, confirm(approved));
	assert.deepEqual(result, { text: "OK" });
	assert.equal(meta.mode, "live");
	assert.equal(meta.contractVersion, 1);
	assert.equal(meta.transport, "fake");
	assert.deepEqual(meta.usage, { inputTokens: 0 });
	assert.equal(calls.length, 2);
	assert.equal(events.at(-1).outcome, "success");
	assert.doesNotMatch(JSON.stringify(events), /SECRET|Hello from|admin|instructions/);
	t.mock.timers.tick(300000);
	await assert.rejects(f.call(run, confirm(approved)), { status: 409 });
	assert.equal(calls.length, 2);
});

test("review stays local after cold start and an approval change blocks the old request", async () => {
	const warm = fixture();
	await warm.activate();
	const cold = fixture(
		{
			provider: fake({
				listModels() {
					assert.fail("unexpected discovery");
				},
			}),
		},
		warm.settings,
	);
	const r = await cold.call(review, { input, ...versions });
	await warm.activate("two");
	await assert.rejects(cold.call(run, confirm(r)), { code: "REVIEW_CHANGED" });
	assert.equal((await cold.call(review, { input, ...versions })).model, "two");
});

test("the same guards apply to previews and fixed examples, with no partial output on validation failures", async () => {
	const guarded = {
		...writing,
		abilities: [{ ...writing.abilities[0], canExecute: () => false }],
	};
	const f = fixture({ extensions: [guarded] });
	await assert.rejects(f.call(review, { input, ...versions }), { status: 403 });
	await assert.rejects(f.call(run, { mode: "mock", exampleId: "short" }), { status: 403 });
	const provider = fake();
	const broken = fixture({ provider });
	await broken.activate();
	provider.generateObject = async () => ({ value: { text: 42, other: "SECRET" } });
	const r = await broken.call(review, { input, ...versions });
	await assert.rejects(broken.call(run, confirm(r)), (error) => {
		assert.equal(error.code, "INVALID_OUTPUT");
		assert.equal(error.details.stage, "output");
		assert.doesNotMatch(JSON.stringify(error), /SECRET/);
		return true;
	});
});

test("oversized or cancelled calls make no request and quota identifies MCP separately", async () => {
	const surfaces = [];
	const f = fixture({
		quota: async ({ surface }) => {
			surfaces.push(surface);
			return { allow: true };
		},
	});
	await f.activate();
	const canceled = new AbortController();
	canceled.abort();
	await assert.rejects(
		f.call(post, input, admin, new Request("https://host.test/api", { signal: canceled.signal })),
		{ code: "ABORTED" },
	);
	await assert.rejects(f.call(post, { text: "😀".repeat(27000) }), { status: 413 });
	await f.call(post, input, admin, new Request("https://host.test/_emdash/api/mcp"));
	await f.call(post, input);
	assert.deepEqual(surfaces, ["settings", "mcp", "http"]);
});

test("the admin receives only its own permitted names and an opaque session boundary", async () => {
	const f = fixture();
	const mine = await f.call("playground", {}, editor);
	assert.equal(mine.canManage, false);
	assert.deepEqual(mine.allowed, ["writing/local"]);
	assert.equal(mine.identity.length, 64);
	assert.doesNotMatch(JSON.stringify(mine), /editor|fake|detected|model-test/);
	const full = await f.call("playground");
	assert.notEqual(mine.identity, full.identity);
	assert.equal(full.canManage, true);
	assert.equal(full.workflows, false);
	assert.deepEqual(full.allowed, [modelName, "writing/local"]);
	assert.equal(f.plugin.routes.playground.permission, "plugins:read");
	await assert.rejects(f.call("playground", {}, null), { status: 403 });
});
