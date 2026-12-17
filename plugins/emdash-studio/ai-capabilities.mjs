import { efforts, numericControls } from "./ai-options.mjs";

// Work only with the small subset of JSON Schema used by Workers AI.
// Do not traverse arbitrary properties or resolve external references.
function variants(node, depth = 0, budget = { remaining: 128 }) {
	if (--budget.remaining < 0 || !node || typeof node !== "object" || depth > 6) return [];
	const options = node.oneOf ?? node.anyOf;
	if (!options) return [node];
	if (!Array.isArray(options) || options.length > 24) return [];
	const result = [];
	for (const option of options) {
		result.push(...variants(option, depth + 1, budget));
		if (result.length > 48) return [];
	}
	return result;
}

function values(field) {
	return variants(field)
		.flatMap((v) => (Array.isArray(v.enum) ? v.enum.slice(0, 24) : [v.const]))
		.filter((v) => typeof v === "string");
}
function numericRange(field, key) {
	const options = variants(field).filter((o) => o.type !== "null");
	if (options.length !== 1) return;
	const option = options[0];
	if (field.readOnly || option.readOnly) return;
	const [, low, high, integer] = numericControls[key];
	if (!["integer", "number"].includes(option.type) || (option.type === "integer" && !integer)) return;
	if (
		["enum", "const", "exclusiveMinimum", "exclusiveMaximum", "multipleOf", "allOf"].some(
			(k) => k in field || k in option,
		)
	)
		return;
	if (
		[field.minimum, option.minimum, field.maximum, option.maximum].some(
			(value) => value !== undefined && !Number.isFinite(value),
		)
	)
		return;
	const min = Math.max(field.minimum ?? -Infinity, option.minimum ?? -Infinity);
	const max = Math.min(field.maximum ?? Infinity, option.maximum ?? Infinity);
	const start = min === -Infinity ? Math.min(0, low) : min;
	// Clamp before the safe-integer check so uint64/int64 maximums remain usable.
	const end = max === Infinity ? high : Math.min(max, high);
	if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || end < low || start > high) return;
	if (integer && (!Number.isSafeInteger(start) || !Number.isSafeInteger(end))) return;
	return [start, end];
}

function numericDefault(field) {
	if (!field || typeof field !== "object") return;
	const candidates = [field.default];
	for (const option of variants(field)) candidates.push(option?.default);
	return candidates.find((value) => Number.isFinite(value));
}

function adjustableSwitch(field) {
	if (!field || field.type !== "boolean" || field.readOnly || "const" in field) return false;
	if (["allOf", "anyOf", "oneOf", "not"].some((k) => k in field)) return false;
	return !("enum" in field) || (Array.isArray(field.enum) && field.enum.includes(true) && field.enum.includes(false));
}

function reasoningFor(fields, metadata = {}) {
	const effort = fields?.reasoning_effort;
	const declared = effort?.readOnly ? [] : values(effort);
	const advertised = metadata.supported_efforts;
	const mandatory = metadata.mandatory === true;
	const template = fields?.chat_template_kwargs;
	const toggle =
		!template?.readOnly && adjustableSwitch(template?.properties?.enable_thinking)
			? "template"
			: adjustableSwitch(fields?.enable_thinking)
				? "toggle"
				: null;
	// The catalog describes the model. The selected message schema determines
	// which parameters this API actually accepts. Require agreement when both
	// sources declare a list of efforts.
	const levels = efforts.filter(
		(level) =>
			declared.includes(level) &&
			(!advertised?.length || advertised.includes(level)) &&
			(!mandatory || level !== "none"),
	);
	// Some providers can disable thinking via a template flag but have no
	// "none" effort. Do not send conflicting settings or pretend off is supported.
	const switchable = !!toggle && !mandatory && !levels.includes("none");
	const choices = switchable ? ["none", ...(levels.length ? levels : ["enabled"])] : levels;
	if (!choices.length && !metadata.supported && !effort && !toggle) return;
	const providerDefault = [metadata.default_effort, effort?.default].find((level) => choices.includes(level));
	const automatic =
		providerDefault && providerDefault !== "none"
			? providerDefault
			: (choices.find((level) => level !== "none") ?? null);
	return {
		mandatory,
		choices: automatic ? choices : [],
		automatic,
		default: providerDefault ?? (choices.includes("enabled") && metadata.default_enabled ? "enabled" : null),
		toggle: switchable ? toggle : null,
	};
}

