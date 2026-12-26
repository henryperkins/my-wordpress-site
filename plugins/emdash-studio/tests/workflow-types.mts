import { z } from "zod";
import { defineWorkflow } from "emdash-studio/workflows";
import { countWords, faq } from "../examples/writing-tools/studio.mjs";

export const brief = defineWorkflow({
	name: "briefs/faq-brief",
	version: "1.0.0",
	label: "FAQ brief",
	description: "Count the text and draft two FAQs if useful.",
	input: z.strictObject({
		text: z.string().min(20).max(16000),
	}),
	output: z.strictObject({
		sourceWords: z.number().int().nonnegative(),
		faqs: faq.output.nullable(),
		answerWords: z.number().int().nonnegative(),
	}),
})
	.step("count", countWords, {
		map: ({ input }) => ({ text: input.text }),
	})
	.when("draft", faq, {
		if: ({ steps }) => steps.count.words >= 8,
		map: ({ input }) => ({ content: input.text }),
		fixture: "museum",
	})
	.step("answers", countWords, {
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

const own = defineWorkflow({
	name: "types/check",
	version: "1.0.0",
	label: "Count",
	description: "Count the source",
	input: countWords.input,
	output: countWords.output,
}).step("count", countWords, {
	map: ({ input, steps }) => {
		// @ts-expect-error read-only input
		input.text = "";
		// @ts-expect-error forward access
		steps.draft;
		return input;
	},
});
own.step("broken", countWords, {
	// @ts-expect-error incompatible mapper
	map: () => ({ text: 12 }),
});
own
	.when("draft", faq, { if: () => true, map: ({ input }) => ({ content: input.text }) })
	.finish(({ steps }) => {
		// @ts-expect-error handle conditional skip
		steps.draft.value.items;
		if (steps.draft.status === "done") {
			// @ts-expect-error deeply read-only
			steps.draft.value.items.reverse();
		}
		return steps.count;
	});
