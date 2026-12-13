export const limits = { assistant: 48, post: 2304, theme: 256 };
export const testLifetime = 24 * 60 * 60 * 1000;
export const tasks = Object.keys(limits);
export const defaults = { enabled: true, model: null, overrides: {}, parameters: {} };

export function resolveModels(siteModel, value) {
	return Object.fromEntries(tasks.map((task) => [task, value.overrides[task] ?? value.model ?? siteModel]));
}

export function sameParameters(a, b) {
	return ["temperature", "top_p", "max_tokens"].every((key) => a?.[key] === b?.[key]);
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

export function matchesCheck(check, source, model, parameters) {
	return (
		check?.model === model &&
		check.source === source &&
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
