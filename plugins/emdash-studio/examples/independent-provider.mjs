// No Studio runtime or Cloudflare dependency. Use only synthetic data here.
export function independent(scenario) {
	const calls = [];
	const profile = { schemaMode: "flat", minimum: 0, flags: [false, true] };
	const provider = {
		id: "offline",
		name: "Offline example",
		transport: "memory",
		destinationId: "test",
		configRevision: "v1",
		processingNotice: "In-memory example only.",
		adapterVersion: "1",
		effectiveOptions: {},
		async listModels() {
			return {
				completeness: "complete",
				models: [
					{
						id: "sample",
						label: "Example model",
						status: "available",
						structuredOutput: "json-schema",
						tuning: { temperature: 0 },
						executionProfile: profile,
					},
				],
			};
		},
		async generateObject(request) {
			calls.push(request.model);
			if (
				request.model !== "sample" ||
				request.executionProfile.schemaMode !== "flat" ||
				request.tuning.temperature !== 0
			)
				throw { code: "UNSUPPORTED" };
			if (scenario === "invalid-output") return { value: { ok: "yes" } };
			if (scenario === "no-usage") return { value: { ok: true } };
			if (scenario === "unknown-error") throw new Error("Untrusted service message");
			if (scenario === "RATE_LIMITED") throw { code: scenario, retryAfterSeconds: 15 };
			if (scenario === "success") return { value: { ok: true }, usage: { inputTokens: 0, outputTokens: 1 } };
			throw { code: scenario };
		},
	};
	return { provider, calls };
}
