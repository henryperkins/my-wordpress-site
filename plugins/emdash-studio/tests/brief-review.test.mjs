import assert from "node:assert/strict";
import test from "node:test";
import { portableTextToProsemirror } from "emdash";
import { bodyPreview, draftRequest, portableText, postLines, reviewedBody } from "../content.mjs";

const section =
	"## Check the form\r\n\r\n### On a phone\n- Open the page\n- Send a test\n1. Check the inbox\n2. Reply\nDone.";
const original = [
	{
		_type: "block",
		_key: "opening",
		style: "normal",
		markDefs: [{ _type: "link", _key: "link", href: "https://example.org/private" }],
		children: [
			{ _type: "span", _key: "text", text: "Existing link", marks: ["link", "strong"] },
			{ _type: "image", _key: "inline", alt: "Private caption" },
		],
	},
	{ _type: "image", _key: "photo", asset: { _ref: "private-id" } },
	{ _type: "custom", _key: "custom", data: { text: "Private data" } },
];

test("the preview and saved draft use the same headings, paragraphs and single-level lists", () => {
	const lines = [
		{ style: "h2", text: "Check the form" },
		{ style: "h3", text: "On a phone" },
		{ style: "normal", listItem: "bullet", level: 1, text: "Open the page" },
		{ style: "normal", listItem: "bullet", level: 1, text: "Send a test" },
		{ style: "normal", listItem: "number", level: 1, text: "Check the inbox" },
		{ style: "normal", listItem: "number", level: 1, text: "Reply" },
		{ style: "normal", text: "Done." },
	];
	assert.deepEqual(postLines(section), lines);
	const { data } = draftRequest({ titleField: "headline", bodyField: "story" }, { title: "Checks", body: section });
	const keys = new Set();
	assert.deepEqual(
		data.story.map(({ _type, _key, children, markDefs, listId, ...properties }) => {
			assert.equal(_type, "block");
			assert.deepEqual(markDefs, []);
			assert.equal(children.length, 1);
			assert.equal(children[0]._type, "span");
			assert.deepEqual(children[0].marks, []);
			assert.ok(_key && children[0]._key);
			if (properties.listItem === "number") assert.ok(listId);
			else assert.equal(listId, undefined);
			keys.add(_key).add(children[0]._key);
			return { ...properties, text: children[0].text };
		}),
		lines,
	);
	assert.equal(keys.size, lines.length * 2);
});

test("a new numbered list starts at one even when the draft ends in a legacy ordered list", () => {
	const legacy = portableText("1. Existing item\n2. Another").map(({ listId, ...block }) => block);
	const value = reviewedBody(legacy, "1. New step\n2. Next step", "append");
	const doc = portableTextToProsemirror(value);
	assert.deepEqual(
		doc.content.map((node) => [node.type, node.attrs.start, node.content.length]),
		[
			["orderedList", 1, 2],
			["orderedList", 1, 2],
		],
	);
	assert.deepEqual(
		bodyPreview(value).lines.map((line) => line.start),
		[1, undefined, 1, undefined],
	);
});

test("only supported line prefixes followed by text become formatting", () => {
	const literal = ["###", "-", "1.", "#### Heading", "##tag", "1.25", "-5 degrees", "2026. A year", "**Text**"];
	assert.deepEqual(
		postLines(" \r" + literal.join("\r") + "\r\n  "),
		literal.map((text) => ({ style: "normal", text })),
	);
	assert.deepEqual(portableText(" \n\t"), []);
});

test("body previews are bounded, include embedded objects in the counts and exclude their metadata", () => {
	const preview = bodyPreview(original);
	assert.equal(preview.lines[0].text, "Existing link");
	assert.equal(preview.blocks, 3);
	assert.equal(preview.embeds, 3);
	assert.doesNotMatch(JSON.stringify(preview), /private/i);
	const long = bodyPreview(portableText("📷".repeat(10_000)));
	assert.ok(long.truncated && long.lines[0].text.length < 16_000 && long.lines[0].text.isWellFormed());
	assert.equal(bodyPreview([original[1]]).blocks, 1);
	assert.equal(bodyPreview(null).blocks, 0);
});

test("append retains every original block, key, mark and embed without modifying the source", () => {
	const snapshot = structuredClone(original);
	const appended = reviewedBody(original, section, "append");
	assert.deepEqual(appended.slice(0, original.length), snapshot);
	assert.equal(appended[original.length].style, "h2");
	assert.equal(appended.length, original.length + 7);
	const replacement = reviewedBody(original, section, "replace");
	assert.equal(replacement.length, 7);
	assert.ok(replacement.every((block) => block._type === "block"));
	assert.notEqual(appended.at(-1)._key, replacement.at(-1)._key);
	assert.deepEqual(original, snapshot);
});

test("empty bodies accept insertion while unknown body values, modes and unsafe text fail closed", () => {
	for (const current of [null, []]) assert.equal(reviewedBody(current, "New text", "append").length, 1);
	for (const invalid of ["legacy text", undefined, {}, [null], [{}]]) {
		assert.equal(bodyPreview(invalid).supported, false);
		assert.equal(reviewedBody(invalid, "New text", "append"), null);
		assert.equal(reviewedBody(invalid, "New text", "replace"), null);
	}
	assert.equal(reviewedBody(original, "New text", "unknown"), null);
	for (const value of ["  ", "- <img src=x>", "### <script>alert(1)</script>", "a".repeat(16001)]) {
		assert.equal(reviewedBody(original, value, "append"), null);
		assert.equal(reviewedBody(original, value, "replace"), null);
	}
});
