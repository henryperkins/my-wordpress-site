// Pure editorial consistency checks against an owner-approved reference.
// Deterministic matching only: no inference, no writes, every finding carries
// a citation to the entry, field and passage that triggered it.
import { entryFingerprint, findMatches, normalizeLines, normalizeText } from "./site-intelligence-core.mjs";

export const MAX_RULES = 50;
export const MAX_FINDINGS = 500;

const phraseList = (value, max = 20) =>
	Array.isArray(value)
		? value
				.filter((item) => typeof item === "string" && item.trim())
				.map((item) => normalizeText(item))
				.filter(Boolean)
				.slice(0, max)
		: [];

const shortText = (value, max) => {
	const text = normalizeText(value);
	return text ? text.slice(0, max) : "";
};

export function normalizeReference(raw) {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
	const rules = [];
	for (const [index, item] of (Array.isArray(raw.rules) ? raw.rules : []).entries()) {
		if (index >= MAX_RULES) break;
		if (!item || typeof item !== "object" || Array.isArray(item)) continue;
		const id = shortText(item.id, 80) || "rule-" + (index + 1);
		const label = shortText(item.label, 200) || id;
		const approved = shortText(item.approved, 600);
		const detect = phraseList(item.detect);
		const contradictions = phraseList(item.contradictions);
		const requires = phraseList(item.requires, 10);
		if (!detect.length && !contradictions.length) continue;
		rules.push({
			id,
			label,
			kind: shortText(item.kind, 40) || "claim",
			approved,
			detect,
			requires,
			contradictions,
			note: shortText(item.note, 400),
		});
	}
	const prohibited = [];
	for (const [index, item] of (Array.isArray(raw.prohibited) ? raw.prohibited : []).entries()) {
		if (index >= MAX_RULES) break;
		if (!item || typeof item !== "object" || Array.isArray(item)) continue;
		const patterns = phraseList(item.patterns);
		if (!patterns.length) continue;
		prohibited.push({
			id: shortText(item.id, 80) || "prohibited-" + (index + 1),
			label: shortText(item.label, 200) || "Prohibited wording",
			patterns,
			note: shortText(item.note, 400),
		});
	}
	const approvedText = typeof raw.approvedText === "string" ? raw.approvedText.trim().slice(0, 8000) : "";
	if (!rules.length && !prohibited.length && !approvedText) return null;
	return {
		label: shortText(raw.label, 200) || "Owner-approved reference",
		version: shortText(raw.version, 100) || "",
		approvedText,
		rules,
		prohibited,
	};
}

export function publicReference(reference) {
	if (!reference) return null;
	return {
		label: reference.label,
		version: reference.version,
		approvedText: reference.approvedText,
		rules: reference.rules.map((rule) => ({
			id: rule.id,
			label: rule.label,
			kind: rule.kind,
			approved: rule.approved,
			note: rule.note,
		})),
		prohibited: reference.prohibited.map((item) => ({
			id: item.id,
			label: item.label,
			note: item.note,
		})),
	};
}

