import { definePlugin } from "emdash";
import { createAbilityRegistry } from "./registry.mjs";
import { installSDK } from "./sdk-routes.mjs";

const identity = { id: "model-studio", displayName: "Model Studio", version: "0.1.0" };
const adminEntry = "emdash-studio/platform/admin";

export function studioPlatform({ entrypoint = "emdash-studio/platform" } = {}) {
	return {
		...identity,
		format: "native",
		entrypoint,
		adminEntry,
		options: {},
		description: "Connect AI services and test typed EmDash abilities.",
	};
}

export function createStudio(_options = {}, services = {}) {
	const registry = createAbilityRegistry();
	const extra = installSDK(registry, services);
	const { routes, mcp } = registry.compile();
	return definePlugin({
		...identity,
		capabilities: [],
		mcp,
		admin: { entry: adminEntry, pages: [{ path: "/studio", label: "Model Studio", icon: "plugs" }] },
		routes: { ...routes, ...extra },
	});
}

export { createStudio as createPlugin };
export default createStudio;
