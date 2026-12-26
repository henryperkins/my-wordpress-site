import { z } from "zod";
import {
	defineAbility,
	defineExtension,
	defineModelAbility,
	type ModelInfo,
	type ConnectionInspection,
} from "emdash-studio/sdk";
import { createTestStudio } from "emdash-studio/testing";

const count = defineAbility({
	name: "writing/count",
	contractVersion: 1,
	label: "Count",
	description: "Count words",
	permission: "plugins:read",
	input: z.strictObject({ text: z.string().default("") }),
	output: z.strictObject({ words: z.number() }),
	execute: ({ input }) => ({ words: input.text.length }),
});
const faq = defineModelAbility({
	name: "writing/faq",
	contractVersion: 1,
	label: "FAQ",
	description: "Write FAQ",
	model: "default",
	permission: "plugins:manage",
	instructions: "Write FAQ",
	input: z.strictObject({ topic: z.string() }),
	output: z.strictObject({ question: z.string() }),
});
const writing = defineExtension({ id: "writing", name: "Writing", version: "1.0.0", abilities: [count, faq] });
createTestStudio({ extensions: [writing], actor: { id: "a", role: 40 }, permissions: ["plugins:read"] });
const inspected: ConnectionInspection = { transport: "fake", services: [{ id: "x", status: "detected" }] };
const profile: ModelInfo["executionProfile"] = { max: 42, nested: [false] };
// @ts-expect-error Functions do not round-trip across cold starts.
const invalid: ModelInfo["executionProfile"] = { run: () => true };
// @ts-expect-error Unknown permissions cannot register.
defineAbility({ ...count, permission: "fictitious:write" });
void [profile, invalid, inspected];

import { bindAbility } from "emdash-studio/client";
const generate = bindAbility<typeof faq>("writing/faq", { protocolVersion: 1, contractVersion: 1 });
const draft = { topic: "test" };
const review = await generate.review(draft);
const result: string = (await generate.runReviewed(review, draft)).result.question;
// @ts-expect-error Current input is mandatory.
generate.runReviewed(review);
// @ts-expect-error Use the declared content.
generate.review({ text: "test" });
// @ts-expect-error Local operations have no external review.
bindAbility<typeof count>("writing/count", { protocolVersion: 1, contractVersion: 1 });
void result;

import type { Ai } from "@cloudflare/workers-types";
import { createWorkersAI } from "emdash-studio/cloudflare";
import { createStudio } from "emdash-studio/platform";
import { runProviderConformance, type ProviderCase } from "emdash-studio/testing";

declare const env: { AI: Ai };
const serviceInfo = { configRevision: "2026-r1", processingNotice: "Processed by Workers AI" };
createStudio(
	{},
	{
		extensions: [writing],
		...createWorkersAI({
			...serviceInfo,
			binding: () => env.AI,
			destinationId: "chosen-worker",
			gateway: { id: "approved" },
		}),
	},
);
createWorkersAI({ ...serviceInfo, accountId: "account", apiToken: "secret" });
// @ts-expect-error REST may never route to a Gateway.
createWorkersAI({ ...serviceInfo, accountId: "account", apiToken: "secret", gateway: { id: "not-allowed" } });
// @ts-expect-error Reject two transports.
createWorkersAI({ ...serviceInfo, accountId: "account", apiToken: "secret", binding: env.AI });
const scenario: ProviderCase = "wrong-profile";
void [runProviderConformance, scenario];
