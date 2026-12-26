import { bytes, compileSchema } from "./sdk-schema.mjs";

const text = (s) => typeof s === "string" && s.trim().length > 0;
const isSlug = (s) => text(s) && /^[a-z][a-z0-9-]*$/.test(s);
const invalid = (id, reason) => {
	throw new TypeError("Studio " + id + " — " + reason);
};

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
	if (namespace !== ext.id || !isSlug(operation) || rest.length || !text(label) || !text(description))
		invalid(ext.id, "invalid name, label or description");
	if (!Number.isSafeInteger(contractVersion) || contractVersion < 1 || !permissionExists(permission))
		invalid(name, "invalid version or permission");
	if (
		typeof mcp !== "boolean" ||
		(canExecute !== undefined && typeof canExecute !== "function") ||
		(playground !== undefined && typeof playground?.enabled !== "boolean")
	)
		invalid(name, "invalid execution options");
	if (kind === "local") {
		if (typeof execute !== "function" || model !== undefined || instructions !== undefined)
			invalid(name, "local handler required");
	} else if (
		kind !== "model" ||
		execute !== undefined ||
		!text(instructions) ||
		model !== "default" ||
		permission !== "plugins:manage"
	) {
		invalid(name, "model abilities require fixed instructions, the default model and plugins:manage");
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
		if (
			!isSlug(id) ||
			!text(label) ||
			examples.has(id) ||
			!input.execution.safeParse(rawInput).success ||
			!output.execution.safeParse(rawOutput).success ||
			bytes(rawInput) > 98304 ||
			bytes(rawOutput) > 65536
		)
			invalid(name, "invalid or duplicate example");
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
		if (
			!isSlug(ext.id) ||
			ext.id === "studio" ||
			ids.has(ext.id) ||
			!text(ext.name) ||
			!/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(ext.version) ||
			!Array.isArray(ext.abilities)
		)
			invalid(ext.id, "invalid or duplicate extension");
		ids.add(ext.id);
		for (const definition of ext.abilities) {
			if (registry.has(definition.name)) invalid(definition.name, "duplicate ability");
			registry.set(definition.name, compileAbility(ext, definition, permissionExists));
		}
	}
	return registry;
}
