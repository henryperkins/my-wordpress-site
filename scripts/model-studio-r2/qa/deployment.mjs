// Imported from a clean temporary site so all Studio imports resolve to the
// packed public SDK. Keep the host recipe independent of the UI and test HTTP.
import { Kysely } from "kysely";
import { createDialect } from "@emdash-cms/cloudflare/db/d1";
import { createWorkersAI } from "emdash-studio/cloudflare";
import {
	createCloudflareRunner,
	createEmDashWorkflowAccess,
	createRunStore,
} from "emdash-studio/cloudflare/workflows";
import writing, { countWords, faq } from "@example/writing-tools/studio";
import { brief } from "@example/briefs/studio";
import { liveTrial, trialAI, trialModel, trialText, joinFaqs } from "./gate.mjs";
import { defineWorkflow } from "emdash-studio/workflows";
const follow = defineWorkflow({
	name: "checks/faq-rewrite",
	version: "1.0.0",
	label: "FAQ follow-up",
	description: "Draft two FAQs and use both answers as the source for the next step.",
	input: brief.input,
	output: faq.output,
	examples: [{ id: "museum", label: "Museum hours", input: { text: trialText } }],
})
	.step("draft", faq, { map: ({ input }) => ({ content: input.text }), fixture: "museum" })
	.step("rewrite", faq, { map: ({ steps }) => ({ content: joinFaqs(steps.draft) }), fixture: "museum" })
	.finish(({ steps }) => steps.rewrite);

export function deployment(env) {
	const db = new Kysely({ dialect: createDialect({ binding: "DB" }) });
	const host = {
		site: env.QA_NAME,
		environment: "synthetic",
		origin: env.QA_ORIGIN,
		alias: "Isolated workflow test",
		deployment: env.QA_GENERATION,
		runnerId: env.QA_NAME + "-flow",
		storageId: env.QA_NAME + "-runs",
		connectionRevision: "1",
		storageNotice:
			"Cloudflare D1 stores this synthetic run separately from your site for up to 24 hours. Use test content only.",
		maintenance: true,
		resolveOwner: createEmDashWorkflowAccess(db),
		noRetries: true,
		unattended: {
			revision: "1",
			grants: [
				{
					workflow: brief.name,
					version: brief.version,
					modelId: trialModel,
					serviceId: "workers-ai",
					steps: [{ id: "draft", ability: faq.name, contractVersion: 1, maxOutputTokens: 768 }],
					budget: { maxCalls: 1, maxRequestedOutputTokens: 768 },
				},
			],
		},
	};
	const paid = liveTrial(env.QA_GENERATION);
	if (!paid) delete host.unattended;
	const paired = env.QA_GENERATION === "v3";
	if (paired)
		host.unattended.grants.push({
			workflow: follow.name,
			version: follow.version,
			modelId: trialModel,
			serviceId: "workers-ai",
			steps: ["draft", "rewrite"].map((id) => ({
				id,
				ability: faq.name,
				contractVersion: 1,
				maxOutputTokens: 384,
			})),
			budget: { maxCalls: 2, maxRequestedOutputTokens: 768 },
		});
	const catalog = {
		...(paid
			? {
					...createWorkersAI({
						binding: trialAI(env),
						destinationId: env.QA_NAME,
						configRevision: "1",
						processingNotice: "Cloudflare Workers AI processes synthetic test content via a direct binding.",
						preferredModels: [trialModel],
						tuning: { max_tokens: 768 },
					}),
					allowedModels: [trialModel],
					defaultModel: trialModel,
				}
			: {}),
		extensions: [writing],
		workflows: {
			definitions: paired ? [brief, follow] : [brief],
			pure: [countWords],
			models: [faq],
			durable: () => createCloudflareRunner({ env, host }),
		},
	};
	return { env, host, catalog, store: createRunStore(env.STUDIO_RUNS, host) };
}
