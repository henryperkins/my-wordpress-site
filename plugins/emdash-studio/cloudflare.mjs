import { registerDirect } from "./worker-target.mjs";
import { publicSchema } from "./ai-binding.mjs";
import { tuning as controls } from "./ai-preferences.mjs";
import { buildBody, listWorkersModels } from "./workers-profile.mjs";
import { checkSignal, invoke, parseGeneration, restTransport } from "./workers-transport.mjs";

const identifier = (value) => typeof value === "string" && /^[\w-]{1,64}$/.test(value);
const apiPath = "https://developers.cloudflare.com/workers-ai/models/";
const resolve = (binding) => (typeof binding === "function" ? binding() : binding);
const unavailable = () => {
	throw { code: "PROVIDER_UNAVAILABLE" };
};
const finding = (id, status, reason) => ({ id, status, ...(reason && { reason }) });

export function createWorkersAI(options) {
	const { binding, apiToken, accountId, configRevision, processingNotice, aiSearch } = options;
	const useBinding = Object.hasOwn(options, "binding");
	const conflict = useBinding && ("apiToken" in options || "accountId" in options);
	const restReady =
		typeof accountId === "string" &&
		/^[a-z0-9_-]{1,32}$/i.test(accountId) &&
		typeof apiToken === "string" &&
		/^\S+$/.test(apiToken);
	const transport = useBinding ? "binding" : "rest";
	const usesGateway = Object.hasOwn(options, "gateway");
	const id = options.gateway?.id;
	const environment = options.gateway?.metadata?.environment;
	const validGateway =
		useBinding &&
		identifier(id) &&
		id.toLowerCase() !== "default" &&
		(options.gateway?.metadata === undefined || identifier(environment));
	const preferred = options.preferredModels?.slice(0, 8) ?? [];
	const parsed = controls.safeParse(options.tuning ?? {});
	const tuning = Object.freeze(parsed.data ?? {});
	const effect = Object.freeze({
		...tuning,
		gatewayRequired: usesGateway,
		...(usesGateway &&
			validGateway && {
				gatewayId: id,
				skipCache: true,
				collectLog: false,
				...(environment && { environment }),
			}),
	});
	function getBinding() {
		return useBinding ? resolve(binding) : null;
	}
	function usable(ai) {
		if (conflict || !parsed.success || (usesGateway && !validGateway)) return false;
		return useBinding ? typeof ai?.run === "function" : restReady;
	}
	function inspectConnection() {
		const services = [];
		try {
			const ai = getBinding();
			if (conflict || !parsed.success)
				services.push(finding("workers-ai", "incomplete", "configuration-invalid"));
			else if (useBinding) {
				services.push(
					!ai
						? finding("workers-ai", "missing", "binding-missing")
						: typeof ai.run === "function"
							? finding("workers-ai", "detected")
							: finding("workers-ai", "unsupported", "binding-incompatible"),
				);
				if (ai) {
					services.push(finding("catalog", typeof ai.models === "function" ? "detected" : "missing"));
					services.push(
						typeof ai.schema === "function"
							? finding("schema", "detected")
							: finding("schema", "missing", "public-schema"),
					);
				}
			} else
				services.push(
					restReady
						? finding("workers-ai", "detected")
						: finding("workers-ai", accountId || apiToken ? "incomplete" : "missing", "rest-incomplete"),
				);
		} catch {
			services.splice(0, services.length, finding("workers-ai", "unknown", "inspection-failed"));
		}
		if (usesGateway)
			services.push(
				validGateway
					? finding("ai-gateway", "detected")
					: finding("ai-gateway", "incomplete", "gateway-invalid"),
			);
		if (aiSearch !== undefined) {
			try {
				services.push(finding("ai-search", resolve(aiSearch) ? "detected" : "missing", "presence-only"));
			} catch {
				services.push(finding("ai-search", "unknown", "presence-only"));
			}
		}
		return { transport, services };
	}
	function resolveConnection() {
		try {
			const ai = getBinding();
			if (usable(ai)) return ai;
		} catch {
			/* Do not expose a host environment failure. */
		}
		return unavailable();
	}
	const provider = Object.freeze({
		id: "workers-ai",
		name: "Workers AI",
		configRevision,
		processingNotice,
		destinationId: useBinding
			? options.destinationId
			: restReady
				? "account/" + accountId
				: "rest-unconfigured",
		transport,
		adapterVersion: "1",
		effectiveOptions: effect,
		async listModels(signal, priorities = []) {
			checkSignal(signal);
			const ai = resolveConnection();
			if (ai && typeof ai.models !== "function") return unavailable();
			const metadata = useBinding
				? {
						source: "binding",
						models: (params) => ai.models(params),
						// Workers AI's typed binding does not always expose schema(). Only
						// fetch the public export during an explicit metadata operation.
						schema: (name) =>
							typeof ai.schema === "function"
								? ai.schema(name)
								: publicSchema(name, (url, init) => {
										if (!url.startsWith(apiPath)) return unavailable();
										return fetch(url, { ...init, signal: AbortSignal.any([signal, init.signal]) });
									}),
					}
				: restTransport(accountId, apiToken, signal);
			try {
				const result = await listWorkersModels(metadata, tuning, signal, [...priorities, ...preferred]);
				if (resolveConnection() !== ai) return unavailable();
				return result;
			} catch {
				checkSignal(signal);
				return unavailable();
			}
		},
		async generateObject(request) {
			const { signal, model, retiresAt, ability, extensionVersion } = request;
			checkSignal(signal);
			const ai = resolveConnection();
			const body = buildBody(request);
			const gateway = usesGateway
				? {
						id,
						skipCache: true,
						collectLog: false,
						...(environment && {
							metadata: {
								extension: ability.split("/")[0],
								ability,
								version: extensionVersion ?? "unknown",
								environment,
							},
						}),
					}
				: null;
			checkSignal(signal);
			if (retiresAt !== undefined && Date.now() >= retiresAt) throw { code: "MODEL_RETIRED" };
			const result = useBinding
				? await invoke(
						() => ai.run(model, body, { returnRawResponse: true, signal, ...(gateway && { gateway }) }),
						signal,
					)
				: await restTransport(accountId, apiToken, signal).run(model, body);
			return parseGeneration(result);
		},
	});
	if (useBinding && !usesGateway) registerDirect(provider, resolveConnection);
	return { provider, inspectConnection };
}
