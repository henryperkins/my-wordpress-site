import { workflowRequest } from "./workflow-client.mjs";

export const plural = (n, one, many = one + "s") => n.toLocaleString("en-US") + " " + (n === 1 ? one : many);

// The one next step for shared AI, worked out from what the server already knows.
export function aiState(ai, error) {
	if (!ai) return error ? "unreachable" : "checking";
	if (ai.switchedOff) return "off";
	if (ai.activeModel) return "on";
	if (ai.canActivate) return "tested";
	// Only the administrator who ran a test can use its result.
	if (ai.state === "tested") return "theirs";
	if (!ai.provider) return "missing";
	if (!ai.ready) return "attention";
	return ai.defaultModel || ai.candidate ? "untested" : "choose";
}

export const aiText = {
	checking: "Checking…",
	unreachable: "Couldn’t check",
	off: "Turned off for this site",
	on: "On",
	tested: "Tested, not turned on yet",
	theirs: "Tested by another administrator, not turned on yet",
	missing: "Not connected",
	attention: "Needs attention",
	untested: "Not tested yet",
	choose: "No model chosen yet",
};

// Whether there can be background runs to manage. They can outlive the last registered workflow.
export const hasRuns = (access) => !!(access.workflows || access.runs);
// Runs live in their own store. While it still answers, their owner can list, stop and delete them.
export const canListRuns = (info) => Number.isSafeInteger(info?.revision);
// During a runner outage the server hides what stored runs contain.
export const runsHidden = (info) => canListRuns(info) && info.status !== "detected";

export function backgroundState(info, error) {
	if (!info) return error ? "unreachable" : "checking";
	if (info.ready) return "ready";
	if (info.status === "detected") return !info.maintenanceHealthy ? "overdue" : info.testedAt ? "off" : "untested";
	if (canListRuns(info)) {
		const lacking = info.services?.filter((service) => service.status !== "detected") ?? [];
		return lacking.length === 1 && lacking[0].id === "definitions" ? "empty" : "unavailable";
	}
	return info.status === "unknown" ? "unreachable" : info.reason ? "unfinished" : "missing";
}

export const backgroundText = {
	checking: "Checking…",
	unreachable: "Couldn’t check",
	ready: "On",
	off: "Tested, not turned on",
	untested: "Not tested yet",
	overdue: "Paused, maintenance is overdue",
	unavailable: "Not available right now",
	empty: "No workflows registered now",
	unfinished: "Setup isn’t finished",
	missing: "Not set up",
};

// The server hands out twenty runs at a time. Stop after a hundred and say there are more.
export async function readRuns(signal, cursor, pages = 5) {
	const items = [];
	for (let page = 0; page < pages; page++) {
		const next = await workflowRequest("list", cursor ? { cursor } : {}, signal);
		items.push(...next.items);
		cursor = next.cursor;
		if (!cursor || signal?.aborted) break;
	}
	return { items, cursor: cursor ?? null };
}
