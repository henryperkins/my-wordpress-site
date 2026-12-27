import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { z } from "zod";
import { answerHTML, answerSummary, answerText, describeAnswer } from "../answer-text.mjs";
import { accessNote, filterCatalog, groupCatalog, originOf, ownAbilities, usesAI } from "../catalog-view.mjs";
import { completeDraft, draftProblem, parseDraft, requestLimit, roomFor, tooLong, validateDraft, wouldReplace } from "../form.mjs";
import { createPlugin } from "../index.mjs";
import { aiUse, explainFailure, inputNeeds, skipText, stateText, stepText } from "../run-words.mjs";
import { placeSearch, readPlace } from "../studio-location.mjs";
import { aiState } from "../status-words.mjs";
import { clearFinished, closeEntry, dropEntry, openEntry, visitLimit } from "../visit-log.mjs";

const json = (type, io = "output") => z.toJSONSchema(type, { target: "draft-7", io });

test("addresses name a place, survive a round trip and keep every old link working", () => {
	const nowhere = { view: "overview", page: null, ability: null, workflow: null };
	assert.deepEqual(readPlace(""), nowhere);
	assert.deepEqual(readPlace("?studioView=unknown&ability=../../etc&studioPage=%3Cb%3E"), nowhere);
	assert.deepEqual(readPlace("?studioView=playground&ability=writing%2Fcount-words"), {
		...nowhere,
		view: "playground",
		ability: "writing/count-words",
	});
	assert.deepEqual(readPlace("?studioView=workflows"), { ...nowhere, view: "workflows" });
	assert.deepEqual(readPlace("?studioView=connections"), { ...nowhere, view: "settings", page: "ai" });
	assert.deepEqual(readPlace("?studioView=abilities"), { ...nowhere, view: "playground" });
	const shared = "?studioPreview=fff9ee-34251f&previewPage=%2Fabout";
	assert.deepEqual(readPlace(shared), { ...nowhere, view: "tools", page: "theme" });

	for (const place of [
		nowhere,
		{ ...nowhere, view: "tools", ability: "writing/count-words" },
		{ ...nowhere, view: "workflows", workflow: "briefs/faq-brief" },
		{ ...nowhere, view: "settings", page: "ai" },
	])
		assert.deepEqual(readPlace(placeSearch("", place)), place);
	assert.equal(placeSearch("?locale=en&studioView=runs", nowhere), "?locale=en");
	// A shared preview belongs to the theme tool. Going anywhere else lets go of it.
	assert.match(placeSearch(shared, { view: "tools", page: "theme" }), /studioPreview=fff9ee-34251f/);
	assert.equal(placeSearch(shared, { view: "runs" }), "?studioView=runs");
});

const listed = (name, label, extra = {}) => ({
	name,
	label,
	description: "Works on text.",
	permission: "plugins:read",
	kind: "local",
	extension: name.split("/")[0],
	extensionName: name.split("/")[0].toUpperCase(),
	extensionVersion: "1.0.0",
	...extra,
});

test("the catalog always says where something comes from, and finds it", () => {
	const items = [
		listed("products/summarize", "Summarize", { kind: "model", permission: "plugins:manage" }),
		listed("documents/summarize", "Summarize"),
		{ name: "studio/generate-post", label: "Generate post", description: "Draft", permission: "plugins:manage" },
		{ name: "studio/get-theme", label: "Get theme", description: "Read", permission: "plugins:read" },
		{ name: "site/count", label: "Count", description: "Counts", permission: "content:read" },
	];
	assert.deepEqual(
		groupCatalog(items).map(({ key, name, note, items }) => [key, name, note, items.length]),
		[
			["products", "PRODUCTS", "version 1.0.0", 1],
			["documents", "DOCUMENTS", "version 1.0.0", 1],
			["this-site", "This site", "registered without an extension", 1],
			["studio", "Model Studio", "built in", 2],
		],
	);
	const names = (filter) => filterCatalog(items, filter).map((item) => item.name);
	assert.deepEqual(names({ query: "  summarize documents " }), ["documents/summarize"]);
	assert.deepEqual(names({ query: "PRODUCTS" }), ["products/summarize"]);
	assert.deepEqual(names({ origin: "studio" }), ["studio/generate-post", "studio/get-theme"]);
	assert.deepEqual(names({ ai: "yes" }), ["products/summarize", "studio/generate-post"]);
	// Nothing says whether an ability registered without an extension calls AI.
	assert.equal(usesAI(items[4]), null);
	assert.deepEqual(names({ ai: "no" }), ["documents/summarize", "studio/get-theme"]);
	assert.equal(accessNote("plugins:manage"), "Administrators");
	assert.equal(accessNote("plugins:read"), "Editors and administrators");
	assert.equal(accessNote("content:read"), "Needs the content:read permission");
	assert.equal(originOf(items[0]).key, "products");
	// Two extensions with one name are told apart by their ID, even when a filter leaves only one of them.
	const twins = [listed("acme/sum", "Sum", { extensionName: "Tools" }), listed("other/sum", "Sum", { extensionName: "Tools" })];
	assert.deepEqual(groupCatalog(twins).map(({ name }) => name), ["Tools (acme)", "Tools (other)"]);
	assert.deepEqual(groupCatalog([twins[1]], twins).map(({ name }) => name), ["Tools (other)"]);
	assert.equal(originOf(twins[0], twins).name, "Tools (acme)");
	assert.equal(originOf(twins[0], [twins[0]]).name, "Tools");
});

