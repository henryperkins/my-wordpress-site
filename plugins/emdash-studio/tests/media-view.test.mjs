import test from "node:test";
import assert from "node:assert/strict";
import {
	appendPage,
	assistantTranslator,
	classifyTurn,
	filterImages,
	parseFilters,
	ordinalOf,
	resolveSelection,
	summary,
} from "../media-view.mjs";
import { createPlugin } from "../index.mjs";

const row = (key, attrs = {}) => ({
	key,
	ref: "ref-" + key,
	filename: "steps.jpg",
	width: 800,
	height: 1200,
	alt: null,
	altState: "blank",
	...attrs,
});
const items = [
	row(1, { filename: "shore.jpg", caption: "Lake at dawn", width: 2100, height: 900 }),
	row(2, { caption: "Lake" }),
	row(3, { alt: "Water", altState: "present", filename: "lake-walk.webp", width: 1600, height: 1200 }),
	row(4, { height: null, altState: "unknown", caption: "LAKE" }),
	row(5),
	...Array.from({ length: 7 }, (_, i) => row(i + 6, { altState: "present", alt: "sky" })),
];
const initial = appendPage(undefined, { items, canInspect: true, nextRef: "next", moreAvailable: true });
test("production fallbacks format values once and preserve translated assistant messages", () => {
	const t = assistantTranslator({ _: (message) => message });
	const matches = filterImages(items, { terms: ["lake"], landscape: true }, t);
	assert.equal(summary(initial, matches, t), "2 matches · 12 checked · 1 unknown alt text. More images available.");
	assert.deepEqual(matches[0].reasons, ["Landscape, 2100 × 900", "Caption mentions lake"]);
	assert.equal(t("Only {field} is required.", { field: "Title" }), "Only Title is required.");
	const label = "Details for {filename}, result {position}";
	const values = { filename: "$&{position}.webp", position: 2 };
	assert.equal(t(label, values), "Details for $&{position}.webp, result 2");
	const translated = assistantTranslator({ _: (_, { filename, position }) => `Bild ${position} · ${filename}` });
	assert.equal(translated(label, values), "Bild 2 · $&{position}.webp");
});

