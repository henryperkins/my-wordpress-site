// Isolated feasibility model of the unattended path, with explicit test time.
// Only the host builds a draft. A review persists metadata, never the initial text.
import { bytes, canonical } from "../../plugins/emdash-studio/json.mjs";
import { fingerprint } from "../../plugins/emdash-studio/model-policy.mjs";

const reviewTTL = 300000,
	runTTL = 86400000,
	dispatchTTL = 90000;
const endStates = "('succeeded','failed','canceled','outcome_unknown')";
const columns = "runId, state, revision, cursor, reservedCalls, reservedTokens, expires";
const scopeOf = ({ site, environment, origin }) => canonical([site, environment, origin]);
const active =
	"EXISTS (SELECT 1 FROM controls WHERE scope=? AND generation=? AND enabled=1 AND heartbeat>=?)";
const conflict = () => fail("START_CONFLICT");
function fail(code) {
	throw Object.assign(Error(code), { code });
}
function fits(size, limit) {
	if (size > limit) fail("TOO_LARGE");
}
export function checkEnvelope(raw) {
	fits(new TextEncoder().encode(raw).length, 98304);
	const parsed = JSON.parse(raw);
	const inputSize = bytes(parsed.input);
	fits(inputSize, 81920);
	fits(bytes(parsed) - inputSize, 16384);
	return parsed.input;
}

const uuid = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
function rehearse(draft, receipt) {
	const { requestId, admissionId, confirmed } = receipt;
	if (
		![requestId, admissionId].every((id) => typeof id === "string" && uuid.test(id)) ||
		confirmed !== true ||
		Object.keys(receipt).length !== 3
	)
		conflict();
	// Project the transmitted fields. Never echo the server's plan or model profile.
	const { workflow, version, mode, input, budget } = draft;
	checkEnvelope(canonical({ workflow, version, mode, input, budget, requestId, admissionId, confirmed }));
}

function checkDraft({ steps, budget, input }) {
	fits(bytes(input), 81920);
	const positive = (n) => Number.isSafeInteger(n) && n > 0;
	if (
		!Array.isArray(steps) ||
		steps.length < 1 ||
		steps.length > 3 ||
		!positive(budget?.maxCalls) ||
		budget.maxCalls > 3 ||
		!positive(budget.maxRequestedOutputTokens) ||
		steps.length > budget.maxCalls
	)
		fail("BUDGET_EXCEEDED");
	let remaining = budget.maxRequestedOutputTokens;
	for (const { limit } of steps) {
		if (!positive(limit) || limit > remaining) fail("BUDGET_EXCEEDED");
		remaining -= limit;
	}
}

// The fixed proof plan maps the initial input, then the preceding model
// result. A full Workflow evaluator will supply the compiled mapper.
export function matchesMapping({ payload, cursor }, input) {
	const expected = cursor === 0 ? payload.draft.input : payload.history[cursor - 1]?.value;
	return expected !== undefined && canonical(expected) === canonical(input);
}

export async function initialize(db, host, time) {
	const statements = [
		"CREATE TABLE controls (scope TEXT PRIMARY KEY, generation TEXT, enabled INTEGER, heartbeat INTEGER)",
		"CREATE TABLE retiredGrants (scope TEXT, grantKey TEXT, PRIMARY KEY(scope,grantKey))",
		`CREATE TABLE runs (
   scope TEXT NOT NULL, generation TEXT NOT NULL, owner TEXT NOT NULL, requestId TEXT NOT NULL,
   admissionId TEXT PRIMARY KEY, digest TEXT NOT NULL, issued INTEGER NOT NULL, expires INTEGER NOT NULL,
   runId TEXT UNIQUE, state TEXT NOT NULL, revision INTEGER DEFAULT 0, cursor INTEGER DEFAULT 0,
   maxCalls INTEGER, maxTokens INTEGER, reservedCalls INTEGER DEFAULT 0, reservedTokens INTEGER DEFAULT 0,
   nextLimit INTEGER, invocation TEXT, claimedAt INTEGER, intent INTEGER DEFAULT 0, payload TEXT,
   UNIQUE(scope,owner,requestId))`,
		"CREATE INDEX expiry ON runs(scope,generation,expires)",
		"CREATE INDEX owners ON runs(scope,owner,expires)",
	];
	await db.batch(statements.map((sql) => db.prepare(sql)));
	await db.prepare("INSERT INTO controls VALUES(?,?,1,?)").bind(scopeOf(host), host.generation, time).run();
}

