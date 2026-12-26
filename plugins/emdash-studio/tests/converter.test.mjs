import assert from "node:assert/strict";
import test from "node:test";
import { conversionPolicy } from "../conversion.mjs";
import { independentConverter } from "../examples/independent-converter.mjs";
import { admin, fixture } from "./sdk-fixture.mjs";

const ctx = { user: admin, request: new Request("https://example.test/admin") };
const input = { html: "<title>Full document</title><article>Noon</article>", selector: "article" };

async function site(quota) {
	const { converter, calls } = independentConverter();
	let grant;
	const policy = conversionPolicy({ converter, quota }, async () => grant);
	async function approve() {
		grant = { source: await policy.identity(), enabled: true, revision: crypto.randomUUID() };
	}
	return {
		converter,
		calls,
		policy,
		approve,
		disable: () => {
			grant = undefined;
		},
	};
}

test("a portable converter needs separate enablement, explicit whole-source review and a fresh grant", async (t) => {
	t.mock.method(globalThis, "fetch", () => {
		throw new Error("unexpected network");
	});
	const quotas = [];
	const f = await site(async (event) => {
		quotas.push(event);
		return { allow: true };
	});
	const { run, review } = f.policy;
	await assert.rejects(run(ctx, input, "http"), { status: 403 });
	await assert.rejects(review(ctx, input), { status: 403 });
	await f.approve();
	await assert.rejects(run({ user: { id: "reader", role: 40 } }, input, "http"), { status: 403 });
	await assert.rejects(run(ctx, input, "mcp"), { status: 403 });
	await assert.rejects(run(ctx, input, "playground"), { status: 409 });
	const proposal = await review(ctx, input);
	assert.equal(proposal.input.html, input.html);
	assert.equal(proposal.input.format, "markdown");
	assert.equal(proposal.gateway, null);
	assert.equal(proposal.converter, f.converter.name);
	assert.match(proposal.instructions, /whole document/i);
	const approved = { ...proposal, confirmed: true };
	await assert.rejects(
		run(ctx, { ...input, html: input.html.replace("Full", "Different") }, "playground", approved),
		{ status: 409 },
	);
	assert.equal(quotas.length, 0);
	assert.equal(f.calls.length, 0);
	assert.deepEqual(await run(ctx, input, "playground", approved), {
		format: "markdown",
		content: "Noon",
		tokens: 0,
	});
	assert.deepEqual(await run(ctx, { html: input.html, format: "text" }, "http"), {
		format: "text",
		content: "Noon",
		tokens: 0,
	});
	assert.deepEqual(
		f.calls.map((r) => r.selector),
		["article", "auto"],
	);
	assert.equal(f.calls[0].html, input.html);
	assert.deepEqual(
		quotas.map((r) => r.operation),
		["convert", "convert"],
	);
	assert.doesNotMatch(JSON.stringify(quotas), /Full document|Noon/);
	await f.approve();
	await assert.rejects(run(ctx, input, "playground", approved), { status: 409 });
	f.converter.configRevision = "changed";
	await assert.rejects(run(ctx, input, "http"), { status: 403 });
	assert.equal(f.calls.length, 2);
	assert.equal(globalThis.fetch.mock.callCount(), 0);
});

test("conversion rejects invalid inputs, wrong formats, unexpected result keys and oversized content", async () => {
	const f = await site();
	await f.approve();
	for (const invalid of [
		{ html: " " },
		{ html: "a".repeat(32001) },
		{ ...input, format: "html" },
		{ ...input, selector: "body" },
		{ ...input, url: "https://example.test" },
	])
		await assert.rejects(f.policy.run(ctx, invalid, "http"), { code: "INVALID_INPUT" });
	assert.equal(f.calls.length, 0);
	for (const result of [
		{ format: "text", content: "wrong" },
		{ format: "markdown", content: "", tokens: 1 },
		{ format: "markdown", content: "Noon", tokens: -1 },
		{ format: "markdown", content: "Noon", private: "secret" },
		{ format: "markdown", content: "ü".repeat(33000) },
	]) {
		f.converter.convert = async () => result;
		await assert.rejects(f.policy.run(ctx, input, "http"), { code: "INVALID_OUTPUT" });
	}
});

test("revoking the conversion grant during quota prevents dispatch and adds no public route or tool", async () => {
	const f = await site(async () => {
		f.disable();
		return { allow: true };
	});
	await f.approve();
	await assert.rejects(f.policy.run(ctx, input, "http"), { status: 403 });
	assert.equal(f.calls.length, 0);
	const { plugin } = fixture({ converter: f.converter });
	assert.doesNotMatch(
		[...Object.keys(plugin.routes), ...Object.keys(plugin.mcp.tools)].join(" "),
		/convert|preview-html|markdown/,
	);
});
