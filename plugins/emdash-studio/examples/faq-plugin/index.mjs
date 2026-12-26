import { definePlugin } from "emdash";
const identity = { id: "writing-faq", displayName: "FAQ drafts", version: "1.0.0" };
const adminEntry = "@example/faq-plugin/admin";

export function faqPlugin() {
	return { ...identity, format: "native", entrypoint: "@example/faq-plugin", adminEntry, options: {} };
}
export function createPlugin() {
	return definePlugin({
		...identity,
		capabilities: [],
		admin: { entry: adminEntry, pages: [{ path: "/faq", label: "FAQ drafts", icon: "article" }] },
	});
}
export default createPlugin;
