import { z } from "zod";
import { AbilityError } from "./registry.mjs";
import { defaults, efforts, limits, numericControls, tasks, resolveModels } from "./ai-options.mjs";

export const settingsKey = "workers-ai";
export const modelName = z
	.string()
	.max(200)
	.regex(/^@?[a-zA-Z0-9][\w.-]*(?:\/[a-zA-Z0-9_][\w.:+-]*)+$/);
export const tuning = z.strictObject({
	...Object.fromEntries(
		Object.entries(numericControls).map(([key, [, min, max, integer]]) => {
			const type = integer ? z.number().int() : z.number();
			return [key, type.min(min).max(max).optional()];
		}),
	),
	reasoning_effort: z.enum([...efforts, "enabled"]).optional(),
});
const taskRecord = (schema) => z.strictObject(Object.fromEntries(tasks.map((task) => [task, schema.optional()])));
export const preferences = z
	.strictObject({
		enabled: z.boolean(),
		model: modelName.nullable(),
		overrides: taskRecord(modelName),
		parameters: taskRecord(tuning),
	})
	.refine((value) => tasks.every((task) => (value.parameters[task]?.max_tokens ?? 0) <= limits[task]));

export async function readPreferences(ctx) {
	const record = await ctx.settings?.getVersioned(settingsKey);
	if (!record) return { value: defaults, revision: null };
	const parsed = preferences.safeParse(record.value);
	if (!parsed.success) throw new AbilityError("Invalid Workers AI settings. Check the stored configuration.", 500);
	return { value: parsed.data, revision: record.revision };
}

// Resolve on every request, including editor and MCP invocations. Never mutate the descriptor.
export async function taskConfig(ctx, config, task) {
	const { value } = await readPreferences(ctx);
	if (!value.enabled) throw new AbilityError("Workers AI is disabled in Model Studio settings.", 403);
	return { ...config, model: resolveModels(config.model, value)[task], parameters: value.parameters[task] };
}
