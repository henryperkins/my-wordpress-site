import { hasPermission } from "@emdash-cms/auth";
import { z } from "zod";
import { wrapBinding } from "./ai-binding.mjs";
import { themeSchema } from "./abilities.mjs";
import { postSchema } from "./content.mjs";
import { generate } from "./generate.mjs";
import { completionIssue } from "./ai-compat.mjs";
import { chooseView } from "./assistant.mjs";
import { contrastProblem, defaultThemePolicy, resolveBaseTheme, resolveThemePolicy } from "./theme.mjs";
import { AbilityError } from "./registry.mjs";
import { catalogService, checkModel, inspectModel } from "./ai-catalog.mjs";
import {
	changedTasks,
	contractKey,
	matchesCheck,
	tasks,
	resolveModels,
	testLifetime,
	tokenLimit,
} from "./ai-options.mjs";
import { modelName, tuning, preferences, readPreferences, settingsKey } from "./ai-preferences.mjs";

const admin = { permission: "plugins:manage" };
const get = { ...admin, methods: ["GET"] };
const post = { ...admin, methods: ["POST"], request: { body: "json", maxBytes: 4096 } };
const testInput = z.strictObject({
	model: modelName,
	task: z.enum(tasks),
	parameters: tuning,
	confirmed: z.literal(true),
});
const saveInput = z.strictObject({ revision: z.string().min(1).max(128).nullable(), value: preferences });
const evidenceKey = (ctx, task) => "ai-check:" + ctx.user.id + ":" + task;

function syntheticThemePrompt(policy) {
	return [
		"Suggest a white canvas with white cards, soft light panels, dark text, dark secondary text, dark links, rounded corners and regular spacing.",
		...(policy.allowActions ? ["Include a primary button color with a high-contrast button label."] : []),
		...(policy.allowNight
			? ["Include a dark night canvas, dark night cards, light night text and bright night links."]
			: []),
	].join(" ");
}

async function testModel(ai, { model, task, parameters }, profile, policy = defaultThemePolicy) {
	// Never use site copy, author instructions, theme settings or an MCP session.
	const sample = { ...parameters, max_tokens: tokenLimit(profile, parameters) };
	if (task === "assistant") {
		const tool = {
			name: "schema_get_collection",
			description: "Read the fields of a collection.",
			inputSchema: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] },
		};
		const view = await chooseView(
			() => ai,
			{ model, parameters: sample, profile },
			tool,
			"Which fields are required for a blog post?",
		);
		return view === "required" ? null : "wrong_view";
	}
	const resolvedPolicy = resolveThemePolicy(policy);
	const prompt =
		task === "post"
			? "The library opens Monday. Return only JSON with title, excerpt and body. Use at most eight words per field."
			: syntheticThemePrompt(resolvedPolicy);
	const value = await generate(
		ai,
		{
			model,
			profile,
			baseTheme: resolveBaseTheme(undefined, resolvedPolicy),
			themePolicy: resolvedPolicy,
			parameters: sample,
		},
		task,
		prompt,
	);
	if (task === "post") postSchema.parse(value);
	else if (contrastProblem(themeSchema(resolvedPolicy).parse(value), resolvedPolicy)) return "contrast";
	return null;
}

// Use only the request's own status. The native binding throws an opaque
// InferenceUpstreamError by default and its last-request fields are shared.
function providerFailure(status) {
	if (status === 429) return new AbilityError("Workers AI is rate limited or out of quota.", 429);
	if (status === 402) return new AbilityError("Workers AI requires paid access. Check billing for this model.", 403);
	if (status === 401 || status === 403)
		return new AbilityError("Workers AI denied inference. Check the account and model permissions.", 403);
	if (status === 400 || status === 422)
		return new AbilityError(
			"Workers AI rejected the request. Check the model’s structured output and tuning support.",
			502,
		);
	if (status === 404)
		return new AbilityError("Model unavailable. Refresh the catalog and choose a current model.", 502);
	return new AbilityError("Workers AI is unavailable for this request. Try again later or choose another model.", 502);
}

