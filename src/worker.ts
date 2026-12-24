import handler, { EmDashWorker, PluginBridge } from "@emdash-cms/cloudflare/worker";
import { WorkerEntrypoint } from "cloudflare:workers";
import { checkAlexNotifications } from "./lib/alex-monitor";
import { expireEnquiryGuards } from "./lib/enquiry-spam";
import { expireCounts } from "./lib/metric-store";
import { publicPageRequest } from "./lib/public-cache-url";

export { PluginBridge };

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

// EmDashWorker provides the RPC entrypoint used to invalidate cached pages after scheduled publication.
export default class LakefrontWorker extends EmDashWorker {
	override fetch(request: Request): Response | Promise<Response> {
		// The Spacefast bundle runs this handler without ctx.exports, so its pages render directly.
		const pages = this.ctx.exports?.PublicPages;
		if (!pages) return super.fetch(request);
		const { EMDASH_SITE_URL } = this.env as Env & { EMDASH_SITE_URL?: string };
		const page = publicPageRequest(request, EMDASH_SITE_URL);
		return page ? pages.fetch(page) : super.fetch(request);
	}

	override scheduled(controller: ScheduledController) {
		const maintenance = super.scheduled(controller);
		if (new Date(controller.scheduledTime).getUTCMinutes() === 0 && this.env.DB) {
			this.ctx.waitUntil(checkAlexNotifications(this.env.DB, controller.scheduledTime));
			this.ctx.waitUntil(expireCounts(this.env.DB, controller.scheduledTime));
			this.ctx.waitUntil(expireEnquiryGuards(this.env.DB, controller.scheduledTime));
		}
		return maintenance;
	}
}
