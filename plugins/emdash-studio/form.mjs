import { bytes } from "./json.mjs";

const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
export function parseDraft(raw) {
	let parsed;
	try {
		parsed = JSON.parse(raw);
		if (bytes(parsed) > 98304) throw new RangeError();
	} catch (error) {
		if (error instanceof RangeError) throw new Error("The JSON draft exceeds 98,304 bytes.");
		throw new Error("Enter valid JSON with finite numbers and at most 48 levels.");
	}
	return parsed;
}

export function isFormSafe(schema, value) {
	if (schema.anyOf || schema.oneOf || schema.$ref || schema.const !== undefined) return false;
	if (schema.type === "object") {
		if (value !== undefined && !object(value)) return false;
		const props = schema.properties ?? {};
		return (
			Object.keys(value ?? {}).every((key) => Object.hasOwn(props, key)) &&
			Object.entries(props).every(([key, child]) =>
				isFormSafe(child, value && Object.hasOwn(value, key) ? value[key] : undefined),
			)
		);
	}
	if (!["string", "number", "integer", "boolean"].includes(schema.type)) return false;
	if (value === undefined) return true;
	return (
		typeof value === (schema.type === "integer" ? "number" : schema.type) &&
		(!schema.enum || schema.enum.includes(value))
	);
}

const field = (path, key) => (path ? path + "." + key : key);
// Check structural and scalar constraints locally. Custom formats, patterns,
// guards and authorization are always checked by the service before dispatch.
export function validateDraft(schema, value, path = "") {
	const problem = (message) => ({ path: path || "input", message });
	// Zod can represent nullable inputs with a type list or with anyOf.
	// Keep the specific nested error when the non-null branch fails.
	if (Array.isArray(schema.type)) {
		const branches = schema.type.map((type) => ({ ...schema, type }));
		return validateDraft({ anyOf: branches }, value, path);
	}
	if (schema.anyOf) {
		const issues = schema.anyOf.map((branch) => validateDraft(branch, value, path));
		if (issues.every(Boolean))
			return issues.find((issue) => issue.path !== (path || "input")) ?? problem("Choose a supported value.");
	}
	if (schema.enum && !schema.enum.includes(value)) return problem("Choose an available option.");
	if (Object.hasOwn(schema, "const") && schema.const !== value) return problem("Use the declared value.");
	switch (schema.type) {
		case "object": {
			if (!object(value)) return problem("Expected a JSON object.");
			const props = schema.properties ?? {};
			for (const key of schema.required ?? [])
				if (!Object.hasOwn(value, key)) return { path: field(path, key), message: "This field is required." };
			for (const [key, item] of Object.entries(value)) {
				const sub = field(path, key);
				if (!Object.hasOwn(props, key)) {
					if (schema.additionalProperties === false) return { path: sub, message: "Remove this unknown field." };
					continue;
				}
				const issue = validateDraft(props[key], item, sub);
				if (issue) return issue;
			}
			break;
		}
		case "array":
			if (!Array.isArray(value)) return problem("Expected an array.");
			if (value.length < schema.minItems || value.length > schema.maxItems)
				return problem("Check the number of items.");
			for (const [i, item] of value.entries()) {
				const issue = validateDraft(schema.items ?? {}, item, path + "[" + i + "]");
				if (issue) return issue;
			}
			break;
		case "string":
			if (typeof value !== "string") return problem("Expected text.");
			if (value.length < schema.minLength) return problem("Enter at least " + schema.minLength + " characters.");
			if (value.length > schema.maxLength) return problem("Use at most " + schema.maxLength + " characters.");
			break;
		case "number":
		case "integer":
			if (!Number.isFinite(value) || (schema.type === "integer" && !Number.isInteger(value)))
				return problem("Enter a valid " + (schema.type === "integer" ? "whole number." : "number."));
			if (
				value < schema.minimum ||
				value > schema.maximum ||
				value <= schema.exclusiveMinimum ||
				value >= schema.exclusiveMaximum
			)
				return problem("Use a number in the allowed range.");
			break;
		case "boolean":
			if (typeof value !== "boolean") return problem("Choose true or false.");
			break;
		case "null":
			if (value !== null) return problem("Use null.");
	}
	return null;
}

// Never interpolate a draft, schema default, or example containing user data in code.
export function sample(schema, depth = 0) {
	if (depth > 8) return null;
	if (schema.enum) return schema.enum[0];
	if (schema.anyOf) return sample(schema.anyOf[0], depth + 1);
	if (Object.hasOwn(schema, "const")) return schema.const;
	if (schema.type === "object")
		return Object.fromEntries(
			(schema.required ?? []).map((key) => [key, sample(schema.properties[key], depth + 1)]),
		);
	if (schema.type === "array") return [sample(schema.items ?? {}, depth + 1)];
	if (schema.type === "boolean") return false;
	if (schema.type === "number" || schema.type === "integer") return schema.minimum ?? 0;
	if (schema.type === "string") {
		// Bound allocation even when an extension specifies a huge minimum.
		const length = Math.min(schema.minLength ?? 0, 4096);
		const text = length > 7 ? "Example request body" : "Example";
		return text.padEnd(length, " with synthetic input.").slice(0, schema.maxLength ?? 4096);
	}
	return null;
}
