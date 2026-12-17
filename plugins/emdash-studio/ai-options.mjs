// Token settings come from the selected model's schema and Cloudflare's
// defaults; Studio does not impose per-task completion budgets.
export const testLifetime = 24 * 60 * 60 * 1000;
export const tasks = ["assistant", "post", "theme"];
export const defaults = { enabled: true, model: null, overrides: {}, parameters: {} };

// Studio accepts only these settings, within the intersection of these bounds
// and Cloudflare's schema.
export const numericControls = {
	temperature: ["Temperature", 0, 1],
	top_p: ["Top-p", 0.01, 1],
	max_tokens: ["Maximum tokens", 1, Number.MAX_SAFE_INTEGER, true],
	top_k: ["Top-k", 1, 1000, true],
	seed: ["Seed", 0, Number.MAX_SAFE_INTEGER, true],
	frequency_penalty: ["Frequency penalty", -2, 2],
	presence_penalty: ["Presence penalty", -2, 2],
	repetition_penalty: ["Repetition penalty", 0, 2],
};
export const efforts = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
export const tuningKeys = [...Object.keys(numericControls), "reasoning_effort"];
export function controlBounds(model, key) {
	const [, low, high] = numericControls[key];
	const [min, max] = model?.ranges?.[key] ?? [low, high];
	return [Math.max(low, min), Math.min(high, max)];
}

export function tokenLimit(model, parameters = {}) {
	const [min, max] = controlBounds(model, "max_tokens");
	const configured = parameters.max_tokens ?? model?.capabilities?.defaults?.max_tokens;
	if (!Number.isFinite(configured)) return undefined;
	return Math.min(max, Math.max(min, configured));
}

export function tuningProblem(model, parameters) {
	for (const [key, value] of Object.entries(parameters ?? {})) {
		if (!model.controls.includes(key)) return "This model does not support the selected controls.";
		if (key === "reasoning_effort") {
			if (!model.capabilities?.reasoning?.choices.includes(value)) return "Choose a supported reasoning level.";
			continue;
		}
		const [min, max] = controlBounds(model, key);
		if (!Number.isFinite(value) || value < min || value > max || (numericControls[key][3] && !Number.isInteger(value)))
			return "A control is outside the model's supported range.";
	}
	return null;
}

// Only normalized request fields participate. Never persist raw schemas or prompts.
export function contractKey(model) {
	if (!model?.capabilities && !model?.ranges) return undefined;
	const { format, tokens, reasoning } = model.capabilities ?? {};
	const fields = [format, tokens, reasoning, model.controls, model.ranges, tokenLimit(model)];
	return JSON.stringify(fields);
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

export function matchesCheck(check, source, model, parameters, contract, themePolicy) {
	const expectedActions = themePolicy?.allowActions === true;
	const expectedNight = themePolicy?.allowNight === true;
	const checkedActions = check?.themePolicy?.allowActions === true;
	const checkedNight = check?.themePolicy?.allowNight === true;
	return (
		check?.model === model &&
		check.source === source &&
		check.contract === contract &&
		checkedActions === expectedActions &&
		checkedNight === expectedNight &&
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
