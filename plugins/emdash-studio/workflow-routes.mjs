import { z } from "zod";
import { hasPermission } from "@emdash-cms/auth";
import { StudioError } from "./sdk.mjs";
import { requireActor } from "./sdk-runtime.mjs";
import { compileWorkflows, runWorkflow } from "./workflows.mjs";
import { checkWorkflowEnvelope, fail, workflowLimits } from "./workflow-values.mjs";

const uuid = z.uuidv4();
const rev = z.number().int().nonnegative();
const id = z.string().min(1).max(128);
const protocol = { workflowProtocol: z.literal(1) };
const planFields = { ...protocol, name: id, version: id };
const ref = { ...planFields, runId: uuid };
const step = { ...ref, revision: rev, stepId: id };
const limits = z.strictObject({
	maxCalls: z.number().int().positive().max(3),
	maxRequestedOutputTokens: z.number().int().positive(),
});
const draft = {
	...planFields,
	mode: z.enum(["local", "mock", "reviewed", "unattended"]),
	input: z.unknown(),
	budget: limits.optional(),
	requestId: uuid,
};
const control = {
	...protocol,
	revision: rev,
	scope: z.enum(["durable", "unattended"]),
	confirmed: z.literal(true),
};
const actions = {
	catalog: null,
	connection: null,
	describe: z.strictObject(planFields),
	preview: z.strictObject({ ...planFields, input: z.unknown(), mode: z.enum(["local", "mock"]) }),
	"review-start": z.strictObject(draft),
	start: z.strictObject({ ...draft, confirmed: z.literal(true), admissionId: uuid }),
	list: z.strictObject({ ...protocol, cursor: uuid.optional(), name: id.optional(), version: id.optional() }),
	status: z.strictObject(ref),
	detail: z.strictObject(ref),
	review: z.strictObject(step),
	confirm: z.strictObject({
		...step,
		reviewedAt: rev,
		reviewKey: z.string().regex(/^[\da-f]{64}$/),
		confirmed: z.literal(true),
		input: z.unknown(),
	}),
	cancel: z.strictObject({ ...ref, revision: rev }),
	sync: z.strictObject(ref),
	delete: z.strictObject({ ...ref, revision: rev }),
	test: z.strictObject({ ...control, scope: z.literal("durable") }),
	activate: z.strictObject(control),
	disable: z.strictObject(control),
	disconnect: z.strictObject({ ...control, scope: z.literal("durable") }),
};

function decode(schema, input) {
	let body;
	try {
		body = typeof input === "string" ? JSON.parse(input) : input;
		if (!body || typeof body !== "object" || Array.isArray(body)) fail("INVALID_INPUT");
		checkWorkflowEnvelope(body, input);
	} catch (error) {
		if (error instanceof StudioError) throw error;
		fail("INVALID_INPUT");
	}
	if (body.workflowProtocol !== 1) fail("CLIENT_INCOMPATIBLE", 409);
	const result = schema.safeParse(body);
	if (!result.success) fail("INVALID_INPUT", 400, result.error.issues[0].path);
	return result.data;
}

export function workflowRoutes(services, privateHandler, abilities, installation) {
	const plans = compileWorkflows(services, abilities);
	const allowed = (plan, user) => plan.steps.every(({ ability }) => hasPermission(user, ability.permission));
	const routes = {};
	for (const [action, schema] of Object.entries(actions)) {
		routes["workflows/" + action] = {
			permission: "plugins:manage",
			...(schema
				? { methods: ["POST"], request: { body: "text", maxBytes: workflowLimits.envelope } }
				: { methods: ["GET"] }),
			handler: privateHandler(async (ctx) => {
				const actor = requireActor(ctx.user, "plugins:manage");
				const body = schema ? decode(schema, ctx.input) : {};
				if (action === "catalog")
					return {
						workflowProtocol: 1,
						items: [...plans.values()]
							.filter((plan) => allowed(plan, ctx.user))
							.map(({ manifest }) => manifest),
					};
				if (["describe", "preview", "review-start", "start"].includes(action)) {
					const plan = plans.get(body.name);
					if (!plan || !allowed(plan, ctx.user)) fail("NOT_FOUND", 404);
					if (plan.version !== body.version) fail("CLIENT_INCOMPATIBLE", 409);
					if (action === "describe") return { ...plan.manifest, examples: plan.examples };
					if (action === "preview") {
						const result = await runWorkflow(plan, body.input, {
							actor,
							mode: body.mode,
							signal: ctx.request?.signal,
							authorize: (ability) => requireActor(ctx.user, ability.permission),
						});
						if (result.error?.code === "TOO_LARGE") fail("TOO_LARGE", 413, result.error.path);
						return { ...result, name: plan.name, version: plan.version, workflowProtocol: 1 };
					}
				}
				const unavailable = {
					ready: false,
					status: "missing",
					workflowProtocol: 1,
					services: [{ id: "workflows", status: "missing" }],
				};
				if (!services.workflows?.durable) {
					if (action === "connection") return unavailable;
					fail("DURABLE_UNAVAILABLE", 503);
				}
				try {
					const adapter = services.workflows.durable(ctx);
					if (!adapter || typeof adapter.handle !== "function") fail("DURABLE_UNAVAILABLE", 503);
					const data = await adapter.handle(action, ctx, body, plans, services, installation);
					if (action === "list")
						return {
							...data,
							workflowProtocol: 1,
							items: data.items.map((item) => ({ ...item, workflowProtocol: 1 })),
						};
					return { ...data, workflowProtocol: 1 };
				} catch (error) {
					if (action === "connection")
						return { ...unavailable, status: "unknown", services: [{ id: "workflows", status: "unknown" }] };
					if (error instanceof StudioError) throw error;
					fail("DURABLE_UNAVAILABLE", 503);
				}
			}),
		};
	}
	return routes;
}
