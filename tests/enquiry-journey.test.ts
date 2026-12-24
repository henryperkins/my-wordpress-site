import { reportFor, periods } from "../scripts/measurement/period.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import seed from "../seed/seed.json" with { type: "json" };
import { alexTopic, topicOrigin, includesPhase, serviceKey, phases, pageService, projectHref, messageHref, articleService, textAgentId } from "../src/lib/enquiry-journey.ts";
import { prepareJourney } from "../scripts/journey/content.mjs";

test("only named cumulative stages activate invitations, independently of measurement", () => {
	for (const stage of [undefined, "off", "baseline", "verified", "true", "problems?test", "toString"]) {
		assert.ok(phases.every(key => !includesPhase(stage, key)));
	}
	phases.forEach((phase, index) => {
		assert.deepEqual(phases.filter(key => includesPhase(phase, key)), phases.slice(0, index + 1));
	});
	assert.throws(() => prepareJourney(seed, "unknown"));
});

test("a message link stays on the contact page and leads there from every other page", () => {
	for (const path of ["/contact", "/contact/"]) assert.equal(messageHref(path), "#enquiry");
	for (const path of ["/", "/consultation", "/services", "/contact-us"]) assert.equal(messageHref(path), "/contact#enquiry");
});

test("the preview preserves the original CMS copy, menu, form choices and earlier stages", () => {
	const original = structuredClone(seed);
	for (const phase of phases) {
		const { data, changes } = prepareJourney(seed, phase);
		assert.ok(changes.every((row: {step: typeof phase}) => includesPhase(phase, row.step)));
		assert.deepEqual(data.menus, original.menus);
		assert.deepEqual(data.blockTypes, original.blockTypes);
		const blocks = (slug: string) => data.content.pages.find((page: {slug: string}) => page.slug === slug).data.content;
		const home = blocks("home");
		const guided = includesPhase(phase, "home");
		assert.equal(home[0].primary_cta_url, guided ? "/contact#enquiry" : "/consultation#enquiry");
		assert.equal(home[0].secondary_cta_url, guided ? "/consultation#enquiry" : "/contact#enquiry");
		assert.equal(home[0].note.includes("clear brief"), !guided);
		assert.equal(home.at(-1).text.includes("already know"), !guided);
		const contact = blocks("contact").find((block: { _key: string }) => block._key === "contact-form");
		const needs = contact.needs.split("\n").map((x: string) => x.split("|")[0].trim());
		assert.equal(needs.length, 9);
		assert.ok(needs.every((key: string) => serviceKey(key) === key));
		const tabs = blocks("services").find((x: {_type:string}) => x._type === "lf_service_tabs");
		for (const item of tabs.services) assert.equal(item.primary_cta_url, projectHref(item.slug));
		assert.equal(home[1].cards.length, 4);
		assert.equal(home[1].cards[2].link_url, projectHref("hosting"));
	}
	assert.deepEqual(seed, original);
});

test("a missing or ambiguous CMS target stops revision preparation", () => {
	const copy = structuredClone(seed);
	const pages = copy.content.pages;
	pages.push(pages[0]);
	assert.throws(() => prepareJourney(copy, "home"), /Expected one home/);
	pages.pop();
	pages[0].data.content.splice(0, 1);
	assert.throws(() => prepareJourney(copy, "home"), /Expected one home-hero/);
});

test("only known services travel to a project review, with an editable general fallback", () => {
	for (const value of [null, undefined, "other", "toString", "website?name=test", "seo&url=bad", "email@example.invalid"]) {
		assert.equal(projectHref(value), "/contact#enquiry");
	}
	assert.equal(pageService("/services/", "seo"), "seo");
	assert.equal(pageService("/services", "seo", "growth"), "marketing");
	assert.equal(pageService("/services", "unknown"), undefined);
	assert.equal(pageService("/hosting/", "e-commerce"), "wordpress");
	assert.equal(pageService("/hosting", "management"), "hosting");
	assert.equal(pageService("/", undefined, "hosting"), "hosting");
	assert.equal(pageService("/consultation", "wordpress"), undefined);
	assert.equal(articleService(["seo"]), "seo");
	assert.equal(articleService(["seo", "content-strategy"]), "content");
	assert.equal(articleService(["unreviewed"]), undefined);
});

test("Alex can correct or clear a project topic using only the documented vocabulary", () => {
	for (const topic of ["wordpress", "hosting", "performance", "seo", "social", "analytics", "content", "consulting", "marketing", "app", "store", "general"]) {
		assert.equal(alexTopic(topicOrigin(topic)), topic);
	}
	assert.deepEqual(topicOrigin("app"), { service: "hosting", context: "app" });
	assert.deepEqual(topicOrigin("store"), { service: "wordpress", context: "store" });
	assert.deepEqual(topicOrigin("general"), {});
	assert.equal(alexTopic({ service: "seo", context: "app" }), "seo");
	for (const input of ["constructor", "seo&email=private", "__proto__", "/services", ["seo"], false, 1, null, undefined]) {
		assert.equal(topicOrigin(input), undefined);
	}
});

test("text mode requires a separate, correctly formed public agent ID", () => {
	const voice = "agent_voiceonly0000000000000000";
	const text = "agent_localtexttest0000000000000001";
	for (const value of [undefined, "", "on", voice, "invalid", text + "&name=value"]) {
		assert.equal(textAgentId(value, voice), undefined);
	}
	assert.equal(textAgentId(text, voice), text);
});

test("the planning reports agree across both result sets and can move without shortening the baseline", () => {
	for (const [name, [start, end]] of Object.entries(periods)) {
		assert.equal(Date.parse(end) - Date.parse(start), 13 * 86400000);
		assert.equal(reportFor(name).split("VALUES ('" + start + "', '" + end + "')").length, 3);
	}
	assert.equal(reportFor("2028-02-29", "2028-03-15").split("2028-02-29").length, 3);
	for (const args of [["unknown"],["2027-02-29", "2027-03-01"],["2027-02-04", "2027-02-02"],["2027-01-05", "arbitrary"]]) {
		assert.throws(() => reportFor(...args));
	}
});
