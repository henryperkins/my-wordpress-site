import { fieldLabel, titleCase } from "./answer-text.mjs";

// What went wrong and what to do about it. The code itself stays with the diagnostics.
const groups = {
	text: {
		codes: ["INVALID_INPUT"],
		text: "Something in the text or options doesn’t fit what this needs.",
		next: "Check what you entered and run it again.",
	},
	size: {
		codes: ["TOO_LARGE"],
		text: "There’s more text here than this can take.",
		next: "Shorten it and run it again.",
	},
	answer: {
		codes: ["INVALID_OUTPUT"],
		text: "The AI’s answer came back in a form this can’t use. You may have been charged.",
		next: "Review and try again. If it keeps happening, choose a different model in Settings.",
	},
	incomplete: {
		codes: ["INCOMPLETE"],
		text: "The AI stopped before it finished its answer. You may have been charged.",
		next: "Try shorter text, or choose a different model in Settings.",
	},
	refused: {
		codes: ["REFUSED"],
		text: "The AI declined to answer this. You may have been charged.",
		next: "Change the text and review it again.",
	},
	unavailable: {
		codes: ["PROVIDER_UNAVAILABLE", "PROVIDER_FAILED"],
		text: "The AI service couldn’t answer just now.",
		next: "Try again in a few minutes. If it still fails, check the connection in Settings.",
	},
	slow: {
		codes: ["TIMEOUT"],
		text: "The AI service took too long to answer. You may have been charged.",
		next: "Try again later, or with shorter text.",
	},
	busy: {
		codes: ["RATE_LIMITED"],
		text: "The AI service is busy, or your account has reached its quota.",
		next: "Wait a few minutes and try again.",
	},
	offline: {
		codes: ["NETWORK_ERROR"],
		text: "This page couldn’t reach your site, so it’s not clear whether the request arrived.",
		next: "Check your connection. For background runs, look in Runs before starting again.",
	},
	limit: {
		codes: ["BUDGET_EXCEEDED"],
		text: "The run reached the limits you set for it.",
		next: "Start again with higher limits, or approve each AI step yourself.",
	},
	unlimited: {
		codes: ["LIMIT_UNSUPPORTED"],
		text: "This model or connection can’t enforce the limits you set, so nothing was sent.",
		next: "Choose the run that asks you each time.",
	},
	storage: {
		codes: ["STORAGE_LIMIT"],
		text: "The run’s text and results grew larger than a stored run can hold.",
		next: "Try it with shorter text.",
	},
	access: {
		codes: ["PERMISSION_DENIED", "INSUFFICIENT_PERMISSIONS", "INSUFFICIENT_SCOPE", "ORIGIN_DENIED"],
		text: "This wasn’t allowed. Either your account can’t do it, or it doesn’t accept what you entered.",
		next: "Change what you entered, or ask an administrator to check your role.",
	},
	off: {
		codes: ["POLICY_DENIED"],
		text: "Shared AI is off, or a rule set by your site’s host stopped this request.",
		next: "Check shared AI in Settings. If it’s on, ask whoever hosts your site.",
	},
	changed: {
		codes: ["PLAN_CHANGED", "POLICY_CHANGED", "CLIENT_INCOMPATIBLE"],
		text: "This workflow, its limits or its setup changed after the run started.",
		next: "Copy anything you’ve typed, because reloading clears it. Then reload the page and start a new run.",
		clears: true,
	},
	retired: {
		codes: ["MODEL_RETIRED"],
		text: "The AI model this uses isn’t available any more.",
		next: "Choose and test another model in Settings.",
	},
	untested: {
		codes: ["TEST_REQUIRED"],
		text: "This connection needs a successful test before it can be turned on.",
		next: "Run the test in Settings first.",
	},
	stale: {
		codes: ["REVIEW_CHANGED"],
		text: "The text, model or settings changed after you reviewed this, so nothing was sent.",
		next: "Review it again.",
	},
	unchecked: {
		codes: ["ACCESS_UNCHECKED"],
		text: "Your access couldn’t be checked, so nothing was sent.",
		next: "Your text is still here. Try again.",
	},
	conflict: {
		codes: ["START_CONFLICT", "SWEEP_CONFLICT", "PROBE_BUSY"],
		text: "Something else changed this at the same moment.",
		next: "Wait a moment, refresh and try again.",
	},
	runner: {
		codes: ["DURABLE_UNAVAILABLE", "MAINTENANCE_STALE", "MAINTENANCE_FAILED", "PROBE_FAILED"],
		text: "Background runs aren’t available right now.",
		next: "Check Background runs in Settings. Test runs still work.",
	},
	stopped: {
		codes: ["RUNNER_STOPPED", "CLAIM_STRANDED"],
		text: "The background runner stopped before this run could finish.",
		next: "Start a new run with the same text.",
	},
	expired: {
		codes: ["WAIT_EXHAUSTED"],
		text: "The run waited too long for approval.",
		next: "Start a new run with the same text.",
	},
	step: {
		codes: [],
		text: "What this step was given doesn’t fit what it needs.",
		next: "Try different text. If it keeps happening, tell the developer.",
	},
	missing: {
		codes: ["NOT_FOUND"],
		text: "This isn’t here any more. It may have been deleted, or its 24 hours are up.",
		next: "Go back to the list and choose another.",
	},
	unknown: {
		codes: ["OUTCOME_UNKNOWN"],
		text: "The request was sent, but no answer came back. It may have been billed.",
		next: "Check your AI provider’s records before running it again. It’s never retried for you.",
	},
	canceled: {
		codes: ["ABORTED"],
		text: "You stopped this. If it had already been sent, it may still be billed.",
		next: "Run it again when you’re ready.",
	},
	example: {
		codes: ["MISSING_FIXTURE"],
		text: "This has no saved example to show, so it can’t do a test run.",
		next: "Its developer can add one.",
	},
	developer: {
		codes: [
			"EXTENSION_FAILED",
			"MAPPING_FAILED",
			"PROJECTION_FAILED",
			"INVALID_PREDICATE",
			"INVALID_CONTROL",
			"INVALID_MODE",
			"WORKFLOW_FAILED",
		],
		text: "Something in the code behind this failed.",
		tell: true,
	},
	studio: {
		codes: ["STUDIO_FAILED", "ABILITY_ERROR", "REQUEST_FAILED", "INVALID_CURSOR"],
		text: "Model Studio couldn’t finish this request.",
		next: "Try again.",
		tell: true,
	},
};
const byCode = new Map(Object.values(groups).flatMap((group) => group.codes.map((code) => [code, group])));
// Where someone can copy the facts a developer needs, if anywhere.
const facts = {
	below: "copy the diagnostics below and send them",
	run: "open this run, copy its diagnostics and send them",
};

