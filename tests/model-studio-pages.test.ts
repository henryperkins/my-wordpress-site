import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readLakefrontPage, readLakefrontPageIntelligence, readLakefrontPostIntelligence } from "../src/lib/model-studio-pages.ts";
import { buildCheck, extractFields, makeEntry } from "../plugins/emdash-studio/site-intelligence-core.mjs";
import { readPage } from "../plugins/emdash-studio/page-metadata.mjs";

const seed = JSON.parse(readFileSync(new URL("../seed/seed.json", import.meta.url), "utf8"));
const fieldDefinitions = seed.collections.find((collection) => collection.slug === "pages").fields;
function page(fields) {
	return readPage(
		{ fields, fieldDefinitions, revision: "page-1", readOnly: false },
		{ readContent: readLakefrontPage },
	);
}

test("all page layouts provide source text and heading checks, including the contact page’s title fallback", () => {
	const seen = new Set();
	for (const entry of seed.content.pages) {
		const data = { ...entry.data, slug: entry.slug };
		for (const block of data.content ?? []) seen.add(block._type);
		const report = page(data);
		assert.equal(report.draft.title, data.title);
		assert.ok(report.draft.body, entry.slug);
		assert.equal(report.headingIssue, undefined, entry.slug);
		assert.equal(report.targets.length, 2);
		assert.doesNotMatch(report.draft.body, /#enquiry|\/contact\?|r2:\/\//);
		if (entry.slug === "blog") {
			assert.match(report.notice, /introduction/);
			assert.ok(report.draft.body.includes(data.summary));
		}
		if (entry.slug === "services") assert.ok(report.draft.body.includes(data.content[3].services[0].description));
		if (entry.slug === "hosting") assert.ok(report.draft.body.includes(data.content[2].specs[0].title));
	}
	assert.deepEqual([...seen].sort(), seed.blockTypes.map((type) => type.slug).sort());
});

test("only allowlisted block text and repeater copy are sources, even with hidden layout data", () => {
	const privateValue = "DO_NOT_SEND";
	const data = {
		template: "blocks",
		title: "Our services",
		slug: "services",
		summary: privateValue,
		keywords: privateValue,
		"seo.title": privateValue,
		body: [{ _type: "block", children: [{ text: privateValue }] }],
		content: [
			{
				_type: "lf_hero",
				headline: "Find a service",
				_key: privateValue,
				primary_cta_url: privateValue,
				image: { alt: privateValue },
			},
			{
				_type: "lf_card_grid",
				cards: [{ title: "Local SEO", text: "Help visitors", link_url: privateValue, slug: privateValue }],
			},
			{
				_type: "lf_service_tabs",
				services: [{ name: "Migration", features: "Transfer | Check", image: privateValue }],
			},
			{
				_type: "lf_enquiry",
				lead: "Get in touch",
				subject: privateValue,
				notes_placeholder: privateValue,
				needs: privateValue,
			},
			{ _type: "unknown", headline: privateValue, text: privateValue },
			{ _type: "lf_hero", _version: 2, headline: privateValue },
			null,
		],
	};
	const report = page(data);
	assert.match(
		report.draft.body,
		/Find a service[\s\S]*Local SEO[\s\S]*Help visitors[\s\S]*Migration[\s\S]*Transfer[\s\S]*Get in touch/,
	);
	assert.doesNotMatch(JSON.stringify(report.draft), /DO_NOT_SEND/);
	assert.match(report.notice, /skipped/i);
	assert.equal(page({ ...data, content: [] }).draft.body, "");
	assert.match(page({ content: [{ _type: "lf_hero", headline: " " }] }).headingIssue, /headline/);
	assert.match(page({ ...data, slug: "blog" }).headingIssue, /second/);
});

test("switching block layouts leaves inactive copy out of the page preview", () => {
	const cards = [{ title: "Card", benefit: "Shorter waits" }];
	const split = { _type: "lf_split", headline: "About", no_photo: true, panel_title: "Status", panel_rows: "Ready" };
	const steps = { _type: "lf_steps", headline: "Steps", note: "First", list_title: "Tasks", steps: [{ title: "Check" }] };
	const tabs = { _type: "lf_service_tabs", label: "Services", services: [{ name: "Care" }] };
	const spec = { group: "Hosting", title: "Backup", tip_text: "Restore a copy" };
	const content = [
		{ _type: "lf_hero", headline: "Start", note: "Inactive CTA note" },
		{ _type: "lf_card_grid", layout: "columns", cards },
		{ _type: "lf_card_grid", layout: "rows", cards },
		split,
		steps,
		tabs,
		{ _type: "lf_spec_tabs", specs: [spec] },
	];
	const lines = (blocks) => page({ content: blocks }).draft.body.split("\n\n");
	assert.deepEqual(lines(content), ["Start", "Card", "Card", "About", "Steps", "Check", "Care", "Backup"]);
	const changed = [
		{ _type: "lf_card_grid", cards },
		{ ...split, night: true },
		{ ...steps, layout: "split" },
		{ ...tabs, services: [...tabs.services, { name: "Build" }] },
		{ _type: "lf_spec_tabs", specs: [{ ...spec, tip_label: "Info" }, { group: "Management" }] },
	];
	const visible = lines(changed);
	for (const label of ["Shorter waits", "Status", "Ready", "First", "Tasks", "Services", "Hosting", "Restore a copy"])
		assert.ok(visible.includes(label), label);
});

test("legal pages read only their Portable Text body and flag headings that disrupt the contents list", () => {
	const fields = { template: "legal", title: "Terms", content: [{ _type: "lf_hero", headline: "Do not send" }] };
	const heading = (style, text = "Section") => ({
		_type: "block",
		style,
		children: [{ _type: "span", text }],
		markDefs: [{ href: "secret" }],
	});
	const draft = (body) => page({ ...fields, body });
	const report = draft([heading("h2"), heading("h3", "Topic"), { _type: "image", alt: "secret" }]);
	assert.equal(report.draft.body, "## Section\n\n### Topic");
	assert.match(report.notice, /introduction/);
	assert.match(draft([heading("normal")]).headingIssue, /level 2/);
	assert.match(draft([heading("h1")]).headingIssue, /title/);
	assert.match(draft([heading("h2", " ")]).headingIssue, /empty/);
	assert.match(draft([heading("h2"), heading("h4")]).headingIssue, /level/);
	assert.equal(draft([]).draft.body, "");
});


test("site intelligence keeps block, repeater and field locations and active layout copy only", () => {
	const services = seed.content.pages.find((entry) => entry.slug === "services");
	const report = readLakefrontPageIntelligence(services.data, { slug: "services" });
	const match = report.passages.find((passage) => passage.text.includes("tailor app hosting"));
	assert.ok(match);
	assert.equal(match.location, "Block 5 · More ways we can help · Hosting and ongoing care");
	assert.equal(match.field, "cards[1].text");
	assert.equal(report.skipped, false);

	const cards = [{ title: "Card", text: "Visible", benefit: "Shorter waits" }];
	const split = { _type: "lf_split", headline: "About", no_photo: true, panel_title: "Status", panel_rows: "Ready" };
	const steps = { _type: "lf_steps", headline: "Steps", note: "First", list_title: "Tasks", steps: [{ title: "Check", text: "Now" }] };
	const tabs = { _type: "lf_service_tabs", label: "Services", services: [{ name: "Care", features: "Speed | Fast" }] };
	const spec = { group: "Hosting", title: "Backup", text: "Daily copy", tags: "Jetpack", tip_label: "Info", tip_text: "Restore a copy" };
	const content = [
		{ _type: "lf_hero", headline: "Start", note: "Inactive CTA note" },
		{ _type: "lf_card_grid", layout: "columns", cards },
		{ _type: "lf_card_grid", layout: "rows", cards },
		split,
		steps,
		tabs,
		{ _type: "lf_spec_tabs", specs: [spec] },
		{ _type: "unknown", headline: "Hidden" },
	];
	const hidden = readLakefrontPageIntelligence({ template: "blocks", content }, { slug: "test" });
	const texts = hidden.passages.map((passage) => passage.text);
	assert.deepEqual(texts, ["Start", "Card", "Visible", "Card", "Visible", "About", "Steps", "Check", "Now", "Care", "Speed | Fast", "Backup", "Daily copy", "Jetpack", "Restore a copy"]);
	assert.equal(hidden.skipped, true);
	assert.match(hidden.skippedDetails.join(" "), /Block 8/);
	const visible = readLakefrontPageIntelligence(
		{
			template: "blocks",
			content: [
				{ ...cards[0] && { _type: "lf_card_grid", cards }, _version: 1 },
				{ ...split, night: true },
				{ ...steps, layout: "split" },
				{ ...tabs, services: [...tabs.services, { name: "Build" }] },
				{ _type: "lf_spec_tabs", specs: [{ ...spec, group: "Hosting" }, { group: "Care", title: "Other" }] },
			],
		},
		{ slug: "test" },
	);
	const shown = visible.passages.map((passage) => passage.text);
	for (const value of ["Shorter waits", "Status", "Ready", "First", "Tasks", "Services", "Restore a copy"])
		assert.ok(shown.includes(value), value);
	assert.deepEqual(readLakefrontPageIntelligence({ template: "legal", body: [] }, { slug: "terms" }), {
		excluded: true,
	});
});

test("the Lakefront starter pages match the proposal table and evidence", async () => {
	const scope = {
		collection: "pages",
		locale: "en",
		fields: [
			{ key: "title", slug: "title", label: "Title", detailLabel: "Title" },
			{ key: "summary", slug: "summary", label: "Summary", detailLabel: "Summary" },
			{ key: "keywords", slug: "keywords", label: "Keywords", detailLabel: "Search keywords" },
		],
		description: "block pages in English",
		noun: "block pages",
		excludes: "Excludes legal pages and posts",
		compareWith: "Title, summary and search keywords",
	};
	const pages = seed.content.pages.filter((entry) => (entry.data.template ?? "blocks") !== "legal");
	const entries = pages.map((entry) => {
		const read = readLakefrontPageIntelligence(entry.data, { slug: entry.slug });
		assert.ok(!read.excluded);
		return makeEntry({
			id: entry.id,
			slug: entry.slug,
			label: entry.data.title,
			version: "Starter seed",
			fields: extractFields(entry.data, scope.fields),
			passages: read.passages,
			incomplete: read.skipped,
			skippedDetails: read.skippedDetails,
		});
	});
	const result = await buildCheck({
		phrase: "backups",
		entries,
		source: "example",
		sourceLabel: "Lakefront Digital sample content",
		scope,
		startedAt: "2026-12-18T00:00:00.000Z",
		checkedAt: "2026-12-18T00:00:01.000Z",
		total: entries.length,
	});
	assert.equal(entries.length, 8);
	assert.deepEqual(
		result.entries.map((item) => [item.label, item.copy.count, item.fields.title.state, item.fields.summary.state, item.fields.keywords.state]),
		[
			["Home", 3, "absent", "absent", "absent"],
			["Services", 2, "absent", "absent", "absent"],
			["Hosting", 1, "absent", "absent", "present"],
		],
	);
	assert.deepEqual(result.counts, { checked: 8, skipped: 0, incomplete: 0, matching: 3, mentions: 6 });
	assert.deepEqual(
		result.checked.filter((item) => !item.matched).map((item) => item.label),
		["Growth", "About", "Contact", "Website Consultation", "Guides to getting found online"],
	);
	const home = result.entries.find((item) => item.label === "Home");
	const panel = home.copy.passages.find((passage) => passage.field === "panel_rows");
	assert.equal(
		panel?.text,
		"Hosting | AWS\nBackups | Daily\nMonitoring | 24/7 alerts\nUptime target | 99.9%",
	);
	const services = result.entries.find((item) => item.label === "Services");
	assert.equal(services.copy.passages[0].field, "cards[1].text");
	assert.equal(services.copy.passages[1].location, "Block 4 · Services · A new WordPress site or store");
	assert.equal(services.copy.passages[1].field, "services[3].description");
	assert.match(services.copy.passages[1].text, /backups/);
	const hosting = result.entries.find((item) => item.label === "Hosting");
	assert.equal(hosting?.copy.passages[0].location, "Block 1 · Who looks after my site after launch? · Daily backups");
	assert.equal(hosting?.copy.passages[0].field, "steps[1].title");
	assert.equal(hosting?.copy.passages[0].text, "Daily backups");
	// The blog summary is checked only in its own field, not counted as page copy.
	const blog = entries.find((item) => item.id === "page-blog");
	assert.ok(!blog.passages.some((passage) => passage.text.includes(entrySummary(blog))));
	// Word forms stay distinct.
	const singular = await buildCheck({
		phrase: "backup",
		entries,
		source: "example",
		scope,
		startedAt: "2026-12-18T00:00:00.000Z",
	});
	assert.deepEqual(singular.entries.map((item) => [item.label, item.copy.count]), [["Hosting", 2]]);
	assert.deepEqual(singular.entries[0].copy.passages.map((item) => item.field), ["specs[6].title", "specs[6].text"]);
});

function entrySummary(entry) {
	return entry.fields.summary.value;
}

test("site intelligence link readers keep page links and Portable Text article copy and links", () => {
	const home = seed.content.pages.find((entry) => entry.slug === "home");
	const report = readLakefrontPageIntelligence(home.data, { slug: "home" });
	assert.ok(report.links?.some((link) => link.href === "/hosting" && link.field === "primary_cta_url"));
	const cards = [
		{ title: "Card", link_url: "/visible", link_label: "Go" },
		{ title: "No label", link_url: "/hidden-column" },
	];
	const columns = readLakefrontPageIntelligence(
		{ template: "blocks", content: [{ _type: "lf_card_grid", layout: "columns", cards }] },
		{ slug: "test" },
	);
	assert.deepEqual(
		columns.links?.map((link) => [link.href, link.field]),
		[["/visible", "cards[0].link_url"]],
	);
	const rows = readLakefrontPageIntelligence(
		{ template: "blocks", content: [{ _type: "lf_card_grid", layout: "rows", cards }] },
		{ slug: "test" },
	);
	assert.deepEqual(
		rows.links?.map((link) => link.href),
		["/visible"],
	);
	const enquiry = readLakefrontPageIntelligence(
		{
			template: "blocks",
			content: [
				{ _type: "lf_enquiry", aside: true, aside_items: [{ title: "Contact", url: "/contact" }] },
				{ _type: "lf_enquiry", aside: false, aside_items: [{ title: "Hidden", url: "/hidden" }] },
			],
		},
		{ slug: "test" },
	);
	assert.deepEqual(
		enquiry.links?.map((link) => [link.href, link.field]),
		[["/contact", "aside_items[0].url"]],
	);

	const post = seed.content.posts.find((entry) => entry.slug === "seo-content-strategy");
	const article = readLakefrontPostIntelligence(post.data, { slug: post.slug });
	assert.ok(article.passages.some((passage) => passage.location === "Excerpt" && passage.field === "excerpt"));
	assert.ok(
		article.passages.some(
			(passage) => passage.location.startsWith("Paragraph") && passage.text.includes("Keyword research"),
		),
	);
	assert.ok(article.links?.some((link) => link.href === "/blog/keyword-research" && link.field === "content"));
	assert.ok(article.passages.every((passage) => !passage.text.includes("DRAFT_ONLY")));
});