function sampleFailure(issue, { task, parameters }, profile) {
	if (issue === "length") {
		if (Number.isFinite(parameters.max_tokens))
			return new AbilityError(
				`The sample reached your ${parameters.max_tokens}-token limit. Raise or clear Maximum tokens in Advanced controls.`,
				502,
			);
		const limit = tokenLimit(profile, parameters);
		return new AbilityError(
			limit == null
				? "The sample reached the model’s token limit before completing its answer. Set Maximum tokens in Advanced controls or choose a different model."
				: `The sample reached the model’s ${limit}-token limit before completing its answer. Raise Maximum tokens in Advanced controls or choose a different model.`,
			502,
		);
	}
	if (issue === "refusal") return new AbilityError("The model refused the sample. Choose a different model.", 502);
	if (issue === "contrast")
		return new AbilityError(
			"The sample palette did not meet the 4.5:1 contrast requirement. Choose a model that returns a light canvas with readable text and links.",
			502,
		);
	if (issue === "wrong_view")
		return new AbilityError(
			"The model misunderstood the sample. It didn’t select the required fields. Try a different model for Post-field questions.",
			502,
		);
	if (task === "assistant")
		return new AbilityError(
			"The model returned an invalid field selection format. Try a different model for Post-field questions.",
			502,
		);
	const expected = { post: "post", theme: "theme" }[task];
	return new AbilityError("The sample failed the required " + expected + " format check. Try a JSON mode model.", 502);
}

async function reserveTest(ctx) {
	const key = "ai-test-limit:" + ctx.user.id;
	const last = await ctx.kv.getVersioned(key);
	const now = Date.now();
	if (now - (last?.value ?? 0) < 3000 || !(await ctx.kv.compareAndSet(key, last?.revision ?? null, now)).applied)
		throw new AbilityError("Wait a few seconds before testing again.", 429);
}

async function checks(ctx) {
	if (!ctx.user?.id) throw new AbilityError("Sign in to manage Workers AI.", 403);
	const recent = {};
	await Promise.all(
		tasks.map(async (task) => {
			const item = await ctx.kv.get(evidenceKey(ctx, task));
			if (item && Date.now() - item.at < testLifetime) recent[task] = item;
		}),
	);
	return recent;
}

