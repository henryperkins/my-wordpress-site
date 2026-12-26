import assert from "node:assert/strict";
export function stats(list) {
	const items = list.slice().sort((a, b) => a - b);
	const percentile = (p) => items[Math.ceil(items.length * p) - 1];
	return { n: items.length, p50: percentile(0.5), p95: percentile(0.95) };
}
const settle = async (tasks) => {
	const all = await Promise.allSettled(tasks);
	const failure = all.find((r) => r.status === "rejected");
	if (failure) throw failure.reason;
	return all.map((r) => r.value);
};
export async function cell(request, kib, clients) {
	const id = crypto.randomUUID();
	const send = (operation, runId) => request({ id, kib, operation, runId });
	const online = await send("open");
	assert.ok(online.ok);
	try {
		const runIds = await settle(Array.from({ length: clients }, () => send("seed")));
		const began = Date.now();
		const [cleanup, ...runs] = await settle([
			send("cleanup"),
			...runIds.map(({ runId }) => send("write", runId)),
		]);
		const elapsed = Date.now() - began;
		const sum = (k) => runs.reduce((s, r) => s + r[k], 0);
		const total = (k) => runs.reduce((s, r) => s + r.stats[k], cleanup.stats[k]);
		assert.ok(runs.every((r) => r.bytes === kib * 1024));
		assert.equal(cleanup.removed, clients);
		assert.equal(sum("conflicts"), clients);
		assert.equal(sum("duplicates") + sum("lost"), 0);
		return {
			kib,
			clients,
			elapsed,
			perSecond: Math.round((clients * 40000) / Math.max(1, elapsed)) / 10,
			latency: stats(runs.map((r) => r.latency)),
			transitions: stats(runs.flatMap((r) => r.stats.transitions)),
			polls: stats(runs.flatMap((r) => r.stats.polls)),
			rowsRead: total("read"),
			rowsWritten: total("written"),
			sqlMs: Math.round(total("sqlMs") * 100) / 100,
			queries: total("queries"),
			conflicts: sum("conflicts"),
			lost: sum("lost"),
			duplicates: sum("duplicates"),
			bytes: runs[0].bytes,
			removed: cleanup.removed,
			backlog: Number(cleanup.backlog),
		};
	} finally {
		await send("close");
	}
}
