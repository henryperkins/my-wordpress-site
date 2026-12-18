import seed from "../../seed/seed.json" with { type: "json" };
import { readLakefrontPageIntelligence } from "./model-studio-pages";

const pageLabels: Record<string, string> = {
	home: "Home",
	services: "Services",
	hosting: "Hosting",
	contact: "Contact",
	consultation: "Website Consultation",
	blog: "Blog",
};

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
			label: pageLabels[entry.slug] ?? entry.data.title ?? entry.slug,
			version: "Starter seed",
			fields: entry.data,
		}));
}

export const lakefrontSiteIntelligence = {
	scope: lakefrontSiteIntelligenceScope,
	exampleLabel: "Lakefront Digital sample content",
	example: lakefrontSiteIntelligenceExample,
	readEntry: readLakefrontPageIntelligence,
};
