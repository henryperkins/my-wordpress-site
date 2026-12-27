import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createRequire } from "node:module";
import { createMemoryRunner } from "../examples/memory-workflows.mjs";
import { runRunnerConformance } from "emdash-studio/workflows/testing";
import { createStudio } from "emdash-studio/platform";
import { host, ddl, localDB, epoch } from "./workflow-database.mjs";
import { studio, museum, admin, brief } from "./workflow-fixture.mjs";

const load = () => import("emdash-studio/cloudflare/workflows");
const { build } = createRequire(import.meta.resolve("wrangler"))("esbuild");
const { Miniflare, convertV4MiniflareOptions } = createRequire(import.meta.resolve("wrangler"))("miniflare");
const conf = { ...host, resolveOwner: async () => ({ user: admin }) };

test("detection is synchronous, passive and isolated from inference, including throwing getters", async (t) => {
	const api = await load();
	let calls = 0;
	const deny = () => {
		calls++;
		throw Error("SECRET");
	};
	const env = { STUDIO_RUNS: { prepare: deny }, STUDIO_WORKFLOWS: { get: deny, create: deny } };
	const report = api.inspectWorkflows({ env, host: conf, catalog: studio });
	assert.equal(report.status, "detected");
	assert.equal(calls, 0);
	assert.equal(api.inspectWorkflows({ env: {}, host: conf, catalog: studio }).status, "incomplete");
	assert.equal(
		api.inspectWorkflows({
			env: {
				get STUDIO_RUNS() {
					throw Error("SECRET");
				},
			},
			host: conf,
			catalog: studio,
		}).status,
		"unknown",
	);
	const plugin = createStudio(
		{},
		{
			...studio,
			workflows: { ...studio.workflows, durable: () => api.createCloudflareRunner({ env, host: conf }) },
		},
	);
	const status = await plugin.routes["workflows/connection"].handler({
		user: admin,
		request: new Request(host.origin),
	});
	assert.ok(!status.ready);
	assert.doesNotMatch(JSON.stringify(status), /SECRET|site.invalid|store-test/);
	assert.equal((await plugin.routes["workflows/catalog"].handler({ user: admin })).items.length, 1);
});

test("the portable runner exercises duplicate ensure and termination on memory and a binding adapter", async () => {
	const api = await load();
	assert.equal(await runRunnerConformance(createMemoryRunner()), true);
	const instances = new Map();
	const binding = {
		async create({ id, params }) {
			assert.deepEqual(params, { runId: id });
			if (instances.has(id)) throw Error("Duplicate");
			instances.set(id, "running");
			throw Error("Dropped response");
		},
		async get(id) {
			return {
				async status() {
					if (!instances.has(id)) throw Object.assign(Error("Missing"), { status: 404 });
					return { status: instances.get(id) };
				},
				async terminate() {
					instances.set(id, "terminated");
				},
				async sendEvent(e) {
					assert.deepEqual(e.payload, {});
				},
			};
		},
	};
	assert.equal(await runRunnerConformance(api.createWorkflowBinding(binding)), true);
	assert.equal(instances.size, 1);
});

test("maintenance deduplicates by quarter, disabled work stays fenced, a candidate cannot sweep", async (t) => {
	const api = await load();
	const { d1 } = localDB(t);
	const env = {
		STUDIO_RUNS: d1,
		STUDIO_WORKFLOWS: {
			get() {
				throw Error("No jobs");
			},
			create() {
				throw Error("Not allowed");
			},
		},
	};
	const store = api.createRunStore(d1, conf);
	await store.provision();
	const maintenance = (target, at) =>
		api.maintainStudioRuns({ host: target, env, scheduledTime: at, now: () => at });
	assert.equal((await maintenance(conf, epoch)).status, "complete");
	assert.equal((await maintenance(conf, epoch)).status, "duplicate");
	assert.equal((await maintenance(conf, epoch + 60000)).status, "skipped");
	assert.equal((await maintenance({ ...conf, deployment: "candidate" }, epoch + 900000)).status, "inert");
	assert.equal((await store.control()).heartbeat, epoch);
	assert.equal((await maintenance(conf, epoch + 900000)).status, "complete");
	assert.equal((await store.control()).heartbeat, epoch + 900000);
});

