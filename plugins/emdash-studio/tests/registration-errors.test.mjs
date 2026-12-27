import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { defineAbility, defineExtension, defineModelAbility } from "emdash-studio/sdk";
import { createTestStudio } from "emdash-studio/testing";
import { defineWorkflow } from "emdash-studio/workflows";
import { compileWorkflows } from "../workflows.mjs";

// A slip in a registration stops EmDash from starting, and the terminal is the only place that says why.
// Each message has to name the thing to change.
const time = {
	name: "bookshop/reading-time",
	contractVersion: 1,
	label: "Reading time",
	description: "Says how long a text takes to read.",
	permission: "plugins:read",
	input: z.strictObject({ text: z.string().min(1) }),
	output: z.strictObject({ minutes: z.number().int().min(1) }),
	execute: () => ({ minutes: 1 }),
};
const blurb = {
	name: "bookshop/shelf-blurb",
	contractVersion: 1,
	label: "Shelf blurb",
	description: "Writes a line for the shelf.",
	permission: "plugins:manage",
	model: "default",
	instructions: "Write one line.",
	input: z.strictObject({ notes: z.string().min(1) }),
	output: z.strictObject({ blurb: z.string() }),
	playground: {
		enabled: true,
		examples: [{ id: "lighthouse", label: "A novel", input: { notes: "A keeper" }, output: { blurb: "Quiet." } }],
	},
};
const shop = (abilities, more) =>
	defineExtension({ id: "bookshop", name: "Bookshop", version: "1.0.0", abilities, ...more });
const register = (changes, more) => () => createTestStudio({ extensions: [shop([defineAbility({ ...time, ...changes })], more)] });
const example = (output, input = { text: "Hi" }) => ({
	playground: { enabled: true, examples: [{ id: "short", label: "Short", input, output }] },
});

test("a registration that can't work names what to change", () => {
	for (const [run, message] of [
		[register({ name: "shop/reading-time" }), /“shop\/reading-time” must start with this extension’s id, “bookshop\/”/],
		[register({ label: "" }), /bookshop\/reading-time — add a label and a description/],
		[register({ contractVersion: 0 }), /contractVersion must be a whole number/],
		[register(example({ minutes: 0 })), /example “short” has an output that doesn’t fit the output schema \(minutes: /],
		[register(example({ minutes: 1 }, { txt: "Hi" })), /example “short” has an input that doesn’t fit the input schema \(.*txt/],
		[register({ execute: undefined }), /defineAbility needs an execute function/],
		[register({ input: z.object({ text: z.string() }) }), /bookshop\/reading-time — .* at input\. Use z\.strictObject\(\)/],
		[register({ input: z.string() }), /at input\. Use z\.strictObject\(\)/],
		[register({ input: z.strictObject({ text: z.string().trim() }) }), /at input\.text\. Checks such as \.refine\(\) and \.trim\(\)/],
		[register({ input: z.strictObject({ page: z.coerce.number() }) }), /at input\.page\. .*leave out z\.coerce/],
		[register({ input: z.strictObject({ on: z.date() }) }), /at input\.on\. Studio doesn’t support the type “date”/],
		[register({}, { version: "1" }), /bookshop — the version “1” must look like 1\.0\.0/],
		[register({}, { id: "Book Shop" }), /the id “Book Shop” must use lowercase letters/],
		[
			() => createTestStudio({ extensions: [shop([defineModelAbility({ ...blurb, permission: "plugins:read" })])] }),
			/defineModelAbility needs instructions, model: "default" and permission: "plugins:manage"/,
		],
	])
		assert.throws(run, message);
	assert.doesNotThrow(register({}));
});

test("a workflow that can't work names the step and what to change", () => {
	const reading = defineAbility(time);
	const shelf = defineModelAbility(blurb);
	const extensions = [shop([reading, shelf])];
	const header = {
		name: "bookshop/shelf-card",
		version: "1.0.0",
		label: "Shelf card",
		description: "Writes a card for the shelf.",
		input: z.strictObject({ notes: z.string().min(1) }),
		output: z.strictObject({ blurb: z.string() }),
	};
	const map = ({ input }) => input;
	const finish = ({ steps }) => steps.write;
	const card = (options = {}, more = {}) =>
		defineWorkflow({ ...header, ...more })
			.step("write", shelf, { map, fixture: "lighthouse", ...options })
			.finish(finish);
	const compile = (definition, lists = { models: [shelf] }) =>
		compileWorkflows({ extensions, workflows: { definitions: [definition()], ...lists } });
	for (const [run, message] of [
		[() => compile(() => card({ fixture: "lighthose" })), /step “write”\. bookshop\/shelf-blurb has no example called “lighthose”\. It has lighthouse/],
		[() => compile(card, {}), /step “write”\. Add bookshop\/shelf-blurb to workflows\.models/],
		[() => compile(card, { pure: [shelf], models: [] }), /bookshop\/shelf-blurb belongs in models, because it uses AI/],
		[() => card({ map: undefined }), /step “write”\. Add a map function/],
		[() => card({ if: () => true }), /step “write”\. Use \.when\(\) for a step with an if function/],
		[() => card({ skipReason: "Not needed." }), /Only a \.when\(\) step can have a skipReason/],
		[() => card({}, { version: "1" }), /bookshop\/shelf-card\. The version “1” must look like 1\.0\.0/],
		[() => card({}, { name: "shelf-card" }), /name “shelf-card”\. Use two parts/],
		[
			() => compile(() => card({}, { input: z.object({ notes: z.string() }) })),
			/Invalid workflow bookshop\/shelf-card\. .* at input\. Use z\.strictObject\(\)/,
		],
		[
			() => compile(() => card({}, { examples: [{ id: "one", label: "One", input: { note: "x" } }] })),
			/example “one”\. Its input doesn’t fit the input schema \(.*note/,
		],
	])
		assert.throws(run, message);
	assert.equal(compile(card).size, 1);
});
