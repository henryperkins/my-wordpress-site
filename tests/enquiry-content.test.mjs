import test from "node:test";
import assert from "node:assert/strict";
import { prepareJourney } from "../scripts/journey/content.mjs";
import { enquiryAction, enquiryBlocks, projectIntroductions } from "../src/lib/enquiry-content.ts";
import { projectOrigin, pageOrigin, projectTopic, projectHref } from "../src/lib/enquiry-journey.ts";
import seed from "../seed/seed.json" with { type: "json" };
import copy from "../seed/enquiry-copy.json" with { type: "json" };
import design from "../.impeccable/design.json" with { type: "json" };

const { data } = prepareJourney(seed, "problems");
const blocks = slug => data.content.pages.find(p => p.slug === slug).data.content;
const path = slug => slug === "home" ? "/" : "/" + slug;
const render = slug => enquiryBlocks(path(slug), blocks(slug));

test("service cover previews use the released questions, copy and destinations", () => {
	const cards = render("home").find(block => block.anchor_id === "services").cards;
	const website = cards.find(card => card.icon === "layout-template");
	const growth = cards.find(card => card.icon === "chart-column");
	const cover = design.components.find(sample => sample.name === "Service Cover").html;
	for (const text of [website.title, website.text, website.link_label, website.link_url]) {
		assert.ok(cover.includes(text), text);
	}
	const actions = design.components.find(sample => sample.refersTo === "growth-cover-actions").html;
	const destinations = [...actions.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map(match => match[1]);
	assert.deepEqual(destinations, [projectHref("marketing"), growth.link_url]);
	assert.ok(actions.includes(growth.link_label));
});

test("the released presentation retains CMS objects, destinations, illustration and form routing", () => {
	const source = structuredClone(data);
	const header = data.menus.find(m => m.name === "header_cta").items[0];
	assert.deepEqual(enquiryAction(header), header);
	const previous = { ...header, label: "Book a consultation", url: "/consultation#enquiry" };
	assert.deepEqual(enquiryAction(previous), { ...previous, label: "Request a consultation" });
	const home = render("home");
	assert.deepEqual(home[0], blocks("home")[0]);
	assert.equal(home[0].primary_cta_label, copy.button);
	assert.equal(home[0].note, "Alex, our AI assistant, can help draft your message.");
	assert.equal(home.find(row => row._type === "lf_steps").cta_label, copy.consultation);
	assert.equal(home[1].cards[2].link_url, projectHref("hosting", "app"));
	assert.equal(render("hosting").find(row => row.anchor_id === "apps").cta_url, home[1].cards[2].link_url);
	const tabs = render("services").find(row => row._type === "lf_service_tabs");
	for (const service of tabs.services) {
		assert.equal(service.primary_cta_url, projectHref(service.slug));
		assert.equal(service.secondary_cta_label, service.slug === "performance" ? copy.alex.invitations.performance : copy.consultation);
	}
	for (const slug of ["contact", "consultation"]) {
		const getForm = rows => rows.find(row => row._type === "lf_enquiry");
		const form = getForm(render(slug));
		const original = getForm(blocks(slug));
		const kind = slug === "contact" ? "project" : "consultation";
		for (const [key, value] of Object.entries(copy.confirmations[kind])) assert.equal(form[key], value);
		for (const key of ["subject", "anchor_id", "needs", "show_website", "timeline_options", "platform_options", "show_phone", "footnote", "submit_label"]) {
			assert.deepEqual(form[key], original[key]);
		}
	}
	assert.deepEqual(data, source);
	for (const slug of ["home", "hosting", "services", "contact", "consultation"]) {
		assert.deepEqual(enquiryBlocks(path(slug), render(slug)), render(slug));
	}
});

test("the longer consultation lines shorten only while that wording is unchanged", () => {
	const summary = blocks("consultation").find(row => row._key === "consultation-summary");
	const form = blocks("consultation").find(row => row._key === "consultation-form");
	const tips = blocks("consultation").find(row => row._key === "consultation-tips");
	const previousSummary = { ...summary, intro: "Your first consultation is a free conversation about your site and goals. Everything after that is quoted: website analysis, business planning, recommendations for your goals and a growth roadmap." };
	assert.equal(enquiryBlocks("/consultation", [previousSummary])[0].intro, summary.intro);
	// The list of quoted work follows this line, so it has to introduce it.
	assert.match(summary.intro, /free 30-minute conversation.*After that, we can quote for:$/);
	const editedSummary = { ...previousSummary, intro: "An editor’s introduction" };
	assert.equal(enquiryBlocks("/consultation", [editedSummary])[0].intro, editedSummary.intro);
	const previousForm = { ...form, headline: "Start with a free first consultation" };
	assert.equal(enquiryBlocks("/consultation", [previousForm])[0].headline, form.headline);
	const editedForm = { ...previousForm, headline: "An editor’s heading" };
	assert.equal(enquiryBlocks("/consultation", [editedForm])[0].headline, editedForm.headline);
	const previousTips = {
		...tips,
		eyebrow: "What helps the conversation",
		steps: [{ title: "Know your audience", text: "Know who you want the site to reach." }],
	};
	const [shortTips] = enquiryBlocks("/consultation", [previousTips]);
	assert.equal(shortTips.eyebrow, "");
	assert.equal(shortTips.steps.find(step => step.title === "Know your audience").text, "Name the people you want to reach.");
	const editedTips = { ...previousTips, eyebrow: "Bring these notes", steps: previousTips.steps.map(step => step.title === "Know your audience" ? { ...step, text: "Who buys from you." } : step) };
	assert.deepEqual(enquiryBlocks("/consultation", [editedTips])[0], editedTips);
});

test("editorial changes, redirected links, other paths and block versions win over earlier wording", () => {
	const earlier = prepareJourney(seed, "home").data;
	const [hero] = earlier.content.pages.find(page => page.slug === "home").data.content;
	assert.deepEqual(enquiryBlocks("/", [hero]), [{ ...hero, primary_cta_label: copy.button, lead: copy.homepage, note: "" }]);
	for (const edit of [{ _version: 2 }, { _key: "new" }, { primary_cta_url: "/contact" }]) {
		const item = { ...hero, ...edit };
		assert.deepEqual(enquiryBlocks("/", [item]), [item]);
	}
	assert.deepEqual(enquiryBlocks("/article", [hero]), [hero]);
	const updated = { ...hero, lead: "An updated introduction", primary_cta_label: "Contact us" };
	assert.deepEqual(enquiryBlocks("/", [updated]), [updated]);
	for (const item of [{ label: "Meet Henry", url: "/consultation#enquiry" }, { label: copy.previous.consultation, url: "/different" }]) {
		assert.deepEqual(enquiryAction(item), item);
	}
	const altered = { ...blocks("contact").find(block => block._key === "contact-form"), headline: "An editor’s title", lead: "New lead", success_text: "Updated instructions" };
	const [form] = enquiryBlocks("/contact/", [altered]);
	assert.deepEqual(projectIntroductions(form).general, [altered.headline, altered.lead]);
	assert.equal(form.success_text, altered.success_text);
	assert.equal(form.success_title, altered.success_title);
});

test("an app or store hint is an exact, service-bound URL value only", () => {
	for (const [key, hint] of [["wordpress", "store"], ["hosting", "app"]]) {
		assert.equal(projectHref(key, hint), `/contact?service=${key}&context=${hint}#enquiry`);
		assert.deepEqual(projectOrigin(new URLSearchParams({ service: key, context: hint })), { service: key, context: hint });
		assert.equal(projectTopic([key], hint), hint);
		assert.equal(projectTopic([key, "seo"], hint), "general");
		assert.equal(projectTopic([], hint), "general");
	}
	for (const value of ["context=app", "service=invalid&context=store", "service=wordpress&service=hosting&context=app"]) {
		const origin = projectOrigin(new URLSearchParams(value));
		assert.equal(projectHref(origin.service, origin.context), "/contact#enquiry");
	}
	for (const value of ["app", "store&next=outside", "STORE", "store%20", "__proto__", "store&context=app"]) {
		const origin = projectOrigin(new URLSearchParams("service=wordpress&context=" + encodeURIComponent(value)));
		assert.equal(origin.context, undefined);
	}
	assert.equal(projectOrigin(new URLSearchParams("service=hosting&context=app&context=app")).context, undefined);
	assert.equal(projectTopic(["prototype"]), "general");
	assert.equal(projectTopic(["social"]), "general");
	assert.equal(projectTopic(["seo"], "app"), "seo");
	assert.equal(projectHref("performance", "store"), "/contact?service=performance#enquiry");
	assert.deepEqual(pageOrigin("/hosting", "e-commerce"), { service: "wordpress", context: "store" });
	assert.deepEqual(pageOrigin("/hosting", "e-commerce", "apps"), { service: "hosting", context: "app" });
	assert.deepEqual(pageOrigin("/growth"), { service: "marketing" });
	assert.deepEqual(pageOrigin("/", undefined, "cover-apps"), { service: "hosting", context: "app" });
});
