import test from "node:test";
import assert from "node:assert/strict";
import { prepareJourney } from "../scripts/journey/content.mjs";
import { enquiryAction, enquiryBlocks, projectIntroductions } from "../src/lib/enquiry-content.ts";
import { projectOrigin, pageOrigin, projectTopic, projectHref } from "../src/lib/enquiry-journey.ts";
import seed from "../seed/seed.json" with { type: "json" };
import copy from "../seed/enquiry-copy.json" with { type: "json" };

const { data } = prepareJourney(seed, "problems");
const blocks = slug => data.content.pages.find(p => p.slug === slug).data.content;
const path = slug => slug === "home" ? "/" : "/" + slug;
const render = slug => enquiryBlocks(path(slug), blocks(slug));

test("the released presentation retains CMS objects, destinations, illustration and form routing", () => {
	const source = structuredClone(data);
	const header = data.menus.find(m => m.name === "header_cta").items[0];
	assert.deepEqual(enquiryAction(header), { ...header, label: "Request a consultation" });
	const home = render("home");
	assert.deepEqual(home[0], { ...blocks("home")[0], primary_cta_label: copy.button, lead: copy.homepage, note: "" });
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

test("the previous consultation offer upgrades only while its wording is unchanged", () => {
	const summary = blocks("consultation").find(row => row._key === "consultation-summary");
	const tips = blocks("consultation").find(row => row._key === "consultation-tips");
	const previousSummary = {
		...summary,
		intro: "Your first consultation is free. Everything after that is quoted.",
		primary_cta_label: "Book a consultation",
		secondary_cta_label: "Ask a question",
	};
	const [upgraded] = enquiryBlocks("/consultation", [previousSummary]);
	assert.equal(upgraded.intro, summary.intro);
	assert.equal(upgraded.primary_cta_label, copy.consultation);
	assert.equal(upgraded.secondary_cta_label, "Ask about consulting");
	const edited = { ...previousSummary, intro: "An editor’s introduction" };
	assert.equal(enquiryBlocks("/consultation", [edited])[0].intro, edited.intro);
	const previousTips = {
		...tips,
		eyebrow: "Before your consultation",
		steps: tips.steps.map(({ title }) => ({ title })),
	};
	const [prepared] = enquiryBlocks("/consultation", [previousTips]);
	assert.equal(prepared.eyebrow, "What helps the conversation");
	assert.deepEqual(prepared.steps.map(step => step.text), tips.steps.map(step => step.text));
	const [first, second, ...rest] = previousTips.steps;
	for (const steps of [
		undefined,
		[{ ...first, text: "Bring a question." }, second, ...rest],
		[second, first, ...rest],
		[first, first, ...rest],
		[{ title: "constructor" }, second, ...rest],
	]) {
		const editedTips = { ...previousTips, steps };
		assert.equal(enquiryBlocks("/consultation", [editedTips])[0], editedTips);
	}
});

test("editorial changes, redirected links, other paths and block versions win over earlier wording", () => {
	const [hero] = blocks("home");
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
	const altered = { ...blocks("contact")[0], headline: "An editor’s title", lead: "New lead", success_text: "Updated instructions" };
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
	assert.deepEqual(pageOrigin("/", undefined, "cover-apps"), { service: "hosting", context: "app" });
});
