import { z } from "zod";

export const limits = { title: 160, excerpt: 400, body: 16000 };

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

const plain = (max) =>
	z
		.string()
		.trim()
		.min(1)
		.max(max)
		.refine((value) => !hasMarkup(value), { message: "Plain text only." });
export const postSchema = z.strictObject({
	title: plain(limits.title),
	excerpt: plain(limits.excerpt),
	body: plain(limits.body).describe("Plain text paragraphs and ## subheadings on separate lines."),
});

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
