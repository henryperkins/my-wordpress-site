import type { CacheProviderFactory } from "astro";
import { collectInvalidationTags } from "astro/cache/provider-utils";
import cloudflareProvider from "@astrojs/cloudflare/cache/provider";

const createProvider: CacheProviderFactory = (config) => ({
	...cloudflareProvider(config),
	async invalidate(options) {
		const tags = collectInvalidationTags(options);
		if (tags.length) {
			const { exports } = await import("cloudflare:workers");
			await exports.PublicPages.purgeTags(tags);
		}
	},
});

export default createProvider;
