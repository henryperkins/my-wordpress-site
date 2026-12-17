import { z } from "zod";
import { createAbilityRegistry, AbilityError } from "./registry.mjs";
import { readPreferences, taskConfig } from "./ai-preferences.mjs";
import { draftPrompt, generate } from "./generate.mjs";
import { metadataInputSchema, metadataSchema } from "./page-metadata.mjs";
import {
	draftInputSchema,
	excerptSchema,
	normalizeTitlesResult,
	postSchema,
	titlesSchema,
} from "./content.mjs";
import { colors, contrastProblem, fonts, previewPath, readTheme, spacing, themeCSS } from "./theme.mjs";

export const themeKey = "state:theme";
const hex = z.string().regex(/^#[a-fA-F0-9]{6}$/);
export const theme = z.strictObject({
	...Object.fromEntries(Object.keys(colors).map((key) => [key, hex])),
	type: z.enum(Object.keys(fonts)),
	space: z.enum(Object.keys(spacing)),
});
const revision = z.string().min(1).max(128).nullable();
const change = { revision, confirmed: z.literal(true) };
const read = { readonly: true, idempotent: true };
const admin = "plugins:manage";

export function studioAbilities(config, { getAI, purge }) {
	const registry = createAbilityRegistry();
	registry.registerCategory({ slug: "content", label: "Content", description: "Generate post and page suggestions for review." });
	registry.registerCategory({
		slug: "appearance",
		label: "Appearance",
		description: "Review and manage theme tokens.",
	});

	for (const kind of ["post", "theme"]) {
		registry.registerAbility({
			name: "studio/generate-" + kind,
			label: "Generate " + kind,
			category: kind === "post" ? "content" : "appearance",
			description:
				kind === "post"
					? "Generate post text with Workers AI. Uses inference quota. Saves nothing. After review, use EmDash content_create with draft status to save."
					: "Generate a theme suggestion with Workers AI. Uses inference quota. Saves nothing.",
			permission: admin,
			mcp: true,
			annotations: { destructive: true },
			input: z.strictObject({ prompt: z.string().trim().min(1).max(3000) }),
			output: kind === "post" ? postSchema : theme,
			async execute(ctx, { prompt }) {
				const options = await taskConfig(ctx, config, kind);
				const ai = await getAI();
				if (!ai?.run) throw new AbilityError("Connect Workers AI to generate suggestions.", 503);
				return generate(ai, options, kind, prompt);
			},
		});
	}

	for (const [kind, label, description, output, inputSchema = draftInputSchema] of [
		[
			"excerpt",
			"Suggest excerpt",
			"Suggest an excerpt from an existing draft with Workers AI. Uses inference quota. Saves nothing.",
			excerptSchema,
		],
		[
			"titles",
			"Suggest titles",
			"Suggest three alternative titles from an existing draft with Workers AI. Uses inference quota. Saves nothing.",
			titlesSchema,
		],
		[
			"page-metadata",
			"Suggest page summary and keywords",
			"Suggest a summary and search keywords from approved page text with Workers AI. Uses inference quota. Saves nothing.",
			metadataSchema,
			metadataInputSchema,
		],
	]) {
		registry.registerAbility({
			name: "studio/suggest-" + kind,
			label,
			category: "content",
			description,
			permission: admin,
			mcp: kind !== "page-metadata",
			annotations: { destructive: true },
			input: inputSchema,
			output,
			async execute(ctx, input) {
				const options = await taskConfig(ctx, config, "post");
				const ai = await getAI();
				if (!ai?.run) throw new AbilityError("Connect Workers AI to generate suggestions.", 503);
				const result = await generate(ai, options, kind, draftPrompt(input));
				return kind === "titles" ? normalizeTitlesResult(result) : result;
			},
		});
	}

	registry.registerAbility({
		name: "studio/get-theme",
		label: "Read theme",
		category: "appearance",
		description: "Read active overrides, original theme tokens, revision and Workers AI availability.",
		permission: "plugins:read",
		mcp: true,
		annotations: read,
		input: z.strictObject({}),
		output: z.strictObject({
			model: z.string(),
			ready: z.boolean(),
			active: theme.nullable(),
			base: theme,
			tokens: z.record(z.string(), z.array(z.string())),
			revision,
		}),
		async execute(ctx) {
			const active = await ctx.kv.getVersioned(themeKey);
			const { value, invalid } = await readPreferences(ctx);
			const ai = await getAI();
			return {
				model: value.model ?? config.model,
				ready: !invalid && value.enabled && typeof ai?.run === "function",
				base: config.baseTheme,
				tokens: config.tokens,
				active: readTheme(active?.value),
				revision: active?.revision ?? null,
			};
		},
	});

	registry.registerAbility({
		name: "studio/preview-theme",
		label: "Preview theme",
		category: "appearance",
		description:
			"Check contrast and return a relative EmDash admin review link and preview CSS. Share the link with the user. Saves nothing.",
		permission: "plugins:read",
		mcp: true,
		annotations: read,
		input: theme,
		output: z.strictObject({ reviewPath: z.string(), css: z.string(), problem: z.string().nullable() }),
		async execute(ctx, suggestion) {
			return {
				reviewPath: previewPath(suggestion),
				css: themeCSS(suggestion, config.tokens),
				problem: contrastProblem(suggestion),
			};
		},
	});

	for (const reset of [false, true]) {
		registry.registerAbility({
			name: reset ? "studio/reset-theme" : "studio/apply-theme",
			label: reset ? "Restore original theme" : "Apply theme",
			category: "appearance",
			description: reset
				? "Remove approved overrides from the public site."
				: "Activate reviewed styling on public pages.",
			permission: admin,
			mcp: false,
			annotations: { destructive: true },
			input: z.strictObject(reset ? change : { ...change, theme }),
			output: z.strictObject({ active: theme.nullable(), revision: z.string(), warning: z.string().optional() }),
			async execute(ctx, input) {
				const next = reset ? null : input.theme;
				if (next) {
					const issue = contrastProblem(next);
					if (issue) throw new AbilityError(issue);
					themeCSS(next, config.tokens);
				}
				const result = await ctx.kv.compareAndSet(themeKey, input.revision, next ?? {});
				if (!result.applied)
					throw new AbilityError("The theme changed in another session. Reload to review it.", 409);
				let warning;
				try {
					await purge?.();
				} catch {
					warning = "Theme saved. Cached pages may show the previous design until refreshed.";
				}
				return { active: next, revision: result.revision, warning };
			},
		});
	}
	return registry;
}
