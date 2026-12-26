import { canonical } from "../../plugins/emdash-studio/json.mjs";
export {
	inspectBounded,
	prepareBounded,
	verifyBounded,
	sendOnce,
} from "../../plugins/emdash-studio/workflow-generation.mjs";

const unsupported = () => {
	throw Object.assign(Error("Unsupported output limit"), { code: "LIMIT_UNSUPPORTED" });
};

// The trusted adapter pairs the provider with its own direct binding when
// the host is built. Persist only the comparable destination, never the handle.
// A cold host must declare a new revision for a changed logical destination.
const directTargets = new WeakMap();
const route = ({ id, transport, destinationId, adapterVersion, configRevision }) =>
	canonical({ id, transport, destinationId, adapterVersion, configRevision });
export function bindDirect(provider, binding) {
	if (
		directTargets.has(provider) ||
		provider.id !== "workers-ai" ||
		provider.transport !== "binding" ||
		typeof binding?.run !== "function"
	)
		unsupported();
	const key = route(provider),
		run = binding.run;
	directTargets.set(
		provider,
		Object.freeze({
			key,
			matches(service, candidate) {
				return candidate === binding && candidate.run === run && route(service) === key;
			},
		}),
	);
}
export const targetOf = (provider) => directTargets.get(provider);
