import { env, exports as workers } from "cloudflare:workers";
import { createPlugin as studio } from "emdash-studio";
import { playground } from "./model-studio-playground";
import { createLakefrontSiteIntelligence } from "./model-studio-site-intelligence";
import type { LoopbackBinding, SiteReadTokenDatabase } from "./model-studio-site-intelligence-live";

// Local development keeps remoteBindings off, including the production AI Search namespace.
// Opt into real inference independently with dedicated Workers AI credentials in .dev.vars.
function localAccount() {
	const { STUDIO_ACCOUNT_ID: accountId, STUDIO_AI_TOKEN: apiToken } = env as Env & {
		STUDIO_ACCOUNT_ID?: string;
		STUDIO_AI_TOKEN?: string;
	};
	return accountId && apiToken ? { accountId, apiToken } : undefined;
}

function localAI() {
	const local = localAccount();
	if (!local) return null;
	const { accountId: account, apiToken: token } = local;
	const base = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai`;
	async function metadata(path: string) {
		const response = await fetch(base + "/models/" + path, {
			headers: { Authorization: "Bearer " + token },
			signal: AbortSignal.timeout(10000),
			redirect: "manual",
		});
		if (!response.ok) throw Object.assign(new Error("Model metadata unavailable"), { status: response.status });
		const { result, success } = await response.json<{ result: unknown; success: boolean }>();
		if (!success) throw new Error("Invalid model metadata");
		return result;
	}
	return {
		source: "rest" as const,
		async models({ page, per_page }: { page: number; per_page: number }) {
			const models = await metadata(`search?page=${page}&per_page=${per_page}`);
			if (!Array.isArray(models)) throw new Error("Invalid catalog");
			return models;
		},
		schema: (name: string) => metadata("schema?model=" + encodeURIComponent(name)),
		async run(model: string, input: unknown, options?: { signal: AbortSignal }) {
			const url = base + "/run/" + model.split("/").map(encodeURIComponent).join("/");
			const response = await fetch(url, {
				method: "POST",
				redirect: "manual",
				headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
				body: JSON.stringify(input),
				signal: options?.signal ?? AbortSignal.timeout(45000),
			});
			if (!response.ok) throw Object.assign(new Error("Workers AI request failed"), { status: response.status });
			return (await response.json<{ result: unknown }>()).result;
		},
	};
}

export function createPlugin(options = {}) {
	const bindings = env as Env & {
		STUDIO_SITE_TOKEN?: string;
		EMDASH_SITE_URL?: string;
	};
	const loopback = (workers as unknown as { default?: LoopbackBinding }).default;
	return studio(options, {
		getAI: import.meta.env.DEV ? localAI : undefined,
		sdk: playground(
			import.meta.env.DEV ? localAccount() : { binding: () => env.AI, destinationId: "lakefront-workers-ai" },
		),
		assistant: import.meta.env.DEV
			? {
					source: "example",
					media: async () => (await import("./model-studio-example")).exampleMedia,
					async connect(userId) {
						const { connectExample } = await import("./model-studio-example");
						return connectExample(userId);
					},
				}
			: undefined,
		siteIntelligence: createLakefrontSiteIntelligence({
			token: bindings.STUDIO_SITE_TOKEN,
			db: bindings.DB as unknown as SiteReadTokenDatabase,
			loopback: loopback && typeof loopback.fetch === "function" ? loopback : undefined,
			siteUrl: bindings.EMDASH_SITE_URL,
		}),
		async purge() {
			await workers.PublicPages?.purgeTags(["model-studio-theme"]);
		},
	});
}
