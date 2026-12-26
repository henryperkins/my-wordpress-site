import { hasPermission, Permissions } from "@emdash-cms/auth";
import { StudioError } from "./sdk.mjs";
import { bytes } from "./sdk-schema.mjs";

import { compileContracts } from "./sdk-contracts.mjs";

const text = (s) => typeof s === "string" && s.trim().length > 0;
const denied = () => new StudioError("PERMISSION_DENIED", "Permission denied.", 403);

export function compileExtensions(extensions = []) {
	return compileContracts(extensions, (permission) => Object.hasOwn(Permissions, permission));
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
