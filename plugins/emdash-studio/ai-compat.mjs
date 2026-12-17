export const defaultModel = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const deepSeekFlash = "@cf/deepseek-ai/deepseek-v4.1-flash-1017";

// Capability evidence from Cloudflare's JSON Mode guide. Discovery, never this
// set, determines the available models. New text models can qualify by test.
export const jsonModels = new Set([
	defaultModel,
	"@cf/meta/llama-3-8b-instruct",
	"@cf/meta/llama-3.1-8b-instruct",
	"@hf/nousresearch/hermes-2-pro-mistral-7b",
	"@hf/thebloke/deepseek-coder-6.7b-instruct-awq",
	"@cf/deepseek-ai/deepseek-r1-distill-qwen-32b",
]);

// Offline compatibility only. Allow room for reasoning without sending an
// effort or template flag unless the input schema supports that setting.
const reasoningModels = new Set([
	deepSeekFlash,
	"@cf/openai/gpt-oss-20b",
	"@cf/openai/gpt-oss-120b",
	"@cf/thinkingmachines/inkling-2-small",
]);

// These profiles require a named chat schema and a successful task check.
const chatModels = new Set([
	...reasoningModels,
	"@cf/zai-org/glm-4.7-flash",
	"@cf/zai-org/glm-5.2",
	"@cf/zai-org/glm-5.3",
	"@cf/zai-org/glm-5.3-flash",
	"@cf/moonshotai/kimi-k2.5",
	"@cf/moonshotai/kimi-k2.6",
	"@cf/moonshotai/kimi-k2.7-code",
	"@cf/nvidia/nemotron-3-120b-a12b",
	"@cf/google/gemma-4-26b-a4b-it",
	"@cf/deepseek-ai/deepseek-v4-flash-0731",
	"@cf/deepseek-ai/deepseek-v4-pro-0813",
	"@cf/qwen/qwen3.8-27b",
]);

// Backward compatibility for installations with no schema access. Discovery
// always takes precedence over these previously shipped binding defaults.
export function fallbackProfile(model, canInspect = false) {
	const named = chatModels.has(model);
	return {
		// Only legacy adapters without schema lookup use the original binding profiles.
		controls: !canInspect && (jsonModels.has(model) || named) ? ["temperature", "top_p", "max_tokens"] : [],
		...(named || jsonModels.has(model)
			? {
					capabilities: {
						format: named ? "named" : "schema",
						tokens: named ? "max_completion_tokens" : "max_tokens",
						...(reasoningModels.has(model) ? { reasoning: { automatic: null, choices: [] } } : {}),
					},
				}
			: {}),
	};
}

export function structuredInput(model, task, input, profile = fallbackProfile(model)) {
	const { max_tokens, response_format, reasoning_effort, ...options } = input;
	const { format, tokens, reasoning } = profile.capabilities ?? {};
	const effort = reasoning_effort ?? reasoning?.automatic;
	if (reasoning?.toggle && effort) {
		const enable_thinking = effort !== "none";
		if (reasoning.toggle === "template") options.chat_template_kwargs = { enable_thinking };
		else options.enable_thinking = enable_thinking;
		if (!["none", "enabled"].includes(effort)) options.reasoning_effort = effort;
	} else if (effort) options.reasoning_effort = effort;
	if (
		task === "assistant" &&
		profile.controls.includes("temperature") &&
		(profile.ranges?.temperature?.[0] ?? 0) <= 0 &&
		options.temperature == null &&
		options.top_p == null
	)
		options.temperature = 0;
	if (Number.isFinite(max_tokens))
		options[tokens ?? "max_tokens"] = Math.min(max_tokens, profile.ranges?.max_tokens?.[1] ?? max_tokens);
	const schema = response_format.json_schema;
	if (format === "named") {
		options.response_format = { type: "json_schema", json_schema: { name: "studio_" + task, strict: true, schema } };
	} else if (format === "object" || format === "prompt") {
		if (format === "object") options.response_format = { type: "json_object" };
		options.messages = input.messages.map((m) =>
			m.role === "system"
				? { ...m, content: m.content + "\nReturn only JSON matching this schema. " + JSON.stringify(schema) }
				: m,
		);
	} else options.response_format = response_format;
	return options;
}

export function completionIssue(result) {
	const choice = result?.choices?.[0];
	if (choice?.finish_reason === "length" || result?.incomplete_details?.reason === "max_output_tokens") return "length";
	if (choice?.finish_reason === "content_filter" || choice?.message?.refusal) return "refusal";
	if (choice?.finish_reason && choice.finish_reason !== "stop") return "incomplete";
	return null;
}

// Workers AI exposes both the original response envelope and chat completions.
// Every caller still applies its task-specific schema before using the value.
export function structuredResponse(result) {
	if (completionIssue(result)) return null;
	const value = result?.response ?? result?.choices?.[0]?.message?.content;
	if (typeof value !== "string") return value;
	if (value.length > 65536) return null;
	try {
		return JSON.parse(value);
	} catch {
		return null;
	}
}
