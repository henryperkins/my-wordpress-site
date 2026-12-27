import { z } from "zod";
import { defineAbility, defineExtension, defineModelAbility } from "emdash-studio/sdk";

export const countWords = defineAbility({
	name: "writing/count-words",
	contractVersion: 1,
	label: "Count words",
	description: "Counts the words in some text.",
	permission: "plugins:read",
	input: z.strictObject({ text: z.string().max(20000) }),
	output: z.strictObject({ words: z.number().int().nonnegative() }),
	playground: {
		enabled: true,
		examples: [
			{
				id: "short",
				label: "Short sentence",
				input: { text: "Hello from Model Studio" },
				output: { words: 4 },
			},
		],
	},
	execute: ({ input }) => ({ words: input.text.match(/\S+/gu)?.length ?? 0 }),
});

export const faq = defineModelAbility({
	name: "writing/generate-faq",
	contractVersion: 1,
	label: "Generate FAQs",
	description: "Drafts two questions and answers from your text. Uses AI, which may be billed.",
	permission: "plugins:manage",
	input: z.strictObject({ content: z.string().min(20).max(16000) }),
	output: z.strictObject({
		items: z
			.array(
				z.strictObject({
					question: z.string().min(1).max(160),
					answer: z.string().min(1).max(500),
				}),
			)
			.length(2),
	}),
	model: "default",
	instructions: "Write two FAQs supported by the supplied content.",
	playground: {
		enabled: true,
		examples: [
			{
				id: "museum",
				label: "Museum hours",
				input: { content: "The museum opens at noon. Entry costs five dollars." },
				output: {
					items: [
						{ question: "When does it open?", answer: "At noon." },
						{ question: "What does entry cost?", answer: "Five dollars." },
					],
				},
			},
		],
	},
});

export default defineExtension({
	id: "writing",
	name: "Writing tools",
	version: "1.0.0",
	abilities: [countWords, faq],
});