async function local(t) {
	const api = await load();
	const { outputFiles } = await build({
		stdin: {
			resolveDir: process.cwd(),
			contents: `
  import {WorkflowEntrypoint} from "cloudflare:workers";
  import {runStudioWorkflow} from "emdash-studio/cloudflare/workflows";
  import writing,{countWords,faq} from "@example/writing-tools/studio";
  import {brief} from "./plugins/emdash-studio/examples/briefs/studio.mjs";
  const catalog={extensions:[writing],workflows:{definitions:[brief],pure:[countWords],models:[faq]}};
  const host={...${JSON.stringify(host)},resolveOwner:async()=>({user:${JSON.stringify(admin)}})};
  export class StudioWorkflow extends WorkflowEntrypoint{
   run(event,step){return runStudioWorkflow({event,step,env:this.env,host,catalog})}
  }
  export default {};
 `,
		},
		platform: "node",
		alias: { "@example/writing-tools/studio": "./plugins/emdash-studio/examples/writing-tools/studio.mjs" },
		conditions: ["workerd"],
		format: "esm",
		external: ["cloudflare:*", "virtual:emdash/*", "astro:content"],
		bundle: true,
		write: false,
	});
	const mf = new Miniflare(
		convertV4MiniflareOptions({
			host: "127.0.0.1",
			d1Persist: false,
			workflowsPersist: false,
			workers: [
				{
					name: "local",
					modules: true,
					script: outputFiles[0].text,
					compatibilityDate: "2026-12-01",
					compatibilityFlags: ["nodejs_compat"],
					d1Databases: ["STUDIO_RUNS"],
					workflows: { STUDIO_WORKFLOWS: { name: host.runnerId, className: "StudioWorkflow" } },
					outboundService() {
						throw Error("Network unavailable");
					},
				},
			],
		}),
	);
	t.after(() => mf.dispose());
	const env = await mf.getBindings("local");
	const db = env.STUDIO_RUNS;
	await db.batch(
		ddl
			.split(/;(?=\s*(?:CREATE|--|$))/)
			.map((s) => s.trim())
			.filter(Boolean)
			.map((q) => db.prepare(q)),
	);
	const store = api.createRunStore(db, conf);
	await store.provision();
	const quarter = Math.floor(Date.now() / 900000) * 900000;
	await api.maintainStudioRuns({ host: conf, env, scheduledTime: quarter });
	const catalog = {
		...studio,
		workflows: { ...studio.workflows, durable: () => api.createCloudflareRunner({ env, host: conf }) },
	};
	const plugin = createStudio({}, catalog);
	const call = (action, body) =>
		plugin.routes["workflows/" + action].handler({
			user: admin,
			request: new Request(host.origin),
			input: body && JSON.stringify({ ...body, workflowProtocol: 1 }),
		});
	const control = async (action, patch = {}) =>
		call(action, {
			scope: "durable",
			confirmed: true,
			revision: (await call("connection")).revision,
			...patch,
		});
	return { api, store, env, call, control };
}
test(
	"local Cloudflare Workflows records a checkpoint, waits for a signal, deletes probe data and runs the independent FAQ brief",
	{ timeout: 75000 },
	async (t) => {
		const { store, env, call, control } = await local(t);
		const status = await call("connection");
		assert.equal(status.ready, false);
		const body = {
			name: brief.name,
			version: brief.version,
			input: museum,
			mode: "mock",
			requestId: crypto.randomUUID(),
		};
		await assert.rejects(call("review-start", body));
		await assert.rejects(control("activate"));
		const probe = await control("test");
		assert.ok(probe.testedAt, JSON.stringify(probe));
		assert.equal((await store.control()).probeId, null);
		assert.equal((await control("activate")).ready, true);
		const { admissionId } = await call("review-start", body);
		const { runId } = await call("start", { ...body, admissionId, confirmed: true });
		const key = { runId, name: body.name, version: body.version };
		let state,
			instance = await env.STUDIO_WORKFLOWS.get(runId);
		for (let i = 0; i < 220; i++) {
			state = await call("status", key);
			const info = await instance.status();
			if (info.status === "errored") assert.fail(JSON.stringify(info.error));
			if (info.status === "complete") break;
			await delay(60);
		}
		assert.equal(state.state, "succeeded", JSON.stringify(await instance.status()));
		const detail = await call("detail", key);
		assert.equal(detail.result.answerWords, 4);
		assert.doesNotMatch(JSON.stringify(await instance.status()), /museum|dollars|prompt|FAQ brief/);
		assert.equal((await control("disable")).ready, false);
		assert.equal((await control("disconnect")).testedAt, null);
	},
);

