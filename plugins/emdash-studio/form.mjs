import { bytes, canonical } from "./json.mjs";

const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const count = (value) => value.toLocaleString("en-US");
const characters = (n) => count(n) + (n === 1 ? " character" : " characters");
// What the server takes in one request, and how much of that is left for the input beside everything else.
export const requestLimit = 98304;
export const roomFor = (rest) => requestLimit - bytes({ ...rest, input: 0 }) + 1;
export function parseDraft(raw) {
	let parsed;
	try {
		parsed = JSON.parse(raw);
		canonical(parsed);
	} catch (error) {
		// The browser says where it stopped reading. That's the part worth knowing.
		if (error instanceof SyntaxError) throw new Error("This isn’t valid JSON yet. " + error.message.replace(/\.?$/, "."));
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

// A box is an answer, ticked or not. Send what it shows, along with the group it's in.
export function completeDraft(schema, value) {
	if (schema.type !== "object" || !object(value)) return value;
	const result = { ...value };
	for (const [key, child] of Object.entries(schema.properties ?? {})) {
		const required = schema.required?.includes(key);
		if (child.type === "boolean" && result[key] === undefined && (required || Object.hasOwn(child, "default")))
			result[key] = child.default ?? false;
		else if (child.type === "object" && (required || result[key] !== undefined))
			result[key] = completeDraft(child, result[key] ?? {});
	}
	return result;
}

// What a run makes of a draft, with every default filled in.
function settled(schema, value) {
	if (schema?.type !== "object" || !object(value)) return value;
	const result = { ...value };
	for (const [key, child] of Object.entries(schema.properties ?? {})) {
		if (result[key] !== undefined) result[key] = settled(child, result[key]);
		else if (Object.hasOwn(child, "default")) result[key] = child.default;
	}
	return result;
}

// Whether putting this input in a draft's place would lose something a person typed.
export function wouldReplace(raw, input, schema = {}) {
	if (raw === undefined) return false;
	let typed;
	try {
		typed = parseDraft(raw);
	} catch {
		return raw.trim() !== "";
	}
	const blank = (value) => value === "" || value === false || (object(value) && Object.values(value).every(blank));
	const same = canonical(settled(schema, completeDraft(schema, typed))) === canonical(settled(schema, input));
	return !blank(typed) && !same;
}

const field = (path, key) => (path ? path + "." + key : key);
// Check structural and scalar constraints locally. Custom formats, patterns,
// guards and authorization are always checked by the service before dispatch.
export function validateDraft(schema, value, path = "", optional = false) {
	const problem = (message) => ({ path: path || "input", message });
	// Zod can represent nullable inputs with a type list or with anyOf.
	// Keep the specific nested error when the non-null branch fails.
	if (Array.isArray(schema.type)) {
		const branches = schema.type.map((type) => ({ ...schema, type }));
		return validateDraft({ anyOf: branches }, value, path, optional);
	}
	if (schema.anyOf) {
		const issues = schema.anyOf.map((branch) => validateDraft(branch, value, path, optional));
		if (issues.every(Boolean))
			return issues.find((issue) => issue.path !== (path || "input")) ?? problem("Choose a supported value.");
	}
	if (schema.enum && !schema.enum.includes(value)) return problem("Choose an available option.");
	if (Object.hasOwn(schema, "const") && schema.const !== value) return problem("Use the declared value.");
	switch (schema.type) {
		case "object": {
			if (!object(value)) return problem("Expected a JSON object.");
			const props = schema.properties ?? {};
			const missing = (schema.required ?? []).find((key) => !Object.hasOwn(value, key));
			// A misspelled field is both unknown and missing. Name the one that was typed.
			for (const key of Object.keys(value))
				if (!Object.hasOwn(props, key) && schema.additionalProperties === false)
					return {
						path: field(path, key),
						message: missing ? "There’s no field with this name. Did you mean “" + missing + "”?" : "Remove this unknown field.",
					};
			if (missing) return { path: field(path, missing), message: "This field is required." };
			for (const [key, item] of Object.entries(value)) {
				const issue =
					Object.hasOwn(props, key) &&
					validateDraft(props[key], item, field(path, key), !schema.required?.includes(key));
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
			if (!value && schema.minLength)
				return problem(
					optional ? "Enter at least " + characters(schema.minLength) + ", or leave this out." : "This field is required.",
				);
			if (value.length < schema.minLength) return problem("Enter at least " + characters(schema.minLength) + ".");
			if (value.length > schema.maxLength) return problem("Use at most " + characters(schema.maxLength) + ".");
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

// Point at the longest text, because that's what to shorten.
function sizeProblem(value, limit) {
	const over = bytes(value) - limit;
	if (over <= 0) return null;
	let longest = { path: "input", text: "" };
	function look(item, path) {
		if (typeof item === "string") {
			if (item.length > longest.text.length) longest = { path, text: item };
		} else if (Array.isArray(item)) item.forEach((child, i) => look(child, path + "[" + i + "]"));
		else if (object(item)) for (const [key, child] of Object.entries(item)) look(child, field(path, key));
	}
	look(value, "");
	const { path, text } = longest;
	const cut = text && Math.ceil(over / (bytes(text) / text.length));
	return { path, message: "This is too long for one run." + (cut ? " Shorten it by about " + characters(cut) + "." : "") };
}

// Everything that can be checked before a run.
export const draftProblem = (schema, value, limit = requestLimit) =>
	validateDraft(schema, value) ?? sizeProblem(value, limit);

// What to say about text that's too long as soon as it's there. The field's own limit is the better one to name.
export function tooLong(schema, value, limit = requestLimit) {
	const size = sizeProblem(value, limit);
	const issue = size && validateDraft(schema, value);
	return issue?.path === size?.path ? issue : size;
}

const formats = {
	email: "name@example.com",
	uri: "https://example.com",
	date: "2026-01-31",
	time: "09:00:00",
	"date-time": "2026-01-31T09:00:00Z",
	duration: "P1D",
	uuid: "123e4567-e89b-42d3-a456-426614174000",
	ipv4: "192.0.2.1",
	ipv6: "2001:db8::1",
	e164: "+15555550123",
};
function sampleNumber({ type, minimum, maximum, exclusiveMinimum, exclusiveMaximum, multipleOf: step }) {
	const low = Math.max(minimum ?? -Infinity, exclusiveMinimum ?? -Infinity);
	const high = Math.min(maximum ?? Infinity, exclusiveMaximum ?? Infinity);
	const fits = (n) =>
		n >= low && n <= high && n !== exclusiveMinimum && n !== exclusiveMaximum && (!step || Number.isInteger(n / step));
	const tries = [0, 1, Math.ceil(low), Math.floor(low) + 1, Math.floor(high), Math.ceil(high) - 1];
	if (type === "number") tries.push((low + high) / 2);
	if (step) tries.push(step, (Math.floor(low / step) + 1) * step, (Math.ceil(high / step) - 1) * step);
	return tries.find((n) => Number.isFinite(n) && fits(n));
}
// Never interpolate a draft, schema default, or example containing user data in code. Make up values
// that meet the schema's own limits instead.
export function sample(schema, depth = 0) {
	if (depth > 8) return null;
	if (schema.enum) return schema.enum[0];
	if (schema.anyOf) return sample(schema.anyOf[0], depth + 1);
	if (Object.hasOwn(schema, "const")) return schema.const;
	if (schema.type === "object")
		return Object.fromEntries(
			(schema.required ?? []).map((key) => [key, sample(schema.properties[key], depth + 1)]),
		);
	if (schema.type === "array")
		return Array.from({ length: Math.min(Math.max(schema.minItems ?? 1, 1), 20) }, () =>
			sample(schema.items ?? {}, depth + 1),
		);
	if (schema.type === "boolean") return false;
	if (schema.type === "number" || schema.type === "integer") return sampleNumber(schema) ?? 0;
	if (Object.hasOwn(formats, schema.format)) return formats[schema.format];
	if (schema.type === "string") {
		// Bound allocation even when an extension specifies a huge minimum.
		const length = Math.min(schema.minLength ?? 0, 4096);
		const text = length > 7 ? "Example request body" : "Example";
		return text.padEnd(length, " with synthetic input.").slice(0, schema.maxLength ?? 4096);
	}
	return null;
}
// Whether a sample may be refused. Only its developer knows what fits a pattern, and some kinds of text
// and number can't be made up here.
export function unsure(schema) {
	if (!schema || schema.enum || Object.hasOwn(schema, "const")) return false;
	if (schema.anyOf) return unsure(schema.anyOf[0]);
	if (schema.type === "object") return (schema.required ?? []).some((key) => unsure(schema.properties[key]));
	if (schema.type === "array") return unsure(schema.items);
	if (schema.type === "number" || schema.type === "integer") return sampleNumber(schema) === undefined;
	return schema.format ? !Object.hasOwn(formats, schema.format) : typeof schema.pattern === "string";
}