export function catalogReasoning(properties) {
	const value = (key) => properties.find((p) => p?.property_id === key)?.value;
	let data = value("reasoning_effort");
	if (typeof data === "string" && data.length <= 2048) {
		try {
			data = JSON.parse(data);
		} catch {
			data = null;
		}
	}
	const levels = Array.isArray(data?.supported_efforts) ? data.supported_efforts.slice(0, 20) : [];
	return {
		supported: [true, "true"].includes(value("reasoning")) || !!data,
		supported_efforts: levels,
		mandatory: data?.mandatory === true,
		default_enabled: data?.default_enabled === true,
		default_effort: data?.default_effort,
	};
}

function formatFor(field) {
	if (!field) return "prompt";
	let object = false;
	let restricted = false;
	for (const option of variants(field)) {
		const props = option.properties;
		const types = values(props?.type);
		const schema = props?.json_schema;
		if (types.length) restricted = true;
		if ((!types.length && schema) || types.includes("json_schema")) {
			const named = variants(schema).some(
				(s) => s.properties?.name || s.properties?.schema || s.required?.includes?.("name"),
			);
			return named ? "named" : "schema";
		}
		if (types.includes("json_object")) object = true;
	}
	return object ? "object" : restricted ? "prompt" : undefined;
}

// Reasoning support alone does not imply chat format, a particular token
// parameter or an editable effort. Leave those choices to the provider.
export function fromCatalog(metadata, fallback) {
	const reasoning = reasoningFor(undefined, metadata);
	if (!reasoning) return fallback;
	return { ...fallback, capabilities: { ...fallback.capabilities, reasoning } };
}

export function fromSchema(schema, metadata, existing) {
	const input = schema?.input ?? schema;
	const options = variants(input);
	const branch = options.find((x) => x.properties?.messages);
	// The public sync-input export sometimes contains only the first Prompt
	// variant. It shares tuning fields with Messages. Never use batch inputs.
	const promptOnly = !branch && !!schema?.publicPrompt && !!input?.properties?.prompt;
	const props = branch?.properties ?? (promptOnly ? input.properties : null);
	if (!props) {
		if (options.some((x) => x.properties && Object.keys(x.properties).length))
			return { controls: [], capabilities: { format: "unsupported" } };
		return null;
	}
	if (!props.max_tokens && !props.max_completion_tokens)
		return { controls: [], capabilities: { format: "unsupported" } };
	const format =
		promptOnly && !props.response_format && existing?.format
			? existing.format
			: formatFor(props.response_format);
	const tokens = props.max_completion_tokens
		? "max_completion_tokens"
		: promptOnly && existing?.tokens
			? existing.tokens
			: "max_tokens";
	const ranges = {};
	const defaults = {};
	for (const key of Object.keys(numericControls)) {
		const field =
			key === "max_tokens"
				? (props[tokens] ?? props.max_tokens ?? props.max_completion_tokens)
				: props[key];
		const range = numericRange(field, key);
		if (!range) continue;
		ranges[key] = range;
		const value = numericDefault(field);
		if (value !== undefined) defaults[key] = value;
	}
	const controls = Object.keys(ranges);
	if (!ranges.max_tokens) return { controls: [], capabilities: { format: "unsupported" } };
	const reasoning = reasoningFor(props, metadata) ?? (promptOnly ? existing?.reasoning : undefined);
	if (reasoning?.choices.length) controls.push("reasoning_effort");
	const capabilities =
		format || reasoning || tokens !== "max_tokens" || Object.keys(defaults).length
			? { format, tokens, reasoning, defaults }
			: undefined;
	return { controls, ranges, ...(capabilities ? { capabilities } : {}) };
}
