// Use Wrangler's pinned emulator. No Wrangler configuration, remote D1 or AI binding.
import { createRequire } from "node:module";
import { createStore, initialize } from "./store.mjs";

const { Miniflare, convertV4MiniflareOptions } = createRequire(import.meta.resolve("wrangler"))("miniflare");
export const now = Date.UTC(2026, 11, 26);
export const owner = "test-owner";
export const draft = {
	workflow: "briefs/check",
	version: "1.0.0",
	policy: "v1",
	mode: "unattended",
	input: { text: "Synthetic museum hours" },
	steps: [
		{ id: "draft", limit: 640 },
		{ id: "verify", limit: 384 },
	],
	budget: { maxCalls: 2, maxRequestedOutputTokens: 1024 },
};
export async function localRuns(t, worker = {}) {
	const emulator = new Miniflare(
		convertV4MiniflareOptions({
			d1Persist: false,
			workflowsPersist: false,
			host: "127.0.0.1",
			workers: [
				{
					name: "local",
					script: "export default {}",
					modules: true,
					compatibilityDate: "2026-02-24",
					d1Databases: ["STUDIO_RUNS"],
					...worker,
					outboundService() {
						throw Error("Network disabled in the local proof");
					},
				},
			],
		}),
	);
	t.after(() => emulator.dispose());
	const db = await emulator.getD1Database("STUDIO_RUNS", "local");
	const host = {
		site: "test",
		environment: "local",
		origin: "https://example.invalid",
		generation: "active",
	};
	await initialize(db, host, now);
	return { emulator, db, host, store: createStore(db, host) };
}

export async function startOne(store, job = draft, user = owner, revalidate) {
	const review = await store.review(user, crypto.randomUUID(), job, now);
	return (await store.start(user, { ...review, confirmed: true }, job, now, revalidate)).runId;
}
