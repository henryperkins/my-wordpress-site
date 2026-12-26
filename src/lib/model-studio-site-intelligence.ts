import seed from "../../seed/seed.json" with { type: "json" };
import {
	readLakefrontPageIntelligence,
	readLakefrontPostIntelligence,
} from "./model-studio-pages.ts";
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

export async function lakefrontSiteIntelligenceLinkExample() {
	const pages = seed.content.pages
		.filter((entry) => (entry.data.template ?? "blocks") !== "legal")
		.map((entry) => ({
			collection: "pages",
			id: entry.id ?? "page-" + entry.slug,
			slug: entry.slug,
			label: entry.data.title ?? entry.slug,
			version: "Starter seed",
			fields: entry.data,
		}));
	const posts = seed.content.posts.map((entry) => ({
		collection: "posts",
		id: entry.id ?? "post-" + entry.slug,
		slug: entry.slug,
		label: entry.data.title ?? entry.slug,
		version: "Starter seed",
		fields: entry.data,
	}));
	return [...pages, ...posts];
}

// Public paths and aliases used to match existing links and offer a target.
export function lakefrontSiteIntelligencePaths(meta: {
	collection?: string | null;
	slug?: string | null;
}) {
	const slug = typeof meta.slug === "string" ? meta.slug.trim() : "";
	if (meta.collection === "posts") return { path: "/blog/" + slug, aliases: [] };
	if (meta.collection === "pages" && slug === "home") return { path: "/", aliases: ["/home"] };
	return { path: "/" + slug, aliases: [] };
}

// Owner-approved reference from PRODUCT.md. Keep this pack conservative:
// rules only catch literal contradictions, missing qualifiers and claim-like
// amounts, dates and qualifiers that do not appear in the approved wording.
export const lakefrontSiteIntelligenceReference = {
	label: "Lakefront Digital owner-approved reference",
	version: "2026-12-26",
	approvedText:
		"Lakefront Digital LLC. Website Consultation. Only the first consultation is free. It lasts 30 minutes. Everything after that is quoted. " +
		"The hosting page states a 99.9% uptime target. It is a target, not a measured record or guarantee. " +
		"New Relic monitoring with 24/7 alerts. One founder does all the work. Do not imply a team, staff or colleagues. " +
		"Lakefront Digital is based in Chicago, Illinois and serves small businesses across the US. " +
		"Contact henry@lakefrontdigital.io or (773) 231-8020. We build, host and look after websites and apps. " +
		"No testimonials, client logos, awards, certifications, measured uptime, client counts or years in business.",
	rules: [
		{
			id: "first-consultation-free",
			label: "Only the first consultation is free",
			kind: "claim",
			approved: "Only the first consultation is free. It lasts 30 minutes. Everything after that is quoted.",
			detect: [
				"free consultation",
				"free first consultation",
				"first consultation is free",
				"consultation is free",
				"consultations are free",
				"book a free consultation",
				"free 30-minute consultation",
			],
			requires: ["first"],
			contradictions: [
				"all consultations are free",
				"every consultation is free",
				"everything is free",
				"all work is free",
				"free consultation and analysis",
				"free analysis",
				"free audit",
				"no cost",
			],
			note: "Only the first consultation is free; everything after that is quoted.",
		},
		{
			id: "uptime-target",
			label: "99.9% is an uptime target",
			kind: "qualifier",
			approved:
				"The hosting page states a 99.9% uptime target. It is a target, not a measured record or guarantee.",
			detect: ["99.9%", "99.9 %", "99.9 percent"],
			requires: ["target"],
			contradictions: [
				"uptime guarantee",
				"guaranteed uptime",
				"guarantee 99.9",
				"guaranteed 99.9",
				"99.9% guaranteed",
				"we guarantee",
				"measured uptime",
				"99.9% uptime record",
			],
			note: "Keep 99.9% described as an uptime target, not a guarantee or measured record.",
		},
		{
			id: "website-consultation-name",
			label: "Website Consultation is the named offer",
			kind: "term",
			approved: "Website Consultation is the named offer.",
			detect: ["website consultation"],
			requires: [],
			contradictions: ["free website consultation"],
			note: "Use the named offer Website Consultation; only the first consultation is free.",
		},
	],
	prohibited: [
		{
			id: "team-language",
			label: "No team or staff language",
			patterns: [
				"our team",
				"we're a team",
				"we’re a team",
				"we are a team",
				"our staff",
				"our employees",
				"our colleagues",
				"my team",
				"team of",
			],
			note: "One founder does the work. Use “we” without implying a team or staff.",
		},
		{
			id: "proof-claims",
			label: "No unapproved proof or credentials",
			patterns: [
				"testimonial",
				"testimonials",
				"client review",
				"client reviews",
				"customer review",
				"customer reviews",
				"client logos",
				"award",
				"awards",
				"award-winning",
				"award winning",
				"certified",
				"certification",
				"certifications",
				"partner badge",
				"partner badges",
				"years in business",
				"clients served",
				"client result",
				"client results",
				"measured uptime",
				"5-star",
				"five-star",
			],
			note: "The site has no approved testimonials, client logos, awards, certifications or client counts.",
		},
	],
};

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
		links: {
			description: "block pages and articles in English",
			noun: "pages and articles",
			excludes: "Excludes legal pages",
			exampleLabel: "Lakefront Digital sample content",
			collections: [
				{
					collection: "pages",
					noun: "pages",
					label: "Pages",
					readEntry: readLakefrontPageIntelligence,
					paths: lakefrontSiteIntelligencePaths,
				},
				{
					collection: "posts",
					noun: "articles",
					label: "Articles",
					readEntry: readLakefrontPostIntelligence,
					paths: lakefrontSiteIntelligencePaths,
				},
			],
			example: lakefrontSiteIntelligenceLinkExample,
		},
		reference: lakefrontSiteIntelligenceReference,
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
