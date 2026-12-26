// Synthetic profile and direct recording binding. No configured provider is used.
export function requestFor(field = "max_tokens") {
	const model = "@cf/test/structured";
	return {
		model,
		ability: "writing/answer",
		serviceId: "workers-ai",
		transport: "binding",
		noRetries: true,
		input: { text: "Synthetic museum hours" },
		instructions: "Return the text.",
		schema: {
			type: "object",
			properties: { text: { type: "string" } },
			required: ["text"],
			additionalProperties: false,
		},
		executionProfile: {
			version: 1,
			model,
			controls: ["max_tokens", "temperature"],
			ranges: { max_tokens: [16, 2048], temperature: [0, 1] },
			capabilities: { format: field === "max_tokens" ? "schema" : "named", tokens: field, defaults: {} },
		},
		tuning: { temperature: 0.2 },
		maxOutputTokens: 2048,
	};
}
