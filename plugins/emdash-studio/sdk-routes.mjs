import { PluginRouteError } from "emdash";
import { StudioError } from "./sdk.mjs";
import { compileExtensions, prepare, runLocal } from "./sdk-runtime.mjs";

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

export function installSDK(registry, services) {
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
					throw new StudioError("PROVIDER_UNAVAILABLE", "Connect and approve a model in Studio.", 503);
				}),
			},
			info,
		);
	}
	return {};
}
