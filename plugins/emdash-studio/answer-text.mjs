// Turn any registered output into something to read or paste, using only its schema and value.
const leads = /^(question|title|name|heading|headline|label|subject|term)$/i;
// A field that only holds a list has nothing to add to the name of the field around it.
const wrapper = /^(items|list|results|entries|values|rows|data)$/i;
const tooDeep = 5;
const oneLine = 90;

export const titleCase = (value) =>
	value.slice(0, 1).toUpperCase() +
	value
		.slice(1)
		.replace(/([a-z])([A-Z])/g, "$1 $2")
		.replaceAll(/[-_]/g, " ");
export const fieldLabel = (key, schema) => schema?.title || titleCase(key);
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
// Someone may approve this number or copy it, so it's never rounded. A small one such as 4e-7 is written
// out in full. Only a count gets separators. A year, a ZIP code or an ID would read wrong with one.
function number(value, separators = false) {
	const text = String(value);
	const [digits, power] = text.split("e-");
	const places = power && Number(power) + (digits.split(".")[1]?.length ?? 0);
	const [whole, part] = (places <= 20 ? value.toFixed(places) : text).split(".");
	return (separators ? whole.replace(/\B(?=(\d{3})+$)/g, ",") : whole) + (part ? "." + part : "");
}

// A nullable field keeps its title beside the branches, not inside them.
function branch(schema = {}, value) {
	const options = schema.anyOf ?? schema.oneOf;
	if (!options) return schema;
	const type = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
	const match =
		options.find((item) => item.type === type || (type === "number" && item.type === "integer")) ?? options[0];
	return { ...match, title: schema.title ?? match?.title };
}

const word = (value) =>
	value === null || value === undefined
		? "None"
		: typeof value === "boolean"
			? value
				? "Yes"
				: "No"
			: typeof value === "number"
				? number(value)
				: value.trim() || "Empty";

function fields(schema, value) {
	const known = Object.keys(schema.properties ?? {}).filter((key) => Object.hasOwn(value, key));
	return [...known, ...Object.keys(value).filter((key) => !known.includes(key))].map((key) => {
		const type = branch(schema.properties?.[key], value[key]);
		return { key, type, value: value[key], label: fieldLabel(key, type) };
	});
}

function describe({ type, value, label }, depth) {
	if (value === null || value === undefined || (Array.isArray(value) && !value.length))
		return { kind: "line", label, text: "None" };
	if (typeof value === "string") {
		const text = value.trim();
		return text.length <= oneLine && !text.includes("\n")
			? { kind: "line", label, text: text || "Empty" }
			: { kind: "prose", label, paragraphs: text.split(/\n{2,}/) };
	}
	// "words on the page" is written to follow its number. "Words" is a name for it.
	if (typeof value === "number" && /^[a-z]/.test(type.title ?? ""))
		return { kind: "figure", text: number(value, true) + " " + type.title };
	if (typeof value !== "object") return { kind: "line", label, text: word(value) };
	if (depth >= tooDeep) return { kind: "raw", label, text: JSON.stringify(value, null, 2) };
	if (!Array.isArray(value)) {
		const [only, ...others] = fields(type, value);
		if (label && only && !others.length && wrapper.test(only.key) && Array.isArray(only.value))
			return describe({ ...only, label }, depth + 1);
		return { kind: "group", label, blocks: describeFields(type, value, depth + 1) };
	}
	if (!value.some((item) => item !== null && typeof item === "object"))
		return { kind: "list", label, items: value.map(word) };
	return {
		kind: "entries",
		label,
		items: value.map((item) => {
			const shape = branch(type.items, item);
			if (!isObject(item)) return { blocks: [describe({ type: shape, value: item }, depth + 1)] };
			const all = fields(shape, item);
			const short = (field) => typeof field.value === "string" && field.value.trim() && field.value.length <= 200;
			const lead = all.find((field) => leads.test(field.key) && short(field));
			const rest = all.filter((field) => field !== lead);
			// One piece of text under a heading needs no label of its own. Without a heading, it does.
			if (lead && rest.length === 1 && typeof rest[0].value === "string") rest[0].label = undefined;
			return { title: lead?.value.trim(), blocks: rest.map((field) => describe(field, depth + 1)) };
		}),
	};
}

function describeFields(schema, value, depth) {
	const all = fields(schema, value);
	const [only, ...others] = all;
	// When the whole answer is one text, or one list called something like "items", it needs no heading.
	if (!depth && only && !others.length) {
		const list = Array.isArray(only.value) && only.value.length > 0 && !only.type.title && wrapper.test(only.key);
		if (list || typeof only.value === "string") only.label = undefined;
	}
	return all.map((field) => describe(field, depth));
}

export function describeAnswer(schema, value) {
	const type = branch(schema, value);
	const blocks = isObject(value) ? describeFields(type, value, 0) : [describe({ type, value }, 0)];
	return blocks.length ? blocks : [{ kind: "line", text: "No answer to show." }];
}

const labeled = (label, text, gap = "\n\n") => (label ? label + gap + text : text);

function entryText({ title, blocks }) {
	const body = blocks.map((block) => blockText(block)).join("\n");
	return [title, body].filter(Boolean).join("\n");
}

function blockText(block) {
	switch (block.kind) {
		case "figure":
			return block.text;
		case "line":
			return block.label ? block.label + ": " + block.text : block.text;
		case "prose":
			return labeled(block.label, block.paragraphs.join("\n\n"));
		case "list":
			return labeled(block.label, block.items.map((item) => "- " + item).join("\n"), "\n");
		case "entries":
			return labeled(block.label, block.items.map(entryText).join("\n\n"));
		case "group":
			return labeled(block.label, answerText(block.blocks));
		default:
			return labeled(block.label, block.text);
	}
}
export const answerText = (blocks) => blocks.map(blockText).join("\n\n");

const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const safe = (text) => String(text).replace(/[&<>"']/g, (char) => entities[char]);
const paragraph = (text) => "<p>" + safe(text).replaceAll("\n", "<br>") + "</p>";
const heading = (text, level) => (text ? `<h${level}>${safe(text)}</h${level}>` : "");

// Every value is escaped, so a pasted answer can never bring markup of its own.
export function answerHTML(blocks, level = 2) {
	const next = Math.min(level + 1, 6);
	return blocks
		.map((block) => {
			switch (block.kind) {
				case "figure":
					return paragraph(block.text);
				case "line":
					return paragraph(blockText(block));
				case "prose":
					return heading(block.label, level) + block.paragraphs.map(paragraph).join("");
				case "list":
					return heading(block.label, level) + "<ul>" + block.items.map((item) => `<li>${safe(item)}</li>`).join("") + "</ul>";
				case "entries":
					return (
						heading(block.label, level) +
						block.items.map((item) => heading(item.title, next) + answerHTML(item.blocks, Math.min(next + 1, 6))).join("")
					);
				case "group":
					return heading(block.label, level) + answerHTML(block.blocks, next);
				default:
					return heading(block.label, level) + "<pre>" + safe(block.text) + "</pre>";
			}
		})
		.join("");
}

// One line for a list of runs.
export function answerSummary(schema, value) {
	const [first] = describeAnswer(schema, value);
	if (first.kind === "entries" || first.kind === "list")
		return first.items.length + " " + (first.label ?? "items").replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase());
	const text = blockText(first).split("\n").find(Boolean) ?? "";
	return text.length > 80 ? text.slice(0, 79).trimEnd() + "…" : text;
}
