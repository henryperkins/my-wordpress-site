import { StudioError } from "./sdk.mjs";
import { checkOutput, compileExtensions, prepare, runLocal } from "./sdk-runtime.mjs";

export function createTestStudio({ extensions, actor, permissions = [], fixtures = {} }) {
	const registry = compileExtensions(extensions);
	const calls = [];
	return {
		calls,
		list: () => [...registry.values()].map(({ info }) => structuredClone(info)),
		async run(name, value) {
			const ability = registry.get(name);
			if (ability && !permissions.includes(ability.permission))
				throw new StudioError("PERMISSION_DENIED", "Missing test grant.", 403);
			const context = await prepare(ability, actor, value);
			const signal = new AbortController().signal;
			if (ability.kind === "local") return runLocal(ability, context, signal);
			if (!Object.hasOwn(fixtures, name)) throw new StudioError("MISSING_FIXTURE", "No fixture for this ability.");
			calls.push({ name, input: structuredClone(context.input) });
			const fixture = fixtures[name];
			return checkOutput(ability, typeof fixture === "function" ? await fixture({ ...context, signal }) : fixture);
		},
	};
}

export { runProviderConformance } from "./provider-conformance.mjs";
