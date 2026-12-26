import { PluginRouteError } from "emdash";
import { StudioError } from "./sdk.mjs";
import { connectionManager } from "./connections.mjs";
import { dispatchModel } from "./execution.mjs";
import { checkOutput, compileExtensions, prepare, runLocal } from "./sdk-runtime.mjs";

// Error messages crossing the host boundary must be authored by Studio.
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

export function installSDK(registry, services, legacy) {
	const manager = connectionManager(services, legacy);
	const abilities = compileExtensions(services.extensions);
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
				execute: privateHandler(async (ctx, value) => {
					const prepared = await prepare(ability, ctx.user, value);
					if (ability.kind === "local")
						return runLocal(ability, prepared, ctx.request?.signal ?? new AbortController().signal);
					const state = await manager.resolve(ctx);
					const surface = ctx.request && new URL(ctx.request.url).pathname.endsWith("/mcp") ? "mcp" : "http";
					const result = await dispatchModel(ctx, services, state, { ability, input: prepared.input, surface });
					return checkOutput(ability, result.value);
				}),
			},
			info,
		);
	}
	return manager.routes(privateHandler);
}
