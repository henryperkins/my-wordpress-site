// Facilitator setup for the R1-23 trial only. This is a local simulation.
// It has no provider credentials, network calls, site reads, writes or logging.
const model = "trial/inbox-v1";

/** @type {import("emdash-studio/sdk").StudioProvider} */
export const provider = {
	id: "trial",
	name: "Offline trial",
	transport: "local",
	adapterVersion: "1",
	configRevision: "2026-12-26.1",
	destinationId: "offline-trial",
	processingNotice: "Local simulation. This test provider makes no external requests. Use synthetic text only.",
	effectiveOptions: {},
	async listModels(signal) {
		if (signal.aborted) throw { code: "ABORTED" };
		return {
			completeness: "complete",
			models: [
				{
					id: model,
					label: "Inbox simulation",
					status: "available",
					structuredOutput: "json-schema",
					tuning: {},
					executionProfile: { version: 1 },
				},
			],
		};
	},
	async generateObject(request) {
		if (request.signal.aborted) throw { code: "ABORTED" };
		if (request.model !== model || request.executionProfile.version !== 1) throw { code: "UNSUPPORTED" };
		if (request.ability === "studio/model-test") return { value: { ok: true } };
		const message = request.input.message;
		if (typeof message !== "string" || !message.trim()) throw { code: "INVALID_OUTPUT" };
		const topic = /invoice|payment|refund/i.test(message)
			? "billing"
			: /locked|login|password/i.test(message)
				? "access"
				: "other";
		const priority = /urgent|blocked|locked/i.test(message) ? "urgent" : "normal";
		return { value: { topic, priority } };
	},
};

/** @type {import("emdash-studio/sdk").InspectConnection} */
export const inspectConnection = () => ({
	transport: provider.transport,
	services: [{ id: provider.id, status: "detected" }],
});
