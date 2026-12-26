import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { createRunStore } from "../workflow-store.mjs";
export const epoch = Date.UTC(2026, 11, 26, 1);
export const host = {
	site: "test",
	environment: "isolated",
	origin: "https://site.invalid",
	deployment: "first",
	runnerId: "runner-test",
	storageId: "store-test",
	connectionRevision: "v1",
	alias: "Test",
	storageNotice: "Stored on a separate D1 for one day.",
	maintenance: true,
};
export const ddl = readFileSync(new URL("../migrations/0001_studio_runs.sql", import.meta.url), "utf8");
export function localDB(t) {
	const db = new DatabaseSync(":memory:");
	t.after(() => db.close());
	db.exec(ddl);
	const sql = [];
	const d1 = {
		withSession(choice) {
			if (choice !== "first-primary") throw Error("Not primary");
			return d1;
		},
		prepare(query) {
			sql.push(query);
			const stmt = db.prepare(query);
			return {
				bind(...args) {
					return {
						async first() {
							return stmt.get(...args) ?? null;
						},
						async all() {
							return { results: stmt.all(...args) };
						},
						async run() {
							const meta = stmt.run(...args);
							if (d1.lose?.(query)) throw Error("Lost acknowledgement");
							return { meta };
						},
					};
				},
			};
		},
	};
	return { d1, db, sql };
}
export async function testStore(t, now = epoch, env = host) {
	const result = localDB(t);
	const store = createRunStore(result.d1, env);
	await store.provision();
	await store.configure(0, {
		heartbeat: now,
		testedAt: now,
		generation: "enabled",
		policyGeneration: "unattended",
		policyKey: "allowed",
	});
	return { ...result, store };
}
export const trial = () => ({
	owner: "owner",
	requestId: crypto.randomUUID(),
	now: epoch,
	draft: {
		name: "test/flow",
		version: "1.0.0",
		mode: "unattended",
		input: { text: "SECRET" },
		first: "draft",
		limits: { draft: 768 },
		budget: { maxCalls: 1, maxRequestedOutputTokens: 768 },
		pin: { generation: "enabled", policyGeneration: "unattended" },
	},
});
export async function admit(store, req = trial()) {
	const { admissionId } = await store.stage(req);
	return (await store.admit({ ...req, admissionId })).run;
}
export async function commit(store, run, change, now = epoch) {
	const snap = await store.read(run.runId, now);
	return store.commit(run.runId, snap, { now, ...change });
}
