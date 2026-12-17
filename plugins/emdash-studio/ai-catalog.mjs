import { catalogReasoning, fromCatalog, fromSchema } from "./ai-capabilities.mjs";
import { tuningProblem } from "./ai-options.mjs";
import { modelName } from "./ai-preferences.mjs";
import { jsonModels, fallbackProfile } from "./ai-compat.mjs";
import { AbilityError } from "./registry.mjs";

const clean = (value, limit = 200) => (typeof value === "string" ? value.slice(0, limit) : "");

function priceText(value) {
	const entries = Array.isArray(value) ? value : [value];
	return entries
		.slice(0, 4)
		.map((entry) => {
			if (typeof entry === "string") return clean(entry, 120);
			if (!entry || typeof entry !== "object") return "";
			const currency = clean(entry.currency, 16);
			const amount =
				typeof entry.price === "number" && Number.isFinite(entry.price)
					? String(entry.price)
					: clean(entry.price, 32);
			const unit = clean(entry.unit, 80);
			return [currency, amount, unit].filter(Boolean).join(" ");
		})
		.filter(Boolean)
		.join(" · ")
		.slice(0, 200);
}

const reasoningMetadata = new WeakMap();

function normalize(item, canInspect) {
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
	const rawProperty = (key) => props.find((p) => p?.property_id === key)?.value;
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
		price: priceText(rawProperty("price")) || priceText(rawProperty("pricing")) || priceText(item.price),
		sunset: Number.isFinite(retirement) ? sunset : "",
		contextWindow: Number.isSafeInteger(contextWindow) && contextWindow > 0 ? contextWindow : undefined,
		vision: flag("vision"),
		tools: flag("function_calling"),
		...fromCatalog(metadata, fallbackProfile(name, canInspect)),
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
		if (refresh) profileCaches.delete(catalog);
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
						const row = normalize(item, typeof ai.schema === "function");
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
		if (!issue) {
			cached = result;
			profileCaches.delete(catalog);
		}
		return result;
	};
}

// Rows belong to one catalog snapshot. Refresh and expiry replace the rows,
// so a different binding or a new schema cannot reuse old capability data.
const details = new WeakMap();
const profileCaches = new WeakMap();

function cacheFor(key) {
	if (!key || (typeof key !== "object" && typeof key !== "function")) return null;
	let cache = profileCaches.get(key);
	if (!cache) {
		cache = new Map();
		profileCaches.set(key, cache);
	}
	return cache;
}

async function inspect(ai, model) {
	if (!ai?.schema) return model;
	const cached = details.get(model);
	if (cached) return cached;
	try {
		const info = fromSchema(await ai.schema(model.name), reasoningMetadata.get(model), model.capabilities);
		if (!info) return model;
		const result = { ...model, capabilities: undefined, ...info, schemaFound: true };
		details.set(model, result);
		return result;
	} catch {
		return model;
	}
}

async function inspectUnlisted(ai, name, catalog) {
	if (typeof ai?.schema !== "function") return null;
	const cache = cacheFor(typeof catalog === "function" ? catalog : ai);
	const now = Date.now();
	if (cache) {
		const cached = cache.get(name);
		if (cached && now - cached.at < 3600000) return cached.profile;
		if (cached) cache.delete(name);
	}
	try {
		const fallback = fallbackProfile(name, true);
		const info = fromSchema(await ai.schema(name), undefined, fallback.capabilities);
		if (!info) return null;
		const profile = { name, support: "test", ...fallback, capabilities: undefined, ...info, schemaFound: true };
		cache?.set(name, { profile, at: Date.now() });
		return profile;
	} catch {
		return null;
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

export async function checkModel(ai, catalog, name, parameters) {
	const model = await inspectModel(ai, catalog, name);
	return validateProfile(model, parameters);
}

function validateProfile(model, parameters) {
	if (model.capabilities?.format === "unsupported")
		throw new AbilityError("This model does not accept Studio’s text requests.");
	const problem = tuningProblem(model, parameters);
	if (problem) throw new AbilityError(problem);
	return model;
}

export async function requestProfile(ai, options) {
	if (options.profile) return options.profile;
	const listing = ai?.models && options.catalog ? await options.catalog(ai) : null;
	const row = listing?.models.find((model) => model.name === options.model);
	if (row) {
		if (!["supported", "test"].includes(row.support))
			throw new AbilityError("Choose a current Workers AI text model.");
		return validateProfile(await inspect(ai, row), options.parameters);
	}
	const direct = await inspectUnlisted(ai, options.model, options.catalog);
	if (direct) return validateProfile(direct, options.parameters);
	return validateProfile(fallbackProfile(options.model, typeof ai?.schema === "function"), options.parameters);
}
