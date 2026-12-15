// Only prepare offline copies. Never seed an existing EmDash instance.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { phases } from "../../src/lib/enquiry-journey.ts";
import revisions from "../../seed/enquiry-journey.json" with { type: "json" };

function one(rows, matches, description) {
	const found = rows.filter(matches);
	if (found.length !== 1) throw new Error(`Expected one ${description}, found ${found.length}. Check the CMS revision before applying.`);
	return found[0];
}

export function prepareJourney(seed, phase) {
	if (!phases.includes(phase)) throw new Error("Choose a phase from " + phases.join(", "));
	const data = structuredClone(seed);
	const changes = [];
	for (const step of phases.slice(0, phases.indexOf(phase) + 1)) {
		for (const [slug, edits] of Object.entries(revisions[step] ?? {})) {
			const page = one(data.content.pages, p => p.slug === slug, slug);
			for (const [key, fields] of Object.entries(edits)) {
				const block = one(page.data.content, b => b._key === key, key);
				for (const [field, value] of Object.entries(fields)) {
					const apply = (target, update, item) => {
						const before = Object.fromEntries(Object.keys(update).map(k => [k, target[k] ?? null]));
						changes.push({ step, slug, block: key, type: block._type, item, before, after: update });
						Object.assign(target, update);
					};
					if (field === "cards" || field === "services") {
						const by = field === "cards" ? "icon" : "slug";
						for (const [name, update] of Object.entries(value)) {
							const row = one(block[field], r => r[by] === name, key + "." + name);
							apply(row, update, { field, by, name });
						}
					} else apply(block, { [field]: value });
				}
			}
		}
	}
	return { data, changes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const [phase, option] = process.argv.slice(2);
	const seed = JSON.parse(readFileSync(new URL("../../seed/seed.json", import.meta.url)));
	const { data, changes } = prepareJourney(seed, phase);
	console.log(JSON.stringify(option === "--seed" ? data : { phase, status: "review_only", changes }, null, 2));
}
