// Pure internal-link review logic shared by Site intelligence, Assistant and
// the private server routes. No network, credentials or stored content here.
import { entryFingerprint, findMatches, normalizeLines, parsePhrase } from "./site-intelligence-core.mjs";

const SITE_BASE = "https://site.invalid";
const absoluteProtocol = /^[a-z][a-z0-9+.-]*:/i;

export function normalizePath(value) {
	if (typeof value !== "string") return null;
	let path = value.trim();
	if (!path) return null;
	path = path.replace(/[?#].*$/, "");
	if (!path) return "/";
	if (!path.startsWith("/")) path = "/" + path;
	path = path.replace(/\/{2,}/g, "/");
	if (path.length > 1) path = path.replace(/\/+$/, "");
	try {
		path = decodeURI(path);
	} catch {
		/* Keep malformed escapes as written. */
	}
	return path || "/";
}

// Resolve a content link to a same-site path. External URLs, mailto, tel and
// similar schemes return null. Anchors and query-only links resolve to the
// source page itself so they cannot masquerade as links to another page.
export function resolveSitePath(href, sourcePath = "/") {
	if (typeof href !== "string") return null;
	const raw = href.trim();
	if (!raw) return null;
	if (absoluteProtocol.test(raw) && !/^https?:/i.test(raw)) return null;
	const basePath = normalizePath(sourcePath) ?? "/";
	let url;
	try {
		url = new URL(raw, SITE_BASE + basePath);
	} catch {
		return null;
	}
	if (url.origin !== SITE_BASE) return null;
	return normalizePath(url.pathname);
}

export function destinationPaths(destination) {
	const paths = new Set();
	const add = (value) => {
		const normalized = normalizePath(value);
		if (normalized) paths.add(normalized);
	};
	add(destination?.path);
	for (const alias of destination?.aliases ?? []) add(alias);
	return paths;
}

export function linksToDestination(entry, destination) {
	const targets = destinationPaths(destination);
	if (!targets.size) return false;
	const sourcePath = entry.path ?? (entry.slug ? "/" + entry.slug : "/");
	return (entry.links ?? []).some((link) => {
		const path = resolveSitePath(link.href, sourcePath);
		return path !== null && targets.has(path);
	});
}

export async function buildLinkCheck({
	destination,
	topic,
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
	const parsed = parsePhrase(topic);
	if (!parsed.ok) throw new Error(parsed.message);
	if (!destination || typeof destination.id !== "string" || typeof destination.collection !== "string")
		throw new Error("Choose a published destination.");
	const cleanTopic = parsed.phrase;
	const checkedAtValue = typeof checkedAt === "string" ? checkedAt : new Date().toISOString();
	const checked = [];
	const matching = [];
	let mentions = 0;
	let incompleteCount = 0;
	let suppressedExisting = 0;
	let suppressedSelf = 0;

	for (const entry of entries) {
		const fingerprint = await entryFingerprint(entry);
		const incomplete = Boolean(entry.incomplete);
		if (incomplete) incompleteCount++;
		const self =
			entry.collection === destination.collection && entry.id === destination.id;
		if (self) {
			suppressedSelf++;
			checked.push({
				id: entry.id,
				collection: entry.collection ?? destination.collection,
				path: entry.path ?? null,
				label: entry.label,
				slug: entry.slug ?? null,
				copyCount: 0,
				matched: false,
				reason: "self",
				incomplete,
				fingerprint,
			});
			continue;
		}
		if (linksToDestination(entry, destination)) {
			suppressedExisting++;
			checked.push({
				id: entry.id,
				collection: entry.collection ?? destination.collection,
				path: entry.path ?? null,
				label: entry.label,
				slug: entry.slug ?? null,
				copyCount: 0,
				matched: false,
				reason: "existing",
				incomplete,
				fingerprint,
			});
			continue;
		}

		const copyPassages = [];
		let copyCount = 0;
		for (const passage of entry.passages ?? []) {
			const text = normalizeLines(passage.text);
			const matches = findMatches(cleanTopic, text);
			if (!matches.length) continue;
			copyCount += matches.length;
			copyPassages.push({
				location: passage.location,
				...(passage.field ? { field: passage.field } : {}),
				text,
				matches,
			});
		}
		mentions += copyCount;
		const matched = copyCount > 0;
		checked.push({
			id: entry.id,
			collection: entry.collection ?? destination.collection,
			path: entry.path ?? null,
			label: entry.label,
			slug: entry.slug ?? null,
			copyCount,
			matched,
			reason: matched ? "candidate" : "none",
			incomplete,
			fingerprint,
		});
		if (!matched) continue;
		matching.push({
			id: entry.id,
			collection: entry.collection ?? destination.collection,
			path: entry.path ?? null,
			label: entry.label,
			slug: entry.slug ?? null,
			version: entry.version ?? null,
			fingerprint,
			checkedAt: checkedAtValue,
			incomplete,
			skippedDetails: entry.skippedDetails ?? [],
			links: entry.links ?? [],
			copy: { count: copyCount, passages: copyPassages },
			matched: true,
		});
	}

	matching.sort((a, b) => {
		const order = a.label.localeCompare(b.label, "en", { sensitivity: "base" });
		return order || a.collection.localeCompare(b.collection) || a.id.localeCompare(b.id);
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
		mode: "links",
		topic: cleanTopic,
		destination: {
			id: destination.id,
			collection: destination.collection,
			label: destination.label ?? destination.slug ?? destination.id,
			slug: destination.slug ?? null,
			path: normalizePath(destination.path) ?? "/",
			...(Array.isArray(destination.aliases) && destination.aliases.length
				? { aliases: destination.aliases.map(normalizePath).filter(Boolean) }
				: {}),
		},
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
			suppressedExisting,
			suppressedSelf,
		},
		total: knownTotal,
		remaining: remainingCount,
		entries: matching,
		checked,
	};
}
