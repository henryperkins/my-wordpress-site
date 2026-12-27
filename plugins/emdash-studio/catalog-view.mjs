// What the catalog screens say about each ability, taken only from its registration.
export const filtersFrom = 8;
export const shortenFrom = 40;
export const shortLength = 5;

// Model Studio's own abilities, and whether each one uses AI. A site can register others that start with
// "studio/", so the name alone says neither.
export const ownAbilities = new Map([
	["studio/generate-post", true],
	["studio/generate-theme", true],
	["studio/suggest-excerpt", true],
	["studio/suggest-titles", true],
	["studio/suggest-page-metadata", true],
	["studio/get-theme", false],
	["studio/preview-theme", false],
	["studio/apply-theme", false],
	["studio/reset-theme", false],
]);
export const ownOrigin = { key: "studio", name: "Model Studio", note: "built in" };

// Two extensions can share a name. Given the whole catalog, this adds the ID that tells them apart.
export function originOf(item, all = []) {
	if (item.origin) return item.origin;
	if (item.extension) {
		const { extension: key, extensionName: name, extensionVersion: version } = item;
		const shared = all.some((other) => other.extensionName === name && other.extension !== key);
		return { key, name: shared ? name + " (" + key + ")" : name, note: "version " + version };
	}
	if (ownAbilities.has(item.name)) return ownOrigin;
	return { key: "this-site", name: "This site", note: "registered without an extension" };
}

export const owned = (name) => name + (name.endsWith("s") ? "’" : "’s");

// An ability registered without the SDK doesn't say whether it calls a model.
export function usesAI(item) {
	if (item.kind) return item.kind === "model";
	return ownAbilities.get(item.name) ?? null;
}

export function accessNote(permission) {
	if (permission === "plugins:manage") return "Administrators";
	if (permission === "plugins:read") return "Editors and administrators";
	return "Needs the " + permission + " permission";
}

export function filterCatalog(items, { query = "", origin = "", ai = "" } = {}) {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	return items.filter((item) => {
		const from = originOf(item);
		const text = [item.name, item.label, item.description, from.name, from.key].join(" ").toLowerCase();
		return (
			words.every((word) => text.includes(word)) &&
			(!origin || origin === from.key) &&
			(!ai || usesAI(item) === (ai === "yes"))
		);
	});
}

export function groupCatalog(items, all = items) {
	const groups = new Map();
	for (const item of items) {
		const from = originOf(item, all);
		if (!groups.has(from.key)) groups.set(from.key, { ...from, items: [] });
		groups.get(from.key).items.push(item);
	}
	// Registered work comes first. Studio's own abilities are always there, so they go last.
	const last = (key) => (key === "studio" ? 2 : key === "this-site" ? 1 : 0);
	return [...groups.values()].sort((a, b) => last(a.key) - last(b.key));
}
