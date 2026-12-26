import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { lines, slugify } from "../src/lib/text.ts";

const seed = JSON.parse(readFileSync(new URL("../seed/seed.json", import.meta.url), "utf8"));
const pages = seed.content.pages.filter((page) => page.status === "published");

test("the page seed and renderer cover every allowed block and retain the sample versions", () => {
	const layout = seed.collections.find((c) => c.slug === "pages").fields.find((f) => f.slug === "content");
	const renderer = readFileSync(new URL("../src/components/PageBlocks.astro", import.meta.url), "utf8");
	const types = new Map(seed.blockTypes.map((type) => [type.slug, type.versions.map((v) => v.version)]));
	for (const slug of layout.validation.allowedTypes) {
		assert.ok(types.has(slug), slug);
		assert.match(renderer, new RegExp(`\\b${slug}\\s*:`));
	}
	for (const page of seed.content.pages) {
		for (const block of page.data.content ?? []) {
			assert.ok(layout.validation.allowedTypes.includes(block._type), block._type);
			assert.ok(types.get(block._type)?.includes(block._version), block._key);
		}
	}
});

// EmDash validates seed structure, but it cannot check the destinations inside these custom blocks.
test("sample menus, block links and service presets resolve before any draft is published", () => {
	const routes = new Map([["/search", new Set()], ["/blog", new Set()]]);
	const needs = new Set();
	for (const page of pages) {
		const anchors = new Set();
		routes.set(page.slug === "home" ? "/" : "/" + page.slug, anchors);
		for (const block of page.data.content ?? []) {
			if (block.anchor_id) anchors.add(block.anchor_id);
			for (const service of block.services ?? []) anchors.add(slugify(service.slug || service.tab_label));
			for (const spec of block.specs ?? []) anchors.add(slugify(spec.group || "Specifications"));
			if (page.slug === "contact" && block._type === "lf_enquiry") {
				for (const line of lines(block.needs)) needs.add(slugify(line.split("|")[0]));
			}
		}
	}
	assert.ok(routes.get("/services")?.has("growth"), "Alex and old bookmarks still link to #growth");
	const checkLinks = (object) => {
		for (const [key, value] of Object.entries(object)) {
			if (value && typeof value === "object") checkLinks(value);
			if (!key.endsWith("url") || typeof value !== "string" || !value.startsWith("/")) continue;
			const url = new URL(value, "https://lakefrontdigital.io");
			assert.ok(routes.has(url.pathname), value);
			if (url.hash) assert.ok(routes.get(url.pathname)?.has(url.hash.slice(1)), value);
			const preset = url.searchParams.get("service");
			if (preset) assert.ok(url.pathname === "/contact" && needs.has(preset), value);
		}
	};
	checkLinks(seed.menus);
	for (const page of pages) checkLinks(page.data.content ?? []);
});

test("each navigation choice opens its own published page at the top", () => {
	const destinations = seed.menus
		.filter(menu => menu.name === "primary" || menu.name === "header_cta")
		.flatMap(menu => menu.items.map(item => item.url));
	assert.deepEqual(destinations, ["/services", "/hosting", "/growth", "/about", "/consultation"]);
	for (const path of destinations) {
		const page = pages.find(entry => "/" + entry.slug === path);
		assert.ok(page?.data.content[0].headline, path);
	}
});
