import { fileURLToPath } from "node:url";
import cloudflare from "@astrojs/cloudflare";
import { cacheCloudflare } from "@astrojs/cloudflare/cache";
import react from "@astrojs/react";
import { d1, r2, sandbox } from "@emdash-cms/cloudflare";
import { aiSearch, cloudflareEmail } from "@emdash-cms/cloudflare/plugins";
import { formsPlugin } from "@emdash-cms/plugin-forms";
import { defineConfig, fontProviders } from "astro/config";
import emdash from "emdash/astro";

// Virtual modules import these files by absolute path. Forward slashes keep Rolldown from
// treating a Windows path as an unresolved specifier.
const modulePath = (relativePath) =>
	fileURLToPath(new URL(relativePath, import.meta.url)).replaceAll("\\", "/");

// EmDash imports this from a virtual module, so a relative path will not resolve.
// Preserve sandbox()'s check that the LOADER binding is configured.
const sandboxRunner = sandbox() ? modulePath("./src/lib/plugin-sandbox.ts") : undefined;

export default defineConfig({
	output: "server",
	// Keep `astro dev` off Cloudflare's remote bindings. AI_SEARCH only exists remotely, so a dev run would index
	// local seed and draft content into the production search instance; in dev, search calls fail instead.
	adapter: cloudflare({ remoteBindings: false }),
	// Workers Cache serves public pages at the edge without starting the Worker, whose cold start (runtime and
	// registry plugins) otherwise costs 1–3 seconds. Pages opt in through Astro.cache in layouts/Base.astro, never
	// with routeRules: a pattern that matched /_emdash would share admin responses.
	cache: { provider: cacheCloudflare() },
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
			// Apply and review production migrations before serving traffic or running plugin jobs.
			// Cloudflare applies migrations before traffic. The Spacefast Worker has no
			// separate migration step, so that build applies them on the first request.
			migrations: { runtime: process.env.SPACEFAST_BUILD === "1" ? "auto" : "check" },
			storage: r2({ binding: "MEDIA" }),
			sandboxRunner,
			// Site search: Cloudflare AI Search through the AI_SEARCH namespace binding in wrangler.jsonc.
			// Posts live under /blog, so their result links need their own template.
			plugins: [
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
			provider: fontProviders.google(),
			name: "Manrope",
			cssVariable: "--font-display",
			weights: [400, 500, 600, 700, 800],
			fallbacks: ["ui-sans-serif", "system-ui", "sans-serif"],
		},
		{
			provider: fontProviders.google(),
			name: "Source Sans 3",
			cssVariable: "--font-body",
			weights: [400, 600, 700],
			styles: ["normal", "italic"],
			fallbacks: ["ui-sans-serif", "system-ui", "sans-serif"],
		},
	],
	devToolbar: { enabled: false },
});
