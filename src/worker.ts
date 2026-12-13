import handler, { createScheduledHandler, PluginBridge } from "@emdash-cms/cloudflare/worker";
import { WorkerEntrypoint } from "cloudflare:workers";
import { publicCacheUrl } from "./lib/public-cache-url";

import { checkAlexNotifications } from "./lib/alex-monitor";

export { PluginBridge };
const scheduled = createScheduledHandler();

// Workers Cache looks up the URL before this entrypoint renders. Astro still owns lifetimes and purge tags.
export class PublicPages extends WorkerEntrypoint<Env> {
	fetch(request: Parameters<typeof handler.fetch>[0]): Response | Promise<Response> {
		return handler.fetch(request, this.env, this.ctx);
	}

	// Workers Cache purges only the calling entrypoint's entries. Admin writes and cron both call this via RPC.
	async purgeTags(tags: string[]): Promise<void> {
		const cache = this.ctx.cache;
		// Wrangler's local runtime has no Workers Cache to invalidate.
		if (!cache) return;
		const { success, errors } = await cache.purge({ tags });
		if (!success) throw new Error(`Page cache purge failed: ${errors.map((error) => error.message).join(", ")}`);
	}
}

export default {
	...handler,
	fetch(request, env, ctx): Response | Promise<Response> {
		// The Spacefast bundle runs this handler without ctx.exports, so its pages render directly.
		const pages: typeof ctx.exports.PublicPages | undefined = ctx.exports?.PublicPages;
		const url = publicCacheUrl(request);
		return url && pages ? pages.fetch(new Request(url, request)) : handler.fetch(request, env, ctx);
	},
	scheduled(controller, env, ctx) {
		scheduled(controller, env, ctx);
		if (new Date(controller.scheduledTime).getUTCMinutes() === 0 && env.DB) {
			ctx.waitUntil(checkAlexNotifications(env.DB, controller.scheduledTime));
		}
	},
} satisfies ExportedHandler<Env>;
