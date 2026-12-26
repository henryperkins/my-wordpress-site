import { registerHooks } from "node:module";
import writing, { countWords, faq } from "../examples/writing-tools/studio.mjs";

// The example imports its peer by package name. Use the source checkout for
// unit tests. The clean installation test exercises the real tarball.
const hooks = registerHooks({
	resolve(name, ctx, next) {
		if (name !== "@example/writing-tools/studio") return next(name, ctx);
		return next(new URL("../examples/writing-tools/studio.mjs", import.meta.url).href, ctx);
	},
});
const { brief } = await import("../examples/briefs/studio.mjs").finally(() => hooks.deregister());
export { writing, countWords, faq, brief };
export const studio = {
	extensions: [writing],
	workflows: { definitions: [brief], pure: [countWords], models: [faq] },
};
export const museum = { text: "The museum opens at noon. Entry costs five dollars." };
export const short = { text: "Open by appointment only." };
export const admin = { id: "operator", role: 50 };
