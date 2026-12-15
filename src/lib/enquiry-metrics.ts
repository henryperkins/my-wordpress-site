// Fixed, low-cardinality dimensions shared by the browser, Worker and offline report.
// Never substitute link text, URLs, submitted values, visitor or conversation identifiers.
export const pages = ["home", "services", "hosting", "contact", "consultation", "blog", "article", "other"] as const;
export const placements = [
	"header", "menu", "hero", "starting_points", "new_site", "site_move", "apps", "hosting", "about", "consultation", "closing",
	"performance", "social", "analytics", "wordpress", "seo", "content", "service", "article", "form", "assistant", "other",
	"mobile_bar", "growth", "ecommerce", "unsure",
] as const;
const routes = ["write", "meet", "alex"] as const;
const devices = ["mobile", "tablet", "desktop"] as const;
const browserActions = [
	"cta_seen", "cta_selected", "form_started", "alex_opened", "call_started", "call_connected",
	"review_shown", "review_opened", "draft_filled",
] as const;

export type PublicPage = typeof pages[number];
export type Placement = typeof placements[number];
export type Route = typeof routes[number];
export type BrowserAction = typeof browserActions[number];
export type BrowserCount = [BrowserAction, PublicPage, Placement, Route, typeof devices[number]];
export type Outcome = "form_saved" | "review_saved" | "voice_saved" | "booking_attempt" | "booking_confirmed" | "alert_failed";
export type OutcomeCount = [Outcome, "contact" | "consultation", "server", Route, "unknown"];
export type Count = BrowserCount | OutcomeCount;

export function pageGroup(pathname: string): PublicPage {
	const path = pathname.replace(/\/$/, "");
	if (!path) return "home";
	if (path.startsWith("/blog/")) return path.startsWith("/blog/category/") ? "blog" : "article";
	return pages.find(page => path === "/" + page) ?? "other";
}

export function isBrowserCount(row: unknown): row is BrowserCount {
	if (!Array.isArray(row) || row.length !== 5) return false;
	const [action, page, placement, route, device] = row;
	if (!browserActions.includes(action) || !pages.includes(page) || !placements.includes(placement)
		|| !routes.includes(route) || !devices.includes(device)) return false;
	if (action === "cta_seen" || action === "cta_selected") return true;
	if (action === "form_started") return placement === "form" &&
		((page === "contact" && route === "write") || (page === "consultation" && route === "meet"));
	return route === "alex";
}

export const maxBatch = 12;
