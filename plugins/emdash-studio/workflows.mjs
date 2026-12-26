import { compileContracts } from "./sdk-contracts.mjs";
import { compileSchema } from "./sdk-schema.mjs";
import { clone, freeze, validateValue } from "./workflow-values.mjs";
export { runWorkflow, evaluateBoundary } from "./workflow-evaluator.mjs";
export { workflowLimits } from "./workflow-values.mjs";

const text = (s) => typeof s === "string" && s.trim().length > 0;
const slug = (s) =>
	text(s) && /^[a-z][a-z0-9-]{0,39}$/.test(s) && !Object.hasOwn(Object.prototype, s) && s !== "prototype";
function version(s) {
	if (!text(s)) return false;
	const m =
		/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*))?(?:\+[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/.exec(
			s,
		);
	return !!m && !m[4]?.split(".").some((part) => /^0\d+$/.test(part));
}
function requireValid(ok, detail) {
	if (!ok) throw new TypeError("Invalid workflow " + detail + ".");
}

export function defineWorkflow(header) {
	const { name, label, version: release, description, input, output, examples = [] } = header;
	const parts = typeof name === "string" ? name.split("/") : [];
	requireValid(
		parts.length === 2 && parts.every(slug) && version(release) && text(label) && text(description),
		"header",
	);
	const base = {
		name,
		label,
		version: release,
		description,
		input,
		output,
		examples: freeze(clone(examples)),
	};
	function builder(steps) {
		function append(id, ability, options, conditional) {
			requireValid(slug(id) && !steps.some((s) => s.id === id) && steps.length < 12, "step ID or count");
			requireValid(
				typeof options?.map === "function" &&
					(conditional ? typeof options.if === "function" : options.if === undefined),
				"step callbacks",
			);
			const step = Object.freeze({
				id,
				ability,
				conditional,
				map: options.map,
				predicate: options.if,
				fixture: options.fixture,
			});
			return builder([...steps, step]);
		}
		return Object.freeze({
			step: (id, ability, options) => append(id, ability, options, false),
			when: (id, ability, options) => append(id, ability, options, true),
			finish(project) {
				requireValid(steps.length > 0 && typeof project === "function", "projection");
				return Object.freeze({ ...base, steps: Object.freeze(steps), project });
			},
		});
	}
	return builder([]);
}

// Match by object identity before using the host's detached, compiled schemas.
// A name match alone would let an extension substitute a handler or guard.
export function compileWorkflows(
	{ extensions = [], workflows = {} } = {},
	contracts = compileContracts(extensions),
) {
	const registered = new Set(extensions.flatMap((e) => e.abilities));
	const allow = new Map();
	for (const [kind, list] of [
		["local", workflows.pure ?? []],
		["model", workflows.models ?? []],
	]) {
		for (const ability of list) {
			requireValid(
				registered.has(ability) && ability.kind === kind && !allow.has(ability),
				"ability allowlist",
			);
			allow.set(ability, contracts.get(ability.name));
		}
	}
	const plans = new Map();
	for (const definition of workflows.definitions ?? []) {
		const { name, version: release, label, description, examples, project } = definition;
		requireValid(
			!plans.has(name) &&
				typeof project === "function" &&
				definition.steps.length >= 1 &&
				definition.steps.length <= 12,
			"definition",
		);
		const cache = new WeakMap();
		const input = compileSchema(definition.input, "input", cache),
			output = compileSchema(definition.output, "output", cache);
		const ids = new Set();
		for (const ex of examples) {
			requireValid(slug(ex.id) && !ids.has(ex.id) && text(ex.label), "example");
			ids.add(ex.id);
			validateValue(input.execution, ex.input);
		}
		const steps = definition.steps.map((step) => {
			const a = allow.get(step.ability);
			requireValid(a, "dependency");
			const example = step.fixture !== undefined ? a.examples.get(step.fixture) : null;
			requireValid(step.fixture === undefined || (a.kind === "model" && example), "fixture");
			const fixture = example
				? freeze({
						id: example.id,
						label: example.label,
						output: validateValue(a.output, example.output, true),
					})
				: null;
			const info = freeze({
				id: step.id,
				conditional: step.conditional,
				ability: a.name,
				label: a.label,
				kind: a.kind,
				extension: a.info.extension,
				extensionVersion: a.info.extensionVersion,
				contractVersion: a.contractVersion,
				permission: a.permission,
				fixture: fixture ? { id: fixture.id, label: fixture.label } : null,
				input_schema: clone(a.info.input_schema),
				output_schema: clone(a.info.output_schema),
			});
			return Object.freeze({ ...step, ability: Object.freeze({ ...a }), fixture, info });
		});
		const models = steps.filter((s) => s.ability.kind === "model");
		requireValid(models.length <= 3, "model count");
		const missing = models.filter((s) => !s.fixture).map((s) => s.id);
		const manifest = freeze({
			name,
			label,
			version: release,
			description,
			namespace: name.split("/")[0],
			workflowProtocol: 1,
			examples: examples.map(({ id, label }) => ({ id, label })),
			maxCalls: models.length,
			missingFixtures: missing,
			steps: steps.map((s) => s.info),
			input_schema: input.json,
			output_schema: output.json,
		});
		const identity = freeze({
			manifest,
			dependencies: steps.map((s) => ({
				fixture: s.fixture,
				instructions: s.ability.instructions ?? null,
				guarded: typeof s.ability.canExecute === "function",
			})),
		});
		plans.set(
			name,
			Object.freeze({
				name,
				version: release,
				steps: Object.freeze(steps),
				manifest,
				identity,
				examples,
				input: input.execution,
				output: output.execution,
				project,
			}),
		);
	}
	return plans;
}
