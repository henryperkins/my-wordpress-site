// Rules for the runs shown until you leave Model Studio. This list lives in memory only.
export const visitLimit = 20;

const about = ["kind", "name", "version", "label", "origin", "where", "mode", "example", "input", "against", "ai"];
const finished = ["state", "result", "trace", "meta", "error"];
const facts = ["runId", "mode", "transport", "elapsed", "stages", "validation", "usage", "extensionVersion", "contractVersion"];
const pick = (source, keys) =>
	Object.fromEntries(keys.filter((key) => source?.[key] !== undefined).map((key) => [key, source[key]]));

export function openEntry(list, entry) {
	// A stored run is read from the server every time, so it's never copied here.
	if (!["ability", "workflow"].includes(entry.kind)) throw new TypeError("Only immediate runs belong in this visit.");
	return [{ ...pick(entry, about), id: entry.id, state: "running", at: entry.at ?? Date.now() }, ...list].slice(0, visitLimit);
}

// Name every field that may stay. A review, receipt or key can't slip in with a response.
export function closeEntry(list, id, outcome) {
	if (!list.some((entry) => entry.id === id && entry.state === "running")) return list;
	const { meta, ...rest } = pick(outcome, finished);
	return list.map((entry) =>
		entry.id === id ? { ...entry, ...rest, ...(meta && { meta: pick(meta, facts) }) } : entry,
	);
}

export const dropEntry = (list, id) => list.filter((entry) => entry.id !== id);
// A run still on its way stays. Its answer may already be paid for.
export const clearFinished = (list) => list.filter((entry) => entry.state === "running");