// `ai` says whether a model answered this. Without one, a bad answer is the code's fault and costs nothing.
// `step` means a workflow's own step was refused what an earlier one passed on.
export function explainFailure(code, { origin, ai = true, step = false, diagnostics } = {}) {
	const known = byCode.get(code);
	const group =
		code === "INVALID_OUTPUT" && !ai ? groups.developer : code === "INVALID_INPUT" && step ? groups.step : (known ?? groups.studio);
	const own = group === groups.studio;
	const send =
		(facts[diagnostics] ?? "send the code below") +
		" to " +
		(own ? "whoever looks after your site" : "the developer of " + (origin ?? "this extension"));
	return {
		known: !!known,
		text: group.text,
		next: !group.tell
			? group.next
			: own
				? group.next + " If it keeps happening, " + send + "."
				: send.slice(0, 1).toUpperCase() + send.slice(1) + ".",
		clears: !!group.clears,
		// Nothing else on the page names what happened.
		code: !known || (group.tell && !diagnostics) ? (code ?? null) : null,
	};
}

// A step can be skipped while another one still calls AI, so read the whole run.
export function aiUse(manifest, trace) {
	const models = new Set(manifest.steps.filter((step) => step.kind === "model").map((step) => step.id));
	const entries = (trace?.steps ?? []).filter((entry) => models.has(entry.id) && entry.status !== "skipped");
	const sent = (entry) =>
		!entry.fixture &&
		(entry.delivery ? entry.delivery !== "not_sent" : entry.status === "passed" || (entry.attempts ?? 0) > 0);
	if (entries.some(sent)) return "real";
	return entries.some((entry) => entry.fixture) ? "saved" : "none";
}

