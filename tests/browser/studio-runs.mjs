import { createWorkersAI } from "emdash-studio/cloudflare";
import { createCloudflareRunner, createRunStore, runStudioWorkflow } from "emdash-studio/cloudflare/workflows";
import { host as baseHost, localDB } from "../../plugins/emdash-studio/tests/workflow-database.mjs";
import { brief, faq, studio } from "../../plugins/emdash-studio/tests/workflow-fixture.mjs";
import { admin, installed, modelFor, origin, providerFor } from "./studio-harness.mjs";

// Stands in for Cloudflare's Workflows binding. A run really suspends, waits for an approval and resumes,
// but everything happens in this process.
function workflowsBinding(run) {
	const instances = new Map();
	const missing = () => Object.assign(new Error("instance not found"), { status: 404 });
	const of = (id) => instances.get(id) ?? { gone: true };
	return {
		async create({ id, params }) {
			if (instances.has(id)) throw new Error("instance already exists");
			const instance = { status: "running", events: [], wait: null };
			instances.set(id, instance);
			const stopped = () => {
				if (instance.status === "terminated") throw new Error("terminated");
			};
			const step = {
				async do(name, config, work) {
					stopped();
					return structuredClone(await work());
				},
				async waitForEvent(name, { type }) {
					stopped();
					const at = instance.events.indexOf(type);
					if (at >= 0) return void instance.events.splice(at, 1);
					instance.status = "waiting";
					await new Promise((resolve, reject) => {
						instance.wait = { type, resolve, reject };
					});
					instance.status = "running";
				},
			};
			run({ event: { payload: params, instanceId: id }, step }).then(
				() => {
					if (instance.status !== "terminated") instance.status = "complete";
				},
				() => {
					if (instance.status !== "terminated") instance.status = "errored";
				},
			);
			return { id };
		},
		async get(id) {
			return {
				async status() {
					const instance = of(id);
					if (instance.gone) throw missing();
					return { status: instance.status };
				},
				async sendEvent({ type }) {
					const instance = of(id);
					if (instance.gone) throw missing();
					if (instance.wait?.type === type) {
						const { resolve } = instance.wait;
						instance.wait = null;
						resolve();
					} else instance.events.push(type);
				},
				async terminate() {
					const instance = of(id);
					if (instance.gone) throw missing();
					instance.status = "terminated";
					instance.wait?.reject(new Error("terminated"));
				},
			};
		},
	};
}

const faqs = { items: [
	{ question: "When does it open?", answer: "At noon, every day." },
	{ question: "How much is entry?", answer: "Five dollars." },
] };

// An install with background runs, using the real Cloudflare adapter and its real rules for starting,
// approving, stopping and hiding a run. `t` needs only an `after` method.
export async function storedRuns(
	t,
	{ kind = "platform", service = "workers-ai", catalog = studio, answer = () => faqs, on = true, options, full } = {},
) {
	const calls = [];
	const model = kind === "full" ? modelFor("full") : "@cf/test/structured";
	const respond = async (ability, body) => {
		calls.push({ ability, body });
		return answer({ ability, body, calls });
	};
	const cloudflare = service === "workers-ai";
	// Only a direct Workers AI connection can enforce limits, and only for a workflow the host names.
	const automatic = cloudflare && catalog.workflows.definitions.includes(brief);
	const binding = {
		models: async () =>
			[model, "@cf/test/other"].map((name) => ({ name, task: { name: "Text Generation" }, tags: ["JSON Mode"] })),
		schema: async () => ({
			input: {
				properties: {
					messages: { type: "array" },
					response_format: { properties: { type: { enum: ["json_schema"] }, json_schema: {} } },
					max_tokens: { type: "integer", minimum: 16, maximum: 2048, default: 1024 },
				},
			},
		}),
		async run(id, body) {
			if (body.messages[0].content.includes("ok set")) return { response: { ok: true } };
			return {
				response: await respond("model", body.messages.at(-1).content),
				usage: { prompt_tokens: 17, completion_tokens: 21 },
			};
		},
	};
	const connection = cloudflare
		? createWorkersAI({
				configRevision: "1",
				processingNotice: "Cloudflare processes this text and may bill it.",
				destinationId: "test",
				binding,
				tuning: { max_tokens: 1024 },
			})
		: {
				provider: providerFor(kind, {
					generateObject: async ({ ability, input }) => ({
						value: ability === "studio/model-test" ? { ok: true } : await respond(ability, JSON.stringify(input)),
						usage: { inputTokens: 17, outputTokens: 21 },
					}),
				}),
			};
	const { d1, db } = localDB(t);
	const state = { down: false };
	const host = {
		...baseHost,
		origin,
		storageNotice: "Stored in this site’s run database, separate from its content.",
		noRetries: true,
		...(kind === "full" && { fullPluginModel: model }),
		resolveOwner: async (id) => {
			if (id !== admin.id) throw Object.assign(new Error("Not allowed"), { code: "PERMISSION_DENIED", status: 403 });
			return { user: admin, settings: site.settings };
		},
		...(automatic && {
			unattended: {
				revision: "v1",
				grants: [
					{
						workflow: "briefs/faq-brief",
						version: "1.0.0",
						serviceId: "workers-ai",
						modelId: model,
						budget: { maxCalls: 1, maxRequestedOutputTokens: 1024 },
						steps: [{ id: "draft", ability: faq.name, contractVersion: 1, maxOutputTokens: 768 }],
					},
				],
			},
		}),
	};
	const services = { ...connection, ...catalog };
	let workflows;
	const env = {
		STUDIO_RUNS: d1,
		get STUDIO_WORKFLOWS() {
			return state.down ? undefined : workflows;
		},
	};
	workflows = workflowsBinding((given) => runStudioWorkflow({ ...given, env, host, catalog: services }));
	const site = installed(
		kind,
		{ ...services, workflows: { ...catalog.workflows, durable: () => createCloudflareRunner({ env, host }) } },
		{ options, full },
	);
	await site.activate(cloudflare ? model : modelFor(kind));
	const store = createRunStore(d1, host);
	await store.provision();
	const configure = async (patch) => store.configure((await store.control()).revision, patch);
	await configure({ heartbeat: Date.now() });
	// Turn it on the way an administrator does, so what the tests see is what the adapter allows.
	async function turnOn() {
		const act = async (verb, scope = "durable") =>
			site.call(
				"workflows/" + verb,
				JSON.stringify({ workflowProtocol: 1, scope, confirmed: true, revision: (await store.control()).revision }),
			);
		await act("test");
		await act("activate");
		if (automatic) await act("activate", "unattended");
	}
	if (on) await turnOn();
	return {
		...site,
		site,
		calls,
		store,
		db,
		host,
		turnOn,
		// A full install's code must name the same default model in both places.
		mismatch() {
			host.fullPluginModel = "@cf/test/other";
		},
		// The runner's binding disappears. Its database still answers.
		outage(down = true) {
			state.down = down;
		},
		overdue: () => configure({ heartbeat: Date.now() - 24 * 60 * 60 * 1000 }),
		configure,
		// The same site after a deployment that removes every workflow. Its earlier runs are still stored.
		retired: () =>
			installed(
				kind,
				{ ...services, workflows: { durable: () => createCloudflareRunner({ env, host }) } },
				{ settings: site.settings, options, full },
			),
	};
}
