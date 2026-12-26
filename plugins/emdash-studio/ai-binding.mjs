// Never send prompts, credentials or site data with schema lookups.
async function readSchema(response) {
	const limit = 256 * 1024;
	if (!response.ok || !response.body || Number(response.headers.get("content-length")) > limit) {
		await response.body?.cancel();
		return null;
	}
	const reader = response.body.getReader();
	let size = 0;
	const chunks = [];
	try {
		while (true) {
			const { value, done } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > limit) {
				await reader.cancel();
				return null;
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}
	return JSON.parse(await new Blob(chunks).text());
}

const options = () => ({
	method: "GET",
	redirect: "manual",
	credentials: "omit",
	signal: AbortSignal.timeout(4000),
	headers: { Accept: "application/json" },
});

// Cloudflare also publishes synchronous input schemas on the model pages.
// Only use a public catalog slug and a fixed origin. Never follow schema URLs.
export async function publicSchema(name, request = fetch) {
	const slug = /^@(?:cf|hf)\/[\w.-]+\/([a-zA-Z0-9_][\w.-]*)$/.exec(name)?.[1];
	if (!slug || slug.length > 160) return null;
	const input = await readSchema(
		await request("https://developers.cloudflare.com/workers-ai/models/" + slug + "/sync-input.json", options()),
	);
	return input ? { input, publicPrompt: true } : null;
}

// The wrapper has request-local methods. Only the underlying binding owns cache entries.
const origins = new WeakMap();
export const bindingOrigin = (ai) => origins.get(ai) ?? ai;

export function wrapBinding(binding, adapter) {
	origins.set(adapter, bindingOrigin(binding));
	return adapter;
}

export function nativeAI(binding, request = fetch) {
	if (!binding?.models || typeof binding.schema === "function") return binding;
	const adapter = {
		source: "binding",
		models: (params) => binding.models(params),
		run: (model, input, opts) => binding.run(model, input, opts),
		async schema(name) {
			// workerd uses this service for models/search. Some binding versions
			// expose only the search route, so schema support is optional.
			if (typeof binding.fetch === "function") {
				try {
					const url = new URL("https://workers-binding.ai/ai-api/models/schema");
					url.searchParams.set("model", name);
					const data = await readSchema(await binding.fetch(url, options()));
					if (data?.success !== false && data?.result?.input) return data.result;
				} catch {
					// A binding without schema support can still use the public export.
				}
			}
			return publicSchema(name, request);
		},
	};
	return wrapBinding(binding, adapter);
}