test("the real EmDash grant needs an active plugin and an enabled principal", async (t) => {
	const { createEmDashWorkflowAccess } = await load();
	const { disposableSite } = await import("../../../scripts/model-studio-r2/local-site.mjs");
	const { db, auth, owner } = await disposableSite(t);
	const resolve = createEmDashWorkflowAccess(db);
	assert.equal((await resolve(owner.id)).user.role, 50);
	await auth.updateUser(owner.id, { disabled: true });
	await assert.rejects(resolve(owner.id), { code: "PERMISSION_DENIED" });
	await auth.updateUser(owner.id, { disabled: false });
	await db
		.updateTable("_plugin_state")
		.set({ status: "inactive" })
		.where("plugin_id", "=", "model-studio")
		.execute();
	await assert.rejects(resolve(owner.id), { code: "PERMISSION_DENIED" });
});

test("a candidate deployment and an unrelated instance ID cannot trigger a checkpoint mutation", async (t) => {
	const { runStudioWorkflow, createRunStore } = await load();
	const { d1 } = localDB(t);
	const store = createRunStore(d1, host);
	await store.provision();
	const runId = crypto.randomUUID();
	await store.configure(0, { probeId: runId, probeState: "starting" });
	const initial = await store.control();
	const args = {
		env: { STUDIO_RUNS: d1 },
		event: { instanceId: runId, payload: { runId } },
		host: conf,
		catalog: studio,
		step: { do: async (name, opt, fn) => fn() },
	};
	assert.deepEqual(
		await runStudioWorkflow({ ...args, event: { ...args.event, instanceId: crypto.randomUUID() } }),
		{ state: "inert" },
	);
	assert.deepEqual(await runStudioWorkflow({ ...args, host: { ...conf, deployment: "candidate" } }), {
		state: "inert",
	});
	assert.deepEqual(await store.control(), initial);
});

test("missing asynchronous inspector support yields a non-fatal unknown status", async () => {
	const { inspectWorkflows } = await load();
	const report = inspectWorkflows({
		env: {},
		host: {
			...conf,
			inspectWorkflows() {
				return Promise.reject(Error("SECRET"));
			},
		},
		catalog: studio,
	});
	assert.equal(report.status, "unknown");
	assert.doesNotMatch(JSON.stringify(report), /SECRET/);
});

async function awaitingModel(t) {
	const api = await load();
	const { recordingHost } = await import("./workflow-host.mjs");
	const h = await recordingHost(t);
	t.mock.method(Date, "now", h.now);
	const env = {
		STUDIO_RUNS: h.d1,
		STUDIO_WORKFLOWS: {
			get() {
				throw Error("no instance");
			},
			create() {
				throw Error("no create");
			},
		},
	};
	const { runId } = await h.start();
	const row = await h.progress(runId);
	assert.equal(row.state, "ready_to_send");
	const adapter = api.createCloudflareRunner({ env, host: h.env });
	const ctx = { user: h.owner, request: new Request(host.origin) };
	const call = (action, params = {}, user = ctx) =>
		adapter.handle(
			action,
			user,
			{ workflowProtocol: 1, name: row.name, version: row.version, runId, ...params },
			h.plans,
			h.services,
		);
	const resume = () =>
		api.runStudioWorkflow({
			env,
			host: h.env,
			catalog: h.services,
			event: { instanceId: runId, payload: { runId } },
			step: { do: async (name, options, work) => work() },
		});
	return { h, env, row, call, resume, ctx };
}
for (const cause of ["inspector", "maintenance", "binding", "during quota"])
	test("live dispatch rechecks current Workflow infrastructure – " + cause, async (t) => {
		const { h, env, row, resume } = await awaitingModel(t);
		if (cause === "inspector") h.env.inspectWorkflows = () => ({ status: "unknown" });
		if (cause === "maintenance") h.env.maintenance = false;
		if (cause === "binding") delete env.STUDIO_WORKFLOWS;
		if (cause === "during quota")
			h.gate.quota = () => {
				h.env.inspectWorkflows = () => ({ status: "incomplete" });
				return { allow: true };
			};
		await resume();
		const after = await h.read(row.runId);
		assert.equal(h.calls.length, 0);
		assert.equal(after.state, "failed");
		assert.equal(after.code, "DURABLE_UNAVAILABLE");
		assert.equal(after.attempts, 0);
		assert.equal(after.reservedCalls, Number(cause === "during quota"));
	});