const faqs = z.strictObject({
	page_words: z.number().int().meta({ title: "words on the page" }),
	suggestions: z
		.array(z.strictObject({ question: z.string(), answer: z.string() }))
		.nullable()
		.meta({ title: "FAQs" }),
	answer_words: z.number().int().meta({ title: "words in the answers" }),
});

test("any answer reads as text, in the order its developer gave", () => {
	const value = {
		answer_words: 12,
		page_words: 1400,
		suggestions: [
			{ question: "Is it free?", answer: "Yes. It lasts 30 minutes." },
			{ question: "<b>Then?</b>", answer: "Everything else is quoted & billed." },
		],
	};
	const blocks = describeAnswer(json(faqs), value);
	assert.deepEqual(
		blocks.map(({ kind, label }) => [kind, label]),
		[["figure", undefined], ["entries", "FAQs"], ["figure", undefined]],
	);
	assert.equal(
		answerText(blocks),
		"1,400 words on the page\n\nFAQs\n\nIs it free?\nYes. It lasts 30 minutes.\n\n<b>Then?</b>\nEverything else is quoted & billed.\n\n12 words in the answers",
	);
	const html = answerHTML([{ ...blocks[1], label: undefined }]);
	assert.equal(
		html,
		"<h3>Is it free?</h3><p>Yes. It lasts 30 minutes.</p><h3>&lt;b&gt;Then?&lt;/b&gt;</h3><p>Everything else is quoted &amp; billed.</p>",
	);
	assert.equal(answerSummary(json(faqs), value), "1,400 words on the page");
	assert.equal(answerText(describeAnswer(json(faqs), { ...value, suggestions: null })).includes("FAQs: None"), true);
});

test("an answer is never blank, whatever its shape or its missing titles", () => {
	const plain = (type, value) => answerText(describeAnswer(json(type), value));
	assert.equal(plain(z.strictObject({ text: z.string() }), { text: "First.\n\nSecond." }), "First.\n\nSecond.");
	assert.equal(plain(z.strictObject({ words: z.number() }), { words: 4 }), "Words: 4");
	assert.equal(
		plain(z.strictObject({ is_ready: z.boolean(), tags: z.array(z.string()) }), { is_ready: false, tags: ["a", "b"] }),
		"Is ready: No\n\nTags\n- a\n- b",
	);
	assert.equal(plain(z.strictObject({ tags: z.array(z.string()), note: z.string() }), { tags: [], note: "" }), "Tags: None\n\nNote: Empty");
	assert.equal(plain(z.strictObject({}), {}), "No answer to show.");
	const nested = z.strictObject({
		page: z.strictObject({ heading: z.string(), size: z.strictObject({ words: z.number() }) }),
	});
	assert.equal(
		plain(nested, { page: { heading: "Hours", size: { words: 3 } } }),
		"Page\n\nHeading: Hours\n\nSize\n\nWords: 3",
	);
	const rows = z.strictObject({ items: z.array(z.strictObject({ sku: z.string(), stock: z.number(), live: z.boolean() })) });
	// A list that is the whole answer needs a heading only if its developer gave it a real one.
	const one = [{ sku: "A-1", stock: 2, live: true }];
	assert.equal(plain(rows, { items: one }), "Sku: A-1\nStock: 2\nLive: Yes");
	assert.equal(plain(rows, { items: [] }), "Items: None");
	const titled = z.strictObject({ items: rows.shape.items.meta({ title: "Stock" }) });
	assert.equal(plain(titled, { items: one }), "Stock\n\nSku: A-1\nStock: 2\nLive: Yes");
	let deep = "end";
	for (let i = 0; i < 12; i++) deep = { deep };
	assert.match(answerText(describeAnswer({}, deep)), /"deep"/);
	// Fields a schema doesn't mention still show.
	assert.equal(answerText(describeAnswer({ type: "object" }, { extra_note: "Kept" })), "Kept");
});

