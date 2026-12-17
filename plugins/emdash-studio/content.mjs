import { z } from "zod";

export const limits = { title: 160, excerpt: 400, body: 16000, instructions: 1000, angle: 60 };
export const draftInputLimits = { title: 300, excerpt: 1000, body: limits.body, instructions: limits.instructions };

const htmlTags = new Set(
	(
		"a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption cite code col " +
		"colgroup data datalist dd del details dfn dialog div dl dt em embed fieldset figcaption figure footer form " +
		"h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark " +
		"menu meta meter nav noscript object ol optgroup option output p picture pre progress q rp rt ruby s samp " +
		"script search section select slot small source span strong style sub summary sup svg table tbody td template " +
		"textarea tfoot th thead time title tr track u ul var video wbr math"
	).split(" "),
);
const tagPattern = /<\/?([a-zA-Z][a-zA-Z0-9-]*)(?:[\s/][^>]*)?\/?>/g;

// Portable Text escapes every span. Still reject HTML-like markup while
// allowing plain-text placeholders and angle-bracket email addresses.
function hasMarkup(value) {
	if (value.includes("<!--")) return true;
	for (const match of value.matchAll(tagPattern)) {
		const [full, name] = match;
		if (full.startsWith("</") || full.endsWith("/>")) return true;
		if (/[\s/]/.test(full.slice(1, -1))) return true;
		if (htmlTags.has(name.toLowerCase())) return true;
	}
	return false;
}