test("degraded execution preserves trusted owner summaries, cancellation, deletion and revocation", async (t) => {
	const { h, env, row, call, ctx } = await awaitingModel(t);
	delete env.STUDIO_WORKFLOWS;
	h.services.workflows.definitions = [];
	h.plans.clear();
	h.env.inspectWorkflows = () => ({ status: "incomplete" });
	const conn = await call("connection");
	assert.equal(conn.ready, false);
	assert.equal(conn.enabled, true);
	assert.equal(conn.revision, (await h.store.control()).revision);
	await assert.rejects(call("test", { scope: "durable", confirmed: true, revision: conn.revision }), {
		code: "DURABLE_UNAVAILABLE",
	});
	await assert.rejects(call("sync"), { code: "DURABLE_UNAVAILABLE" });
	await assert.rejects(
		call("cancel", { revision: row.revision }, { ...ctx, request: new Request("https://other.invalid") }),
		{ code: "ORIGIN_DENIED" },
	);
	assert.equal((await call("list")).items[0].runId, row.runId);
	assert.equal((await call("detail")).redacted, true);
	// The cheap check says so as well, so an open page can hide what it already shows.
	assert.equal((await call("status")).redacted, true);
	const disabled = await call("disable", { scope: "unattended", confirmed: true, revision: conn.revision });
	assert.equal((await h.store.control()).policyGeneration, null);
	const canceled = await call("cancel", { revision: row.revision });
	assert.equal(canceled.state, "canceled");
	assert.equal((await call("status")).state, "canceled");
	h.owner.disabled = true;
	await assert.rejects(call("delete", { revision: canceled.revision }), { code: "PERMISSION_DENIED" });
	h.owner.disabled = false;
	assert.ok((await call("delete", { revision: canceled.revision })).deleted);
	const off = await call("disconnect", { scope: "durable", confirmed: true, revision: disabled.revision });
	assert.equal(off.enabled, false);
	assert.equal((await h.store.control()).generation, null);
	assert.equal(h.calls.length, 0);
});

test("maintenance rotates past a full page of waiting reviews to recover a newer lost admission", async (t) => {
	const { recordingHost } = await import("./workflow-host.mjs");
	const { maintainStudioRuns } = await load();
	const h = await recordingHost(t);
	t.mock.method(Date, "now", h.now);
	const observed = [],
		recreated = [];
	const env = {
		STUDIO_RUNS: h.d1,
		STUDIO_WORKFLOWS: {
			get: async (id) => ({
				status: async () => {
					observed.push(id);
					if (id === missing) throw Object.assign(Error("not found"), { status: 404 });
					return { status: "waiting" };
				},
			}),
			create: async ({ id }) => {
				recreated.push(id);
			},
		},
	};
	for (let i = 0; i < 32; i++) {
		const start = await h.start("reviewed");
		assert.equal((await h.progress(start.runId)).state, "waiting_review");
	}
	h.tick(1);
	const { runId: missing } = await h.start("reviewed");
	const sweep = async (n) => {
		h.tick(n);
		return maintainStudioRuns({
			env,
			host: h.env,
			catalog: h.services,
			scheduledTime: Math.floor(h.now() / 900000) * 900000,
			now: h.now,
		});
	};
	const first = await sweep(900000);
	assert.equal(observed.length, 32);
	const next = await sweep(900000);
	assert.deepEqual(recreated, [missing]);
	assert.equal(first.backlog, true);
	assert.equal(next.backlog, false);
	assert.equal((await h.store.control()).backlog, 0);
	assert.equal(h.calls.length, 0);
});
