import { canonical } from "./json.mjs";
import { runWorkflow } from "./workflows.mjs";

export function createClock(initial = 0) {
	let t = initial;
	return {
		now: () => t,
		advance(ms) {
			if (!Number.isSafeInteger(ms) || ms < 0) throw new TypeError("Invalid duration");
			t += ms;
		},
	};
}

export async function checkDeterminism(plan, input, options = {}) {
	const run = () => runWorkflow(plan, input, { ...options, now: () => 0 });
	const a = await run(),
		b = await run();
	if (!a.ok || canonical(a) !== canonical(b))
		throw new Error("Workflow must be deterministic and leave prior data unchanged.");
	return a;
}
