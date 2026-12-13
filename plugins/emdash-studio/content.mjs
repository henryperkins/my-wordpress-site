import { z } from "zod";

export const limits = { title: 160, excerpt: 400, body: 16000 };

const plain = (max) =>
	z
		.string()
		.trim()
		.min(1)
		.max(max)
		.regex(/^(?![\s\S]*<\/?[a-zA-Z][^>]*>)[\s\S]*$/);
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
