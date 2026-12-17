import { fileURLToPath } from "node:url";
import cloudflare from "@astrojs/cloudflare";
import { cacheCloudflare } from "@astrojs/cloudflare/cache";
import react from "@astrojs/react";
import { d1, r2, sandbox } from "@emdash-cms/cloudflare";
import { aiSearch, cloudflareEmail } from "@emdash-cms/cloudflare/plugins";
import { formsPlugin } from "@emdash-cms/plugin-forms";
import { defineConfig, fontProviders } from "astro/config";
import emdash from "emdash/astro";
import { modelStudio } from "emdash-studio";

// Virtual modules import these files by absolute path. Forward slashes keep Rolldown from
// treating a Windows path as an unresolved specifier.
const modulePath = (relativePath) =>
	fileURLToPath(new URL(relativePath, import.meta.url)).replaceAll("\\", "/");

// EmDash imports this from a virtual module, so a relative path will not resolve.
// Preserve sandbox()'s check that the LOADER binding is configured.
const sandboxRunner = sandbox() ? modulePath("./src/lib/plugin-sandbox.ts") : undefined;

// Serve the same Latin subsets and weight selections on every build. The upstream
// Google Fonts response can change even when the family and weight list do not.
const latinFaces = (file, weights, style = "normal") =>
	weights.map((weight) => ({
		src: ["./src/fonts/" + file + ".woff2"],
		style,
		weight,
		unicodeRange: [
			"U+0000-00FF", "U+0131", "U+0152-0153", "U+02BB-02BC", "U+02C6", "U+02DA", "U+02DC", "U+0304",
			"U+0308", "U+0329", "U+2000-206F", "U+20AC", "U+2122", "U+2191", "U+2193", "U+2212", "U+2215", "U+FEFF", "U+FFFD",
		],
	}));

export default defineConfig({
	output: "server",
	// Keep `astro dev` off Cloudflare's remote bindings. AI_SEARCH only exists remotely, so a dev run would index
	// local seed and draft content into the production search instance; in dev, search calls fail instead.
	adapter: cloudflare({ remoteBindings: false }),
	// The gateway sends anonymous page reads to the cached PublicPages entrypoint. Pages opt in through
	// cachePage() in their frontmatter, with the EmDash content and menu tags used for invalidation.
	cache: { provider: { ...cacheCloudflare(), entrypoint: modulePath("./src/lib/page-cache-provider.ts") } },
	image: {
		layout: "constrained",
		responsiveStyles: true,
	},
	integrations: [
		react(),
		emdash({
			// coalesce (experimental) batches SELECTs started together into one D1 round trip. A write started in
			// the same turn as a read may run first, so await any read a write depends on before issuing the write.
			database: d1({ binding: "DB", session: "auto", coalesce: true }),
			// Cloudflare applies migrations before traffic, and both builds keep that check.
			// Spacefast has no separate migration step; its outer middleware applies
			// them before this check runs.
			migrations: { runtime: "check" },
			middleware: { outer: modulePath("./src/spacefast/outer-middleware.ts") },
			storage: r2({ binding: "MEDIA" }),
			sandboxRunner,
			// Site search: Cloudflare AI Search through the AI_SEARCH namespace binding in wrangler.jsonc.
			// Posts live under /blog, so their result links need their own template.
			plugins: [
				{
					...modelStudio({
						adminEntry: modulePath("./src/lib/model-studio-admin.ts"),
						voice: "Lakefront Digital writes plain-English guides for small businesses in the US. Use we for the business, without implying a team. Focus on ongoing website care. Do not invent business claims.",
					}),
					entrypoint: modulePath("./src/lib/model-studio.ts"),
				},
				{
					...formsPlugin(),
					entrypoint: modulePath("./src/lib/forms-plugin.ts"),
					componentsEntry: undefined,
					capabilities: ["email:send"],
					allowedHosts: [],
				},
				cloudflareEmail({
					binding: "CMS_EMAIL",
					from: { email: "welcome@webmail.lakefrontdigital.io", name: "Lakefront Digital" },
					replyTo: "hello@lakefrontdigital.io",
				}),
				aiSearch({
					instanceName: "emdash-ai-search",
					urlTemplates: { posts: "/blog/{slug}", pages: "/{slug}" },
				}),
			],
		}),
	],
	// Lakefront Digital type pairing: Manrope (headings, nav, buttons) + Source Sans 3 (body, forms).
	fonts: [
		{
			provider: fontProviders.local(),
			name: "Manrope",
			cssVariable: "--font-display",
			options: { variants: latinFaces("manrope/latin", [400, 500, 600, 700, 800]) },
			fallbacks: ["ui-sans-serif", "system-ui", "sans-serif"],
		},
		{
			provider: fontProviders.local(),
			name: "Source Sans 3",
			cssVariable: "--font-body",
			options: {
				variants: [
					...latinFaces("source-sans-3/latin", [400, 600, 700]),
					...latinFaces("source-sans-3/latin-italic", [400, 600, 700], "italic"),
				],
			},
			fallbacks: ["ui-sans-serif", "system-ui", "sans-serif"],
		},
	],
	devToolbar: { enabled: false },
});
