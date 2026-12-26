import { z } from "zod";
import { createWorkersAI, type WorkersAIConfig } from "emdash-studio/cloudflare";
import type { StudioServices } from "emdash-studio/platform";
import { defineWorkflow } from "emdash-studio/workflows";
import writing, { countWords, faq } from "../../plugins/emdash-studio/examples/writing-tools/studio.mjs";

type Binding = Extract<WorkersAIConfig, { destinationId: string }>["binding"];
export type AIConnection = { binding: Binding; destinationId: string } | { accountId: string; apiToken: string };

// The sample from plugins/emdash-studio/examples/briefs, which only installs as a package.
const faqBrief = defineWorkflow({
	name: "briefs/faq-brief",
	version: "1.0.0",
	label: "FAQ brief",
	description: "Count the text and draft two FAQs if useful.",
	input: z.strictObject({ text: z.string().min(20).max(16000) }),
	examples: [
		{ id: "museum", label: "Museum hours", input: { text: "The museum opens at noon. Entry costs five dollars." } },
		{ id: "short", label: "Short passage", input: { text: "Open by appointment only." } },
	],
	output: z.strictObject({
		sourceWords: z.number().int().nonnegative().meta({ title: "source words" }),
		faqs: faq.output.nullable().meta({ title: "FAQs" }),
		answerWords: z.number().int().nonnegative().meta({ title: "answer words" }),
	}),
})
	.step("count", countWords, { map: ({ input }) => ({ text: input.text }) })
	.when("draft", faq, {
		if: ({ steps }) => steps.count.words >= 8,
		map: ({ input }) => ({ content: input.text }),
		fixture: "museum",
	})
	.step("answers", countWords, {
		map: ({ steps }) => ({
			text: steps.draft.status === "skipped" ? "" : steps.draft.value.items.map((item) => item.answer).join(" "),
		}),
	})
	.finish(({ steps }) => ({
		sourceWords: steps.count.words,
		faqs: steps.draft.status === "skipped" ? null : steps.draft.value,
		answerWords: steps.answers.words,
	}));

// What Model Studio's Playground tab offers. To add a tool, define it as PLATFORM.md in the plugin
// shows and list it here. Live runs also need an administrator to connect and activate a model.
export function playground(connection?: AIConnection): StudioServices {
	return {
		extensions: [writing],
		workflows: { definitions: [faqBrief], pure: [countWords], models: [faq] },
		...(connection &&
			createWorkersAI({
				...connection,
				configRevision: "2026-12-26.1",
				processingNotice:
					"Cloudflare Workers AI processes this input. It uses your account's inference quota and may be billed.",
			})),
	};
}
