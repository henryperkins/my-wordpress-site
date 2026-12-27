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
// Words for the people who run a workflow. They're optional, and left out of the manifest when
// absent, because the manifest is part of the identity that stored runs are checked against.
const words = (s) => s === undefined || (text(s) && s.length <= 300);
const given = (entries) => Object.fromEntries(Object.entries(entries).filter(([, value]) => value !== undefined));

// A mistake in a definition stops the whole site from starting, so say exactly what to change.
function requireValid(ok, detail) {
	if (!ok) throw new TypeError("Invalid workflow " + detail + ".");
}
const slugRule = "lowercase letters, digits and hyphens, starting with a letter, up to 40 characters";

export function defineWorkflow(header) {
	const { name, label, version: release, description, input, output, examples = [] } = header;
	const { whenToUse, outcome } = header;
	const parts = typeof name === "string" ? name.split("/") : [];
	requireValid(
		parts.length === 2 && parts.every(slug),
		`name “${name}”. Use two parts, such as events/calendar-title, each in ${slugRule}`,
	);
	requireValid(version(release), `${name}. The version “${release}” must look like 1.0.0`);
	requireValid(text(label) && text(description), `${name}. Add a label and a description`);
	requireValid(words(whenToUse) && words(outcome), `${name}. Keep whenToUse and outcome to 300 characters each`);
	const base = {
		name,
		label,
		version: release,
		description,
		input,
		output,
		examples: freeze(clone(examples)),
		...given({ whenToUse, outcome }),
	};
	function builder(steps) {
		function append(id, ability, options, conditional) {
			const at = `${name}, step “${id}”`;
			requireValid(slug(id), `${at}. A step’s ID must use ${slugRule}`);
			requireValid(!steps.some((s) => s.id === id), `${at}. Another step has this ID`);
			requireValid(steps.length < 12, `${name}. It can have up to 12 steps`);
			requireValid(typeof options?.map === "function", `${at}. Add a map function that returns the step’s input`);
			requireValid(
				conditional ? typeof options.if === "function" : options.if === undefined,
				conditional ? `${at}. A .when() step needs an if function` : `${at}. Use .when() for a step with an if function`,
			);
			const { summary, skipReason } = options;
			requireValid(words(summary) && words(skipReason), `${at}. Keep summary and skipReason to 300 characters each`);
			requireValid(conditional || skipReason === undefined, `${at}. Only a .when() step can have a skipReason`);
			const step = Object.freeze({
				id,
				ability,
				conditional,
				map: options.map,
				predicate: options.if,
				fixture: options.fixture,
				...given({ summary, skipReason }),
			});
			return builder([...steps, step]);
		}
		return Object.freeze({
			step: (id, ability, options) => append(id, ability, options, false),
			when: (id, ability, options) => append(id, ability, options, true),
			finish(project) {
				requireValid(steps.length > 0, `${name}. Add at least one step before finish()`);
				requireValid(typeof project === "function", `${name}. finish() needs a function that returns the result`);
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
			const list = kind === "model" ? "models" : "pure";
			const label = ability?.name ?? "Something that isn’t an ability";
			requireValid(registered.has(ability), `allowlist. ${label} is in ${list}, but no registered extension has it`);
			requireValid(
				ability.kind === kind,
				`allowlist. ${label} belongs in ${kind === "model" ? "pure, because it doesn’t use AI" : "models, because it uses AI"}`,
			);
			requireValid(!allow.has(ability), `allowlist. ${label} is listed twice`);
			allow.set(ability, contracts.get(ability.name));
		}
	}
	const plans = new Map();
	for (const definition of workflows.definitions ?? []) {
		const { name, version: release, label, description, examples, project } = definition;
		requireValid(!plans.has(name), `${name}. It’s in definitions twice`);
		requireValid(
			typeof project === "function" && definition.steps.length >= 1 && definition.steps.length <= 12,
			`${name ?? "definition"}. End it with finish()`,
		);
		const cache = new WeakMap();
		const compile = (part) => {
			try {
				return compileSchema(definition[part], part, cache);
			} catch (error) {
				throw error instanceof TypeError ? new TypeError(`Invalid workflow ${name}. ${error.message}.`) : error;
			}
		};
		const input = compile("input"),
			output = compile("output");
		const ids = new Set();
		for (const ex of examples) {
			requireValid(
				slug(ex.id) && !ids.has(ex.id) && text(ex.label),
				`${name}, example “${ex.id}”. Give it a label and an ID of its own, in ${slugRule}`,
			);
			ids.add(ex.id);
			const parsed = input.execution.safeParse(ex.input);
			requireValid(
				parsed.success,
				`${name}, example “${ex.id}”. Its input doesn’t fit the input schema (${parsed.error?.issues.map(({ path, message }) => path.concat(message).join(": ")).join("; ")})`,
			);
			validateValue(input.execution, ex.input);
		}
		const steps = definition.steps.map((step) => {
			const a = allow.get(step.ability);
			const at = `${name}, step “${step.id}”`;
			requireValid(
				a,
				`${at}. Add ${step.ability?.name ?? "its ability"} to workflows.${step.ability?.kind === "model" ? "models" : "pure"}`,
			);
			const example = step.fixture !== undefined ? a.examples.get(step.fixture) : null;
			requireValid(step.fixture === undefined || a.kind === "model", `${at}. Only an AI step can have a fixture`);
			requireValid(
				step.fixture === undefined || example,
				`${at}. ${a.name} has no example called “${step.fixture}”. It has ${[...a.examples.keys()].join(", ") || "none"}`,
			);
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
				...given({ summary: step.summary, skipReason: step.skipReason }),
			});
			return Object.freeze({ ...step, ability: Object.freeze({ ...a }), fixture, info });
		});
		const models = steps.filter((s) => s.ability.kind === "model");
		requireValid(models.length <= 3, `${name}. It can have up to 3 AI steps`);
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
			...given({ whenToUse: definition.whenToUse, outcome: definition.outcome }),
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
