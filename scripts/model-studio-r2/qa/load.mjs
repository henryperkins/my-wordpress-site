import { createRunStore } from "emdash-studio/cloudflare/workflows";

// Each measurement owns a fresh scope with no runner, N synthetic snapshots
// and N expired receipts. Only the control plane of the test host can call it.
const check = (value) => {
	if (!value) throw Error("Unexpected benchmark state");
};
const uuid = () => crypto.randomUUID();
const valid = (id) =>
	typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
const generation = "synthetic",
	policyGeneration = "synthetic-ai",
	owner = "benchmark";
const measure = () => ({ read: 0, written: 0, sqlMs: 0, queries: 0, polls: [], transitions: [] });

function counted(db, stats) {
	function record(response) {
		const { meta } = response;
		stats.queries++;
		stats.read += meta?.rows_read ?? 0;
		stats.written += meta?.rows_written ?? 0;
		stats.sqlMs += meta?.timings?.sql_duration_ms ?? meta?.duration ?? 0;
		return response;
	}
	return {
		prepare(sql) {
			const session = db.withSession ? db.withSession("first-primary") : db;
			return {
				bind(...args) {
					const stmt = session.prepare(sql).bind(...args);
					const all = async () => record(await stmt.all());
					return {
						all,
						first: async () => (await all()).results[0] ?? null,
						run: async () => record(await stmt.run()),
					};
				},
			};
		},
	};
}

function fixture(kib) {
	const budget = { maxCalls: 1, maxRequestedOutputTokens: 128 };
	const draft = {
		name: "bench/load",
		version: "1.0.0",
		mode: "unattended",
		budget,
		pin: { generation, policyGeneration },
		limits: { draft: 128 },
		input: { text: "fixed" },
	};
	const prepared = { id: "draft", input: { text: "fixed" }, limit: 128 };
	const prior = [];
	const size = kib * 1024;
	const entry = {
		id: "draft",
		status: "passed",
		delivery: "responded",
		attempts: 1,
		reserved: 128,
		invocationId: uuid(),
		input: prepared.input,
		output: { text: "t".repeat(kib === 512 ? 64800 : 256) },
	};
	const result = { text: "t".repeat(kib === 512 ? 4096 : 256) };
	const bytes = () => JSON.stringify({ draft, steps: [...prior, entry], result }).length;
	while (bytes() < size) {
		const step = { id: "local-" + prior.length, status: "passed", output: { text: "" } };
		prior.push(step);
		const gap = size - bytes();
		check(gap > 0);
		step.output.text = "x".repeat(gap > 64000 ? Math.min(64000, gap - 512) : gap);
	}
	check(bytes() === size && prior.length <= 10);
	const snapshot = JSON.stringify({ draft, steps: prior, prepared });
	check(snapshot.length + 65536 + 2048 <= 524288);
	return { snapshot, entry, result };
}

export async function load({ env, host }, { operation, id, kib, runId }) {
	check(valid(id) && [4, 128, 512].includes(kib));
	const config = { ...host, environment: "load-" + id };
	const scope = JSON.stringify([config.site, config.environment, config.origin]);
	const stats = measure();
	const db = counted(env.STUDIO_RUNS, stats);
	const store = createRunStore(db, config);
	const now = Date.now();
	if (operation === "open") {
		check(await store.provision());
		check(await store.configure(0, { generation, policyGeneration, heartbeat: now, testedAt: now }));
		return { ok: true };
	}
	if (operation === "close") {
		await db.prepare("DELETE FROM ms_runs WHERE scope=? AND owner=?").bind(scope, owner).run();
		await db.prepare("DELETE FROM ms_control WHERE scope=? AND generation=?").bind(scope, generation).run();
		return { ok: true };
	}
	check((await store.control())?.generation === generation);
	if (operation === "cleanup") return { ...(await store.sweep(now)), stats };
	if (operation === "seed") {
		const { snapshot } = fixture(kib);
		const ref = uuid();
		// A paid call is never made by this fixture. Its prepared state is
		// synthetic so the measured interval contains just the real transitions.
		await db
			.prepare(
				"INSERT INTO ms_runs(scope,deployment,generation,policyGeneration,owner,requestId,admissionId,digest,issued,expires,runId,name,version,state,mode,stepId,created,updated,maxCalls,maxTokens,payload) VALUES(?,?,?,?,?,?,?,'load',?,?,?,'bench/load','1.0.0','ready_to_send','unattended','draft',?,?,1,128,?)",
			)
			.bind(
				scope,
				host.deployment,
				generation,
				policyGeneration,
				owner,
				uuid(),
				uuid(),
				now,
				now + 900000,
				ref,
				now,
				now,
				snapshot,
			)
			.run();
		await db
			.prepare(
				"INSERT INTO ms_runs(scope,deployment,generation,owner,requestId,admissionId,digest,issued,expires) VALUES(?,?,?,?,?,?,'expired',?,?)",
			)
			.bind(scope, host.deployment, generation, owner, uuid(), uuid(), now - 300001, now - 1)
			.run();
		return { runId: ref };
	}
	check(operation === "write" && valid(runId));
	const { entry, result } = fixture(kib);
	const read = () => store.read(runId, Date.now(), owner);
	const poll = async () => {
		const start = Date.now();
		const row = await store.summary(owner, runId);
		stats.polls.push(Date.now() - start);
		check(row && !Object.hasOwn(row, "payload") && JSON.stringify(row).length < 2048);
	};
	const change = async (row, patch) => {
		const start = Date.now();
		const answer = await store.commit(runId, row, { ...patch, now: start });
		stats.transitions.push(Date.now() - start);
		return answer;
	};
	const begin = Date.now();
	const row = await read();
	const claims = await Promise.all([
		change(row, { type: "claim", invocationId: entry.invocationId }),
		change(row, { type: "claim", invocationId: uuid() }),
		poll(),
	]);
	const apply = async (patch) => {
		const latest = await read();
		const [done] = await Promise.all([change(latest, patch), poll()]);
		check(done === "applied");
	};
	await apply({ type: "intent" });
	const intent = await read();
	check(await store.holdsIntent(intent, Date.now()));
	entry.invocationId = intent.invocationId;
	await apply({ type: "settle", entry });
	await apply({ type: "succeed", result });
	const end = await read();
	return {
		latency: Date.now() - begin,
		conflicts: claims.filter((x) => x === "conflict").length,
		duplicates: Math.max(0, claims.filter((x) => x === "applied").length - 1),
		lost: Number(
			end.state !== "succeeded" || end.revision !== 4 || end.attempts !== 1 || end.reservedTokens !== 128,
		),
		bytes: JSON.stringify(end.payload).length,
		stats,
	};
}
