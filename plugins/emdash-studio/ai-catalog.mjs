import { bindingOrigin } from "./ai-binding.mjs";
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
		...(Number.isFinite(retirement) ? { retiresAt: retirement } : {}),
		contextWindow: Number.isSafeInteger(contextWindow) && contextWindow > 0 ? contextWindow : undefined,
		vision: flag("vision"),
		tools: flag("function_calling"),
		...fromCatalog(metadata, fallbackProfile(name, canInspect)),
	};
	reasoningMetadata.set(row, metadata);
	return row;
}

// An opaque token distinguishes two physical bindings even with identical host
// settings. Cache keys never retain a live binding or a credential.
const tokens = new WeakMap();
const owners = new WeakMap();
const caches = new WeakMap();
const lifetime = 3600000;
function connection(ai) {
	const origin = bindingOrigin(ai);
	if (!origin) return null;
	if (!tokens.has(origin)) tokens.set(origin, {});
	const { source, transport, destinationId, adapterVersion, configRevision, effectiveOptions } = origin;
	return {
		token: tokens.get(origin),
		key: JSON.stringify([source, transport, destinationId, adapterVersion, configRevision, effectiveOptions]),
	};
}

function matches(a, b) {
	return a?.token === b?.token && a?.key === b?.key;
}

function scope(key, ai) {
	const identity = connection(ai);
	let state = caches.get(key);
	if (!state || !matches(state.identity, identity)) {
		state = { identity, profiles: new Map(), sequence: 0 };
		caches.set(key, state);
	}
	return state;
}

function ownProfile(ai, identity, profile) {
	if (!matches(connection(ai), identity))
		throw new AbilityError("The Workers AI connection changed. Request a fresh profile.", 409);
	owners.set(profile, identity);
	return profile;
}

export function assertCurrent(profile) {
	if (profile?.retiresAt != null && Date.now() >= profile.retiresAt)
		throw new AbilityError("This model has retired. Choose a current Workers AI text model.", 410);
}

function currentListing(listing) {
	for (const row of listing.models) {
		if (row.retiresAt != null && row.retiresAt <= Date.now()) row.support = "retired";
	}
	return listing;
}

export function catalogService() {
	return async function catalog(ai, refresh = false) {
		const source = ai?.source === "rest" ? "rest" : "binding";
		const state = scope(catalog, ai);
		const previous = state.listing;
		if (!refresh && ai?.models && previous && !previous.stale && Date.now() - previous.updated < lifetime)
			return currentListing(previous);
		const sequence = ++state.sequence;
		if (refresh) state.profiles = new Map();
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
		const result = issue && previous ? { ...previous, issue, stale: true } : {
			source,
			models: [...byName.values()],
			updated: byName.size ? Date.now() : null,
			issue,
			stale: false,
		};
		owners.set(result, state.identity);
		// A superseded operation can finish for its own caller only.
		if (sequence === state.sequence && (!issue || previous)) {
			state.listing = result;
			if (!issue) state.profiles = new Map();
		}
		return currentListing(result);
	};
}

const details = new WeakMap();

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

async function inspectUnlisted(ai, name, cache) {
	if (typeof ai?.schema !== "function") return null;
	const now = Date.now();
	if (cache) {
		const cached = cache.get(name);
		if (cached && now - cached.at < lifetime) return cached.profile;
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
	if (!matches(owners.get(catalog), connection(ai)) || catalog.stale || !catalog.models.length)
		throw new AbilityError("Refresh the Workers AI catalog before changing models.", 503);
	const row = catalog.models.find((m) => m.name === name);
	assertCurrent(row);
	if (!row || !["supported", "test"].includes(row.support))
		throw new AbilityError("Choose a current Workers AI text model.");
	const profile = await inspect(ai, row);
	assertCurrent(profile);
	return ownProfile(ai, owners.get(catalog), profile);
}

export async function checkModel(ai, catalog, name, parameters) {
	const model = await inspectModel(ai, catalog, name);
	return validateProfile(model, parameters);
}

function validateProfile(model, parameters) {
	assertCurrent(model);
	if (model.capabilities?.format === "unsupported")
		throw new AbilityError("This model does not accept Studio’s text requests.");
	const problem = tuningProblem(model, parameters);
	if (problem) throw new AbilityError(problem);
	return model;
}

export async function requestProfile(ai, options) {
	if (options.profile) {
		const owner = owners.get(options.profile);
		if (owner) ownProfile(ai, owner, options.profile);
		assertCurrent(options.profile);
		return options.profile;
	}
	const identity = connection(ai);
	// Capture the owner before yielding. A late unlisted lookup belongs to
	// this call, even if another connection has taken over the catalog.
	const state = typeof ai?.schema === "function"
		? scope(typeof options.catalog === "function" ? options.catalog : ai, ai)
		: null;
	const pending = ai?.models && options.catalog ? options.catalog(ai) : null;
	const sequence = state?.sequence;
	const listing = await pending;
	const row = listing?.models.find((model) => model.name === options.model);
	if (row) {
		if (!["supported", "test"].includes(row.support))
			throw new AbilityError("Choose a current Workers AI text model.");
		return ownProfile(ai, identity, validateProfile(await inspect(ai, row), options.parameters));
	}
	const direct = await inspectUnlisted(ai, options.model, state?.sequence === sequence ? state?.profiles : null);
	if (direct) return ownProfile(ai, identity, validateProfile(direct, options.parameters));
	return validateProfile(fallbackProfile(options.model, typeof ai?.schema === "function"), options.parameters);
}
