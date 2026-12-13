import { hasPermission } from "@emdash-cms/auth";
import { z } from "zod";
import { theme } from "./abilities.mjs";
import { postSchema } from "./content.mjs";
import { generate } from "./generate.mjs";
import { chooseView } from "./assistant.mjs";
import { baseTheme, contrastProblem } from "./theme.mjs";
import { AbilityError } from "./registry.mjs";
import { catalogService, checkModel } from "./ai-catalog.mjs";
import { changedTasks, limits, matchesCheck, tasks, resolveModels, testLifetime } from "./ai-options.mjs";
import { modelName, tuning, preferences, readPreferences, settingsKey } from "./ai-preferences.mjs";

const admin = { permission: "plugins:manage" };
const get = { ...admin, methods: ["GET"] };
const post = { ...admin, methods: ["POST"], request: { body: "json", maxBytes: 4096 } };
const testInput = z
	.strictObject({
		model: modelName,
		task: z.enum(tasks),
		parameters: tuning,
		confirmed: z.literal(true),
	})
	.refine(({ task, parameters }) => (parameters.max_tokens ?? 0) <= limits[task]);
const saveInput = z.strictObject({ revision: z.string().min(1).max(128).nullable(), value: preferences });
const evidenceKey = (ctx, task) => "ai-check:" + ctx.user.id + ":" + task;

async function testModel(ai, { model, task, parameters }) {
	// Never use site copy, author instructions, theme settings or an MCP session.
	if (task === "assistant") {
		const tool = {
			name: "schema_get_collection",
			description: "Read the fields of a collection.",
			inputSchema: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] },
		};
		const view = await chooseView(() => ai, { model, parameters }, tool, "Which fields are required for a blog post?");
		if (view !== "required") throw new Error();
		return;
	}
	const prompt =
		task === "post"
			? "Write a short title, excerpt and one sentence about a library opening on Monday."
			: "Suggest a white canvas with dark text and regular spacing.";
	const value = await generate(
		ai,
		{
			model,
			baseTheme,
			parameters: { ...parameters, max_tokens: Math.min(parameters.max_tokens ?? limits[task], 256) },
		},
		task,
		prompt,
	);
	if (task === "post") postSchema.parse(value);
	else if (contrastProblem(theme.parse(value))) throw new Error();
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
	const catalog = catalogService();
	async function status(ctx) {
		const [{ value }, ai] = await Promise.all([readPreferences(ctx), getAI()]);
		return {
			enabled: value.enabled,
			ready: value.enabled && typeof ai?.run === "function",
			models: resolveModels(config.model, value),
			canManage: hasPermission(ctx.user, admin.permission),
		};
	}
	async function settings(ctx) {
		const [record, ai, recent] = await Promise.all([readPreferences(ctx), getAI(), checks(ctx)]);
		return {
			...record,
			siteModel: config.model,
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
				const { controls, ranges } = await checkModel(ai, await catalog(ai), ctx.input.name, undefined, true);
				return { controls, ranges };
			},
		},
		"settings/ai/test": {
			...post,
			input: testInput,
			async handler(ctx) {
				if (!ctx.user?.id) throw new AbilityError("Sign in to test a model.", 403);
				const { task, model, parameters } = ctx.input;
				const { value } = await readPreferences(ctx);
				if (!value.enabled) throw new AbilityError("Enable Workers AI and save before testing.", 403);
				const ai = await getAI();
				if (!ai?.run) throw new AbilityError("Connect Workers AI before testing.", 503);
				const listing = await catalog(ai);
				await checkModel(ai, listing, model, parameters);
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
				});
				const controller = new AbortController();
				let failureStatus;
				// The timeout also cancels both the native binding and the local REST request.
				const sample = {
					async run(name, input) {
						try {
							return await ai.run(name, input, { signal: controller.signal });
						} catch (error) {
							failureStatus = error?.status;
							throw new Error();
						}
					},
				};
				let timer;
				try {
					await Promise.race([
						testModel(sample, ctx.input),
						new Promise((_, reject) => {
							timer = setTimeout(() => reject(new Error()), 45000);
						}),
					]);
				} catch {
					controller.abort();
					// A later failure invalidates a previous pass without changing site preferences.
					await ctx.kv.set(evidenceKey(ctx, task), outcome(false));
					if (failureStatus === 429) throw new AbilityError("Workers AI is rate limited or out of quota.", 429);
					if ([401, 403].includes(failureStatus))
						throw new AbilityError("Workers AI denied inference. Check the account and model permissions.", 403);
					if (Date.now() - start >= 45000) throw new AbilityError("Workers AI did not respond in time.", 504);
					throw new AbilityError(
						"Model test failed. Check access, quota and structured output support for this task.",
						502,
					);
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
				if (changed.length || newDefault) {
					const ai = await getAI();
					const listing = await catalog(ai);
					if (newDefault) await checkModel(ai, listing, value.model);
					const recent = await checks(ctx);
					for (const task of changed) {
						const model = await checkModel(ai, listing, after[task], value.parameters[task]);
						const check = recent[task];
						const matches = matchesCheck(check, listing.source, model.name, value.parameters[task]);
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
