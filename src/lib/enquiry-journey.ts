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

// A context disambiguates an existing service. It can never select a
// different service, become a form field, or set an inbox destination.
export type ProjectHint = "store" | "app";
export type ProjectOrigin = { service?: Service; context?: ProjectHint };

export function projectHint(service?: string | null, hint?: string | null): ProjectHint | undefined {
	if (service === "wordpress" && hint === "store") return hint;
	if (service === "hosting" && hint === "app") return hint;
}

// A single public word crosses the voice boundary. Omission keeps the current
// draft preset. An explicit "general" clears it, including any app/store hint.
export function alexTopic(origin?: ProjectOrigin) {
	const key = serviceKey(origin?.service);
	return projectHint(key, origin?.context) ?? key ?? "general";
}

export function topicOrigin(topic: unknown): ProjectOrigin | undefined {
	if (topic === "general") return {};
	if (topic === "app") return { service: "hosting", context: "app" };
	if (topic === "store") return { service: "wordpress", context: "store" };
	const service = typeof topic === "string" && serviceKey(topic);
	if (service) return { service };
}

export function projectOrigin(params: URLSearchParams): ProjectOrigin {
	const services = params.getAll("service");
	const hints = params.getAll("context");
	const service = services.length === 1 ? serviceKey(services[0].toLowerCase()) : undefined;
	return { service, context: hints.length === 1 ? projectHint(service, hints[0]) : undefined };
}

export function projectQuery(service?: string | null, hint?: string | null) {
	const key = serviceKey(service);
	if (!key) return "";
	const context = projectHint(key, hint);
	return "?service=" + key + (context ? "&context=" + context : "");
}

export function projectHref(service?: string | null, hint?: string | null) {
	return "/contact" + projectQuery(service, hint) + "#enquiry";
}

/** "Send Henry a message" stays on the contact page, keeping whatever is typed there. */
export function messageHref(path: string) {
	return path.replace(/\/$/, "") === "/contact" ? "#enquiry" : projectHref();
}

export function projectTopic(selected: Array<string | undefined>, hint?: string | null) {
	const [key] = selected;
	if (selected.length !== 1) return "general";
	const context = projectHint(key, hint);
	if (context) return context;
	if (key === "wordpress" || key === "hosting" || key === "seo" || key === "performance") return key;
	return "general";
}

export function articleService(categories: string[]) {
	if (categories.includes("content-strategy")) return "content";
	if (categories.includes("seo")) return "seo";
}

export function pageService(path: string, panel?: string, section?: string): Service | undefined {
	switch (path.replace(/\/$/, "")) {
		case "/hosting": return panel === "e-commerce" ? "wordpress" : "hosting";
		case "/growth": return "marketing";
		case "/services": return section === "growth" ? "marketing" : serviceKey(panel);
		case "": return section === "hosting" ? "hosting" : undefined;
	}
}

export function pageOrigin(path: string, panel?: string, section?: string): ProjectOrigin {
	const page = path.replace(/\/$/, "");
	if ((page === "/hosting" && section === "apps") || (!page && section === "cover-apps")) {
		return { service: "hosting", context: "app" };
	}
	if (page === "/hosting" && panel === "e-commerce") return { service: "wordpress", context: "store" };
	if (!page && section === "cover-websites") return { service: "wordpress" };
	if (!page && section === "cover-wordpress") return { service: "hosting" };
	if (!page && section === "cover-growth") return { service: "marketing" };
	return { service: pageService(path, panel, section) };
}

// The live voice agent has an audio greeting and server-side write tools.
// A text pilot must explicitly select its own draft-only agent.
export function textAgentId(candidate: string | undefined, voiceId: string) {
	return candidate && candidate !== voiceId && /^agent_[a-z0-9]{16,64}$/.test(candidate) ? candidate : undefined;
}