export function normalizeSingleLine(value) {
	return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

export function plainTextError(value, max, { singleLine = false } = {}) {
	if (typeof value !== "string") return "Enter plain text before applying.";
	const cleaned = singleLine ? normalizeSingleLine(value) : value.trim();
	if (!cleaned) return "Enter plain text before applying.";
	if (cleaned.length > max) return `Keep this within ${max} characters.`;
	if (hasMarkup(cleaned)) return "Plain text only. Remove HTML markup.";
	return null;
}

const plain = (max) =>
	z
		.string()
		.trim()
		.min(1)
		.max(max)
		.refine((value) => !hasMarkup(value), { message: "Plain text only." });
const singleLinePlain = (max) =>
	plain(max).refine((value) => !/[\r\n]/.test(value), { message: "Single-line plain text only." });
const canonical = (value) => normalizeSingleLine(value).toLowerCase();

export const postSchema = z.strictObject({
	title: plain(limits.title),
	excerpt: plain(limits.excerpt),
	body: plain(limits.body).describe("Plain text lines with optional ## or ### headings, - bullets and 1. list items."),
});

export const draftInputSchema = z.strictObject({
	draft: z.strictObject({
		title: z.string().trim().max(draftInputLimits.title).optional(),
		excerpt: z.string().trim().max(draftInputLimits.excerpt).optional(),
		body: z.string().trim().min(1).max(draftInputLimits.body),
	}),
	instructions: z.string().trim().max(draftInputLimits.instructions).optional(),
});

export const excerptSchema = z.strictObject({
	excerpt: plain(limits.excerpt),
});

export const titleOptionSchema = z.strictObject({
	title: singleLinePlain(limits.title),
	angle: singleLinePlain(limits.angle),
});

export const titlesSchema = z.strictObject({
	titles: z
		.array(titleOptionSchema)
		.min(3)
		.max(3)
		.refine((items) => new Set(items.map((item) => canonical(item.title))).size === items.length, {
			message: "Titles must be distinct.",
		})
		.refine((items) => new Set(items.map((item) => canonical(item.angle))).size === items.length, {
			message: "Title angles must be distinct.",
		}),
});

export function normalizeTitlesResult(result) {
	if (!result || typeof result !== "object" || !Array.isArray(result.titles)) return result;
	return {
		...result,
		titles: result.titles.map((item) =>
			item && typeof item === "object"
				? {
						...item,
						...(typeof item.title === "string" ? { title: normalizeSingleLine(item.title) } : {}),
						...(typeof item.angle === "string" ? { angle: normalizeSingleLine(item.angle) } : {}),
					}
				: item,
		),
	};
}

function safeSlice(text, limit) {
	let end = Math.min(text.length, limit);
	if (end > 0) {
		const code = text.charCodeAt(end - 1);
		if (code >= 0xd800 && code <= 0xdbff) end--;
	}
	return text.slice(0, end);
}

export function clipFieldText(value, maxLength) {
	if (typeof value !== "string") return "";
	const trimmed = value.trim();
	return trimmed.length <= maxLength ? trimmed : safeSlice(trimmed, maxLength).trimEnd();
}

function clipText(text, maxLength) {
	if (text.length <= maxLength) return { text, truncated: false };
	const slice = safeSlice(text, maxLength);
	const floor = Math.floor(maxLength * 0.7);
	const paragraphBreak = slice.lastIndexOf("\n\n");
	if (paragraphBreak >= floor) return { text: slice.slice(0, paragraphBreak).trimEnd(), truncated: true };
	const wordBreak = slice.search(/\s+\S*$/);
	if (wordBreak >= floor) return { text: slice.slice(0, wordBreak).trimEnd(), truncated: true };
	return { text: slice.trimEnd(), truncated: true };
}

function blockText(block) {
	return block.children
		.filter((child) => (child?._type === "span" || child?._type == null) && typeof child?.text === "string")
		.map((child) => child.text)
		.join("")
		.replace(/\r?\n+/g, " ")
		.replace(/[ \t]+/g, " ")
		.trim();
}

export function extractDraftText(value, maxLength = limits.body) {
	if (typeof value === "string") {
		const normalized = value
			.replace(/\r\n?/g, "\n")
			.split("\n")
			.map((line) => line.trim())
			.join("\n")
			.replace(/\n{3,}/g, "\n\n")
			.trim();
		return normalized ? clipText(normalized, maxLength) : { text: "", truncated: false };
	}
	if (!Array.isArray(value)) return { text: "", truncated: false };
	const blocks = [];
	for (const block of value) {
		if (!block || typeof block !== "object" || block._type !== "block" || !Array.isArray(block.children)) continue;
		const text = blockText(block);
		if (!text) continue;
		if (block.style === "h1" || block.style === "h2") blocks.push("## " + text);
		else if (block.style === "h3" || block.style === "h4") blocks.push("### " + text);
		else if (block.listItem === "bullet") blocks.push("- " + text);
		else if (block.listItem === "number") blocks.push("1. " + text);
		else blocks.push(text);
	}
	const joined = blocks.join("\n\n").trim();
	return joined ? clipText(joined, maxLength) : { text: "", truncated: false };
}

// The admin posts this body directly to EmDash. Only the host sets authorship,
// checks the collection schema and writes the entry.
export function draftRequest(target, post) {
	const { titleField, bodyField, excerptField } = target;
	const schema = excerptField ? postSchema : postSchema.extend({ excerpt: z.string().optional() });
	const result = schema.safeParse(post);
	if (!result.success) throw new Error("Check that all fields contain plain text within the length limits.");
	const { title, body, excerpt } = result.data;
	const data = { [titleField]: title, [bodyField]: portableText(body) };
	if (excerptField) data[excerptField] = excerpt;
	return { status: "draft", data };
}

// Use the same small, line-oriented grammar for the preview and the patch.
// A bare marker, a decimal or a year at the start of a sentence stays literal.
export function postLines(body) {
	return body.split(/\r\n?|\n/).flatMap((raw) => {
		const line = raw.trim();
		if (!line) return [];
		const match = /^(##|###|-|[1-9]\d{0,2}\.)[ \t]+(.+)$/.exec(line);
		if (!match) return [{ style: "normal", text: line }];
		const [, marker, text] = match;
		if (marker.startsWith("#")) return [{ style: marker === "##" ? "h2" : "h3", text }];
		return [{ style: "normal", listItem: marker === "-" ? "bullet" : "number", level: 1, text }];
	});
}

export function portableText(body) {
	let listId;
	return postLines(body).map(({ text, ...format }) => {
		// Otherwise EmDash merges an appended list with a preceding list
		// that also has no ID, changing the numbering shown in the preview.
		if (format.listItem === "number") listId ??= crypto.randomUUID();
		else listId = undefined;
		return {
			_key: crypto.randomUUID(),
			_type: "block",
			...format,
			...(listId && { listId }),
			markDefs: [],
			children: [{ _key: crypto.randomUUID(), _type: "span", marks: [], text }],
		};
	});
}

// A missing value is null in EmDash. Never coerce an unrecognized body to an
// empty array, even for a replacement, since it could hide existing content.
function supportedBody(value) {
	return (
		value === null ||
		(Array.isArray(value) &&
			value.every((block) => {
				if (typeof block?._type !== "string" || !block._type) return false;
				return block._type !== "block" || Array.isArray(block.children);
			}))
	);
}

export function bodyPreview(value) {
	if (!supportedBody(value)) return { supported: false };
	const blocks = value ?? [];
	const lines = [];
	let remaining = 1200;
	let truncated = false;
	let embeds = 0;
	for (const [index, block] of blocks.entries()) {
		if (block._type !== "block") {
			embeds++;
			continue;
		}
		for (const child of block.children) {
			if (child?._type && child._type !== "span") embeds++;
		}
		if (truncated) continue;
		const text = blockText(block);
		if (!text) continue;
		const clipped = clipText(text, remaining);
		truncated = clipped.truncated;
		if (!clipped.text) continue;
		remaining -= clipped.text.length;
		const style = ["h2", "h3"].includes(block.style) ? block.style : "normal";
		const listItem = ["bullet", "number"].includes(block.listItem) ? block.listItem : undefined;
		const previous = blocks[index - 1];
		const line = { style, listItem, text: clipped.text };
		if (listItem === "number" && (previous?.listItem !== "number" || previous.listId !== block.listId)) {
			line.start = Number.isSafeInteger(block.listStart) && block.listStart > 0 ? block.listStart : 1;
		}
		lines.push(line);
	}
	return { supported: true, blocks: blocks.length, embeds, lines, truncated };
}

export function reviewedBody(current, suggestion, mode) {
	if (!supportedBody(current) || plainTextError(suggestion, limits.body)) return null;
	const blocks = portableText(suggestion);
	if (mode === "append") return [...(current ?? []), ...blocks];
	if (mode === "replace") return blocks;
	return null;
}
