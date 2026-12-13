// Completion limits include reasoning tokens. Keep the short task budgets for
// models without reasoning, and when the editor explicitly turns it off.
const standard = { assistant: 48, post: 2304, theme: 256 };
const reasoningLimit = 2048;
export const limits = { assistant: reasoningLimit, post: standard.post, theme: reasoningLimit };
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
export function taskLimit(model, task) {
	return (model?.capabilities?.reasoning ? limits : standard)[task];
}
export function controlBounds(model, key, task) {
	const [, low, high] = numericControls[key];
	const [min, max] = model.ranges?.[key] ?? [low, high];
	return [Math.max(low, min), Math.min(key === "max_tokens" ? taskLimit(model, task) : high, max)];
}

export function tokenLimit(model, task, parameters = {}, sample = false) {
	const reasoning = model?.capabilities?.reasoning && parameters.reasoning_effort !== "none";
	const [min, max] = controlBounds(model, "max_tokens", task);
	const automatic = Math.max(min, reasoning ? limits[task] : standard[task]);
	const sampleMax = reasoning ? reasoningLimit : 256;
	return Math.min(max, parameters.max_tokens ?? automatic, sample ? sampleMax : Infinity);
}

export function tuningProblem(model, task, parameters) {
	if (task && model.ranges?.max_tokens?.[0] > taskLimit(model, task))
		return "This model requires more tokens than this task allows.";
	for (const [key, value] of Object.entries(parameters ?? {})) {
		if (!model.controls.includes(key)) return "This model does not support the selected controls.";
		if (key === "reasoning_effort") {
			if (!model.capabilities?.reasoning?.choices.includes(value)) return "Choose a supported reasoning level.";
			continue;
		}
		const [min, max] = controlBounds(model, key, task);
		if (!Number.isFinite(value) || value < min || value > max || (numericControls[key][3] && !Number.isInteger(value)))
			return "A control is outside the model's supported range.";
	}
	return null;
}

// Only normalized request fields participate. Never persist raw schemas or prompts.
export function contractKey(model, task) {
	if (!model?.capabilities && !model?.ranges) return undefined;
	const { format, tokens, reasoning } = model.capabilities ?? {};
	const fields = [format, tokens, reasoning, model.controls, model.ranges];
	if (reasoning) fields.push(tokenLimit(model, task, {}, true));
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
