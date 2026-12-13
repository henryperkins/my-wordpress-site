import { catalogReasoning, fromCatalog, fromSchema } from "./ai-capabilities.mjs";
import { controlBounds, limits } from "./ai-options.mjs";
import { modelName } from "./ai-preferences.mjs";
import { jsonModels, fallbackProfile } from "./ai-compat.mjs";
import { AbilityError } from "./registry.mjs";

const clean = (value, limit = 200) => (typeof value === "string" ? value.slice(0, limit) : "");

const reasoningMetadata = new WeakMap();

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
	const flag = (key) => props.some((p) => p?.property_id === key && [true, "true"].includes(p.value));
	const known = jsonModels.has(name) || flag("json_mode") || tags.some((tag) => /^json[ -]?mode$/i.test(tag));
	const support = retired
		? "retired"
		: !modelName.safeParse(name).success || !text || tags.some((tag) => /^moderation$/i.test(tag))
			? "unsupported"
			: known
				? "supported"
				: "test";
	const metadata = catalogReasoning(props);
	const contextWindow = Number(props.find((p) => p?.property_id === "context_window")?.value);
	const row = {
		name,
		task,
		support,
		tags,
		author: clean(item.author) || property("author") || name.split("/").at(-2) || "",
		description: clean(item.description, 500),
		requiresPaidAccess: flag("require_workers_paid"),
		price: property("price") || property("pricing") || clean(item.price),
		sunset: Number.isFinite(retirement) ? sunset : "",
		contextWindow: Number.isSafeInteger(contextWindow) && contextWindow > 0 ? contextWindow : undefined,
		vision: flag("vision"),
		tools: flag("function_calling"),
		...fromCatalog(metadata, fallbackProfile(name)),
	};
	reasoningMetadata.set(row, metadata);
	return row;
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

// Rows belong to one catalog snapshot. Refresh and expiry replace the rows,
// so a different binding or a new schema cannot reuse old capability data.
const details = new WeakMap();

async function inspect(ai, model) {
	if (!ai?.schema) return model;
	const cached = details.get(model);
	if (cached) return cached;
	try {
		const info = fromSchema(await ai.schema(model.name), reasoningMetadata.get(model));
		if (!info) return model;
		const result = { ...model, capabilities: undefined, ...info, schemaFound: true };
		details.set(model, result);
		return result;
	} catch {
		return model;
	}
}

export async function inspectModel(ai, catalog, name) {
	if (catalog.stale || !catalog.models.length)
		throw new AbilityError("Refresh the Workers AI catalog before changing models.", 503);
	const row = catalog.models.find((m) => m.name === name);
	if (!row || !["supported", "test"].includes(row.support))
		throw new AbilityError("Choose a current Workers AI text model.");
	return inspect(ai, row);
}

export async function checkModel(ai, catalog, name, parameters, task) {
	const model = await inspectModel(ai, catalog, name);
	return validateProfile(model, parameters, task);
}

function validateProfile(model, parameters, task) {
	if (model.capabilities?.format === "unsupported")
		throw new AbilityError("This model does not accept Studio’s text requests.");
	if (task && model.ranges?.max_tokens?.[0] > limits[task])
		throw new AbilityError("This model requires more tokens than this task allows.");
	for (const [key, value] of Object.entries(parameters ?? {})) {
		if (!model.controls.includes(key)) throw new AbilityError("This model does not support the selected controls.");
		if (key === "reasoning_effort") {
			if (!model.capabilities?.reasoning?.choices.includes(value))
				throw new AbilityError("Choose a supported reasoning level.");
			continue;
		}
		const [min, max] = controlBounds(model, key, task);
		if (value < min || value > max) throw new AbilityError("A control is outside the model's supported range.");
	}
	return model;
}

export async function requestProfile(ai, options, task) {
	if (options.profile) return options.profile;
	const listing = ai?.models && options.catalog ? await options.catalog(ai) : null;
	if (!listing?.models.length) return validateProfile(fallbackProfile(options.model), options.parameters, task);
	return checkModel(ai, listing, options.model, options.parameters, task);
}
