// Disposable local D1 only. Each active client also polls a previously
// completed result. Seed data and postcondition checks are outside the timer.
import assert from "node:assert/strict";
import { canonical } from "../../plugins/emdash-studio/json.mjs";
import { localRuns, now, draft, owner } from "./local-runs.mjs";
import { createStore } from "./store.mjs";

function instrument(db, counts) {
	return {
		prepare(sql) {
			return {
				bind(...args) {
					const statement = db.prepare(sql).bind(...args);
					const record = async (operation) => {
						const result = await operation;
						counts.read += result.meta.rows_read;
						counts.written += result.meta.rows_written;
						return result;
					};
					return {
						run: () => record(statement.run()),
						// D1 first() does not include statement metrics. The proof's primary
						// reads all use unique keys, so all() returns at most that one row.
						first: async () => (await record(statement.all())).results[0] ?? null,
					};
				},
			};
		},
	};
}

function payload(bytes, active) {
	const history = [];
	const job = { draft, history, ...(active ? { prepared: { ...draft.steps[0], input: draft.input } } : {}) };
	// Fixed-size synthetic prior local results, all within the output limit.
	while (true) {
		const entry = { step: "local-" + history.length, value: { text: "" } };
		history.push(entry);
		const space = bytes - Buffer.byteLength(canonical(job));
		assert(space >= 0);
		if (space <= 65000) {
			entry.value.text = "x".repeat(space);
			break;
		}
		entry.value.text = "x".repeat(Math.min(65000, space - 128));
	}
	const encoded = canonical(job);
	assert.equal(Buffer.byteLength(encoded), bytes);
	return encoded;
}

const rounded = (n) => Number(n.toFixed(2));
function percentiles(values) {
	values.sort((a, b) => a - b);
	return [0.5, 0.95].map((p) => rounded(values[Math.ceil(values.length * p) - 1]));
}

export async function measure({ db, host }, kib, clients, rounds) {
	const counts = { read: 0, written: 0 };
	const store = createStore(instrument(db, counts), host);
	const retainedBytes = kib * 1024;
	const readyBytes = Math.min(retainedBytes, 524288 - 65536 - 1024);
	const full = payload(retainedBytes, false),
		ready = payload(readyBytes, true);
	const scope = canonical([host.site, host.environment, host.origin]);
	const insert =
		db.prepare(`INSERT INTO runs(scope,generation,owner,requestId,admissionId,digest,issued,expires,runId,state,maxCalls,maxTokens,nextLimit,payload)
 VALUES(?,?,?,?,?,'fixture',?,?,?,?,2,1024,640,?)`);
	const seed = async (state, body, expires = now + 86400000) => {
		const id = crypto.randomUUID();
		const result = await insert
			.bind(scope, host.generation, owner, id, id, now - 1, expires, id, state, body)
			.run();
		assert.equal(result.meta.changes, 1);
		return id;
	};
	const transitions = [],
		polls = [],
		cleanups = [];
	let elapsed = 0,
		nodeCpuUs = 0,
		deleted = 0,
		conflicts = 0;
	const completedIds = [];
	const previous = await seed("succeeded", full);
	const poll = async (id) => {
		const begin = performance.now();
		const info = await store.summary(owner, id, now);
		polls.push(performance.now() - begin);
		assert.equal(info.runId, id);
		assert(!Object.hasOwn(info, "payload"));
	};
	const transition = async (id) => {
		const begin = performance.now();
		const snapshot = await store.read(id, now);
		const winners = (await Promise.all([store.claim(snapshot, now), store.claim(snapshot, now)])).filter(
			Boolean,
		);
		assert.equal(winners.length, 1);
		conflicts++;
		const [token] = winners;
		assert(await store.intent(token, now));
		assert(await store.liveIntent(token, now));
		assert(await store.settle(token, { delivery: "responded", ok: true, value: { text: "synthetic" } }, now));
		transitions.push(performance.now() - begin);
	};
	const cleanup = async () => {
		const begin = performance.now();
		deleted += await store.sweep(now);
		cleanups.push(performance.now() - begin);
	};
	for (let round = 0; round < rounds; round++) {
		const ids = [];
		for (let i = 0; i < clients; i++) ids.push(await seed("ready_to_send", ready));
		await seed("succeeded", full, now);
		const cpu = process.cpuUsage(),
			begin = performance.now();
		await Promise.all([...ids.flatMap((id) => [transition(id), poll(id), poll(previous)]), cleanup()]);
		elapsed += performance.now() - begin;
		const { user, system } = process.cpuUsage(cpu);
		nodeCpuUs += user + system;
		completedIds.push(...ids);
	}
	const completed = transitions.length;
	assert.equal(deleted, rounds);
	assert.equal(completed, clients * rounds);
	const backlog = await db
		.prepare("SELECT count(*) AS n FROM runs WHERE scope=? AND generation=? AND expires<=?")
		.bind(scope, host.generation, now)
		.first("n");
	assert.equal(backlog, 0);
	assert.equal(
		await db.prepare("SELECT length(payload) AS n FROM runs WHERE runId=?").bind(previous).first("n"),
		retainedBytes,
	);
	for (const id of completedIds) {
		const result = await db
			.prepare(
				"SELECT state,reservedTokens,reservedCalls,cursor,json_extract(payload,'$.history[#-1].value.text') AS value FROM runs WHERE runId=?",
			)
			.bind(id)
			.first();
		assert.deepEqual(result, {
			state: "running",
			reservedTokens: 640,
			reservedCalls: 1,
			cursor: 1,
			value: "synthetic",
		});
	}
	for (const id of [previous, ...completedIds])
		await db.prepare("DELETE FROM runs WHERE runId=?").bind(id).run();
	return {
		kib,
		clients,
		completed,
		conflicts,
		deleted,
		polls: polls.length,
		retainedBytes,
		readyBytes,
		cyclesPerSecond: rounded((1000 * completed) / elapsed),
		transitionMs: percentiles(transitions),
		pollMs: percentiles(polls),
		cleanupMs: percentiles(cleanups),
		nodeCpuMs: rounded(nodeCpuUs / 1000),
		...counts,
		backlog,
	};
}

if (import.meta.main) {
	let close;
	try {
		const runtime = await localRuns({
			after(fn) {
				close = fn;
			},
		});
		const queries = [
			"SELECT admissionId FROM runs WHERE scope=? AND generation=? AND expires<=? ORDER BY expires LIMIT 64",
			"SELECT runId,state FROM runs WHERE scope=? AND generation=? AND runId=? AND expires>? AND owner=?",
		];
		for (const sql of queries) {
			const query = runtime.db.prepare("EXPLAIN QUERY PLAN " + sql);
			const plan = await query.bind(...Array(sql.split("?").length - 1).fill(1)).all();
			const detail = plan.results.map((row) => row.detail).join(" ");
			assert.match(detail, /USING .*INDEX/);
			console.log(JSON.stringify({ plan: detail }));
		}
		for (const size of [4, 128, 512])
			for (const clients of [1, 8, 32]) {
				console.log(JSON.stringify(await measure(runtime, size, clients, 3)));
			}
	} finally {
		await close?.();
	}
}