// Where each step got to. The simple list and the developer timeline both read this.
export function stepStates(manifest, trace) {
	const entries = trace?.steps ?? [];
	return manifest.steps.map((step, index) => {
		const prepared = trace?.prepared?.id === step.id ? trace.prepared : null;
		const entry = entries.find((item) => item.id === step.id) ?? prepared;
		const current = trace?.stepId === step.id;
		const status =
			entry && entry.status !== "prepared"
				? entry.status
				: current
					? trace.state
					: trace && ended(trace.state)
						? "not_run"
						: "pending";
		return { step, index, entry, current, status };
	});
}

const stepWords = {
	passed: "Done",
	fixture: "Saved example",
	skipped: "Skipped",
	failed: "Didn’t finish",
	outcome_unknown: "Not sure",
	not_run: "Not reached",
	pending: "Not started",
	starting: "Starting",
	running: "Running",
	waiting_review: "Waiting for you",
	ready_to_send: "Sending to AI",
	dispatching: "Waiting for the AI",
	canceled: "Stopped",
	expired: "Expired",
};
export const stepWord = (status) => stepWords[status] ?? titleCase(status);

export const modeWords = {
	mock: "Test run",
	local: "Run without AI",
	reviewed: "Real run, asks each time",
	unattended: "Real run, within limits",
	example: "Example answer",
	live: "Real run",
};

export const stepText = (step, abilities = []) =>
	step.summary ?? abilities.find((item) => item.name === step.ability)?.description ?? step.label;
export const skipText = (step) => step.skipReason ?? "Not needed this time.";

const states = {
	starting: "Starting",
	running: "Running",
	waiting_review: "Waiting for you",
	ready_to_send: "Sending to AI",
	dispatching: "Waiting for the AI’s answer",
	succeeded: "Finished",
	failed: "Didn’t finish",
	canceled: "Stopped by you",
	expired: "Expired",
	outcome_unknown: "Not sure if it finished",
};
export const stateText = (state) => states[state] ?? titleCase(state ?? "Unknown");
export const ended = (state) => ["succeeded", "failed", "canceled", "expired", "outcome_unknown"].includes(state);

const count = (value) => value.toLocaleString("en-US");
function limits(type) {
	const [low, high, unit] =
		type.type === "string"
			? [type.minLength, type.maxLength, " characters"]
			: type.type === "array"
				? [type.minItems, type.maxItems, " items"]
				: [type.minimum, Math.abs(type.maximum) > 1e12 ? undefined : type.maximum, ""];
	const from = low > (unit ? 1 : -1e12) ? low : undefined;
	if (from !== undefined && high !== undefined)
		return unit ? count(from) + " to " + count(high) + unit : "from " + count(from) + " to " + count(high);
	if (from !== undefined) return "at least " + count(from) + unit;
	return high !== undefined ? "up to " + count(high) + unit : "";
}

// Written under a box: "20 to 16,000 characters."
export function inputLimit(type) {
	const text = type.enum || type.type === "boolean" ? "" : limits(type);
	return text ? text.slice(0, 1).toUpperCase() + text.slice(1) + "." : "";
}

export function inputNeeds(schema) {
	return Object.entries(schema?.properties ?? {}).map(([key, type]) => {
		const optional = !schema.required?.includes(key);
		const detail = type.enum
			? type.enum.length > 1
				? type.enum.slice(0, -1).join(", ") + " or " + type.enum.at(-1)
				: String(type.enum[0])
			: limits(type);
		const label = fieldLabel(key, type) + (optional ? ", optional" : "");
		return detail ? label + (type.enum ? ": " : ", ") + detail : label;
	});
}