export function aiRoutes(config, getAI) {
	const catalog = config.catalog ?? catalogService();
	const policy = resolveThemePolicy(config.themePolicy);
	const publicPolicy = { allowActions: policy.allowActions, allowNight: policy.allowNight };
	async function status(ctx) {
		const [{ value, invalid }, ai] = await Promise.all([readPreferences(ctx), getAI()]);
		return {
			enabled: !invalid && value.enabled,
			ready: !invalid && value.enabled && typeof ai?.run === "function",
			models: resolveModels(config.model, value),
			canManage: hasPermission(ctx.user, admin.permission),
		};
	}
	async function settings(ctx) {
		const [record, ai, recent] = await Promise.all([readPreferences(ctx), getAI(), checks(ctx)]);
		return {
			...record,
			siteModel: config.model,
			themePolicy: publicPolicy,
			canInspect: typeof ai?.schema === "function",
			source: ai?.source === "rest" ? "rest" : ai?.run ? "binding" : "offline",
			checks: recent,
		};
	}
	return {
		"ai/status": { methods: ["GET"], permission: "plugins:read", handler: status },
		"settings/ai": { ...get, handler: settings },
		"settings/ai/models": { ...get, handler: async (ctx) => catalog(await getAI(), ctx.input?.refresh === "1") },
		"settings/ai/model": {
			...get,
			input: z.strictObject({ name: modelName }),
			async handler(ctx) {
				const ai = await getAI();
				const { controls, ranges, capabilities, schemaFound } = await inspectModel(
					ai,
					await catalog(ai),
					ctx.input.name,
				);
				return { controls, ranges, ...(capabilities ? { capabilities, schemaFound } : {}) };
			},
		},
		"settings/ai/test": {
			...post,
			input: testInput,
			async handler(ctx) {
				if (!ctx.user?.id) throw new AbilityError("Sign in to test a model.", 403);
				const { task, model, parameters } = ctx.input;
				const { value, invalid } = await readPreferences(ctx);
				if (invalid) throw new AbilityError("Invalid Workers AI settings. Check the stored configuration.", 500);
				if (!value.enabled) throw new AbilityError("Enable Workers AI and save before testing.", 403);
				const ai = await getAI();
				if (!ai?.run) throw new AbilityError("Connect Workers AI before testing.", 503);
				const listing = await catalog(ai);
				const profile = await checkModel(ai, listing, model, parameters);
				await reserveTest(ctx);
				const start = Date.now();
				const outcome = (passed) => ({
					model,
					task,
					parameters,
					passed,
					at: Date.now(),
					elapsed: Date.now() - start,
					source: listing.source,
					contract: contractKey(profile),
					...(task === "theme" && (policy.allowActions || policy.allowNight) ? { themePolicy: publicPolicy } : {}),
				});
				const controller = new AbortController();
				let failure;
				// The timeout also cancels both the native binding and the local REST request.
				const sample = wrapBinding(ai, {
					async run(name, input) {
						const options = { signal: controller.signal };
						if (listing.source === "binding") options.returnRawResponse = true;
						let result;
						try {
							result = await ai.run(name, input, options);
						} catch (error) {
							failure = providerFailure(error?.status);
							throw failure;
						}
						if (result instanceof Response) {
							if (!result.ok) {
								failure = providerFailure(result.status);
								await result.body?.cancel();
								throw failure;
							}
							result = await result.json();
						}
						const issue = completionIssue(result);
						if (issue) failure = sampleFailure(issue, ctx.input, profile);
						return result;
					},
				});
				let timer;
				let timedOut = false;
				try {
					const issue = await Promise.race([
						testModel(sample, ctx.input, profile, policy),
						new Promise((_, reject) => {
							timer = setTimeout(() => {
								timedOut = true;
								reject(new Error());
							}, 45000);
						}),
					]);
					if (issue) {
						failure = sampleFailure(issue, ctx.input, profile);
						throw failure;
					}
				} catch {
					clearTimeout(timer);
					controller.abort();
					// A later failure invalidates a previous pass without changing site preferences.
					await ctx.kv.set(evidenceKey(ctx, task), outcome(false));
					if (timedOut) throw new AbilityError("Workers AI did not respond in time.", 504);
					throw failure ?? sampleFailure(null, ctx.input, profile);
				} finally {
					clearTimeout(timer);
				}
				const check = outcome(true);
				await ctx.kv.set(evidenceKey(ctx, task), check);
				return check;
			},
		},
		"settings/ai/save": {
			...post,
			input: saveInput,
			async handler(ctx) {
				const { value, revision } = ctx.input;
				const current = await readPreferences(ctx);
				const conflict = () =>
					new AbilityError("Settings changed in another session. Reload settings before saving.", 409);
				if (current.revision !== revision) throw conflict();
				const after = resolveModels(config.model, value);
				// Returning to the untuned site descriptor must work even if discovery is offline.
				const changed = changedTasks(config.model, current.value, value).filter(
					(task) => after[task] !== config.model || Object.keys(value.parameters[task] ?? {}).length,
				);
				const newDefault = value.model && value.model !== current.value.model;
				// Re-enabling preserves unchanged tuning until the admin edits or tests it.
				const tuned =
					value.enabled && current.value.enabled
						? tasks.filter((task) => Object.keys(value.parameters[task] ?? {}).length)
						: [];
				if (changed.length || newDefault || tuned.length) {
					const ai = await getAI();
					const listing = await catalog(ai);
					if (newDefault) await checkModel(ai, listing, value.model);
					const recent = await checks(ctx);
					for (const task of new Set([...changed, ...tuned])) {
						const model = await checkModel(ai, listing, after[task], value.parameters[task]);
						if (!changed.includes(task)) continue;
						const check = recent[task];
						const matches = matchesCheck(
							check,
							listing.source,
							model.name,
							value.parameters[task],
							contractKey(model),
							task === "theme" ? policy : undefined,
						);
						if (matches ? !check.passed : model.support === "test")
							throw new AbilityError("Test the selected model for " + task + " before saving.");
					}
				}
				const result = await ctx.settings.compareAndSet(settingsKey, revision, value);
				if (!result.applied) throw conflict();
				return { value, revision: result.revision };
			},
		},
	};
}
