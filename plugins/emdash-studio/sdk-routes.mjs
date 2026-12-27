import { workflowRoutes } from "./workflow-routes.mjs";
import { hasPermission } from "@emdash-cms/auth";
import { fingerprint } from "./model-policy.mjs";
import { PluginRouteError } from "emdash";
import { z } from "zod";
import { StudioError } from "./sdk.mjs";
import { bytes } from "./sdk-schema.mjs";
import { connectionManager } from "./connections.mjs";
import { buildReview, dispatchModel, versions } from "./execution.mjs";
import { checkOutput, compileExtensions, prepare, requireActor, runLocal } from "./sdk-runtime.mjs";

const post = { methods: ["POST"], request: { body: "json", maxBytes: 98304 } };
const versionFields = {
	protocolVersion: z.number().int().optional(),
	contractVersion: z.number().int().optional(),
};
const reviewInput = z.strictObject({ input: z.unknown(), ...versionFields });
const runInput = z.discriminatedUnion("mode", [
	z.strictObject({ mode: z.literal("local"), input: z.unknown() }),
	z.strictObject({ mode: z.literal("example"), exampleId: z.string() }),
	z.strictObject({ mode: z.literal("mock"), exampleId: z.string() }),
	z.strictObject({
		mode: z.literal("live"),
		input: z.unknown(),
		...versionFields,
		confirmed: z.literal(true),
		reviewedAt: z.number().int().nonnegative(),
		reviewKey: z.string().length(64),
	}),
]);

export function privateHandler(handler) {
	return async (...args) => {
		try {
			return await handler(...args);
		} catch (error) {
			if (error instanceof StudioError)
				throw new PluginRouteError(error.code, error.message, error.status, error.details);
			throw new PluginRouteError("STUDIO_FAILED", "Studio could not complete the request.", 500);
		}
	};
}

function checkContract(ability, body) {
	if (body.protocolVersion !== 1 || body.contractVersion !== ability.contractVersion)
		throw new StudioError(
			"CLIENT_INCOMPATIBLE",
			"Update the client or extension to match this ability.",
			409,
		);
}

function modes(ability) {
	const result = ability.kind === "local" ? ["local"] : ["live"];
	if (ability.examples.size) {
		if (ability.kind === "model") result.unshift("mock");
		result.push("example");
	}
	return result;
}

// Keep the raw response and user-submitted fields out of diagnostics.
async function execute(ctx, services, manager, ability, body, surface) {
	const { info } = ability;
	const { mode } = body;
	const runId = crypto.randomUUID();
	const start = Date.now();
	const event = {
		runId,
		mode,
		extension: info.extension,
		ability: info.name,
		version: info.extensionVersion,
	};
	const stages = ["input", "execution", "output"].map((stage) => ({ stage, status: "skipped" }));
	let stage = 0,
		since = start,
		transport = null;
	const finish = (status = "passed") => {
		const now = Date.now();
		stages[stage] = { ...stages[stage], status, elapsed: now - since };
		stage++;
		since = now;
	};
	try {
		requireActor(ctx.user, ability.permission);
		if (!modes(ability).includes(mode)) throw new StudioError("INVALID_MODE", "Choose a supported mode.");
		if (surface === "playground" && bytes(body) > 98304)
			throw new StudioError("TOO_LARGE", "Request too large.", 413);
		if (mode === "live" && surface === "playground") checkContract(ability, body);
		const fixed = mode === "example" || mode === "mock";
		const fixture = fixed ? ability.examples.get(body.exampleId) : null;
		if (fixed && !fixture) throw new StudioError("MISSING_FIXTURE", "Choose an existing example.");
		const prepared = await prepare(ability, ctx.user, fixed ? fixture.input : body.input);
		finish();
		let value;
		if (fixed) {
			value = fixture.output;
		} else if (mode === "local") {
			value = await runLocal(ability, prepared, ctx.request?.signal ?? new AbortController().signal);
		} else {
			const state = await manager.resolve(ctx);
			transport = state.service.transport;
			event.providerId = state.service.id;
			event.model = state.model.id;
			const response = await dispatchModel(ctx, services, state, {
				ability,
				input: prepared.input,
				runId,
				surface,
				review: surface === "playground" ? body : null,
			});
			value = response.value;
			if (response.usage) event.usage = response.usage;
		}
		finish(mode === "example" ? "skipped" : "passed");
		const result = checkOutput(ability, value);
		finish();
		event.outcome = "success";
		return {
			ok: true,
			result,
			meta: {
				...versions(info),
				mode,
				runId,
				transport,
				elapsed: Date.now() - start,
				stages,
				validation: "passed",
				...(event.usage && { usage: event.usage }),
			},
		};
	} catch (error) {
		const known = error instanceof StudioError;
		if (stage === 1 && known && error.code === "INVALID_OUTPUT") finish();
		finish("failed");
		event.outcome = "error";
		event.code = known ? error.code : "STUDIO_FAILED";
		if (known) error.details = { ...error.details, runId, stages, stage: stages[stage - 1].stage };
		throw error;
	} finally {
		event.elapsed = Date.now() - start;
		try {
			await services.onRun?.({ ...event });
		} catch {
			/* Reporting must never repeat a paid request. */
		}
	}
}

