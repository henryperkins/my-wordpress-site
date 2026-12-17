import { definePlugin } from "emdash";
import { nativeAI } from "./ai-binding.mjs";
import { catalogService } from "./ai-catalog.mjs";
import { aiRoutes } from "./ai-settings.mjs";
import { assistantRoutes } from "./assistant.mjs";
import { studioAbilities, themeKey } from "./abilities.mjs";
export { createAbilityRegistry, AbilityError } from "./registry.mjs";
import { defaultModel } from "./generate.mjs";
import { baseTheme, contrastProblem, defaultTokens, readTheme, themeCSS } from "./theme.mjs";

const identity = { id: "model-studio", version: "0.1.0" };
const adminEntry = "emdash-studio/admin";
export function modelStudio(options = {}) {
	return {
		...identity,
		displayName: "Model Studio",
		description: "Draft posts, review page search text and preview theme changes with Cloudflare Workers AI.",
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
export function createPlugin(options = {}, { getAI = workersAI, purge, registerAbilities, assistant } = {}) {
	const config = {
		model: defaultModel,
		baseTheme,
		tokens: defaultTokens,
		collection: "posts",
		titleField: "title",
		excerptField: "excerpt",
		bodyField: "content",
		...options,
		catalog: catalogService(),
	};
	const registry = studioAbilities(config, { getAI, purge });
	registerAbilities?.(registry);
	const { routes, mcp } = registry.compile();
	const { collection, titleField, excerptField, bodyField } = config;
	return definePlugin({
		displayName: "Model Studio",
		...identity,
		capabilities: ["hooks.page-fragments:register"],
		admin: {
			entry: options.adminEntry ?? adminEntry,
			pages: [{ path: "/studio", label: "Model Studio", icon: "paint-brush" }],
		},
		mcp,
		routes: {
			...routes,
			...assistantRoutes(config, { assistant, getAI }),
			...aiRoutes(config, getAI),
			// Native admin pages receive no descriptor options. Expose only the field mapping.
			"post-target": {
				methods: ["GET"],
				permission: "plugins:read",
				handler: async () => ({ collection, titleField, excerptField, bodyField }),
			},
		},
		hooks: {
			"page:fragments": async (event, ctx) => {
				if (event.page.path.startsWith("/_emdash/")) return null;
				const theme = readTheme(await ctx.kv.get(themeKey));
				if (!theme || contrastProblem(theme)) return null;
				return {
					kind: "html",
					placement: "head",
					key: "model-studio-theme",
					html: '<style id="model-studio-theme">' + themeCSS(theme, config.tokens) + "</style>",
				};
			},
		},
	});
}

export default createPlugin;
