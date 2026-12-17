import { z } from "zod";
import {
	clipFieldText,
	draftInputLimits,
	draftInputSchema,
	extractDraftText,
	normalizeSingleLine,
	plainTextError,
} from "./content.mjs";

export const metadataLimits = { summary: 240, keywords: 500 };
export const metadataInputSchema = draftInputSchema.extend({
	draft: draftInputSchema.shape.draft.omit({ excerpt: true }),
});

export function prepareMetadata(key, value) {
	const text = normalizeSingleLine(value);
	return key === "keywords"
		? text
				.split(",")
				.map((term) => term.trim())
				.join(", ")
		: text;
}

// Run the same checks for generated output, current draft text and edited suggestions.
export function fieldIssue({ key, max }, value) {
	const text = prepareMetadata(key, value);
	if (!text) return key === "summary" ? "Add a summary." : "Add search keywords.";
	const problem = plainTextError(text, max);
	if (problem) return problem;
	if (key === "keywords") {
		const terms = text.toLowerCase().split(", ");
		if (terms.some((term) => !term)) return "Enter a keyword between each comma.";
		if (new Set(terms).size !== terms.length) return "Remove duplicate keywords.";
	}
	return null;
}

const fieldSchema = (key) =>
	z
		.string()
		.trim()
		.min(1)
		.max(metadataLimits[key])
		.refine((value) => !fieldIssue({ key, max: metadataLimits[key] }, value));
export const metadataSchema = z.strictObject({
	summary: fieldSchema("summary"),
	keywords: fieldSchema("keywords").describe("Distinct search phrases separated by commas."),
});

// The host adapter chooses visible copy. Never serialize the whole snapshot, raw blocks,
// host SEO keys, or the revision into a request.
export function readPage(snapshot, options) {
	const { titleField = "title", summaryField = "summary", keywordsField = "keywords", readContent } = options;
	const fields = snapshot.fields ?? {};
	const definitions = Array.isArray(snapshot.fieldDefinitions) ? snapshot.fieldDefinitions : [];
	function textField(slug) {
		if (typeof slug !== "string" || !slug || slug === "slug" || slug.includes(".") || !Object.hasOwn(fields, slug))
			return null;
		const def = definitions.find((d) => d.slug === slug);
		return ["string", "text"].includes(def?.type) && (fields[slug] === null || typeof fields[slug] === "string")
			? def
			: null;
	}
	const title = textField(titleField) ? normalizeSingleLine(fields[titleField]) : "";
	const targets = [];
	const unavailable = [];
	for (const [key, field] of Object.entries({ summary: summaryField, keywords: keywordsField })) {
		if (field === null) continue;
		const def = field !== titleField && summaryField !== keywordsField && textField(field);
		if (!def) {
			unavailable.push(key);
			continue;
		}
		const limit = def.validation?.maxLength;
		const max = Number.isSafeInteger(limit) && limit > 0 ? Math.min(limit, metadataLimits[key]) : metadataLimits[key];
		targets.push({ key, field, current: fields[field] ?? "", max });
	}
	const { body, headingIssue, notice } = readContent(fields);
	const source = extractDraftText(body);
	return {
		revision: snapshot.revision,
		readOnly: snapshot.readOnly,
		targets,
		unavailable,
		headingIssue,
		notice,
		draft: {
			...(title ? { title: clipFieldText(title, draftInputLimits.title) } : {}),
			body: source.text,
		},
		truncated: source.truncated || title.length > draftInputLimits.title,
	};
}
