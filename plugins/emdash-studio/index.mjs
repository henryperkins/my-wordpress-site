import { definePlugin } from "emdash";
import { installSDK } from "./sdk-routes.mjs";
import { nativeAI } from "./ai-binding.mjs";
import { catalogService } from "./ai-catalog.mjs";
import { aiRoutes } from "./ai-settings.mjs";
import { assistantRoutes } from "./assistant.mjs";
import { siteIntelligenceRoutes } from "./site-intelligence.mjs";
import { studioAbilities, themeKey } from "./abilities.mjs";
export { createAbilityRegistry, AbilityError } from "./registry.mjs";
import { defaultModel } from "./generate.mjs";
import {
	defaultTokens,
	legacyThemeCSS,
	resolveBaseTheme,
	resolvePreviewPages,
	resolveStoredTheme,
	resolveThemePolicy,
	themeCSS,
} from "./theme.mjs";

const identity = { id: "model-studio", version: "0.1.0" };
const adminEntry = "emdash-studio/admin";
export function modelStudio(options = {}) {
	return {
		...identity,
		displayName: "Model Studio",
		description:
			"Connect AI once and share it across your plugins. Includes tools for writing, design and site checks.",
		format: "native",
		entrypoint: "emdash-studio",
		adminEntry: options.adminEntry ?? adminEntry,
		options,
	};
}

async function workersAI() {
	try {
		const { env } = await import("cloudflare:workers");
		return nativeAI(env.AI);
	} catch {
		return null;
	}
}

// Runtime services are separate from Astro's serialized, non-secret descriptor options.
export function createPlugin(
	options = {},
	{ getAI = workersAI, purge, registerAbilities, assistant, siteIntelligence, sdk } = {},
) {
	const themePolicy = resolveThemePolicy(options.themePolicy);
	const resolvedBaseTheme = resolveBaseTheme(options.baseTheme, themePolicy);
	const previewPages = resolvePreviewPages(options.previewPages);
	const config = {
		model: defaultModel,
		collection: "posts",
		titleField: "title",
		excerptField: "excerpt",
		bodyField: "content",
		...options,
		tokens: options.tokens ?? defaultTokens,
		themePolicy,
		baseTheme: resolvedBaseTheme,
		previewPages,
		catalog: catalogService(),
	};
	const registry = studioAbilities(config, { getAI, purge });
	registerAbilities?.(registry);
	const sdkRoutes = sdk ? installSDK(registry, sdk, config) : {};
	const { routes, mcp } = registry.compile();
	const { collection, titleField, excerptField, bodyField } = config;
	return definePlugin({
		displayName: "Model Studio",
		...identity,
		capabilities: ["hooks.page-fragments:register"],
		admin: {
			entry: options.adminEntry ?? adminEntry,
			pages: [{ path: "/studio", label: "Model Studio", icon: "plugs" }],
		},
		mcp,
		routes: {
			...routes,
			...sdkRoutes,
			...assistantRoutes(config, { assistant, getAI, siteIntelligence }),
			...siteIntelligenceRoutes(config, { siteIntelligence }),
			...aiRoutes(config, getAI),
			// Native admin pages receive no descriptor options. Expose only the field mapping.
			"post-target": {
				methods: ["GET"],
				permission: "plugins:read",
				handler: async () => ({ collection, titleField, excerptField, bodyField, ...(sdk && { sdk: true }) }),
			},
		},
		hooks: {
			"page:fragments": async (event, ctx) => {
				if (event.page.path.startsWith("/_emdash/")) return null;
				const stored = resolveStoredTheme(await ctx.kv.get(themeKey), {
					base: config.baseTheme,
					policy: config.themePolicy,
				});
				if (!stored) return null;
				const css = stored.legacy
					? legacyThemeCSS(stored.raw, config.tokens)
					: themeCSS(stored.theme, config.tokens, config.themePolicy);
				return {
					kind: "html",
					placement: "head",
					key: "model-studio-theme",
					html: '<style id="model-studio-theme">' + css + "</style>",
				};
			},
		},
	});
}

export default createPlugin;
