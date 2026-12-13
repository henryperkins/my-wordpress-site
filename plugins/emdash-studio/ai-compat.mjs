export const defaultModel = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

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

// These binding types accept ChatCompletionsInput, not the older bare
// JSON schema. Require a real task check even when the transport is known.
const chatModels = new Set([
	"@cf/openai/gpt-oss-20b",
	"@cf/openai/gpt-oss-120b",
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

export function modelControls(name) {
	return jsonModels.has(name) || chatModels.has(name) ? ["temperature", "top_p", "max_tokens"] : [];
}

export function structuredInput(model, task, input) {
	if (!chatModels.has(model)) return input;
	const { max_tokens, response_format, ...options } = input;
	return {
		...options,
		max_completion_tokens: max_tokens,
		response_format: {
			type: "json_schema",
			json_schema: { name: "studio_" + task, strict: true, schema: response_format.json_schema },
		},
	};
}

// Workers AI exposes both the original response envelope and chat completions.
// Every caller still applies its task-specific schema before using the value.
export function structuredResponse(result) {
	const value = result?.response ?? result?.choices?.[0]?.message?.content;
	if (typeof value !== "string") return value;
	if (value.length > 65536) return null;
	try {
		return JSON.parse(value);
	} catch {
		return null;
	}
}
