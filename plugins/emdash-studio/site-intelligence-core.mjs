// Pure phrase-review logic shared by the Site intelligence admin UI and the
// private server routes. No site content, credentials or network access here.

export const MAX_PHRASE_LENGTH = 80;
export const MAX_PHRASE_WORDS = 8;
export const MAX_PASSAGES = 500;
export const MAX_PASSAGE_TEXT = 20_000;
export const MAX_ENTRY_TEXT = 120_000;
export const MAX_LINKS = 500;
export const MAX_LINK_HREF = 2048;

export function normalizeText(value) {
	return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

// Keep list and structured-field lines readable in evidence while collapsing
// horizontal whitespace inside each line. Matching treats newlines as spaces.
export function normalizeLines(value) {
	if (typeof value !== "string") return "";
	return value
		.split(/\r\n?|\n/)
		.map((line) => line.replace(/\s+/g, " ").trim())
		.filter(Boolean)
		.join("\n");
}

export function parsePhrase(value) {
	if (typeof value !== "string") return { ok: false, message: "Enter a word, phrase or year." };
	const phrase = normalizeText(value);
	if (!phrase) return { ok: false, message: "Enter a word, phrase or year." };
	if (/[\u0000-\u001f\u007f]/.test(value)) return { ok: false, message: "Enter a word, phrase or year." };
	if (phrase.length > MAX_PHRASE_LENGTH)
		return { ok: false, message: `Keep the phrase within ${MAX_PHRASE_LENGTH} characters.` };
	if (phrase.split(" ").length > MAX_PHRASE_WORDS)
		return { ok: false, message: `Use a shorter phrase, up to ${MAX_PHRASE_WORDS} words.` };
	if (!/[\p{L}\p{N}]/u.test(phrase)) return { ok: false, message: "Enter a word, phrase or year." };
	return { ok: true, phrase };
}

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordCharacter = /[\p{L}\p{N}]/u;

// Whole words in order within one field or passage. Case and whitespace are
// normalized by the caller; word forms stay distinct ("backups" ≠ "backup").
export function findMatches(phrase, text) {
	if (typeof phrase !== "string" || typeof text !== "string" || !phrase || !text) return [];
	const parts = phrase.split(/\s+/).filter(Boolean);
	if (!parts.length) return [];
	const pattern = new RegExp(parts.map(escapeRegExp).join("\\s+"), "giu");
	const matches = [];
	for (const match of text.matchAll(pattern)) {
		const start = match.index ?? 0;
		const end = start + match[0].length;
		if (start > 0 && wordCharacter.test(text[start - 1])) continue;
		if (end < text.length && wordCharacter.test(text[end])) continue;
		matches.push({ start, end });
	}
	return matches;
}

export function readField(data, slug) {
	if (typeof slug !== "string" || !slug) return null;
	if (!Object.hasOwn(data, slug)) return { available: false, value: "" };
	const value = data[slug];
	if (value === null || value === undefined) return { available: true, value: "" };
	if (typeof value !== "string") return { available: false, value: "" };
	return { available: true, value: value.trim() };
}

export function extractFields(data, fields) {
	const result = {};
	for (const field of fields) {
		const value = readField(data, field.slug);
		if (value) result[field.key] = value;
	}
	return result;
}

export function normalizePassages(value) {
	if (!Array.isArray(value)) return { passages: [], skipped: true };
	const passages = [];
	let skipped = false;
	let total = 0;
	for (const [index, item] of value.entries()) {
		if (index >= MAX_PASSAGES) {
			skipped = true;
			break;
		}
		if (!item || typeof item !== "object" || typeof item.text !== "string") {
			skipped = true;
			continue;
		}
		const text = normalizeLines(item.text);
		if (!text) continue;
		if (text.length > MAX_PASSAGE_TEXT || total + text.length > MAX_ENTRY_TEXT) {
			skipped = true;
			continue;
		}
		const location = normalizeText(item.location);
		if (!location) {
			skipped = true;
			continue;
		}
		total += text.length;
		passages.push({
			location,
			...(typeof item.field === "string" && normalizeText(item.field)
				? { field: normalizeText(item.field) }
				: {}),
			text,
		});
	}
	return { passages, skipped };
}

export function normalizeLinks(value) {
	if (!Array.isArray(value)) return { links: [], skipped: false };
	const links = [];
	let skipped = false;
	for (const [index, item] of value.entries()) {
		if (index >= MAX_LINKS) {
			skipped = true;
			break;
		}
		if (!item || typeof item !== "object" || typeof item.href !== "string") {
			skipped = true;
			continue;
		}
		const href = item.href.trim();
		const location = normalizeText(item.location);
		if (!href || href.length > MAX_LINK_HREF || !location) {
			skipped = true;
			continue;
		}
		links.push({
			href,
			location,
			...(typeof item.field === "string" && normalizeText(item.field)
				? { field: normalizeText(item.field) }
				: {}),
		});
	}
	return { links, skipped };
}

export function makeEntry({
	id,
	slug = null,
	label,
	version = null,
	fields = {},
	passages = [],
	links = [],
	collection = null,
	path = null,
	aliases = [],
	incomplete = false,
	skippedDetails = [],
}) {
	const title = fields?.title?.available === true && typeof fields.title.value === "string" ? fields.title.value : "";
	const cleanDetails = Array.isArray(skippedDetails)
		? skippedDetails
				.filter((item) => typeof item === "string" && item.trim())
				.map((item) => item.trim())
				.slice(0, 20)
		: [];
	const normalizedLinks = normalizeLinks(links);
	if (normalizedLinks.skipped) cleanDetails.push("Some links could not be read.");
	const cleanAliases = Array.isArray(aliases)
		? aliases
				.filter((item) => typeof item === "string" && item.trim())
				.map((item) => item.trim())
				.slice(0, 20)
		: [];
	return {
		id,
		slug: typeof slug === "string" && slug.trim() ? slug.trim() : null,
		label: normalizeText(label) || title || normalizeText(slug) || id,
		version: typeof version === "string" && version.trim() ? version.trim() : null,
		...(typeof collection === "string" && collection.trim() ? { collection: collection.trim() } : {}),
		...(typeof path === "string" && path.trim() ? { path: path.trim() } : {}),
		...(cleanAliases.length ? { aliases: cleanAliases } : {}),
		fields,
		passages,
		links: normalizedLinks.links,
		incomplete: Boolean(incomplete) || normalizedLinks.skipped,
		skippedDetails: cleanDetails,
	};
}

function fieldValueForFingerprint(field) {
	return {
		available: field?.available === true,
		value: field?.available === true && typeof field.value === "string" ? field.value : "",
	};
}

export async function entryFingerprint(entry) {
	const canonical = JSON.stringify({
		id: entry.id,
		slug: entry.slug ?? null,
		collection: entry.collection ?? null,
		path: entry.path ?? null,
		aliases: entry.aliases ?? [],
		fields: Object.fromEntries(
			Object.keys(entry.fields ?? {})
				.sort()
				.map((key) => [key, fieldValueForFingerprint(entry.fields[key])]),
		),
		passages: (entry.passages ?? []).map((passage) => [
			passage.location,
			passage.field ?? null,
			passage.text,
		]),
		links: (entry.links ?? []).map((link) => [link.href, link.location, link.field ?? null]),
		incomplete: Boolean(entry.incomplete),
	});
	const bytes = new TextEncoder().encode(canonical);
	if (globalThis.crypto?.subtle) {
		const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
		return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
	}
	// Fallback for environments without Web Crypto (still deterministic).
	let h1 = 0x811c9dc5;
	let h2 = 0x9e3779b9;
	let h3 = 0x85ebca6b;
	let h4 = 0xc2b2ae35;
	for (const byte of bytes) {
		h1 = Math.imul(h1 ^ byte, 0x01000193) >>> 0;
		h2 = Math.imul(h2 ^ byte, 0x85ebca6b) >>> 0;
		h3 = Math.imul(h3 ^ byte, 0xc2b2ae35) >>> 0;
		h4 = Math.imul(h4 ^ byte, 0x27d4eb2f) >>> 0;
	}
	return [h1, h2, h3, h4].map((value) => value.toString(16).padStart(8, "0")).join("");
}

function fieldState(field, phrase) {
	if (!field || field.available !== true) return { state: "unknown", value: "" };
	const value = typeof field.value === "string" ? normalizeLines(field.value) : "";
	const state = findMatches(phrase, normalizeText(value)).length ? "present" : "absent";
	return { state, value };
}

export async function buildCheck({
	phrase,
	entries,
	skipped = 0,
	source,
	sourceLabel,
	scope,
	startedAt,
	checkedAt = new Date().toISOString(),
	status = "complete",
	partialReason = null,
	total = null,
	remaining = null,
}) {
	const parsed = parsePhrase(phrase);
	if (!parsed.ok) throw new Error(parsed.message);
	const cleanPhrase = parsed.phrase;
	const checkedAtValue = typeof checkedAt === "string" ? checkedAt : new Date().toISOString();
	const checked = [];
	const matching = [];
	let mentions = 0;
	let incompleteCount = 0;

	for (const entry of entries) {
		const copyPassages = [];
		let copyCount = 0;
		for (const passage of entry.passages ?? []) {
			const text = normalizeLines(passage.text);
			const matches = findMatches(cleanPhrase, text);
			if (!matches.length) continue;
			copyCount += matches.length;
			copyPassages.push({
				location: passage.location,
				...(passage.field ? { field: passage.field } : {}),
				text,
				matches,
			});
		}
		const fields = {};
		const searchFields = [];
		for (const definition of scope.fields) {
			const state = fieldState(entry.fields?.[definition.key], cleanPhrase);
			fields[definition.key] = state;
			if (state.state === "present") searchFields.push(definition.key);
		}
		const fingerprint = await entryFingerprint(entry);
		const matched = copyCount > 0 || searchFields.length > 0;
		const incomplete = Boolean(entry.incomplete);
		if (incomplete) incompleteCount++;
		mentions += copyCount;
		checked.push({
			id: entry.id,
			label: entry.label,
			slug: entry.slug ?? null,
			copyCount,
			matched,
			searchFields: [...searchFields],
			incomplete,
			fingerprint,
		});
		if (!matched) continue;
		matching.push({
			id: entry.id,
			label: entry.label,
			slug: entry.slug ?? null,
			version: entry.version ?? null,
			fingerprint,
			checkedAt: checkedAtValue,
			incomplete,
			skippedDetails: entry.skippedDetails ?? [],
			copy: { count: copyCount, passages: copyPassages },
			fields,
			searchFields,
			copyOnly: searchFields.length === 0,
			matched: true,
		});
	}

	matching.sort((a, b) => {
		if (a.copyOnly !== b.copyOnly) return a.copyOnly ? -1 : 1;
		const aTitle = a.fields.title?.state !== "unknown" ? a.fields.title?.value || a.label : a.label;
		const bTitle = b.fields.title?.state !== "unknown" ? b.fields.title?.value || b.label : b.label;
		const order = aTitle.localeCompare(bTitle, "en", { sensitivity: "base" });
		return order || a.id.localeCompare(b.id);
	});

	const checkedCount = entries.length;
	const skippedCount = Number.isSafeInteger(skipped) && skipped > 0 ? skipped : 0;
	const knownTotal =
		Number.isSafeInteger(total) && total >= checkedCount + skippedCount ? total : checkedCount + skippedCount;
	const remainingCount =
		Number.isSafeInteger(remaining) && remaining >= 0
			? remaining
			: status === "partial"
				? Math.max(0, knownTotal - checkedCount - skippedCount)
				: 0;

	return {
		phrase: cleanPhrase,
		source,
		sourceLabel: sourceLabel ?? "",
		scope,
		status,
		partialReason: status === "partial" ? partialReason || "interrupted" : null,
		startedAt,
		checkedAt: checkedAtValue,
		counts: {
			checked: checkedCount,
			skipped: skippedCount,
			incomplete: incompleteCount,
			matching: matching.length,
			mentions,
		},
		total: knownTotal,
		remaining: remainingCount,
		entries: matching,
		checked,
	};
}
