import { requestProfile } from "./ai-catalog.mjs";
import { AbilityError } from "./registry.mjs";
import { tokenLimit } from "./ai-options.mjs";
import { fonts, spacing } from "./theme.mjs";
import { completionIssue, structuredInput, structuredResponse } from "./ai-compat.mjs";
export { defaultModel } from "./ai-compat.mjs";

const string = { type: "string" };
const schemas = {
	post: { title: string, excerpt: string, body: string },
	theme: {
		canvas: string,
		ink: string,
		link: string,
		type: { type: "string", enum: Object.keys(fonts) },
		space: { type: "string", enum: Object.keys(spacing) },
	},
};
const instructions = {
	post: `Write an original blog draft in the language of the brief. Use only the supplied facts.
Never invent results, citations, prices, clients, statistics or testimonials.
Return a title under 140 characters, an excerpt under 320 characters, and a body.
Use plain text paragraphs separated by blank lines and short subheadings on separate lines starting with ## .
No HTML, code, links or other Markdown. Do not repeat the title. Keep it under 650 words.`,
	theme: `Design a daylight palette for the existing site. Return canvas (very light near white),
ink (dark body and heading text), link (dark accent for links and small labels), each as #RRGGBB.
Both text colors need contrast of at least 4.5:1 on the canvas. Leave actions and night colors alone.
Pick type from site (original), editorial (serif headings), reader (serif body), system (sans).
Pick space from compact, regular, generous for section spacing. No CSS or markup.`,
};

export function completionFailure(issue, parameters, profile) {
	if (issue === "length") {
		if (Number.isFinite(parameters?.max_tokens))
			return new AbilityError(
				`The response reached your ${parameters.max_tokens}-token limit. Raise or clear Maximum tokens in Advanced controls.`,
				502,
			);
		const limit = tokenLimit(profile, parameters);
		return new AbilityError(
			limit == null
				? "The response reached the model’s token limit before completing its answer. Set Maximum tokens in Advanced controls or choose a different model."
				: `The response reached the model’s ${limit}-token limit before completing its answer. Raise Maximum tokens in Advanced controls or choose a different model.`,
			502,
		);
	}
	if (issue === "refusal")
		return new AbilityError("The model refused this request. Choose a different model.", 502);
	return new AbilityError("The model returned an incomplete answer. Try again or choose a different model.", 502);
}

export async function runModel(ai, model, input) {
	const controller = new AbortController();
	let timer;
	try {
		return await Promise.race([
			Promise.resolve().then(() => ai.run(model, input, { signal: controller.signal })),
			new Promise((_, reject) => {
				timer = setTimeout(() => {
					controller.abort();
					reject(new AbilityError("Workers AI did not respond in time.", 504));
				}, 45000);
			}),
		]);
	} finally {
		clearTimeout(timer);
	}
}

export async function generate(ai, options, kind, prompt) {
	const properties = schemas[kind];
	const context = kind === "post" ? options.voice : JSON.stringify(options.baseTheme);
	const profile = await requestProfile(ai, options);
	const request = {
		messages: [
			{ role: "system", content: instructions[kind] + "\nSite context: " + (context ?? "") },
			{ role: "user", content: prompt.trim() },
		],
		response_format: {
			type: "json_schema",
			json_schema: {
				type: "object",
				properties,
				required: Object.keys(properties),
				additionalProperties: false,
			},
		},
		...options.parameters,
		max_tokens: tokenLimit(profile, options.parameters),
	};
	let result;
	try {
		result = await runModel(ai, options.model, structuredInput(options.model, kind, request, profile));
	} catch (error) {
		if (error instanceof AbilityError) throw error;
		if (error?.name === "TimeoutError" || error?.name === "AbortError")
			throw new AbilityError("Workers AI did not respond in time.", 504);
		throw new AbilityError(
			"Workers AI could not generate this suggestion. Check the binding, model and quota, then retry.",
			502,
		);
	}
	const issue = completionIssue(result);
	if (issue) throw completionFailure(issue, options.parameters, profile);
	return structuredResponse(result);
}