export function createStore(db, host) {
	const scope = scopeOf(host),
		gen = host.generation;
	const params = (time) => [scope, gen, time - 1800000];
	const statement = (sql, ...args) => db.prepare(sql).bind(...args);
	const change = async (sql, ...args) => (await statement(sql, ...args).run()).meta.changes === 1;
	const stamp = (owner, requestId, admissionId, draft) =>
		fingerprint({ scope, gen, owner, requestId, admissionId, draft });
	const row = "scope=? AND generation=? AND runId=? AND expires>?";
	const fresh = row + " AND " + active;
	const key = (id, time) => [scope, gen, id, time];
	const fence = (id, time) => [...key(id, time), ...params(time)];

	async function review(owner, requestId, job, time) {
		const draft = structuredClone(job);
		checkDraft(draft);
		const id = crypto.randomUUID();
		rehearse(draft, { requestId, admissionId: id, confirmed: true });
		const digest = await stamp(owner, requestId, id, draft);
		await change(
			`INSERT INTO runs(scope,generation,owner,requestId,admissionId,digest,issued,expires,state)
    SELECT ?,?,?,?,?,?,?,?,'pending' WHERE ${active} ON CONFLICT DO NOTHING`,
			scope,
			gen,
			owner,
			requestId,
			id,
			digest,
			time,
			time + reviewTTL,
			...params(time),
		);
		const found = await statement(
			`SELECT admissionId,digest FROM runs WHERE scope=? AND generation=? AND owner=?
     AND requestId=? AND state='pending' AND issued<=? AND expires>? AND ${active}`,
			scope,
			gen,
			owner,
			requestId,
			time,
			time,
			...params(time),
		).first();
		if (!found || found.digest !== (await stamp(owner, requestId, found.admissionId, draft))) conflict();
		return { admissionId: found.admissionId, requestId };
	}

	async function start(owner, receipt, job, time, revalidate) {
		const { requestId, admissionId } = receipt;
		const draft = structuredClone(job);
		rehearse(draft, receipt);
		// Admitted model runs carry a host pin. Pure storage fixtures have no actor
		// service. Never consume a pinned admission with a saved authorization.
		if (draft.pin) {
			if (
				typeof revalidate !== "function" ||
				canonical(await revalidate(owner, structuredClone(draft.input))) !== canonical(draft)
			)
				conflict();
		}
		const digest = await stamp(owner, requestId, admissionId, draft);
		const match =
			"scope=? AND generation=? AND owner=? AND requestId=? AND admissionId=? AND digest=? AND issued<=? AND expires>?";
		const args = [scope, gen, owner, requestId, admissionId, digest, time, time];
		const payload = canonical({ draft, history: [] });
		fits(new TextEncoder().encode(payload).length, 524288);
		const runId = crypto.randomUUID();
		const sql = `UPDATE runs SET runId=?,state='starting',expires=?,maxCalls=?,maxTokens=?,payload=?,revision=1
     WHERE ${match} AND state='pending' AND ${active}`;
		let failure;
		try {
			await change(
				sql,
				runId,
				time + runTTL,
				draft.budget.maxCalls,
				draft.budget.maxRequestedOutputTokens,
				payload,
				...args,
				...params(time),
			);
		} catch (e) {
			failure = e;
		}
		const result = await statement(
			`SELECT ${columns} FROM runs WHERE ${match} AND runId IS NOT NULL`,
			...args,
		).first();
		if (result) return result;
		if (failure) throw failure;
		conflict();
	}
	// An owner status request selects only summary fields. The runner may read data
	// internally by opaque ID, never through a client-controlled storage query.
	const summary = (owner, id, time) =>
		statement(`SELECT ${columns} FROM runs WHERE ${row} AND owner=?`, ...key(id, time), owner).first();
	async function read(id, time) {
		const snap = await statement(
			`SELECT ${columns},owner,payload,claimedAt,intent FROM runs WHERE ${row}`,
			...key(id, time),
		).first();
		return snap?.payload ? { ...snap, payload: JSON.parse(snap.payload) } : null;
	}

	async function prepare(id, value, time, expected) {
		const input = structuredClone(value);
		fits(bytes(input), 81920);
		const snap = await read(id, time);
		if (
			!snap ||
			!["starting", "running"].includes(snap.state) ||
			expected?.runId !== id ||
			snap.revision !== expected.revision ||
			snap.cursor !== expected.cursor ||
			!matchesMapping(snap, input)
		)
			return false;
		const step = snap.payload.draft.steps[snap.cursor];
		const next = { ...snap.payload, prepared: { ...step, input } };
		fits(bytes(next) + 65536 + 1024, 524288);
		return change(
			`UPDATE runs SET state='ready_to_send',revision=revision+1,nextLimit=?,payload=?
   WHERE ${fresh} AND revision=? AND cursor=? AND state IN ('starting','running')`,
			step.limit,
			canonical(next),
			...fence(id, time),
			expected.revision,
			expected.cursor,
		);
	}

	// Never stop another executor's winning claim on a preflight failure.
	const failReady = ({ runId, cursor, revision }, time) =>
		change(
			`UPDATE runs SET state='failed',revision=revision+1 WHERE ${fresh}
   AND cursor=? AND revision=? AND state='ready_to_send'`,
			...fence(runId, time),
			cursor,
			revision,
		);
	async function claim(snap, time) {
		const { runId, revision, cursor, payload } = snap;
		const invocation = crypto.randomUUID();
		const won = await change(
			`UPDATE runs SET invocation=?,claimedAt=?,state='dispatching',revision=revision+1,
    reservedCalls=reservedCalls+1,reservedTokens=reservedTokens+nextLimit,intent=0
    WHERE ${fresh} AND revision=? AND cursor=? AND state='ready_to_send' AND invocation IS NULL
    AND maxCalls=? AND maxTokens=? AND reservedCalls=? AND reservedTokens=?
    AND nextLimit=? AND nextLimit>0 AND reservedCalls>=0 AND reservedCalls<maxCalls
    AND reservedTokens>=0 AND nextLimit<=maxTokens-reservedTokens`,
			invocation,
			time,
			...fence(runId, time),
			revision,
			cursor,
			payload.draft.budget.maxCalls,
			payload.draft.budget.maxRequestedOutputTokens,
			snap.reservedCalls,
			snap.reservedTokens,
			payload.prepared.limit,
		);
		return won ? { runId, invocation, revision: revision + 1 } : null;
	}

	const owns = "state='dispatching' AND invocation=? AND revision=? AND claimedAt>?";
	async function intent(token, time) {
		return change(
			`UPDATE runs SET intent=1,revision=revision+1 WHERE ${fresh} AND ${owns} AND intent=0`,
			...fence(token.runId, time),
			token.invocation,
			token.revision,
			time - dispatchTTL,
		);
	}

	async function liveIntent(token, time) {
		const result = await statement(
			`SELECT 1 AS granted FROM runs WHERE ${fresh} AND ${owns} AND intent=1`,
			...fence(token.runId, time),
			token.invocation,
			token.revision + 1,
			time - dispatchTTL,
		).first();
		return result?.granted === 1;
	}
	async function settle(token, outcome, time) {
		const snap = await read(token.runId, time);
		if (!snap || snap.state !== "dispatching") return false;
		if (!snap.intent && outcome.delivery !== "not_sent") return false;
		const { draft, prepared, history } = snap.payload;
		const success = outcome.delivery === "responded" && outcome.ok === true;
		if (success) fits(bytes(outcome.value), 65536);
		const entry = { step: prepared.id, invocation: token.invocation, ...outcome };
		const next = { draft, history: [...history, entry] };
		fits(bytes(next), 524288);
		const state = success
			? snap.cursor + 1 === draft.steps.length
				? "succeeded"
				: "running"
			: outcome.delivery === "unknown"
				? "outcome_unknown"
				: "failed";
		return change(
			`UPDATE runs SET state=?,payload=?,cursor=cursor+?,revision=revision+1,invocation=NULL,
    claimedAt=NULL,intent=0,nextLimit=NULL WHERE ${row} AND ${owns} AND intent=?
    AND EXISTS (SELECT 1 FROM controls WHERE scope=? AND generation=?)`,
			state,
			canonical(next),
			Number(success),
			...key(token.runId, time),
			token.invocation,
			token.revision + snap.intent,
			time - dispatchTTL,
			snap.intent,
			scope,
			gen,
		);
	}

	const sameGen = "EXISTS (SELECT 1 FROM controls WHERE scope=? AND generation=?)";
	// Keep only the exact retired grant fingerprint. A replacement model
	// approval gets a different key, even if it uses the same model ID.
	const blockGrant = (grantKey) =>
		change(
			`INSERT INTO retiredGrants(scope,grantKey) SELECT ?,? WHERE ${sameGen} ON CONFLICT DO NOTHING`,
			scope,
			grantKey,
			scope,
			gen,
		);
	const blocked = async (grantKey) =>
		Boolean(
			await statement("SELECT 1 FROM retiredGrants WHERE scope=? AND grantKey=?", scope, grantKey).first(),
		);
	const cancel = (owner, id, time) =>
		change(
			`UPDATE runs SET revision=revision+1,
  state=CASE WHEN intent=1 THEN 'outcome_unknown' ELSE 'canceled' END
  WHERE ${row} AND owner=? AND state NOT IN ${endStates} AND ${sameGen}`,
			...key(id, time),
			owner,
			scope,
			gen,
		);
	const remove = (owner, id, time) =>
		change(
			`UPDATE runs SET payload=NULL,revision=revision+1 WHERE ${row}
   AND owner=? AND state IN ${endStates} AND payload IS NOT NULL AND ${sameGen}`,
			...key(id, time),
			owner,
			scope,
			gen,
		);
	const recover = (id, time) =>
		change(
			`UPDATE runs SET revision=revision+1,
  state=CASE WHEN intent=1 THEN 'outcome_unknown' ELSE 'failed' END
  WHERE ${row} AND state='dispatching' AND claimedAt<=? AND ${sameGen}`,
			...key(id, time),
			time - dispatchTTL,
			scope,
			gen,
		);
	// Only the active generation can send this content-free hint. The
	// receiving runner must still re-read its own authoritative state.
	async function wake(owner, id, step, time, notify) {
		const committed = await statement(
			`SELECT 1 AS ready FROM runs WHERE ${fresh} AND owner=? AND state='running' AND cursor>0
    AND json_extract(payload,'$.draft.mode')='reviewed'
    AND json_extract(payload,'$.history[#-1].step')=?
    AND json_extract(payload,'$.history[#-1].ok')=1
    AND json_extract(payload,'$.history[#-1].delivery')='responded'`,
			...fence(id, time),
			owner,
			step,
		).first();
		if (!committed) return false;
		await notify(id, { type: "resume-" + step, payload: {} });
		return true;
	}
	async function sweep(time) {
		const sql = `DELETE FROM runs WHERE admissionId IN (
    SELECT admissionId FROM runs WHERE scope=? AND generation=? AND expires<=? ORDER BY expires LIMIT 64
  ) AND ${sameGen}`;
		return (await statement(sql, scope, gen, time, scope, gen).run()).meta.changes;
	}
	return {
		review,
		start,
		read,
		summary,
		prepare,
		blockGrant,
		blocked,
		failReady,
		claim,
		intent,
		liveIntent,
		settle,
		cancel,
		remove,
		recover,
		wake,
		sweep,
	};
}
