// Exercise the public package through the actual local Wrangler HTTP boundary.
// Create a separate ephemeral app. No linked resources or remote bindings.
import { spawn, execFileSync } from "node:child_process";
import { copyFileSync, cpSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
import { setTimeout as pause } from "node:timers/promises";
import assert from "node:assert/strict";
import { client, checkOffline } from "./trial.mjs";

const source = process.argv[2];
const root = fileURLToPath(new URL("../../../", import.meta.url));
const tool = join(root, "node_modules/.bin/wrangler");
const cwd = mkdtempSync(join(tmpdir(), "studio-wrangler-local-"));
const listener = createServer();
listener.listen(0, "127.0.0.1");
await once(listener, "listening");
const port = listener.address().port;
listener.close();
const origin = "http://127.0.0.1:" + port;
const secret = () => randomBytes(32).toString("hex");
const access = { QA_OPERATOR: secret(), QA_ACCESS: secret() };
const name = "model-studio-r2-qa-00000000";
const config = {
	name,
	main: "worker.mjs",
	no_bundle: true,
	compatibility_date: "2026-12-01",
	compatibility_flags: ["nodejs_compat"],
	assets: { directory: "public", binding: "ASSETS", run_worker_first: true },
	vars: { QA_NAME: name, QA_GENERATION: "v1", QA_ORIGIN: origin },
	workflows: [{ name: name + "-flow", binding: "STUDIO_WORKFLOWS", class_name: "StudioWorkflow" }],
	d1_databases: ["DB", "STUDIO_RUNS"].map((binding, i) => ({
		binding,
		database_name: "local-" + i,
		database_id: crypto.randomUUID(),
	})),
};
const env = { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_LOG: "warn" };
for (const key of Object.keys(env)) if (/^(CLOUDFLARE_|CF_|QA_)/.test(key)) delete env[key];
let child;
try {
	copyFileSync(join(source, "local", "worker.mjs"), join(cwd, "worker.mjs"));
	cpSync(join(source, "local", "public"), join(cwd, "public"), { recursive: true });
	writeFileSync(join(cwd, "wrangler.json"), JSON.stringify(config));
	writeFileSync(
		join(cwd, ".dev.vars"),
		Object.entries(access)
			.map(([k, v]) => k + "=" + v)
			.join("\n"),
		{ mode: 0o600 },
	);
	const opts = { cwd, env, stdio: ["ignore", "ignore", "inherit"] };
	for (const [binding, path] of [
		["DB", join(source, "cms.sql")],
		["STUDIO_RUNS", join(root, "plugins/emdash-studio/migrations/0001_studio_runs.sql")],
		["STUDIO_RUNS", fileURLToPath(new URL("./gate.sql", import.meta.url))],
	]) {
		execFileSync(
			tool,
			["d1", "execute", binding, "--config", "wrangler.json", "--local", "--file", path],
			opts,
		);
	}
	child = spawn(
		tool,
		[
			"dev",
			"--config",
			"wrangler.json",
			"--local",
			"--ip",
			"127.0.0.1",
			"--port",
			String(port),
			"--inspector-port",
			"0",
		],
		opts,
	);
	for (let i = 0; i < 180; i++) {
		if (child.exitCode !== null) throw Error("Local Wrangler exited early");
		const response = await fetch(origin).catch(() => null);
		if (response) {
			assert.equal(response.status, 200);
			await response.text();
			break;
		}
		await pause(250);
	}
	const api = client({ ...access, QA_ORIGIN: origin });
	assert.equal((await api.op("provision")).status, "complete");
	const run = await checkOffline(api);
	assert.deepEqual((await api.op("summary")).calls, []);
	assert.equal(
		(await api.view("delete", run.runId, { revision: (await api.view("status", run.runId)).revision }))
			.deleted,
		true,
	);
	console.log("Wrangler dev local", run.counts, run.state, run.attempts, "model calls");
} finally {
	if (child && child.exitCode === null) {
		const end = once(child, "exit");
		child.kill("SIGTERM");
		await Promise.race([end, pause(4000, undefined, { ref: false })]);
		if (child.exitCode === null && child.signalCode === null) {
			child.kill("SIGKILL");
			await end;
		}
	}
	rmSync(cwd, { recursive: true, force: true });
}
