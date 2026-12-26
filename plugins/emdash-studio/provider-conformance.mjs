import { z } from "zod";
import { checkOutput } from "./sdk-runtime.mjs";
import { checkSelection, describe, eligible, readCatalog, selection } from "./model-policy.mjs";
import { dispatchModel } from "./execution.mjs";

const blocked = {
	"wrong-profile": "REVIEW_CHANGED",
	"wrong-revision": "REVIEW_CHANGED",
	retired: "MODEL_RETIRED",
	cancelled: "ABORTED",
};
const cases = [
	"success",
	"no-usage",
	"invalid-output",
	...Object.keys(blocked),
	"REFUSED",
	"TIMEOUT",
	"ABORTED",
	"POLICY_DENIED",
	"RATE_LIMITED",
	"PROVIDER_UNAVAILABLE",
	"UNSUPPORTED",
	"INCOMPLETE",
	"INVALID_OUTPUT",
	"PROVIDER_FAILED",
	"MODEL_RETIRED",
	"unknown-error",
];
const fail = () => {
	throw new Error("Provider contract mismatch.");
};

async function verify(makeCase, name) {
	const { provider, calls } = await makeCase(name);
	if (!Array.isArray(calls) || calls.length) fail();
	const services = { provider };
	const connection = await describe(services);
	if (!connection.ready) fail();
	const controller = new AbortController();
	const catalog = await readCatalog(provider, controller.signal);
	const info = [...catalog.models.values()].find((model) => eligible(model, services));
	if (!info || catalog.completeness === "stale" || calls.length) fail();

	const { source } = connection;
	const choice = JSON.parse(JSON.stringify(await selection(info, source)));
	if (name === "wrong-profile")
		choice.model.executionProfile = { ...choice.model.executionProfile, conformance: crypto.randomUUID() };
	const revision =
		name === "wrong-revision"
			? (
					await describe({
						provider: {
							...connection.service,
							configRevision: crypto.randomUUID(),
							listModels: provider.listModels,
							generateObject: provider.generateObject,
						},
					})
				).source
			: source;
	const record = name === "retired" ? await selection({ ...info, retiresAt: Date.now() - 1 }, source) : choice;
	const ability = {
		name: "checks/structured",
		instructions: "Return a JSON object with ok set to true.",
		output: z.strictObject({ ok: z.literal(true) }),
		info: {
			output_schema: {
				type: "object",
				properties: { ok: { type: "boolean" } },
				required: ["ok"],
				additionalProperties: false,
			},
		},
	};
	const expected =
		blocked[name] ?? { "invalid-output": "INVALID_OUTPUT", "unknown-error": "PROVIDER_FAILED" }[name] ?? name;
	if (name === "cancelled") controller.abort();
	let result,
		error,
		revoked = false;
	try {
		const model = await checkSelection(record, revision, services);
		const state = {
			...connection,
			model,
			choice: record,
			recheck: () => checkSelection(record, revision, services),
			revoke() {
				revoked = true;
			},
		};
		result = await dispatchModel(
			{ user: { id: "test" }, request: { signal: controller.signal } },
			services,
			state,
			{ ability, input: {}, surface: "http" },
		);
		checkOutput(ability, result.value);
	} catch (e) {
		error = e;
	}
	if (calls.length !== (name in blocked ? 0 : 1) || revoked !== (name === "MODEL_RETIRED")) fail();
	if (name === "success" || name === "no-usage") {
		if (error || result?.value?.ok !== true) fail();
		if (name === "success" && (result.usage?.inputTokens !== 0 || result.usage?.outputTokens !== 1)) fail();
		if (name === "no-usage" && result.usage !== undefined) fail();
	} else {
		if (error?.code !== expected) fail();
		if (name === "RATE_LIMITED" && error.details?.retryAfterSeconds !== 15) fail();
	}
}

// Deliberately do not expose provider-supplied exception messages to CI logs.
export async function runProviderConformance(makeCase) {
	const failures = [];
	for (const name of cases) {
		try {
			await verify(makeCase, name);
		} catch {
			failures.push(name);
		}
	}
	if (failures.length) throw new Error("Provider conformance failed for " + failures.join(", ") + ".");
	return [...cases];
}
