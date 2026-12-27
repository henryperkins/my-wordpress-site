// The address names a place and nothing else. Text, results, run IDs and approvals stay in memory.
export const views = ["overview", "tools", "workflows", "playground", "runs", "settings"];

const moved = {
	connections: { view: "settings", page: "ai" },
	abilities: { view: "playground" },
};
const nowhere = { view: "overview", page: null, ability: null, workflow: null };
const keys = { view: "studioView", page: "studioPage", ability: "ability", workflow: "workflow" };
const previews = ["studioPreview", "previewPage"];
const slug = /^[a-z][a-z0-9-]{0,39}$/;
const registered = /^[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*$/;

export function readPlace(search) {
	const params = new URLSearchParams(search);
	const read = (key, shape) => {
		const value = params.get(keys[key]);
		return value && shape.test(value) ? value : null;
	};
	const asked = params.get(keys.view);
	const place = {
		view: views.includes(asked) ? asked : "overview",
		page: read("page", slug),
		ability: read("ability", registered),
		workflow: read("workflow", registered),
	};
	if (asked && Object.hasOwn(moved, asked)) return { ...place, ...moved[asked] };
	// Shared theme previews were made before the theme had an address of its own.
	if (!asked && previews.some((key) => params.has(key))) return { ...nowhere, view: "tools", page: "theme" };
	return place.view === "overview" ? nowhere : place;
}

export function placeSearch(search, place) {
	const next = { ...nowhere, ...place };
	const params = new URLSearchParams(search);
	for (const key of Object.values(keys)) params.delete(key);
	if (next.page !== "theme") for (const key of previews) params.delete(key);
	if (next.view !== "overview")
		for (const [field, key] of Object.entries(keys)) if (next[field]) params.set(key, next[field]);
	const text = params.toString();
	return text ? "?" + text : "";
}
