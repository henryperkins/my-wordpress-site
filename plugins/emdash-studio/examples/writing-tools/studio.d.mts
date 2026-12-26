import type { z } from "zod";
import type { defineAbility, defineModelAbility, Extension } from "emdash-studio/sdk";

type FaqInput = z.ZodObject<{ content: z.ZodString }>;
type FaqItem = z.ZodObject<{ question: z.ZodString; answer: z.ZodString }>;
type FaqOutput = z.ZodObject<{ items: z.ZodArray<FaqItem> }>;
export declare const faq: ReturnType<typeof defineModelAbility<FaqInput, FaqOutput>>;
declare const writing: Extension;
export default writing;
export declare const countWords: ReturnType<
	typeof defineAbility<z.ZodObject<{ text: z.ZodString }>, z.ZodObject<{ words: z.ZodNumber }>>
>;
