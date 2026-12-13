export const limits = { assistant: 48, post: 2304, theme: 256 };
export const testLifetime = 24 * 60 * 60 * 1000;
export const tasks = Object.keys(limits);
export const defaults = { enabled: true, model: null, overrides: {}, parameters: {} };

// Studio accepts only these settings, within the intersection of these bounds
// and Cloudflare's schema. Token budgets are also limited per task.
export const numericControls = {
	temperature: ["Temperature", 0, 1],
	top_p: ["Top-p", 0.01, 1],
	max_tokens: ["Maximum tokens", 32, limits.post, true],
	top_k: ["Top-k", 1, 1000, true],
	seed: ["Seed", 0, Number.MAX_SAFE_INTEGER, true],
	frequency_penalty: ["Frequency penalty", -2, 2],
	presence_penalty: ["Presence penalty", -2, 2],
	repetition_penalty: ["Repetition penalty", 0, 2],
};
export const efforts = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
export const tuningKeys = [...Object.keys(numericControls), "reasoning_effort"];
export function controlBounds(model, key, task) {
	const [, low, high] = numericControls[key];
	const [min, max] = model.ranges?.[key] ?? [low, high];
	return [Math.max(low, min), Math.min(key === "max_tokens" ? limits[task] : high, max)];
}

// Only normalized request fields participate. Never persist raw schemas or prompts.
export function contractKey(model) {
	if (!model?.capabilities && !model?.ranges) return undefined;
	const { format, tokens, reasoning } = model.capabilities ?? {};
	return JSON.stringify([format, tokens, reasoning, model.controls, model.ranges]);
}

export function resolveModels(siteModel, value) {
	return Object.fromEntries(tasks.map((task) => [task, value.overrides[task] ?? value.model ?? siteModel]));
}

export function sameParameters(a, b) {
	return tuningKeys.every((key) => a?.[key] === b?.[key]);
}

export function sameSettings(a, b) {
	return (
		a.model === b.model &&
		a.enabled === b.enabled &&
		tasks.every(
			(task) => a.overrides[task] === b.overrides[task] && sameParameters(a.parameters[task], b.parameters[task]),
		)
	);
}

export function matchesCheck(check, source, model, parameters, contract) {
	return (
		check?.model === model &&
		check.source === source &&
		check.contract === contract &&
		Date.now() - check.at < testLifetime &&
		sameParameters(check.parameters, parameters)
	);
}

export function changedTasks(siteModel, previous, next) {
	const before = resolveModels(siteModel, previous);
	const after = resolveModels(siteModel, next);
	return tasks.filter(
		(task) => before[task] !== after[task] || !sameParameters(previous.parameters[task], next.parameters[task]),
	);
}
