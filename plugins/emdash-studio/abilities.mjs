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
import {
	actionColors,
	auditTheme,
	contrastProblem,
	coreColors,
	defaultPreviewPages,
	defaultThemePolicy,
	fonts,
	headingWeights,
	nightColors,
	normalizePreviewPath,
	normalizeTheme,
	previewPath,
	radii,
	resolveStoredTheme,
	resolveThemePolicy,
	spacing,
	surfaceColors,
	themeCSS,
	typeScales,
} from "./theme.mjs";

export const themeKey = "state:theme";
const hex = z.string().regex(/^#[a-fA-F0-9]{6}$/);

function themeShape(policy = defaultThemePolicy, { partial = false } = {}) {
	const resolved = resolveThemePolicy(policy);
	const maybe = (schema) => (partial ? schema.optional() : schema);
	return {
		...Object.fromEntries(Object.keys(coreColors).map((key) => [key, hex])),
		...Object.fromEntries(Object.keys(surfaceColors).map((key) => [key, maybe(hex)])),
		type: z.enum(Object.keys(fonts)),
		typeScale: maybe(z.enum(Object.keys(typeScales))),
		headingWeight: maybe(z.enum(Object.keys(headingWeights))),
		radius: maybe(z.enum(Object.keys(radii))),
		space: z.enum(Object.keys(spacing)),
		...(resolved.allowActions
			? Object.fromEntries(Object.keys(actionColors).map((key) => [key, maybe(hex)]))
			: {}),
		...(resolved.allowNight
			? Object.fromEntries(Object.keys(nightColors).map((key) => [key, maybe(hex)]))
			: {}),
	};
}

export function themeSchema(policy = defaultThemePolicy, options) {
	return z.strictObject(themeShape(policy, options));
}

export const theme = themeSchema();

const themePolicySchema = z.strictObject({
	allowActions: z.boolean(),
	allowNight: z.boolean(),
	nightSelector: z.string(),
});

const previewPageSchema = z.strictObject({
	path: z.string(),
	label: z.string(),
});

const contrastCheckSchema = z.strictObject({
	id: z.string(),
	label: z.string(),
	fg: hex,
	bg: hex,
	ratio: z.number(),
	required: z.number(),
	ok: z.boolean(),
	grade: z.enum(["AAA", "AA", "Fail"]),
});

const revision = z.string().min(1).max(128).nullable();
const change = { revision, confirmed: z.literal(true) };
const read = { readonly: true, idempotent: true };
const admin = "plugins:manage";

export function studioAbilities(config, { getAI, purge }) {
	const policy = resolveThemePolicy(config.themePolicy);
	const fullTheme = themeSchema(policy);
	const inputTheme = themeSchema(policy, { partial: true });
	const previewInput = z.strictObject({
		...themeShape(policy, { partial: true }),
		page: z.string().max(200).optional(),
	});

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
			output: kind === "post" ? postSchema : fullTheme,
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
		description: "Read active overrides, original theme tokens, policy, preview pages, revision and Workers AI availability.",
		permission: "plugins:read",
		mcp: true,
		annotations: read,
		input: z.strictObject({}),
		output: z.strictObject({
			model: z.string(),
			ready: z.boolean(),
			active: fullTheme.nullable(),
			base: fullTheme,
			tokens: z.record(z.string(), z.array(z.string())),
			policy: themePolicySchema,
			previewPages: z.array(previewPageSchema),
			revision,
		}),
		async execute(ctx) {
			const active = await ctx.kv.getVersioned(themeKey);
			const stored = resolveStoredTheme(active?.value, { base: config.baseTheme, policy });
			const { value, invalid } = await readPreferences(ctx);
			const ai = await getAI();
			return {
				model: value.model ?? config.model,
				ready: !invalid && value.enabled && typeof ai?.run === "function",
				base: config.baseTheme,
				tokens: config.tokens,
				policy,
				previewPages: config.previewPages ?? defaultPreviewPages,
				active: stored?.theme ?? null,
				revision: active?.revision ?? null,
			};
		},
	});

	registry.registerAbility({
		name: "studio/preview-theme",
		label: "Preview theme",
		category: "appearance",
		description:
			"Check contrast across surfaces and return a relative EmDash admin review link and preview CSS. Share the link with the user. Saves nothing.",
		permission: "plugins:read",
		mcp: true,
		annotations: read,
		input: previewInput,
		output: z.strictObject({
			reviewPath: z.string(),
			css: z.string(),
			problem: z.string().nullable(),
			checks: z.array(contrastCheckSchema),
		}),
		async execute(ctx, suggestion) {
			const { page: requestedPage, ...themeInput } = suggestion;
			const targetPage = requestedPage === undefined ? "/" : normalizePreviewPath(requestedPage);
			if (!targetPage) throw new AbilityError("Choose a valid public page path to preview.");
			const normalized = normalizeTheme(themeInput, config.baseTheme, policy);
			if (!normalized) throw new AbilityError("Choose a valid palette, typography, corners and spacing.");
			const audit = auditTheme(normalized, policy);
			return {
				reviewPath: previewPath(normalized, policy, targetPage),
				css: themeCSS(normalized, config.tokens, policy),
				problem: audit.problem,
				checks: audit.checks,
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
			input: z.strictObject(reset ? change : { ...change, theme: inputTheme }),
			output: z.strictObject({
				active: fullTheme.nullable(),
				revision: z.string(),
				warning: z.string().optional(),
			}),
			async execute(ctx, input) {
				const next = reset ? null : normalizeTheme(input.theme, config.baseTheme, policy);
				if (!reset) {
					if (!next) throw new AbilityError("Choose a valid palette, typography, corners and spacing.");
					const issue = contrastProblem(next, policy);
					if (issue) throw new AbilityError(issue);
					themeCSS(next, config.tokens, policy);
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
