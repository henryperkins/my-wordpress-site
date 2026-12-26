import { canonical } from "./json.mjs";
import { fingerprint } from "./model-policy.mjs";
import { checkCapacity, fail } from "./workflow-values.mjs";
import { transition, claimTTL, maintenanceTTL, runTTL, reviewTTL } from "./workflow-transitions.mjs";

const columns =
	"runId,name,version,mode,created,updated,expires,state,revision,cursor,stepId,code,maxCalls,maxTokens,reservedCalls,reservedTokens,attempts,usage";
const controls = [
	"generation",
	"policyGeneration",
	"policyKey",
	"heartbeat",
	"testedAt",
	"probeId",
	"probeState",
	"probeTime",
	"quarter",
	"lease",
	"backlog",
];
const summarize = (row) => (row ? { ...row, usage: row.usage ? JSON.parse(row.usage) : {} } : null);
const conflict = () => fail("START_CONFLICT", 409);
const msVersion = "studio-d1-1";

export function scopeOf({ site, environment, origin }) {
	return canonical([site, environment, origin]);
}
export function storageIdentity(host) {
	const { runnerId, storageId, connectionRevision, storageNotice } = host;
	return canonical([msVersion, runnerId, storageId, connectionRevision, storageNotice]);
}

export function createRunStore(db, host) {
	const scope = scopeOf(host),
		deployment = host.deployment,
		identity = storageIdentity(host);
	const current = "scope=? AND deployment=? AND identity=?";
	const config = [scope, deployment, identity];
	const trusted = "EXISTS (SELECT 1 FROM ms_control WHERE " + current + ")";
	const alive =
		"EXISTS (SELECT 1 FROM ms_control WHERE " +
		current +
		" AND generation=? AND (? IS NULL OR policyGeneration=?) AND heartbeat>=? AND heartbeat<=?)";
	const active = ({ generation, policyGeneration = null }, now) => [
		...config,
		generation,
		policyGeneration,
		policyGeneration,
		now - maintenanceTTL,
		now + 60000,
	];
	// Each conditional boundary gets a fresh primary read even when D1 read
	// replication is enabled. Never cache a session across requests.
	const stmt = (sql, ...args) =>
		(db.withSession ? db.withSession("first-primary") : db).prepare(sql).bind(...args);
	// Each mutation targets one unique key. D1 also counts writes made by
	// the retirement trigger, so a successful settlement may report two.
	const write = async (sql, ...args) => (await stmt(sql, ...args).run()).meta.changes > 0;
	const all = async (sql, ...args) => (await stmt(sql, ...args).all()).results;

	// Only the operator's explicit setup command invokes this. Upload and the
	// request handlers cannot replace a deployed identity or initialize a store.
	const provision = () =>
		write(
			"INSERT INTO ms_control(scope,deployment,identity) VALUES(?,?,?) ON CONFLICT DO NOTHING",
			...config,
		);
	const control = () =>
		stmt(
			"SELECT revision," +
				controls.join(",") +
				" FROM ms_control WHERE " +
				current +
				" AND EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='ms_retirement')" +
				" AND EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name='ms_scan')",
			...config,
		).first();
	function configure(revision, patch) {
		const keys = Object.keys(patch);
		if (!keys.length || !keys.every((k) => controls.includes(k))) fail("INVALID_CONTROL");
		return write(
			"UPDATE ms_control SET revision=revision+1," +
				keys.map((k) => k + "=?").join(",") +
				" WHERE " +
				current +
				" AND revision=?",
			...Object.values(patch),
			...config,
			revision,
		);
	}
	async function isActive(pin, now) {
		return Boolean(await stmt("SELECT 1 AS ok WHERE " + alive, ...active(pin, now)).first());
	}
	const stamp = ({ owner, requestId, draft }, admissionId) =>
		fingerprint({ scope, deployment, identity, owner, requestId, draft, admissionId, workflowProtocol: 1 });
	async function stage(request) {
		const { owner, requestId, draft, now } = request;
		const admissionId = crypto.randomUUID();
		const digest = await stamp(request, admissionId);
		await write(
			`INSERT INTO ms_runs(scope,deployment,generation,policyGeneration,owner,requestId,admissionId,digest,issued,expires)
    SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${alive} ON CONFLICT DO NOTHING`,
			scope,
			deployment,
			draft.pin.generation,
			draft.pin.policyGeneration ?? null,
			owner,
			requestId,
			admissionId,
			digest,
			now,
			now + reviewTTL,
			...active(draft.pin, now),
		);
		const row = await stmt(
			`SELECT admissionId,issued,expires,digest FROM ms_runs WHERE scope=? AND deployment=? AND owner=? AND requestId=? AND state='pending' AND issued<=? AND expires>? AND ${alive}`,
			scope,
			deployment,
			owner,
			requestId,
			now,
			now,
			...active(draft.pin, now),
		).first();
		if (!row || row.digest !== (await stamp(request, row.admissionId))) conflict();
		return { requestId, admissionId: row.admissionId, issued: row.issued, expires: row.expires };
	}

	async function admit(request) {
		const { owner, requestId, admissionId, draft, now } = request;
		const payload = { draft, steps: [] };
		checkCapacity(payload);
		const digest = await stamp(request, admissionId);
		const key =
			"scope=? AND deployment=? AND owner=? AND requestId=? AND admissionId=? AND digest=? AND issued<=? AND expires>?";
		const args = [scope, deployment, owner, requestId, admissionId, digest, now, now];
		const runId = crypto.randomUUID();
		let admitted = false,
			error;
		try {
			admitted = await write(
				`UPDATE ms_runs SET runId=?,state='starting',revision=1,created=?,updated=?,expires=?,name=?,version=?,mode=?,stepId=?,maxCalls=?,maxTokens=?,payload=?
      WHERE ${key} AND state='pending' AND ${alive}`,
				runId,
				now,
				now,
				now + runTTL,
				draft.name,
				draft.version,
				draft.mode,
				draft.first,
				draft.budget?.maxCalls ?? 0,
				draft.budget?.maxRequestedOutputTokens ?? 0,
				canonical(payload),
				...args,
				...active(draft.pin, now),
			);
		} catch (e) {
			error = e;
		}
		const row = await stmt(
			`SELECT ${columns} FROM ms_runs WHERE ${key} AND runId IS NOT NULL AND ${trusted}`,
			...args,
			...config,
		).first();
		if (row) return { run: summarize(row), admitted };
		if (error) throw error;
		conflict();
	}

	const visible = "scope=? AND runId=? AND expires>? AND deleted=0";
	const summary = async (owner, id, now = Date.now()) =>
		summarize(
			await stmt(
				`SELECT ${columns} FROM ms_runs WHERE ${visible} AND owner=? AND ${trusted}`,
				scope,
				id,
				now,
				owner,
				...config,
			).first(),
		);
	async function read(id, now = Date.now(), owner) {
		const row = await stmt(
			`SELECT ${columns},deployment,owner,generation,policyGeneration,invocationId,claimedAt,intent,wake,payload FROM ms_runs
      WHERE ${visible} AND ${trusted}` + (owner !== undefined ? " AND owner=?" : ""),
			scope,
			id,
			now,
			...config,
			...(owner !== undefined ? [owner] : []),
		).first();
		if (!row?.payload) return null;
		return { ...summarize(row), payload: JSON.parse(row.payload) };
	}

	async function list(owner, cursor, now = Date.now(), filter = {}) {
		const predicates = ["scope=?", "owner=?", "deleted=0", "expires>?", "created IS NOT NULL", trusted];
		const args = [scope, owner, now, ...config];
		for (const key of ["name", "version"])
			if (filter[key]) {
				predicates.push(key + "=?");
				args.push(filter[key]);
			}
		if (cursor) {
			predicates.push(
				"(created,runId)<(SELECT created,runId FROM ms_runs WHERE scope=? AND owner=? AND runId=?)",
			);
			args.push(scope, owner, cursor);
		}
		const rows = await all(
			`SELECT ${columns} FROM ms_runs INDEXED BY ms_owner WHERE ${predicates.join(" AND ")} ORDER BY created DESC, runId DESC LIMIT 21`,
			...args,
		);
		return { items: rows.slice(0, 20).map(summarize), cursor: rows.length > 20 ? rows[19].runId : null };
	}

	async function commit(id, before, change) {
		// A current, authenticated owner may discard an older terminal result.
		// The row CAS still matches its original deployment. The trusted control
		// check always matches this Worker, so stale code cannot erase anything.
		if (!before || id !== before.runId || (before.deployment !== deployment && change.type !== "remove"))
			return "conflict";
		const updates = transition(before, change);
		if (!updates) return "conflict";
		const {
			owner,
			revision,
			cursor,
			state,
			generation,
			policyGeneration,
			invocationId,
			intent,
			claimedAt,
			reservedCalls,
			reservedTokens,
			maxCalls,
			maxTokens,
		} = before;
		const { now, type } = change;
		const dependent = ["begin", "advance", "prepare", "succeed", "claim", "intent"].includes(type);
		let where =
			`${visible} AND deployment=? AND owner=? AND revision=? AND cursor=? AND state=? AND generation=? AND policyGeneration IS ?
    AND invocationId IS ? AND intent=? AND claimedAt IS ? AND reservedCalls=? AND reservedTokens=? AND maxCalls=? AND maxTokens=? AND ` +
			(dependent ? alive : trusted);
		const args = [
			scope,
			id,
			now,
			before.deployment,
			owner,
			revision,
			cursor,
			state,
			generation,
			policyGeneration,
			invocationId,
			intent,
			claimedAt,
			reservedCalls,
			reservedTokens,
			maxCalls,
			maxTokens,
			...(dependent ? active(before, now) : config),
		];
		if (type === "claim" && before.mode === "unattended") {
			where +=
				" AND reservedCalls>=0 AND reservedCalls<maxCalls AND reservedTokens>=0 AND ?<=maxTokens-reservedTokens";
			args.push(before.payload.prepared.limit);
		}
		const fields = Object.keys(updates)
			.map((k) => k + "=?")
			.join(",");
		const applied = await write(
			`UPDATE ms_runs SET revision=revision+1,updated=?,${fields} WHERE ${where}`,
			now,
			...Object.values(updates),
			...args,
		);
		return applied ? "applied" : "conflict";
	}

	async function holdsIntent(row, now) {
		return !!(await stmt(
			`SELECT 1 AS ok FROM ms_runs WHERE ${visible} AND deployment=? AND state='dispatching' AND invocationId=? AND intent=1 AND claimedAt>? AND revision=? AND ${alive}`,
			scope,
			row.runId,
			now,
			deployment,
			row.invocationId,
			now - claimTTL,
			row.revision,
			...active(row, now),
		).first());
	}

	const blocked = async (key) =>
		!!(await stmt("SELECT 1 AS blocked FROM ms_blocked WHERE scope=? AND grantKey=?", scope, key).first());
	const blockGrant = (key) =>
		write(
			"INSERT INTO ms_blocked(scope,grantKey,pending) SELECT ?,?,1 WHERE " +
				trusted +
				" ON CONFLICT DO NOTHING",
			scope,
			key,
			...config,
		);
	const resolved = (key) =>
		write(
			"UPDATE ms_blocked SET pending=0 WHERE scope=? AND grantKey=? AND " + trusted,
			scope,
			key,
			...config,
		);
	const pending = () =>
		all(
			"SELECT grantKey FROM ms_blocked WHERE scope=? AND pending=1 AND " + trusted + " LIMIT 32",
			scope,
			...config,
		);

	async function sweep(now, stop) {
		const expired = await all(
			`SELECT admissionId,runId,state FROM ms_runs WHERE scope=? AND expires<=? AND ${trusted} ORDER BY expires LIMIT 65`,
			scope,
			now,
			...config,
		);
		let removed = 0;
		for (const item of expired.slice(0, 64)) {
			if (item.runId && stop) await stop(item.runId);
			if (
				await write(
					"DELETE FROM ms_runs WHERE scope=? AND admissionId=? AND expires<=? AND " + trusted,
					scope,
					item.admissionId,
					now,
					...config,
				)
			)
				removed++;
		}
		const stale = await all(
			`SELECT runId FROM ms_runs WHERE scope=? AND deployment=? AND state='dispatching' AND claimedAt<=? AND expires>? AND ${trusted} LIMIT 65`,
			scope,
			deployment,
			now - claimTTL,
			now,
			...config,
		);
		let recovered = 0;
		for (const { runId } of stale.slice(0, 64)) {
			const row = await read(runId, now);
			if ((await commit(runId, row, { type: "recover", now })) === "applied") recovered++;
		}
		return { removed, recovered, backlog: expired.length > 64 || stale.length > 64 };
	}

	// Freeze a scan's cutoff and rotate through equal timestamps by run ID.
	// Healthy waits never change the run's own update time or review revision.
	async function stalled(now) {
		const last = await stmt(
			"SELECT lastUpdated,lastRun,cutoff FROM ms_scan WHERE scope=? AND deployment=? AND " + trusted,
			scope,
			deployment,
			...config,
		).first();
		const cutoff = last?.cutoff ?? now - 300000;
		const rows = await all(
			`SELECT runId,state,updated,generation,policyGeneration FROM ms_runs INDEXED BY ms_progress WHERE scope=? AND deployment=? AND state IN ('running','starting','waiting_review','ready_to_send') AND updated<=? AND expires>? AND (updated,runId)>(?,?) AND ${trusted} ORDER BY updated,runId LIMIT 33`,
			scope,
			deployment,
			cutoff,
			now,
			last?.lastUpdated ?? -1,
			last?.lastRun ?? "",
			...config,
		);
		return { items: rows.slice(0, 32), more: rows.length > 32, cutoff, resumed: !!last };
	}

	async function finishScan(page, lease) {
		const ownsLease = "EXISTS (SELECT 1 FROM ms_control WHERE " + current + " AND lease=?)";
		if (page.more) {
			const tail = page.items.at(-1);
			return write(
				"INSERT INTO ms_scan(scope,deployment,cutoff,lastUpdated,lastRun) SELECT ?,?,?,?,? WHERE " +
					ownsLease +
					" ON CONFLICT(scope) DO UPDATE SET deployment=excluded.deployment,cutoff=excluded.cutoff,lastUpdated=excluded.lastUpdated,lastRun=excluded.lastRun",
				scope,
				deployment,
				page.cutoff,
				tail.updated,
				tail.runId,
				...config,
				lease,
			);
		}
		return (
			!page.resumed ||
			write(
				"DELETE FROM ms_scan WHERE scope=? AND deployment=? AND " + ownsLease,
				scope,
				deployment,
				...config,
				lease,
			)
		);
	}
	return {
		provision,
		control,
		configure,
		isActive,
		stage,
		admit,
		summary,
		read,
		list,
		commit,
		holdsIntent,
		blocked,
		blockGrant,
		resolved,
		pending,
		sweep,
		stalled,
		finishScan,
	};
}