test("only loaded records count", () => {
	assert.equal(filterImages(items, { blankAlt: true }).length, 3);
	assert.equal(filterImages(items, { terms: ["lake"] }).length, 4);
	const partial = summary(initial, []);
	assert.match(partial, /12/);
	assert.match(partial, /1 unknown/i);
	assert.match(partial, /more/i);
	assert.doesNotMatch(partial, /no images in the library/i);
	const end = appendPage(initial, {
		items: [items[0], row(13), row(14), row(15)],
		nextRef: null,
		moreAvailable: false,
	});
	assert.equal(end.items.length, 15);
	assert.equal(end.nextRef, null);
	assert.equal(end.moreAvailable, false);
	assert.equal(filterImages(end.items, { terms: ["koala"] }).length, 0);
	assert.match(summary({ ...end, moreAvailable: true }, []), /partial/i);
});
test("visible order governs selection", () => {
	const wide = filterImages(items, { terms: ["lake"], landscape: true });
	assert.equal(wide.length, 2);
	assert.match(wide[0].reasons.join(" "), /caption.*lake/i);
	assert.match(wide[1].reasons.join(" "), /filename.*lake/i);
	assert.match(wide[1].reasons.join(" "), /1600 × 1200/);
	assert.equal(resolveSelection(wide, 2), wide[1].ref);
	assert.equal(resolveSelection(wide, 3), null);
	assert.equal(resolveSelection(items, 5), items[4].ref);
	assert.equal(ordinalOf("Show me the second one."), 2);
	assert.equal(ordinalOf("the first or the second"), null);
	assert.equal(ordinalOf("example-02"), null);
});
test("filter replacements and explicit refinements", () => {
	const blank = parseFilters("Which have blank alt text?");
	assert.equal(filterImages(items, blank).length, 3);
	const fresh = parseFilters("Show landscape images about the lake from those 12.", blank);
	assert.equal(filterImages(items, fresh).length, 2);
	assert.equal(filterImages(items, parseFilters("Of those matches, only landscape", blank)).length, 1);
	assert.equal(filterImages(items, parseFilters("Find a landscape image for a post about the lake.")).length, 2);
	assert.equal(filterImages(items, parseFilters("Which ones don’t have alt text?")).length, 3);
});
test("mixed prompts stay local", async () => {
	for (const q of [
		"Show post fields and images",
		"Which fields are required and show media?",
		"List the schema and lake photos",
		"post fields and blank alt text",
	])
		assert.equal(classifyTurn(q, "fields"), "clarify");
	assert.equal(classifyTurn("What else can you tell me?", "media"), "clarify");
	assert.equal(classifyTurn("Which fields does a blog post have?", "media"), "fields");
	assert.equal(classifyTurn("Which ones are required?", "fields"), "fields");
	assert.equal(classifyTurn("Which have blank alt text?", "fields"), "filter");
	assert.equal(classifyTurn("Recent images", "fields"), "recent");
	assert.equal(classifyTurn("Show me the second one.", "media"), "details");
	assert.equal(classifyTurn("More images", "media"), "more");
	assert.equal(classifyTurn("Use this as my featured image.", "media"), "handoff");
	let connections = 0;
	const plugin = createPlugin(
		{},
		{
			assistant: {
				source: "example",
				connect() {
					connections++;
					throw Error();
				},
			},
			getAI: assert.fail,
		},
	);
	for (const q of [
		"Show post fields and images",
		"Review blank alt text",
		"Open the second photo",
		"Upload a new picture",
		"Show required fields and my uploads",
		"Show required fields and the second result",
		"Can I use it in a post field?",
		"Show the featured_image and alt_text fields",
	])
		assert.deepEqual(
			await plugin.routes["assistant/ask-ai"].handler({ user: { id: "editor", role: 50 }, input: { question: q } }),
			{ view: "unsupported" },
		);
	assert.equal(connections, 0);
});

test("a narrowing prompt can start a search without a previous list", () => {
	assert.equal(parseFilters("Only landscape images", null).landscape, true);
	assert.equal(classifyTurn("Which have unknown alt text?", "media"), "clarify");
	assert.equal(classifyTurn("What about those?", "media"), "clarify");
	assert.equal(classifyTurn("Show only lake photos", "fields"), "filter");
	assert.equal(classifyTurn("Show the next page of post fields and photos", "media"), "clarify");
	assert.equal(classifyTurn("Which are required fields and show the second one?", "media"), "clarify");
	assert.equal(classifyTurn("Show the pictures and the required schema", "fields"), "clarify");
	assert.match(summary(initial, [items[0]]), /^1 match ·/);
});

test("media references do not change topic or fetch a new page by accident", () => {
	for (const text of [
		"Show required fields and the second result",
		"Can I use it in a post field?",
		"What about the schema for those?",
		"Show the post fields for result #2",
		"List all fields and my pics",
		"Show the featured_image and alt_text fields",
	])
		assert.equal(classifyTurn(text, "media"), "clarify", text);
	for (const text of [
		"Show more details for the second one",
		"What about the second one?",
		"Tell me more about image #3",
	])
		assert.equal(classifyTurn(text, "media"), "details", text);
	for (const text of ["More images", "Show me more", "Next page please", "Show the next batch of photos"])
		assert.equal(classifyTurn(text, "media"), "more", text);
	assert.equal(classifyTurn("Tell me more about that", "media"), "clarify");
	assert.equal(classifyTurn("Show landscape images about the lake from those 12.", "media"), "filter");
	assert.equal(classifyTurn("Which post fields are required?", "media"), "fields");
});
