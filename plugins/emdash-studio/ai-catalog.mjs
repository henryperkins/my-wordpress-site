import { limits } from "./ai-options.mjs";
import { modelName } from "./ai-preferences.mjs";
import { jsonModels, modelControls } from "./ai-compat.mjs";
import { AbilityError } from "./registry.mjs";

const clean = (value, limit = 200) => (typeof value === "string" ? value.slice(0, limit) : "");

function normalize(item) {
	const name = clean(item?.name, 512);
	if (!name) return null;
	const task = clean(item.task?.name ?? item.task) || "Other";
	const tags = Array.isArray(item.tags)
		? item.tags
				.map((tag) => clean(tag, 64))
				.filter(Boolean)
				.slice(0, 16)
		: [];
	const props = Array.isArray(item.properties) ? item.properties : [];
	const property = (key) => clean(props.find((p) => p?.property_id === key)?.value);
	const sunset = property("deprecation_date") || clean(item.deprecation_date);
	const retirement = Date.parse(sunset);
	const retired =
		(Number.isFinite(retirement) && retirement <= Date.now()) ||
		item.deprecated === true ||
		tags.some((tag) => /^(deprecated|retired)$/i.test(tag)) ||
		property("deprecated") === "true";
	const text =
		/^(text[ -]generation|chat|text-to-text|multimodal|vision-language)$/i.test(task) ||
		(/^image-to-text$/i.test(task) && tags.some((tag) => /^(chat|multimodal|vision-language)$/i.test(tag)));
	const known = jsonModels.has(name) || tags.some((tag) => /^json[ -]?mode$/i.test(tag));
	const support = retired
		? "retired"
		: !modelName.safeParse(name).success || !text
			? "unsupported"
			: known
				? "supported"
				: "test";
	return {
		name,
		task,
		support,
		tags,
		author: clean(item.author) || property("author") || name.split("/").at(-2) || "",
		description: clean(item.description, 500),
		requiresPaidAccess: props.some(
			(p) => p?.property_id === "require_workers_paid" && (p.value === "true" || p.value === true),
		),
		price: property("price") || property("pricing") || clean(item.price),
		sunset: Number.isFinite(retirement) ? sunset : "",
		// Known profiles use Cloudflare's model schemas or the installed binding types.
		controls: modelControls(name),
	};
}

export function catalogService() {
	// Per-plugin, per-isolate cache. No user credentials or raw provider objects.
	let cached;
	return async function catalog(ai, refresh = false) {
		const source = ai?.source === "rest" ? "rest" : "binding";
		const previous = cached?.source === source ? cached : null;
		if (!refresh && ai?.models && previous && !previous.stale && Date.now() - previous.updated < 3600000)
			return previous;
		const byName = new Map();
		let issue = null;
		if (!ai?.models) issue = "offline";
		else {
			try {
				const size = 100;
				for (let page = 1; page <= 32; page++) {
					const items = await ai.models({ page, per_page: size });
					if (!Array.isArray(items)) throw new Error();
					const before = byName.size;
					for (const item of items) {
						const row = normalize(item);
						if (row) byName.set(row.name, row);
					}
					if (items.length < size) break;
					if (byName.size === before || page === 32) {
						issue = "partial";
						break;
					}
				}
			} catch (error) {
				issue = [401, 403].includes(error?.status) ? "denied" : "unavailable";
			}
		}
		if (!byName.size && !issue) issue = "empty";
		if (issue && previous) {
			cached = { ...previous, issue, stale: true };
			return cached;
		}
		const result = {
			source,
			models: [...byName.values()],
			updated: byName.size ? Date.now() : null,
			issue,
			stale: false,
		};
		if (!issue) cached = result;
		return result;
	};
}

// Prefer verified binding profiles. For previously unseen models, inspect only the
// selected name, and only return controls described for structured message input.
const details = new WeakMap();

function controlRanges(schema) {
	const input = schema?.input;
	const variants = input?.oneOf ?? input?.anyOf ?? [input];
	if (!Array.isArray(variants)) return {};
	const fields = variants.find(
		(branch) => branch?.properties?.messages && branch.properties.response_format,
	)?.properties;
	const ranges = {};
	for (const key of ["temperature", "top_p", "max_tokens"]) {
		const field = fields?.[key];
		if (!field || !["integer", "number"].includes(field.type)) continue;
		if (field.type === "integer" && key !== "max_tokens") continue;
		if (["enum", "const", "exclusiveMinimum", "exclusiveMaximum", "multipleOf"].some((k) => k in field)) continue;
		const min = field.minimum ?? 0;
		const max = field.maximum ?? (key === "max_tokens" ? limits.post : 1);
		if (Number.isFinite(min) && Number.isFinite(max) && min <= max) ranges[key] = [min, max];
	}
	return ranges;
}

async function inspect(ai, model) {
	if (model.controls.length || !ai?.schema) return model;
	const cached = details.get(model);
	if (cached) return cached;
	try {
		const ranges = controlRanges(await ai.schema(model.name));
		const result = { ...model, controls: Object.keys(ranges), ranges };
		details.set(model, result);
		return result;
	} catch {
		// Missing schema access does not prevent testing an untuned assignment.
		return model;
	}
}

export async function checkModel(ai, catalog, name, parameters, readSchema = false) {
	if (catalog.stale || !catalog.models.length)
		throw new AbilityError("Refresh the Workers AI catalog before changing models.", 503);
	const row = catalog.models.find((model) => model.name === name);
	if (!row || !["supported", "test"].includes(row.support))
		throw new AbilityError("Choose a current Workers AI text model.");
	const values = Object.entries(parameters ?? {});
	const model = readSchema || values.length ? await inspect(ai, row) : row;
	for (const [key, value] of values) {
		if (!model.controls.includes(key)) throw new AbilityError("This model does not support the selected controls.");
		const range = model.ranges?.[key];
		if (range && (value < range[0] || value > range[1]))
			throw new AbilityError("A control is outside the model's supported range.");
	}
	return model;
}
