import { bytes, compileSchema } from "./sdk-schema.mjs";

const text = (s) => typeof s === "string" && s.trim().length > 0;
const isSlug = (s) => text(s) && /^[a-z][a-z0-9-]*$/.test(s);
// A mistake in a registration stops the whole site from starting, so say exactly what to change.
const invalid = (id, reason) => {
	throw new TypeError("Studio " + id + " — " + reason + ".");
};
const slugRule = "lowercase letters, digits and hyphens, starting with a letter";
const issues = ({ error }) =>
	error.issues.map(({ path, message }) => (path.length ? path.join(".") + ": " : "") + message).join("; ");

function compileAbility(ext, definition, permissionExists) {
	const {
		name,
		label,
		description,
		permission,
		kind,
		model,
		instructions,
		execute,
		canExecute,
		contractVersion,
		playground,
		mcp = false,
	} = definition;
	const [namespace, operation, ...rest] = String(name).split("/");
	if (namespace !== ext.id || !isSlug(operation) || rest.length)
		invalid(ext.id, `the ability name “${name}” must start with this extension’s id, “${ext.id}/”, then ${slugRule}`);
	if (!text(label) || !text(description)) invalid(name, "add a label and a description");
	if (!Number.isSafeInteger(contractVersion) || contractVersion < 1)
		invalid(name, "contractVersion must be a whole number, starting at 1");
	if (!permissionExists(permission)) invalid(name, `EmDash has no permission called “${permission}”`);
	if (typeof mcp !== "boolean") invalid(name, "mcp must be true or false");
	if (canExecute !== undefined && typeof canExecute !== "function") invalid(name, "canExecute must be a function");
	if (playground !== undefined && typeof playground?.enabled !== "boolean")
		invalid(name, "playground.enabled must be true or false");
	if (kind === "local") {
		if (typeof execute !== "function" || model !== undefined || instructions !== undefined)
			invalid(name, "defineAbility needs an execute function, and no model or instructions");
	} else if (
		kind !== "model" ||
		execute !== undefined ||
		!text(instructions) ||
		model !== "default" ||
		permission !== "plugins:manage"
	) {
		invalid(
			name,
			'defineModelAbility needs instructions, model: "default" and permission: "plugins:manage", and no execute function',
		);
	}
	let input, output;
	try {
		const cache = new WeakMap();
		input = compileSchema(definition.input, "input", cache);
		output = compileSchema(definition.output, "output", cache);
	} catch (error) {
		invalid(name, error instanceof TypeError ? error.message : "unsupported schema");
	}
	const examples = new Map();
	for (const example of playground?.examples ?? []) {
		const { id, label, input: rawInput, output: rawOutput } = example;
		if (!isSlug(id)) invalid(name, `the example id “${id}” must use ${slugRule}`);
		if (!text(label)) invalid(name, `the example “${id}” needs a label`);
		if (examples.has(id)) invalid(name, `two examples have the id “${id}”`);
		for (const [part, schema, value, limit] of [
			["input", input, rawInput, 98304],
			["output", output, rawOutput, 65536],
		]) {
			const parsed = schema.execution.safeParse(value);
			if (!parsed.success)
				invalid(name, `the example “${id}” has an ${part} that doesn’t fit the ${part} schema (${issues(parsed)})`);
			if (bytes(value) > limit) invalid(name, `the example “${id}” has an ${part} over ${limit} bytes`);
		}
		examples.set(id, structuredClone({ id, label, input: rawInput, output: rawOutput }));
	}
	const info = {
		name,
		label,
		description,
		permission,
		kind,
		category: ext.id,
		extension: ext.id,
		extensionName: ext.name,
		protocolVersion: 1,
		extensionVersion: ext.version,
		contractVersion,
		playground: playground?.enabled === true,
		route: "abilities/" + name + "/run",
		method: "POST",
		tool: mcp ? name.replace("/", "__") : null,
		input_schema: input.json,
		output_schema: output.json,
		annotations: { readonly: kind === "local", destructive: kind !== "local", idempotent: kind === "local" },
	};
	return {
		...definition,
		input: input.execution,
		output: output.execution,
		info,
		wire: input.wire,
		examples,
	};
}

export function compileContracts(extensions = [], permissionExists = text) {
	const ids = new Set(),
		registry = new Map();
	for (const ext of extensions) {
		if (!isSlug(ext.id) || ext.id === "studio")
			invalid("extension", `the id “${ext.id}” must use ${slugRule}, and can’t be “studio”`);
		if (ids.has(ext.id)) invalid(ext.id, "two extensions have this id");
		if (!text(ext.name)) invalid(ext.id, "add a name");
		if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(ext.version))
			invalid(ext.id, `the version “${ext.version}” must look like 1.0.0`);
		if (!Array.isArray(ext.abilities)) invalid(ext.id, "abilities must be a list");
		ids.add(ext.id);
		for (const definition of ext.abilities) {
			if (registry.has(definition.name)) invalid(definition.name, "this ability is listed twice");
			registry.set(definition.name, compileAbility(ext, definition, permissionExists));
		}
	}
	return registry;
}