function playgroundRoutes(ability, manager, services) {
	const { permission, name, info } = ability;
	const path = "playground/" + name;
	const routes = {
		[path]: {
			methods: ["GET"],
			permission,
			handler: privateHandler(async (ctx) => {
				requireActor(ctx.user, permission);
				const live = ability.kind === "model" && !!(await manager.status(ctx)).activeModel;
				return {
					...versions(info),
					examples: structuredClone([...ability.examples.values()]),
					modes: modes(ability),
					live,
				};
			}),
		},
		[path + "/run"]: {
			...post,
			permission,
			input: runInput,
			handler: privateHandler((ctx) => execute(ctx, services, manager, ability, ctx.input, "playground")),
		},
	};
	if (ability.kind === "model") {
		routes[path + "/review"] = {
			...post,
			permission,
			input: reviewInput,
			handler: privateHandler(async (ctx) => {
				checkContract(ability, ctx.input);
				const { input } = await prepare(ability, ctx.user, ctx.input.input);
				return buildReview(ctx, ability, input, await manager.resolve(ctx));
			}),
		};
	}
	return routes;
}

export function installSDK(registry, services, legacy) {
	const manager = connectionManager(services, legacy);
	const abilities = compileExtensions(services.extensions);
	const installation = legacy ? { kind: "full", model: legacy.model } : { kind: "platform" };
	const extra = {
		...manager.routes(privateHandler),
		...workflowRoutes(services, privateHandler, abilities, installation),
	};
	extra.playground = {
		methods: ["GET"],
		permission: "plugins:read",
		handler: privateHandler(async (ctx) => {
			const actor = requireActor(ctx.user, "plugins:read");
			const canManage = hasPermission(ctx.user, "plugins:manage");
			return {
				identity: await fingerprint(actor),
				canManage,
				workflows: !!services.workflows?.definitions?.length,
				// Stored runs can outlive the last workflow, and their owner can still stop and delete them.
				runs: canManage && !!services.workflows?.durable,
				allowed: [...abilities.values()]
					.filter((a) => a.info.playground && hasPermission(ctx.user, a.permission))
					.map((a) => a.name),
			};
		}),
	};
	for (const ext of services.extensions ?? []) {
		registry.registerCategory({ slug: ext.id, label: ext.name, description: ext.name });
	}
	for (const ability of abilities.values()) {
		const { info, wire, output } = ability;
		registry.registerAbility(
			{
				...info,
				input: wire,
				output,
				mcp: Boolean(info.tool),
				execute: privateHandler(async (ctx, input) => {
					const mode = ability.kind === "local" ? "local" : "live";
					const surface = ctx.request && new URL(ctx.request.url).pathname.endsWith("/mcp") ? "mcp" : "http";
					return (await execute(ctx, services, manager, ability, { input, mode }, surface)).result;
				}),
			},
			info,
		);
		if (info.playground) Object.assign(extra, playgroundRoutes(ability, manager, services));
	}
	return extra;
}
