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
	body: plain(limits.body).describe("Plain text paragraphs and ## subheadings on separate lines."),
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
		const raw = block.children
			.filter(
				(child) =>
					child &&
					typeof child === "object" &&
					(child._type === "span" || child._type == null) &&
					typeof child.text === "string",
			)
			.map((child) => child.text)
			.join("");
		const text = raw.replace(/\r?\n+/g, " ").replace(/[ \t]+/g, " ").trim();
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

export function portableText(body) {
	return body
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line) => ({
			_key: crypto.randomUUID(),
			_type: "block",
			style: /^##\s+/.test(line) ? "h2" : "normal",
			markDefs: [],
			children: [{ _key: crypto.randomUUID(), _type: "span", marks: [], text: line.replace(/^##\s+/, "") }],
		}));
}
