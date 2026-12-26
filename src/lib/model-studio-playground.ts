import { z } from "zod";
import { createWorkersAI, type WorkersAIConfig } from "emdash-studio/cloudflare";
import type { StudioServices } from "emdash-studio/platform";
import { defineAbility, defineExtension, defineModelAbility } from "emdash-studio/sdk";
import { defineWorkflow } from "emdash-studio/workflows";

type Binding = Extract<WorkersAIConfig, { destinationId: string }>["binding"];
export type AIConnection = { binding: Binding; destinationId: string } | { accountId: string; apiToken: string };

const consultation = "The first consultation is free and lasts 30 minutes. Everything after that is quoted.";

const draftFaqs = defineModelAbility({
	name: "lakefront/draft-faqs",
	contractVersion: 1,
	label: "Draft FAQs",
	description: "Give it the text of a page and it suggests two questions and answers to add.",
	permission: "plugins:manage",
	model: "default",
	instructions:
		"Write two questions a small-business owner would ask about this page, with short answers. Use only facts in the supplied text.",
	input: z.strictObject({ page_text: z.string().min(20).max(16000) }),
	output: z.strictObject({
		suggestions: z
			.array(z.strictObject({ question: z.string().min(1).max(160), answer: z.string().min(1).max(500) }))
			.length(2),
	}),
	playground: {
		enabled: true,
		examples: [
			{
				id: "consultation",
				label: "First consultation",
				input: { page_text: consultation },
				output: {
					suggestions: [
						{ question: "Is the first consultation free?", answer: "Yes. It lasts 30 minutes." },
						{ question: "What happens after that?", answer: "Everything after the first consultation is quoted." },
					],
				},
			},
		],
	},
});

const countWords = defineAbility({
	name: "lakefront/count-words",
	contractVersion: 1,
	label: "Count words",
	description: "Give it some text and it tells you how many words there are.",
	permission: "plugins:read",
	input: z.strictObject({ text: z.string().min(1).max(20000) }),
	output: z.strictObject({ words: z.number().int().nonnegative() }),
	playground: {
		enabled: true,
		examples: [
			{ id: "consultation", label: "First consultation", input: { text: consultation }, output: { words: 14 } },
		],
	},
	execute: ({ input }) => ({ words: input.text.match(/\S+/gu)?.length ?? 0 }),
});

const pageFaqs = defineWorkflow({
	name: "lakefront/page-faqs",
	version: "1.0.0",
	label: "Check a page, then draft FAQs",
	description: "Counts the words on a page. If there are enough, it drafts two FAQs and counts the words in the answers.",
	input: z.strictObject({ page_text: z.string().min(20).max(16000) }),
	examples: [
		{ id: "consultation", label: "First consultation", input: { page_text: consultation } },
		{ id: "short", label: "Too short", input: { page_text: "Everything after that is quoted." } },
	],
	output: z.strictObject({
		page_words: z.number().int().nonnegative().meta({ title: "words on the page" }),
		suggestions: draftFaqs.output.shape.suggestions.nullable().meta({ title: "FAQs" }),
		answer_words: z.number().int().nonnegative().meta({ title: "words in the answers" }),
	}),
})
	.step("page", countWords, { map: ({ input }) => ({ text: input.page_text }) })
	.when("draft", draftFaqs, {
		if: ({ steps }) => steps.page.words >= 8,
		map: ({ input }) => ({ page_text: input.page_text }),
		fixture: "consultation",
	})
	.when("answers", countWords, {
		if: ({ steps }) => steps.draft.status !== "skipped",
		map: ({ steps }) => ({
			text: steps.draft.status === "skipped" ? "" : steps.draft.value.suggestions.map((s) => s.answer).join(" "),
		}),
	})
	.finish(({ steps }) => ({
		page_words: steps.page.words,
		suggestions: steps.draft.status === "skipped" ? null : steps.draft.value.suggestions,
		answer_words: steps.answers.status === "skipped" ? 0 : steps.answers.value.words,
	}));

// What Model Studio's Playground tab offers. To add a tool, define it like the two above and list it
// here. Live AI also needs an administrator to test and turn on the default model.
export function playground(connection?: AIConnection): StudioServices {
	return {
		extensions: [
			defineExtension({
				id: "lakefront",
				name: "Writing tools",
				version: "1.0.0",
				abilities: [draftFaqs, countWords],
			}),
		],
		workflows: { definitions: [pageFaqs], pure: [countWords], models: [draftFaqs] },
		...(connection &&
			createWorkersAI({
				...connection,
				configRevision: "2026-12-26.1",
				processingNotice:
					"Cloudflare Workers AI processes this input. It uses your account's inference quota and may be billed.",
			})),
	};
}
