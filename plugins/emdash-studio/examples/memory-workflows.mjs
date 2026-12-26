// Independent single-process adapter for the public contract exercises.
// No persistence, deployment fencing or permission authority.
export function createMemoryStore() {
	const runs = new Map(),
		receipts = new Map();
	const reject = () => {
		throw Object.assign(Error("Receipt conflict"), { code: "START_CONFLICT" });
	};
	function summary(row) {
		const { owner, payload, ...data } = row;
		return structuredClone(data);
	}
	async function stage({ owner, requestId, draft, now }) {
		const key = owner + "/" + requestId;
		if (!receipts.has(key))
			receipts.set(key, {
				admissionId: crypto.randomUUID(),
				requestId,
				digest: JSON.stringify(draft),
				issued: now,
				expires: now + 300000,
			});
		const { admissionId, issued, expires, digest, id } = receipts.get(key);
		if (id || digest !== JSON.stringify(draft) || expires <= now) reject();
		return { requestId, admissionId, issued, expires };
	}
	async function admit({ owner, requestId, admissionId, draft, now }) {
		const ticket = receipts.get(owner + "/" + requestId);
		if (
			!ticket ||
			ticket.admissionId !== admissionId ||
			ticket.expires <= now ||
			ticket.digest !== JSON.stringify(draft)
		)
			reject();
		if (ticket.id) return { run: summary(runs.get(ticket.id)), admitted: false };
		const runId = crypto.randomUUID();
		ticket.id = runId;
		ticket.expires = now + 86400000;
		const row = {
			owner,
			runId,
			name: draft.name,
			version: draft.version,
			mode: draft.mode,
			...draft.pin,
			state: "starting",
			revision: 1,
			cursor: 0,
			created: now,
			updated: now,
			expires: ticket.expires,
			stepId: draft.first,
			reservedCalls: 0,
			reservedTokens: 0,
			maxCalls: draft.budget?.maxCalls ?? 0,
			maxTokens: draft.budget?.maxRequestedOutputTokens ?? 0,
			attempts: 0,
			usage: {},
			intent: 0,
			invocationId: null,
			payload: { draft: structuredClone(draft), steps: [] },
		};
		runs.set(runId, row);
		return { run: summary(row), admitted: true };
	}
	async function read(id, now, owner) {
		const r = runs.get(id);
		return r?.payload && r.expires > now && (!owner || r.owner === owner) ? structuredClone(r) : null;
	}
	async function list(owner, cursor, now) {
		const rows = [...runs.values()]
			.filter((r) => r.owner === owner && r.expires > now && r.payload)
			.reverse();
		const index = cursor ? rows.findIndex((r) => r.runId === cursor) + 1 : 0;
		const items = rows.slice(index, index + 20).map(summary);
		return { items, cursor: rows.length > index + 20 ? items.at(-1).runId : null };
	}
	async function commit(id, b, c) {
		const r = runs.get(id);
		if (
			!b ||
			!r?.payload ||
			b.owner !== r.owner ||
			b.runId !== id ||
			b.revision !== r.revision ||
			b.state !== r.state ||
			b.cursor !== r.cursor ||
			b.invocationId !== r.invocationId ||
			r.expires <= c.now
		)
			return "conflict";
		const active = ["starting", "running", "waiting_review", "ready_to_send", "dispatching"].includes(
			r.state,
		);
		if (!active) {
			if (c.type !== "remove") return "conflict";
			r.payload = null;
		} else if (c.type === "cancel" || c.type === "recover") {
			if (c.type === "recover" && (r.state !== "dispatching" || c.now - r.claimedAt < 90000))
				return "conflict";
			if (r.intent) {
				const { input, limit, at = r.claimedAt } = r.payload.prepared;
				append(r, {
					id: r.stepId,
					invocationId: r.invocationId,
					input,
					attempts: 1,
					status: "failed",
					delivery: "unknown",
					error: { code: "OUTCOME_UNKNOWN" },
					elapsed: c.now - r.claimedAt,
					waited: r.claimedAt - at,
					...(limit ? { reserved: limit } : {}),
				});
			} else {
				r.state = c.type === "cancel" ? "canceled" : "failed";
				r.code = c.type === "cancel" ? "CANCELED" : "CLAIM_STRANDED";
			}
		} else if (c.type === "begin" && r.state === "starting") r.state = "running";
		else if (c.type === "advance" && r.state === "running" && r.stepId === c.entry.id) {
			r.payload.steps.push(structuredClone(c.entry));
			r.cursor++;
			r.stepId = c.nextStepId ?? null;
		} else if (c.type === "prepare" && r.state === "running" && c.prepared.id === r.stepId) {
			r.payload.prepared = structuredClone(c.prepared);
			r.state = r.mode === "reviewed" ? "waiting_review" : "ready_to_send";
		} else if (c.type === "claim" && ["ready_to_send", "waiting_review"].includes(r.state)) {
			if (r.mode === "unattended") {
				const limit = r.payload.prepared.limit;
				if (!(limit > 0 && r.reservedCalls < r.maxCalls && limit <= r.maxTokens - r.reservedTokens))
					return "conflict";
				r.reservedCalls++;
				r.reservedTokens += limit;
			}
			r.invocationId = c.invocationId;
			r.claimedAt = c.now;
			r.state = "dispatching";
		} else if (c.type === "intent" && r.state === "dispatching" && !r.intent && c.now - r.claimedAt < 90000)
			r.intent = 1;
		else if (
			c.type === "settle" &&
			r.state === "dispatching" &&
			c.now - r.claimedAt < 90000 &&
			c.entry.id === r.stepId &&
			c.entry.invocationId === r.invocationId &&
			(r.intent || c.entry.delivery === "not_sent")
		) {
			append(r, c.entry, c.nextStepId);
		} else if (c.type === "succeed" && r.state === "running" && !r.stepId) {
			r.payload.result = structuredClone(c.result);
			r.state = "succeeded";
		} else if (c.type === "fail" && r.state !== "dispatching") {
			r.state = "failed";
			r.code = c.code;
		} else return "conflict";
		r.revision++;
		r.updated = c.now;
		return "applied";
	}
	function append(r, entry, nextStepId) {
		const passed = entry.status === "passed" && entry.delivery === "responded";
		if (entry.delivery !== "not_sent") r.attempts++;
		if (passed) {
			r.cursor++;
			r.stepId = nextStepId ?? null;
		} else r.code = entry.delivery === "unknown" ? "OUTCOME_UNKNOWN" : entry.error?.code;
		r.state = passed ? "running" : entry.delivery === "unknown" ? "outcome_unknown" : "failed";
		r.payload.steps.push(structuredClone(entry));
		for (const key of ["inputTokens", "outputTokens"]) {
			const values = r.payload.steps
				.filter((s) => s.delivery === "responded" || s.delivery === "unknown")
				.map((s) => s.usage?.[key])
				.filter((n) => Number.isSafeInteger(n) && n >= 0);
			if (!values.length) continue;
			const sum = values.reduce((a, b) => a + b, 0);
			if (Number.isSafeInteger(sum)) r.usage[key] = sum;
			else delete r.usage[key];
			if (values.length < r.attempts) r.usage.partial = true;
		}
		delete r.payload.prepared;
		r.claimedAt = null;
		r.invocationId = null;
		r.intent = 0;
	}
	async function sweep(now) {
		let removed = 0,
			recovered = 0;
		for (const [key, row] of receipts)
			if (row.expires <= now) {
				receipts.delete(key);
				runs.delete(row.id);
				removed++;
			}
		for (const [id, r] of runs)
			if (r.state === "dispatching" && (await commit(id, r, { type: "recover", now })) === "applied")
				recovered++;
		return { removed, recovered, backlog: false };
	}
	return { stage, admit, read, commit, list, sweep };
}
export function createMemoryRunner() {
	const instances = new Map();
	return {
		async ensure({ runId }) {
			if (!instances.has(runId)) instances.set(runId, "active");
			return "accepted";
		},
		async inspect({ runId }) {
			return instances.get(runId) ?? "absent";
		},
		async terminate({ runId }) {
			if (instances.has(runId)) instances.set(runId, "terminated");
		},
		async wake({ runId }) {
			if (instances.get(runId) === "waiting") instances.set(runId, "active");
		},
	};
}
