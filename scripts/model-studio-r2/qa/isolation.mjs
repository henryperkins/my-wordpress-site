import { liveTrial } from "./gate.mjs";
import { deepStrictEqual } from "node:assert";

const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/;
export const qaName = /^model-studio-r2-qa-[a-f0-9]{8}$/;

// Construct a whole config from the two newly created databases. Never merge
// a project's deploy config or infer a binding from a Wrangler environment.
export function isolatedConfig({ name, subdomain, generation, databases }) {
	if (
		!qaName.test(name) ||
		!/^[a-z0-9][a-z0-9-]{0,42}$/.test(subdomain) ||
		!/^v[1-9][0-9]{0,4}$/.test(generation) ||
		!Array.isArray(databases) ||
		databases.length !== 2 ||
		databases[0].uuid === databases[1].uuid
	)
		throw Error("Expected an isolated trial identity");
	const d1_databases = ["cms", "runs"].map((suffix, index) => {
		const db = databases[index];
		if (db.name !== name + "-" + suffix || !uuid.test(db.uuid)) throw Error("Unexpected test database");
		return { binding: index ? "STUDIO_RUNS" : "DB", database_name: db.name, database_id: db.uuid };
	});
	return {
		name,
		main: "worker.mjs",
		compatibility_date: "2026-12-01",
		compatibility_flags: ["nodejs_compat"],
		workers_dev: true,
		preview_urls: liveTrial(generation),
		keep_vars: false,
		send_metrics: false,
		no_bundle: true,
		observability: { enabled: false },
		assets: { directory: "./public", binding: "ASSETS", run_worker_first: true },
		vars: {
			QA_NAME: name,
			QA_ORIGIN: "https://" + name + "." + subdomain + ".workers.dev",
			QA_GENERATION: generation,
		},
		d1_databases,
		workflows: [{ name: name + "-flow", binding: "STUDIO_WORKFLOWS", class_name: "StudioWorkflow" }],
		...(liveTrial(generation) ? { ai: { binding: "AI" } } : {}),
		triggers: { crons: ["*/15 * * * *"] },
	};
}
export function ensureConfig(config, manifest) {
	deepStrictEqual(config, isolatedConfig(manifest), "Refusing modified Cloudflare resources");
	return config;
}
