// A direct binding is a capability attached only by the real provider
// constructor. Matching public metadata cannot turn a REST provider into one.
const targets = new WeakMap();
export function registerDirect(provider, resolve) {
	targets.set(provider, resolve);
}
export function directTarget(provider) {
	const resolve = targets.get(provider);
	if (!resolve) return null;
	try {
		const binding = resolve();
		return typeof binding?.run === "function" ? binding : null;
	} catch {
		return null;
	}
}
