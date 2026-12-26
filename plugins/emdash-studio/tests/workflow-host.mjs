import { createWorkersAI } from "emdash-studio/cloudflare";
import { compileWorkflows, defineWorkflow } from "emdash-studio/workflows";
import { fixture, writing, admin } from "./sdk-fixture.mjs";
import { host, testStore, epoch } from "./workflow-database.mjs";
import { createWorkflowEngine } from "../workflow-engine.mjs";
import { createMemoryRunner } from "../examples/memory-workflows.mjs";

export const model = "@cf/test/structured";
export const names = ["draft", "rewrite"];
export const budget = { maxCalls: 2, maxRequestedOutputTokens: 1024 };
export const sample = { text: "Only synthetic test content." };
export const version = "1.0.0";
export const name = "checks/two-models";

export async function recordingHost(t, opts = {}) {
	let time = epoch;
	const now = () => time,
		calls = [],
		quotas = [],
		events = [],
		wakes = [],
		owner = { ...admin };
	const db = await testStore(t, time);
	const source = writing.abilities[0];
	const gate = {
		allowed: true,
		quota: () => ({ allow: true }),
		response: () => ({
			response: { text: "model " + calls.length },
			usage: { prompt_tokens: 17, completion_tokens: 21 },
		}),
	};
	const ability = { ...source, canExecute: () => gate.allowed };
	const definition = defineWorkflow({
		name,
		version,
		input: ability.input,
		output: ability.output,
		label: "Two calls",
		description: "Controlled mapping",
	})
		.step("draft", ability, { map: ({ input }) => input, fixture: "short" })
		.when("rewrite", ability, {
			if: ({ input }) => input.text !== "skip",
			map: ({ steps }) => steps.draft,
			fixture: "short",
		})
		.finish(({ steps }) => (steps.rewrite.status === "skipped" ? steps.draft : steps.rewrite.value));
	const binding = {
		async models() {
			return [model, "@cf/test/other"].map((name) => ({
				name,
				task: { name: "Text Generation" },
				tags: ["JSON Mode"],
			}));
		},
		async schema() {
			return {
				input: {
					properties: {
						messages: { type: "array" },
						response_format: { properties: { type: { enum: ["json_schema"] }, json_schema: {} } },
						[opts.field ?? "max_tokens"]: { type: "integer", minimum: 16, maximum: 2048, default: 1024 },
					},
				},
			};
		},
		async run(id, body, extra) {
			if (body.messages[0].content.includes("ok set")) return { response: { ok: true } };
			calls.push({ id, body, extra });
			return gate.response();
		},
	};
	const providerOptions = {
		configRevision: "1",
		processingNotice: "Synthetic model",
		destinationId: "test",
		binding,
		tuning: { max_tokens: opts.cap ?? 1024 },
	};
	const services = {
		...createWorkersAI(providerOptions),
		defaultModel: model,
		extensions: [{ ...writing, abilities: [ability] }],
		workflows: { definitions: [definition], models: [ability] },
		onWorkflowEvent(event) {
			events.push(event);
			throw Error("Do not retry");
		},
	};
	const site = fixture(services);
	await site.activate(model);
	services.quota = async (value) => {
		quotas.push(value);
		return gate.quota(value);
	};
	const plans = compileWorkflows(services);
	const policy = {
		revision: "v1",
		grants: [
			{
				workflow: name,
				version,
				serviceId: "workers-ai",
				modelId: model,
				budget: { ...budget },
				steps: names.map((id, i) => ({
					id,
					ability: ability.name,
					contractVersion: 1,
					maxOutputTokens: i ? 384 : 640,
				})),
			},
		],
	};
	const env = {
		...host,
		unattended: policy,
		noRetries: true,
		async resolveOwner(id) {
			return { user: id === owner.id && !owner.disabled ? owner : null, settings: site.settings };
		},
	};
	const runner = createMemoryRunner();
	runner.wake = async (ref, id) => {
		wakes.push(id);
		if (gate.drop) throw Error("dropped");
	};
	const ctx = { user: admin, request: new Request(host.origin + "/_emdash/") };
	const options = { host: env, store: db.store, plans, services, runner, now };
	const engine = createWorkflowEngine(options);
	if (!opts.noPolicy) {
		const { key } = await engine.preflight(admin.id);
		await db.store.configure(1, { policyKey: key });
	}
	const invoke = (action, fields = {}, context = ctx) =>
		engine.handle(action, context, { name, version, workflowProtocol: 1, ...fields });
	async function review(mode = "unattended", input = sample, changes = {}) {
		const body = {
			requestId: crypto.randomUUID(),
			mode,
			input,
			...(mode === "unattended" ? { budget } : {}),
			...changes,
		};
		const receipt = await invoke("review-start", body);
		return { body: { ...body, admissionId: receipt.admissionId, confirmed: true }, receipt };
	}
	async function start(...args) {
		return invoke("start", (await review(...args)).body);
	}
	const read = (id) => db.store.read(id, now());
	async function progress(id) {
		for (let i = 0; i < 20; i++) {
			const r = await read(id);
			if (!["starting", "running"].includes(r.state)) return r;
			await engine.advance(id, r.cursor);
		}
		throw Error("Did not reach a boundary");
	}
	return {
		...options,
		...db,
		gate,
		owner,
		site,
		env,
		plans,
		policy,
		binding,
		providerOptions,
		engine,
		invoke,
		review,
		start,
		progress,
		read,
		calls,
		events,
		quotas,
		wakes,
		tick(ms) {
			time += ms;
		},
	};
}
