import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { isFormSafe, validateDraft, parseDraft, sample } from "../form.mjs";

const input = z.strictObject({
	title: z.string().min(1).max(10),
	visibility: z.enum(["yes", "no"]).default("no"),
	options: z.strictObject({ draft: z.boolean().default(false), count: z.number().int().min(0).default(0) }),
});
const schema = z.toJSONSchema(input, { target: "draft-7", io: "input" });
test("forms and JSON preserve omitted defaults, false, zero, and explicit empty values", () => {
	const draft = { title: "T", options: {} };
	assert.deepEqual(parseDraft(JSON.stringify(draft)), draft);
	assert.equal(isFormSafe(schema, draft), true);
	assert.equal(isFormSafe(schema, { ...draft, options: { secret: true } }), false);
	assert.equal(isFormSafe(schema, { ...draft, options: null }), false);
	assert.equal(isFormSafe(schema, { ...draft, visibility: "unknown" }), false);
	assert.throws(() => parseDraft("{"), /JSON/);
	for (const value of [
		draft,
		{ ...draft, options: { draft: false, count: 0 } },
		{ ...draft, visibility: "yes" },
	]) {
		assert.equal(validateDraft(schema, value), null);
		assert.equal(input.safeParse(value).success, true);
	}
	assert.equal(validateDraft(schema, { ...draft, options: { count: -1 } }).path, "options.count");
	assert.equal(validateDraft(schema, { ...draft, options: { extra: 0 } }).path, "options.extra");
	assert.equal(validateDraft(schema, { ...draft, title: "" }).path, "title");
	assert.equal(validateDraft(schema, { ...draft, title: "more than ten" }).path, "title");
	assert.equal(validateDraft(schema, {}).path, "title");
	assert.equal(validateDraft(schema, { ...draft, options: { count: "0" } }).path, "options.count");
	assert.equal(schema.properties.options.properties.count.default, 0);
	assert.equal(schema.properties.options.properties.draft.default, false);
	assert.deepEqual(sample(schema), { title: "Example", options: {} });
});
test("arrays and unsupported layouts stay editable as JSON with indexed error paths", () => {
	const nested = z.toJSONSchema(z.strictObject({ items: z.array(input).min(1) }), {
		target: "draft-7",
		io: "input",
	});
	assert.equal(isFormSafe(nested, {}), false);
	const good = { title: "One", options: {} };
	assert.equal(validateDraft(nested, { items: [good, { ...good, title: 0 }] }).path, "items[1].title");
	assert.equal(validateDraft(nested, { items: [] }).path, "items");
	assert.equal(validateDraft(nested, { items: [good] }), null);
	assert.equal(validateDraft(nested, { items: "bad" }).path, "items");
	assert.equal(validateDraft(nested, null).path, "input");
});

test("nullable wire types keep local type checking, bounds and the precise nested path", () => {
	const shape = z.strictObject({
		rows: z.array(
			z.strictObject({
				enabled: z.boolean().nullable(),
				count: z.int().min(0).nullable(),
				more: z.strictObject({ note: z.string().min(3) }).nullable(),
			}),
		),
	});
	const schema = z.toJSONSchema(shape, { target: "draft-7", io: "input" });
	const good = { enabled: null, count: null, more: null };
	for (const [value, badPath] of [
		[good, null],
		[{ enabled: false, count: 0, more: { note: "abc" } }, null],
		[{ ...good, enabled: "false" }, "rows[1].enabled"],
		[{ ...good, enabled: 0 }, "rows[1].enabled"],
		[{ ...good, count: -1 }, "rows[1].count"],
		[{ ...good, more: { note: "" } }, "rows[1].more.note"],
		[{ ...good, more: { note: "abc", extra: true } }, "rows[1].more.extra"],
	]) {
		const input = { rows: [good, value] };
		const problem = validateDraft(schema, input);
		assert.equal(problem?.path ?? null, badPath);
		assert.equal(!problem, shape.safeParse(input).success);
	}
});

test("synthetic API payloads satisfy the writing extension and bounded scalar lengths", async () => {
	const { faq } = await import("../examples/writing-tools/studio.mjs");
	for (const shape of [
		faq.input,
		z.strictObject({ code: z.string().length(2) }),
		z.strictObject({ note: z.string().min(30).max(31), tag: z.string().max(0) }),
	]) {
		const schema = z.toJSONSchema(shape, { target: "draft-7", io: "input" });
		const example = sample(schema);
		assert.equal(shape.safeParse(example).success, true);
		assert.equal(validateDraft(schema, example), null);
	}
	assert.doesNotMatch(JSON.stringify(sample(z.toJSONSchema(faq.input))), /museum|noon|dollars/i);
});

test("an untouched tick box counts as no, without inventing any other answer", async () => {
	const { completeDraft } = await import("../form.mjs");
	const schema = {
		type: "object",
		required: ["live", "group", "text"],
		properties: {
			live: { type: "boolean" },
			later: { type: "boolean" },
			text: { type: "string" },
			group: { type: "object", required: ["on"], properties: { on: { type: "boolean" }, n: { type: "number" } } },
			extra: { type: "object", required: ["on"], properties: { on: { type: "boolean" } } },
		},
	};
	assert.deepEqual(completeDraft(schema, {}), { live: false, group: { on: false } });
	assert.deepEqual(completeDraft(schema, { live: true, extra: {}, text: "" }), {
		live: true,
		text: "",
		group: { on: false },
		extra: { on: false },
	});
	assert.deepEqual(completeDraft(schema, null), null);
});