test("every error the server can raise explains itself and says what to do", () => {
	const root = new URL("../", import.meta.url);
	const codes = new Set();
	for (const file of readdirSync(root).filter((name) => name.endsWith(".mjs") && name !== "run-words.mjs"))
		for (const [, code] of readFileSync(new URL(file, root), "utf8").matchAll(
			/(?:fail|StudioError|clientError|providerError|PluginRouteError)\(\s*(?:\{ code: )?"([A-Z_]+)"|code: "([A-Z_]+)"/g,
		))
			if (code) codes.add(code);
	for (const code of ["OUTCOME_UNKNOWN", "WAIT_EXHAUSTED", "RUNNER_STOPPED", "CLAIM_STRANDED", "BUDGET_EXCEEDED", "WORKFLOW_FAILED"])
		codes.add(code);
	assert.ok(codes.size > 35, "found " + codes.size);
	const unexplained = [...codes].filter((code) => !explainFailure(code).known);
	assert.deepEqual(unexplained, []);
	for (const code of codes) {
		const { text, next } = explainFailure(code);
		assert.ok(text.length > 20 && next.length > 5, code);
		assert.doesNotMatch(text + next, /could not continue|[A-Z]{3,}_/, code);
	}
	assert.match(explainFailure("INVALID_OUTPUT").text, /may have been charged/);
	assert.match(explainFailure("OUTCOME_UNKNOWN").next, /before running it again/);
	assert.equal(explainFailure("SOMETHING_NEW").known, false);
	const crash = (options) => explainFailure("EXTENSION_FAILED", { origin: "Products", ...options });
	assert.match(crash({ diagnostics: "below" }).next, /^Copy the diagnostics below and send them to the developer of Products\.$/);
	// Where there's nothing to copy, the code is on the page instead.
	assert.match(crash().next, /send the code below to the developer of Products/i);
	assert.deepEqual([crash().code, crash({ diagnostics: "run" }).code], ["EXTENSION_FAILED", null]);
	// A bad answer is only AI's fault, and only costs money, when AI gave it.
	assert.doesNotMatch(explainFailure("INVALID_OUTPUT", { ai: false }).text, /AI|charged/);
	assert.match(explainFailure("INVALID_INPUT", { step: true }).text, /this step was given/);
	// Reloading clears what's typed, so nothing may promise it's still there afterwards.
	assert.deepEqual([explainFailure("PLAN_CHANGED").clears, explainFailure("TIMEOUT").clears], [true, false]);
});

test("an answer keeps figures and labels as they were written", () => {
	const text = (output, value) => answerText(describeAnswer(json(output), value));
	const record = z.strictObject({ year: z.number(), zip: z.number(), words: z.number().meta({ title: "words" }) });
	assert.equal(text(record, { year: 2026, zip: 60601, words: 1234 }), "Year: 2026\n\nZip: 60601\n\n1,234 words");
	// Without a heading of its own, each part of an item needs its label.
	const pairs = z.strictObject({ changes: z.array(z.strictObject({ before: z.string(), after: z.string() })) });
	const shown = text(pairs, { changes: [{ before: "Old", after: "New" }] });
	assert.match(shown, /Before: Old\nAfter: New/);
});

test("a number is shown and copied exactly as it is", () => {
	const schema = json(z.strictObject({ n: z.number(), words: z.number().meta({ title: "words on the page" }) }));
	const text = (n) => answerText(describeAnswer(schema, { n, words: 1 })).split("\n")[0];
	for (const [value, shown] of [
		[4e-7, "0.0000004"],
		[-1.25e-9, "-0.00000000125"],
		[1234.56789012, "1234.56789012"],
		[0.1 + 0.2, "0.30000000000000004"],
		[9007199254740991, "9007199254740991"],
		[0, "0"],
		[1e21, "1e+21"],
		[5e-324, "5e-324"],
	]) {
		assert.equal(text(value), "N: " + shown);
		assert.equal(Number(shown), value);
	}
	const count = (words) => answerText(describeAnswer(schema, { n: 1, words })).split("\n").at(-1);
	assert.equal(count(1234567.25), "1,234,567.25 words on the page");
	assert.equal(count(-1234), "-1,234 words on the page");
});

test("text that's too long names the field to shorten, and by how much", () => {
	const schema = json(z.strictObject({ title: z.string(), parts: z.array(z.strictObject({ text: z.string() })) }), "input");
	const draft = (text) => ({ title: "Hello", parts: [{ text: "Short" }, { text }] });
	assert.equal(draftProblem(schema, draft("a".repeat(5000))), null);
	assert.equal(tooLong(schema, draft("a".repeat(5000))), null);
	for (const letter of ["a", "é", "\n"]) {
		const text = letter.repeat(100_000);
		const { path, message } = draftProblem(schema, draft(text));
		assert.equal(path, "parts[1].text");
		const cut = Number(message.match(/Shorten it by about ([\d,]+) characters\./)[1].replaceAll(",", ""));
		assert.equal(draftProblem(schema, draft(text.slice(cut))), null);
	}
	// The field's own limit is the better one to name. A missing field isn't what pasting did wrong.
	const short = json(z.strictObject({ title: z.string(), text: z.string().max(200) }), "input");
	const pasted = "a".repeat(100_000);
	assert.match(tooLong(short, { title: "Hello", text: pasted }).message, /^Use at most 200 characters\.$/);
	assert.equal(tooLong(short, { text: pasted }).path, "text");
	// A draft keeps text it can't send yet, so nothing typed disappears.
	assert.deepEqual(parseDraft(JSON.stringify({ text: pasted })), { text: pasted });
});

test("an input may fill the whole request, down to the last byte", () => {
	const schema = json(z.strictObject({ text: z.string() }), "input");
	const live = { mode: "live", confirmed: true, reviewedAt: Date.now(), reviewKey: "0".repeat(64), protocolVersion: 1, contractVersion: 1 };
	for (const rest of [{ mode: "local" }, live]) {
		const size = (input) => Buffer.byteLength(JSON.stringify({ ...rest, input }));
		const most = "a".repeat(requestLimit - size({ text: "" }));
		assert.equal(size({ text: most }), requestLimit);
		assert.equal(draftProblem(schema, { text: most }, roomFor(rest)), null);
		assert.match(draftProblem(schema, { text: most + "a" }, roomFor(rest)).message, /Shorten it by about 1 character\.$/);
	}
});

test("a draft that can't be sent is still somebody's draft", () => {
	const schema = json(z.strictObject({ text: z.string() }), "input");
	const deep = "[".repeat(60) + "]".repeat(60);
	for (const raw of ['{"text":1e999}', '{"text":' + deep + "}", '{"text": "Half a'])
		assert.equal(wouldReplace(raw, { text: "Example" }, schema), true, raw);
	assert.equal(wouldReplace("  ", { text: "Example" }, schema), false);
});

test("Model Studio's own abilities are known by name, and no others are taken for them", () => {
	const found = [];
	createPlugin({}, { registerAbilities: (registry) => found.push(...registry.list()) });
	assert.deepEqual(found.map(({ name }) => name).sort(), [...ownAbilities.keys()].sort());
	for (const item of found) {
		assert.equal(originOf(item).note, "built in");
		// Only the ones that write something call a model.
		assert.equal(usesAI(item), /^studio\/(generate|suggest)-/.test(item.name), item.name);
	}
	for (const name of ["studio/summarize", "studio/generate-poem", "studio/get-weather"]) {
		assert.equal(usesAI({ name }), null, name);
		assert.equal(originOf({ name }).name, "This site", name);
	}
});

test("a form sends what it shows, and names the field that's wrong", () => {
	const schema = json(
		z.strictObject({
			text: z.string().min(1).max(20000),
			remove_links: z.boolean().default(true),
			loud: z.boolean(),
			note: z.boolean().optional(),
			extra: z.strictObject({ tone: z.string().min(3) }).optional(),
		}),
		"input",
	);
	// A box that's on until someone turns it off sends true. One nobody has touched and may leave out isn't sent.
	assert.deepEqual(completeDraft(schema, { text: "Hi" }), { text: "Hi", remove_links: true, loud: false });
	assert.deepEqual(completeDraft(schema, { text: "Hi", remove_links: false }).remove_links, false);
	const problem = (value) => validateDraft(schema, value);
	assert.deepEqual(problem({ text: "", loud: true }), { path: "text", message: "This field is required." });
	assert.deepEqual(problem({ loud: true }), { path: "text", message: "This field is required." });
	assert.equal(problem({ txt: "Hi", loud: true }).path, "txt");
	assert.match(problem({ txt: "Hi", loud: true }).message, /Did you mean “text”\?/);
	assert.match(problem({ text: "x".repeat(20001), loud: true }).message, /at most 20,000 characters/);
	assert.throws(() => parseDraft('{"text": "Hi"'), /isn’t valid JSON yet\. .*(position|end|line)/i);
	assert.equal(wouldReplace('{"text":""}', { text: "New" }), false);
	assert.equal(wouldReplace('{"text":"New"}', { text: "New" }), false);
	assert.equal(wouldReplace('{"text":"Mine"}', { text: "New" }), true);
	assert.equal(wouldReplace('{"text":', { text: "New" }), true);
	// A box nobody touched, or a default the server filled in, isn't something they typed.
	const boxed = json(z.strictObject({ text: z.string(), links: z.boolean(), limit: z.int().default(3) }), "input");
	assert.equal(wouldReplace('{"text":"Mine"}', { text: "Mine", links: false, limit: 3 }, boxed), false);
	assert.equal(wouldReplace('{"text":"Mine","limit":4}', { text: "Mine", links: false, limit: 3 }, boxed), true);
	// Nobody has to fill in an optional field, so its message says how to leave it out.
	const note = json(z.strictObject({ note: z.string().min(1).optional(), title: z.string().min(1) }), "input");
	assert.match(validateDraft(note, { note: "", title: "A" }).message, /^Enter at least 1 character, or leave this out\.$/);
	assert.equal(validateDraft(note, { title: "" }).message, "This field is required.");
});

const manifest = {
	steps: [
		{ id: "page", kind: "local", label: "Count words", ability: "a/count", conditional: false },
		{ id: "draft", kind: "model", label: "Draft FAQs", ability: "a/draft", conditional: true },
		{ id: "polish", kind: "model", label: "Polish", ability: "a/polish", conditional: true, summary: "Polish the draft.", skipReason: "The draft was already short." },
	],
};

test("whether AI was used comes from the whole run, never from one skipped step", () => {
	const run = (...steps) => ({ steps });
	const count = { id: "page", status: "passed" };
	const skipped = (id) => ({ id, status: "skipped" });
	assert.equal(aiUse(manifest, run(count, skipped("draft"), skipped("polish"))), "none");
	assert.equal(aiUse(manifest, run(count, skipped("draft"), { id: "polish", status: "passed", delivery: "responded" })), "real");
	assert.equal(aiUse(manifest, run(count, { id: "draft", status: "fixture", fixture: { id: "x" } }, skipped("polish"))), "saved");
	assert.equal(aiUse(manifest, run(count, { id: "draft", status: "failed", delivery: "unknown" })), "real");
	assert.equal(aiUse(manifest, run(count, { id: "draft", status: "failed", delivery: "not_sent" })), "none");
	assert.equal(aiUse(manifest, run(count, { id: "draft", status: "failed", attempts: 1 })), "real");
});

test("steps, skipped steps and needs have words, with or without the developer's own", () => {
	const abilities = [{ name: "a/count", description: "Counts the words in some text." }];
	assert.equal(stepText(manifest.steps[0], abilities), "Counts the words in some text.");
	assert.equal(stepText(manifest.steps[1], abilities), "Draft FAQs");
	assert.equal(stepText(manifest.steps[2], abilities), "Polish the draft.");
	assert.equal(skipText(manifest.steps[1]), "Not needed this time.");
	assert.equal(skipText(manifest.steps[2]), "The draft was already short.");
	const input = json(
		z.strictObject({
			page_text: z.string().min(20).max(16000),
			tone: z.enum(["plain", "warm"]).optional(),
			limit: z.number().int().min(1).max(5),
		}),
		"input",
	);
	assert.deepEqual(inputNeeds(input), [
		"Page text, 20 to 16,000 characters",
		"Tone, optional: plain or warm",
		"Limit, from 1 to 5",
	]);
	assert.equal(stateText("waiting_review"), "Waiting for you");
	assert.equal(stateText("outcome_unknown"), "Not sure if it finished");
	assert.equal(stateText("brand_new"), "Brand new");
});

test("shared AI always has one next step, and a test belongs to whoever ran it", () => {
	const ai = { provider: "Acme", ready: true, defaultModel: "one", candidate: "one" };
	assert.equal(aiState(undefined), "checking");
	assert.equal(aiState(undefined, new Error("Offline")), "unreachable");
	assert.equal(aiState(ai), "untested");
	assert.equal(aiState({ ...ai, state: "tested", canActivate: true }), "tested");
	assert.equal(aiState({ ...ai, state: "tested", canActivate: false }), "theirs");
	assert.equal(aiState({ ...ai, activeModel: "one" }), "on");
	assert.equal(aiState({ ...ai, activeModel: "one", switchedOff: true }), "off");
	assert.equal(aiState({ ...ai, defaultModel: null, candidate: null }), "choose");
});

test("this visit keeps twenty runs in memory and never an approval", () => {
	let list = [];
	for (let i = 0; i < visitLimit + 5; i++) {
		if (i) list = closeEntry(list, "v" + (i - 1), { state: "succeeded" });
		list = openEntry(list, { id: "v" + i, kind: "ability", name: "a/b", mode: "local" });
	}
	assert.equal(list.length, visitLimit + 1);
	assert.equal(list.at(-1).id, "v4");
	assert.equal(list[0].id, "v24");
	assert.equal(list[0].state, "running");
	const secret = "f".repeat(64);
	list = closeEntry(list, "v24", {
		state: "succeeded",
		result: { words: 4 },
		reviewKey: secret,
		admissionId: secret,
		approval: { reviewKey: secret },
		meta: { runId: "r", elapsed: 3, stages: [], reviewKey: secret },
		error: undefined,
	});
	assert.deepEqual(list[0].result, { words: 4 });
	assert.equal(list[0].meta.runId, "r");
	assert.ok(!JSON.stringify(list).includes(secret));
	// A late answer for a run that was canceled or cleared changes nothing.
	const before = dropEntry(list, "v24");
	assert.equal(closeEntry(before, "v24", { state: "succeeded", result: "late" }), before);
	list = closeEntry(openEntry(before, { id: "v25", kind: "ability", name: "a/b", mode: "live" }), "v25", { state: "canceled" });
	assert.equal(closeEntry(list, "v25", { state: "succeeded", result: "late" }), list);
	// Clearing the list keeps whatever is still on its way. Its answer may already be paid for.
	const going = openEntry(list, { id: "live", kind: "ability", name: "a/b", mode: "live" });
	assert.ok(going.length > 1 && clearFinished(going).every((entry) => entry.state === "running"));
	assert.ok(clearFinished(going).some((entry) => entry.id === "live"));
	// Runs that start and finish meanwhile never push it out, and its answer isn't the first to go afterwards.
	for (const newer of [visitLimit - 1, visitLimit, visitLimit + 1]) {
		let runs = openEntry([], { id: "slow", kind: "ability", name: "a/b", mode: "live" });
		for (let i = 0; i < newer; i++) {
			runs = openEntry(runs, { id: "n" + i, kind: "ability", name: "a/c", mode: "local" });
			runs = closeEntry(runs, "n" + i, { state: "succeeded" });
		}
		assert.equal(runs.at(-1).state, "running");
		assert.equal(runs.length, Math.min(newer, visitLimit) + 1);
		runs = closeEntry(runs, "slow", { state: "succeeded", result: { text: "Paid for" } });
		assert.equal(runs.length, Math.min(newer + 1, visitLimit));
		assert.deepEqual(runs.filter((entry) => entry.id === "slow").map((entry) => entry.result), [{ text: "Paid for" }]);
		runs = closeEntry(openEntry(runs, { id: "next", kind: "ability", name: "a/c", mode: "local" }), "next", { state: "succeeded" });
		assert.ok(runs.some((entry) => entry.id === "slow"));
	}
	// Stored runs are read from the server each time, so only their reference may be kept.
	assert.throws(() => openEntry([], { id: "x", kind: "background", input: { text: "private" } }));
});
