import { hasPermission, Permissions } from "@emdash-cms/auth";
import { StudioError } from "./sdk.mjs";
import { bytes, compileSchema } from "./sdk-schema.mjs";

const text = (s) => typeof s === "string" && s.trim().length > 0;
const isSlug = (s) => text(s) && /^[a-z][a-z0-9-]*$/.test(s);
const denied = () => new StudioError("PERMISSION_DENIED", "Permission denied.", 403);
const invalid = (id, reason) => {
	throw new TypeError("Studio " + id + " — " + reason);
};

function compileAbility(ext, definition) {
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
	if (!Number.isSafeInteger(contractVersion) || contractVersion < 1 || !Object.hasOwn(Permissions, permission))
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
	return { ...definition, input: input.execution, output: output.execution, info, wire: input.wire, examples };
}

export function compileExtensions(extensions = []) {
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
			registry.set(definition.name, compileAbility(ext, definition));
		}
	}
	return registry;
}

export function requireActor(user, permission) {
	if (!text(user?.id) || !Number.isSafeInteger(user.role) || !hasPermission(user, permission)) throw denied();
	return { id: user.id, role: user.role };
}

function validate(type, data, output = false) {
	let result;
	try {
		const limit = output ? 65536 : 98304;
		if (bytes(data) > limit)
			throw new StudioError(
				output ? "INVALID_OUTPUT" : "TOO_LARGE",
				"Payload exceeds the size limit.",
				output ? 502 : 413,
			);
		result = type.safeParse(data);
		if (result.success && bytes(result.data) <= limit) return result.data;
	} catch (error) {
		if (error instanceof StudioError) throw error;
	}
	const issue = result?.error?.issues[0];
	const details = issue && { path: issue.path, issue: issue.code };
	throw new StudioError(
		output ? "INVALID_OUTPUT" : "INVALID_INPUT",
		output ? "Invalid ability result." : "Invalid ability input.",
		output ? 502 : 400,
		details,
	);
}

export async function prepare(ability, user, value) {
	if (!ability) throw new StudioError("NOT_FOUND", "Unknown ability.", 404);
	const actor = requireActor(user, ability.permission);
	const input = validate(ability.input, value);
	if (ability.canExecute) {
		try {
			if ((await ability.canExecute({ actor: { ...actor }, input: structuredClone(input) })) !== true)
				throw denied();
		} catch {
			throw denied();
		}
	}
	return { input, actor };
}

export const checkOutput = (ability, value) => validate(ability.output, value, true);

export async function runLocal(ability, context, signal) {
	let value;
	try {
		value = await ability.execute({ ...context, signal });
	} catch {
		throw new StudioError("EXTENSION_FAILED", "The extension could not complete this request.", 500);
	}
	return checkOutput(ability, value);
}
