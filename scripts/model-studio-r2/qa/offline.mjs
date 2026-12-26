import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { client, checkOffline, prefix } from "./trial.mjs";

const { Miniflare, convertV4MiniflareOptions } = createRequire(import.meta.resolve("wrangler"))("miniflare");
const dir = process.argv[2];
const secret = () => randomBytes(32).toString("hex");
const bindings = {
	QA_NAME: "model-studio-r2-qa-12345678",
	QA_ORIGIN: "https://site.invalid",
	QA_GENERATION: "v1",
	QA_ACCESS: secret(),
	QA_OPERATOR: secret(),
};
const mf = new Miniflare(
	convertV4MiniflareOptions({
		host: "127.0.0.1",
		d1Persist: false,
		workflowsPersist: false,
		workers: [
			{
				name: "local",
				modules: true,
				script: readFileSync(join(dir, "local/worker.mjs"), "utf8"),
				compatibilityDate: "2026-12-01",
				compatibilityFlags: ["nodejs_compat"],
				bindings,
				d1Databases: ["DB", "STUDIO_RUNS"],
				workflows: { STUDIO_WORKFLOWS: { name: bindings.QA_NAME + "-flow", className: "StudioWorkflow" } },
				outboundService() {
					throw Error("Blocked external call");
				},
			},
		],
	}),
);
try {
	const cms = await mf.getD1Database("DB");
	const db = await mf.getD1Database("STUDIO_RUNS");
	const sql = JSON.parse(readFileSync(join(dir, "cms.sql.json")));
	await cms.batch(sql.map((s) => cms.prepare(s)));
	const migration = readFileSync(
		new URL("../../../plugins/emdash-studio/migrations/0001_studio_runs.sql", import.meta.url),
		"utf8",
	);
	const gate = readFileSync(new URL("gate.sql", import.meta.url), "utf8");
	const [tables, trigger] = gate.split("CREATE TRIGGER");
	await db.batch(
		[
			...migration
				.split(/;(?=\s*(?:CREATE|--|$))/)
				.map((s) => s.trim())
				.filter(Boolean),
			...tables
				.split(";")
				.map((s) => s.trim())
				.filter(Boolean),
			"CREATE TRIGGER" + trigger,
		].map((s) => db.prepare(s)),
	);
	const send = mf.dispatchFetch.bind(mf);
	const api = client(bindings, send);
	await db.prepare(readFileSync(new URL("chain.sql", import.meta.url), "utf8")).run();
	assert.equal((await send(bindings.QA_ORIGIN + prefix + "workflows/catalog")).status, 401);
	const loginPage = await send(bindings.QA_ORIGIN + "/");
	assert.equal(
		loginPage.headers.get("Referrer-Policy"),
		"same-origin",
		"form POSTs need a same-origin Origin header in both browser engines",
	);
	const form = {
		method: "POST",
		headers: { Origin: bindings.QA_ORIGIN, "Content-Type": "application/x-www-form-urlencoded" },
		body: "code=" + bindings.QA_ACCESS,
		redirect: "manual",
	};
	const login = await send(bindings.QA_ORIGIN + "/login", form);
	assert.equal(login.status, 303);
	assert.equal(
		(await send(bindings.QA_ORIGIN + "/login", { ...form, headers: { ...form.headers, Origin: "null" } }))
			.status,
		403,
	);
	assert.match(login.headers.get("set-cookie"), /^__Host-ms=/);
	const receipt = await api.op("provision");
	assert.equal(receipt.status, "complete");
	console.log("Offline trial", await checkOffline(api));
	const changed = await cms
		.prepare("UPDATE users SET disabled=1 WHERE id=(SELECT owner FROM qa_actors WHERE id=1)")
		.run();
	assert.equal(changed.meta.changes, 1);
	await assert.rejects(api.flow("catalog"), { status: 403, code: "PERMISSION_DENIED" });
	await cms.prepare("UPDATE users SET disabled=0 WHERE id=(SELECT owner FROM qa_actors WHERE id=1)").run();
	const { cell } = await import("./measure.mjs");
	for (const size of [4, 128, 512]) {
		const test = await cell((bench) => api.op("bench", { bench }), size, 1);
		assert.equal(test.bytes, size * 1024);
		console.log(test.kib + " KiB passed");
	}
} finally {
	await mf.dispose();
}
