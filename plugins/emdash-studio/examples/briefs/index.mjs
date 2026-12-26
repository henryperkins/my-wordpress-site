import { definePlugin } from "emdash";
const identity = { id: "faq-briefs", displayName: "FAQ briefs", version: "1.0.0" };
const adminEntry = "@example/briefs/admin";
export function briefsPlugin() {
	return { ...identity, format: "native", entrypoint: "@example/briefs", adminEntry, options: {} };
}
export function createPlugin() {
	return definePlugin({
		...identity,
		capabilities: [],
		admin: { entry: adminEntry, pages: [{ path: "/briefs", label: "FAQ briefs", icon: "article" }] },
	});
}
export default createPlugin;
