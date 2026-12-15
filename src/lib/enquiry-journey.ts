// These are cumulative releases, never a date, query string or per-visitor choice.
// The measurement build is independent. Invalid and missing values keep the baseline.
export const phases = ["alex", "home", "context", "availability", "mobile", "problems"] as const;
export type Phase = typeof phases[number];

export function includesPhase(value: string | undefined, target: Phase) {
	return phases.indexOf(value as Phase) >= phases.indexOf(target);
}

export const journey = (target: Phase) => includesPhase(import.meta.env?.PUBLIC_LAKEFRONT_FUNNEL, target);

// These are the public keys of the nine project choices. Never forward a label,
// question, form value, referrer or the original search string to a review tab.
const services = ["wordpress", "hosting", "performance", "seo", "social", "analytics", "content", "consulting", "marketing"] as const;
export type Service = typeof services[number];
export function serviceKey(value?: string | null): Service | undefined {
	return services.find(key => key === value);
}

export function projectHref(service?: string | null) {
	const key = serviceKey(service);
	return key ? `/contact?service=${key}#enquiry` : "/contact#enquiry";
}

export function articleService(categories: string[]) {
	if (categories.includes("content-strategy")) return "content";
	if (categories.includes("seo")) return "seo";
}

export function pageService(path: string, panel?: string, section?: string): Service | undefined {
	switch (path.replace(/\/$/, "")) {
		case "/hosting": return panel === "e-commerce" ? "wordpress" : "hosting";
		case "/services": return section === "growth" ? "marketing" : serviceKey(panel);
		case "": return section === "hosting" ? "hosting" : undefined;
	}
}

// The live voice agent has an audio greeting and server-side write tools.
// A text pilot must explicitly select its own draft-only agent.
export function textAgentId(candidate: string | undefined, voiceId: string) {
	return candidate && candidate !== voiceId && /^agent_[a-z0-9]{16,64}$/.test(candidate) ? candidate : undefined;
}
