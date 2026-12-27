import { z } from "zod";
import { defineWorkflow } from "emdash-studio/workflows";
import { countWords, faq } from "@example/writing-tools/studio";

export const brief = defineWorkflow({
	name: "briefs/faq-brief",
	version: "1.0.0",
	label: "FAQ brief",
	description: "Count the text and draft two FAQs if useful.",
	// These four texts are what people read before a run and next to its steps. All of them are optional.
	whenToUse: "You have a passage and want FAQs from it. A very short one never uses AI.",
	outcome: "Two questions with answers, and word counts for the passage and the answers.",
	input: z.strictObject({
		text: z.string().min(20).max(16000),
	}),
	examples: [
		{
			id: "museum",
			label: "Museum hours",
			input: { text: "The museum opens at noon. Entry costs five dollars." },
		},
		{ id: "short", label: "Short passage", input: { text: "Open by appointment only." } },
	],
	output: z.strictObject({
		sourceWords: z.number().int().nonnegative().meta({ title: "source words" }),
		faqs: faq.output.nullable().meta({ title: "FAQs" }),
		answerWords: z.number().int().nonnegative().meta({ title: "answer words" }),
	}),
})
	.step("count", countWords, {
		summary: "Count the words in your passage.",
		map: ({ input }) => ({ text: input.text }),
	})
	.when("draft", faq, {
		summary: "Draft two FAQs, if the passage has at least eight words.",
		skipReason: "The passage has fewer than eight words.",
		if: ({ steps }) => steps.count.words >= 8,
		map: ({ input }) => ({ content: input.text }),
		fixture: "museum",
	})
	.step("answers", countWords, {
		summary: "Count the words in the answers.",
		map: ({ steps }) => ({
			text:
				steps.draft.status === "skipped" ? "" : steps.draft.value.items.map((item) => item.answer).join(" "),
		}),
	})
	.finish(({ steps }) => ({
		sourceWords: steps.count.words,
		faqs: steps.draft.status === "skipped" ? null : steps.draft.value,
		answerWords: steps.answers.words,
	}));
