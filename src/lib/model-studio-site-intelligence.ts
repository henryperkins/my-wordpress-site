import seed from "../../seed/seed.json" with { type: "json" };
import { readLakefrontPageIntelligence } from "./model-studio-pages.ts";
import {
	connectSiteIntelligenceLive,
	normalizeSiteOrigin,
	verifySiteReadToken,
	type LoopbackBinding,
	type SiteReadTokenDatabase,
} from "./model-studio-site-intelligence-live.ts";

export const lakefrontSiteIntelligenceScope = {
	collection: "pages",
	locale: "en",
	titleField: "title",
	summaryField: "summary",
	keywordsField: "keywords",
	titleLabel: "Title",
	summaryLabel: "Summary",
	keywordsLabel: "Keywords",
	keywordsDetailLabel: "Search keywords",
	description: "block pages in English",
	noun: "block pages",
	excludes: "Excludes legal pages and posts",
	compareWith: "Title, summary and search keywords",
	exampleCount: 6,
};

export async function lakefrontSiteIntelligenceExample() {
	return seed.content.pages
		.filter((entry) => (entry.data.template ?? "blocks") !== "legal")
		.map((entry) => ({
			id: entry.id ?? "page-" + entry.slug,
			slug: entry.slug,
			label: entry.data.title ?? entry.slug,
			version: "Starter seed",
			fields: entry.data,
		}));
}

export interface LakefrontSiteIntelligenceRuntime {
	token?: string;
	db?: SiteReadTokenDatabase;
	loopback?: LoopbackBinding;
	siteUrl?: string;
	now?: () => number;
}

export function createLakefrontSiteIntelligence(runtime: LakefrontSiteIntelligenceRuntime = {}) {
	const siteOrigin = (context?: { site?: string }) =>
		normalizeSiteOrigin(context?.site) ?? normalizeSiteOrigin(runtime.siteUrl);
	const ready = () => Boolean(runtime.token?.trim() && runtime.db && runtime.loopback);

	return {
		scope: lakefrontSiteIntelligenceScope,
		exampleLabel: "Lakefront Digital sample content",
		example: lakefrontSiteIntelligenceExample,
		readEntry: readLakefrontPageIntelligence,
		async liveAvailable(userId: string, context?: { site?: string }) {
			if (!ready() || !siteOrigin(context)) return false;
			const check = await verifySiteReadToken(
				runtime.db,
				runtime.token,
				userId,
				runtime.now?.() ?? Date.now(),
			);
			return check.ok;
		},
		async connect(userId: string, context?: { site?: string }) {
			if (!ready()) return null;
			const site = siteOrigin(context);
			if (!site) return null;
			return await connectSiteIntelligenceLive({
				userId,
				site,
				token: runtime.token!.trim(),
				db: runtime.db!,
				loopback: runtime.loopback!,
				now: runtime.now,
			});
		},
	};
}

export const lakefrontSiteIntelligence = createLakefrontSiteIntelligence();