const claimPatterns = [
	{ kind: "amount", label: "Amount", pattern: /(?:US)?\$\d[\d,]*(?:\.\d+)?/g },
	{ kind: "percentage", label: "Percentage", pattern: /\b\d+(?:\.\d+)?\s?%/g },
	{ kind: "date", label: "Date", pattern: /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+(?:19|20)\d{2}\b/gi },
	{ kind: "year", label: "Year", pattern: /\b(?:19|20)\d{2}\b/g },
	{ kind: "duration", label: "Duration", pattern: /\b\d+\s*(?:minutes?|hours?|days?|weeks?|months?|years?)\b/gi },
	{ kind: "qualifier", label: "Qualifier", pattern: /\b(?:free|guaranteed?|always|never|only|unlimited|best|#1)\b|(?:^|[^\d])24\/7\b/gi },
];

function claimMatches(text) {
	const found = [];
	for (const { kind, label, pattern } of claimPatterns) {
		pattern.lastIndex = 0;
		for (const match of text.matchAll(pattern)) {
			let raw = match[0];
			let start = match.index ?? 0;
			// The 24/7 expression includes a leading non-digit delimiter; keep the token itself.
			const offset = raw.search(/24\/7/);
			if (offset > 0) {
				start += offset;
				raw = raw.slice(offset);
			}
			if (!raw.trim()) continue;
			if (kind === "qualifier" && /^best$/i.test(raw.trim()) && /^\s+practices\b/i.test(text.slice(start + raw.length)))
				continue;
			found.push({ kind, label, term: normalizeText(raw), start, end: start + raw.length });
		}
	}
	found.sort((a, b) => a.start - b.start || b.end - a.end);
	const merged = [];
	for (const item of found) {
		if (merged.some((existing) => item.start < existing.end && item.end > existing.start)) continue;
		merged.push(item);
	}
	return merged;
}

function excerptFor(text, match) {
	if (text.length <= 520) return { text, match: { start: match.start, end: match.end } };
	const start = Math.max(0, match.start - 160);
	const end = Math.min(text.length, match.end + 260);
	const prefix = start > 0 ? "…" : "";
	const suffix = end < text.length ? "…" : "";
	const offset = match.start - start;
	return {
		text: prefix + text.slice(start, end) + suffix,
		match: { start: offset + prefix.length, end: offset + prefix.length + (match.end - match.start) },
	};
}

function addFinding(findings, seen, finding) {
	if (findings.length >= MAX_FINDINGS) return;
	const key = JSON.stringify([
		finding.entry.collection,
		finding.entry.id,
		finding.location,
		finding.field ?? null,
		finding.status,
		finding.rule?.id ?? null,
		finding.term ?? null,
		finding.matches[0]?.start ?? null,
	]);
	if (seen.has(key)) return;
	seen.add(key);
	findings.push(finding);
}

function citation(entry, passage) {
	return {
		entry: {
			id: entry.id,
			collection: entry.collection ?? null,
			path: entry.path ?? null,
			label: entry.label,
			slug: entry.slug ?? null,
			version: entry.version ?? null,
		},
		location: passage.location,
		...(passage.field ? { field: passage.field } : {}),
	};
}

export async function buildConsistencyCheck({
	reference,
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
	const ref = normalizeReference(reference);
	if (!ref) throw new Error("The editorial reference isn’t configured.");
	const cleanRef = ref;
	const cleanScope = scope ?? {};
	const checkedAtValue = typeof checkedAt === "string" ? checkedAt : new Date().toISOString();
	const findings = [];
	const seen = new Set();
	const checked = [];
	let incompleteCount = 0;
	let consistent = 0;
	let contradictions = 0;
	let missingQualifiers = 0;
	let unsupported = 0;
	let entriesWithFindings = 0;

	for (const entry of entries) {
		const fingerprint = await entryFingerprint(entry);
		const incomplete = Boolean(entry.incomplete);
		if (incomplete) incompleteCount++;
		const before = findings.length;
		let entryContradictions = 0;
		let entryMissing = 0;
		let entryUnsupported = 0;
		for (const passage of entry.passages ?? []) {
			const text = normalizeLines(passage.text);
			if (!text) continue;
			const base = citation(entry, passage);
			const coveredRanges = [];
			const cover = (matches) => {
				for (const match of matches) coveredRanges.push({ start: match.start, end: match.end });
			};

			for (const rule of cleanRef.prohibited) {
				for (const phrase of rule.patterns) {
					const matches = findMatches(phrase, text);
					if (!matches.length) continue;
					const first = matches[0];
					const excerpt = excerptFor(text, first);
					const match = excerpt.match;
					addFinding(findings, seen, {
						...base,
						status: "contradictory",
						rule: { id: rule.id, label: rule.label, approved: "" },
						term: phrase,
						message: rule.note || `The reference prohibits “${phrase}”.`,
						text: excerpt.text,
						matches: [match],
					});
					cover(matches);
					entryContradictions++;
					break;
				}
			}

			for (const rule of cleanRef.rules) {
				let contradictionMatch = null;
				for (const phrase of rule.contradictions) {
					const matches = findMatches(phrase, text);
					if (matches.length) {
						contradictionMatch = { phrase, matches };
						break;
					}
				}
				if (contradictionMatch) {
					const first = contradictionMatch.matches[0];
					const excerpt = excerptFor(text, first);
					addFinding(findings, seen, {
						...base,
						status: "contradictory",
						rule: { id: rule.id, label: rule.label, approved: rule.approved },
						term: contradictionMatch.phrase,
						message: rule.note || `Contradicts the approved reference: ${rule.approved || rule.label}`,
						text: excerpt.text,
						matches: [excerpt.match],
					});
					cover(contradictionMatch.matches);
					entryContradictions++;
					continue;
				}
				let detectMatch = null;
				for (const phrase of rule.detect) {
					const matches = findMatches(phrase, text);
					if (matches.length) {
						detectMatch = { phrase, matches };
						break;
					}
				}
				if (!detectMatch) continue;
				// A matched rule term is approved wording whether or not it needs
				// a qualifier; keep its claim-like words out of the absent-support pass.
				cover(detectMatch.matches);
				const missing = rule.requires.filter((required) => !findMatches(required, text).length);
				if (missing.length) {
					const first = detectMatch.matches[0];
					const excerpt = excerptFor(text, first);
					addFinding(findings, seen, {
						...base,
						status: "missing-qualifier",
						rule: { id: rule.id, label: rule.label, approved: rule.approved },
						term: detectMatch.phrase,
						message:
							(rule.note ? rule.note + " " : "") +
							`Add the approved qualifier: ${missing.join(", ")}.`,
						text: excerpt.text,
						matches: [excerpt.match],
					});
					entryMissing++;
				} else {
					consistent++;
				}
			}

			for (const claim of claimMatches(text)) {
				if (coveredRanges.some((range) => claim.start < range.end && claim.end > range.start)) continue;
				if (cleanRef.approvedText && findMatches(claim.term, cleanRef.approvedText).length) continue;
				const excerpt = excerptFor(text, claim);
				addFinding(findings, seen, {
					...base,
					status: "unsupported",
					rule: null,
					term: claim.term,
					message: `${claim.label} “${claim.term}” is not in the approved reference.`,
					text: excerpt.text,
					matches: [excerpt.match],
				});
				entryUnsupported++;
			}
		}
		if (findings.length > before) entriesWithFindings++;
		checked.push({
			id: entry.id,
			collection: entry.collection ?? null,
			path: entry.path ?? null,
			label: entry.label,
			slug: entry.slug ?? null,
			fingerprint,
			incomplete,
			findings: findings.length - before,
			contradictions: entryContradictions,
			missingQualifiers: entryMissing,
			unsupported: entryUnsupported,
		});
	}

	// Count statuses from the bounded findings list so counts always match the
	// evidence returned to the editor.
	for (const finding of findings) {
		if (finding.status === "contradictory") contradictions++;
		else if (finding.status === "missing-qualifier") missingQualifiers++;
		else if (finding.status === "unsupported") unsupported++;
	}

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
		mode: "consistency",
		reference: publicReference(cleanRef),
		source,
		sourceLabel: sourceLabel ?? "",
		scope: cleanScope,
		status,
		partialReason: status === "partial" ? partialReason || "interrupted" : null,
		startedAt,
		checkedAt: checkedAtValue,
		counts: {
			checked: checkedCount,
			skipped: skippedCount,
			incomplete: incompleteCount,
			findings: findings.length,
			contradictions,
			missingQualifiers,
			unsupported,
			consistent,
			entriesWithFindings,
		},
		total: knownTotal,
		remaining: remainingCount,
		findings,
		checked,
	};
}
