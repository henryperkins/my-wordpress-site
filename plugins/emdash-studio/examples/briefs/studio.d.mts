import type { z } from "zod";
import type { WorkflowDefinition } from "emdash-studio/workflows";
import type { faq } from "@example/writing-tools/studio";
export declare const brief: WorkflowDefinition<
	z.ZodObject<{ text: z.ZodString }>,
	z.ZodObject<{ sourceWords: z.ZodNumber; answerWords: z.ZodNumber; faqs: z.ZodNullable<typeof faq.output> }>
>;
