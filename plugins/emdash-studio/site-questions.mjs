// Interpret a small, bounded set of site questions for the read-only
// Assistant. No model calls, no free-form answers and no write intents.
import { parsePhrase } from "./site-intelligence-core.mjs";

export const SITE_QUESTION_LIMITS =
	"I can check where a word or phrase appears, find published entries that could link to a destination, and compare page copy with the owner-approved reference. I can’t answer open-ended questions or make changes.";

const cleanText = (value) => (typeof value === "string" ? value.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').trim() : "");

function quotedPhrase(text) {
	const match = /["']([^"']{1,80})["']/.exec(text);
	return match ? match[1].trim() : "";
}

function stripDestination(text) {
	return text
		.replace(/^["']|["']$/g, "")
		.replace(/[?.!]+$/g, "")
		.replace(/\s+(?:page|article|post)$/i, "")
		.replace(/^(?:the|a|an|our|my|your)\s+/i, "")
		.trim();
}

function phraseFromQuestion(text) {
	const quoted = quotedPhrase(text);
	if (quoted) return quoted;
	const patterns = [
		/\bmention(?:s|ed)?\s+(?:the\s+)?(?:word|phrase|term)?\s*(.+)$/i,
		/\bcontains?\s+(?:the\s+)?(?:word|phrase|term)?\s*(.+)$/i,
		/\b(?:check|find)\s+(?:a\s+)?phrase\s*[:\-]?\s*(.+)$/i,
		/\b(?:search|look)\s+for\s+(.+)$/i,
		/\b(?:is|are|was|were)\s+(.+?)\s+(?:mentioned|contained|used|included|said|found)\b/i,
		/\b(?:does|do|did)\s+(?:the\s+)?(?:site|pages?|articles?|posts?|we|it)\s+(?:mention|contain|use|say|include)\s+(.+)$/i,
	];
	for (const pattern of patterns) {
		const match = pattern.exec(text);
		if (!match) continue;
		const candidate = stripDestination(match[1].replace(/^["']|["']$/g, ""))
			.replace(/^(?:the\s+)?(?:word|phrase|term)\s+/i, "")
			.trim();
		if (candidate) return candidate;
	}
	return "";
}

function destinationFromQuestion(text) {
	const quoted = quotedPhrase(text);
	if (quoted) return stripDestination(quoted);
	const patterns = [
		/\b(?:point|link|links|pointing|linking)(?:\s+\w+){0,4}?\s+to\s+(.+)$/i,
		/\binternal\s+links?\s+(?:for|to)\s+(.+)$/i,
		/\blinks?\s+for\s+(.+)$/i,
		/\b(?:could|can|should)\s+(?:link|point)\s+to\s+(.+)$/i,
	];
	for (const pattern of patterns) {
		const match = pattern.exec(text);
		if (!match) continue;
		const candidate = stripDestination(match[1]);
		if (candidate) return candidate;
	}
	return "";
}

export function classifySiteQuestion(value) {
	const text = cleanText(value);
	if (!text) return { site: false, kind: "none" };

	if (
		/\b(?:what can (?:you|the assistant|site intelligence) (?:check|do)|what site checks|which site checks|site check help|what questions can i ask)\b/i.test(text)
	) {
		return { site: true, kind: "help" };
	}
	if (/\b(?:what else needs attention|needs? attention|site review|site audit|what else should i (?:check|review))\b/i.test(text)) {
		return { site: true, kind: "help" };
	}

	// "Find places to add links" asks where links could go. It doesn't ask to add any.
	const finding =
		/\b(?:places?|where|(?:which|what)\s+(?:pages?|articles?|posts?|entries))\b[^.?!;]*\badd\s+(?:an?\s+|more\s+|new\s+|internal\s+)*links?\b/i.test(text) &&
		!/\b(?:edit|change|update|rewrite|insert|remove|delete|publish|save|apply|create|fix)\b/i.test(text);
	const mutation =
		!finding &&
		/\b(?:edit|change|update|rewrite|add|insert|remove|delete|publish|save|apply|create|fix)\b/i.test(text) &&
		/\b(?:site|website|homepage|pages?|articles?|posts?|links?|reference|copy)\b/i.test(text);
	const consistency = /\b(?:editorial consistency|consisten(?:t|cy)|contradict(?:ion|ions|ory)?|owner[- ]approved reference|approved (?:reference|wording|copy|messaging)|same offer|check (?:the )?reference|against the reference)\b/i.test(text);
	const links = finding || /\b(?:internal links?|link(?:s|ing)? to|links? to|could link|could point|point to|link opportunities?)\b/i.test(text);
	const phrase =
		/\b(?:where|which|what)\b[\s\S]*\b(?:mention(?:s|ed)?|contains?|uses?|says?|includes?)\b/i.test(text) ||
		/\b(?:do|does)\s+(?:we|the site|any (?:pages?|articles?|posts?)|our (?:pages?|articles?|posts?))[\s\S]*\b(?:mention|use|contain|say|include)\b/i.test(text) ||
		/\b(?:check|find)\s+(?:a\s+)?phrase\b/i.test(text);

	if (mutation && (consistency || links || phrase || /\b(?:site|website|homepage)\b/i.test(text))) {
		return { site: true, kind: "unsupported", message: "I can’t make changes. " + SITE_QUESTION_LIMITS };
	}
	if (consistency) return { site: true, kind: "consistency" };
	if (links) {
		const destination = destinationFromQuestion(text);
		return destination
			? { site: true, kind: "links", destination }
			: { site: true, kind: "unsupported", message: "Name a destination page or article, such as “Which articles could link to Hosting?”" };
	}
	if (phrase) {
		const raw = phraseFromQuestion(text);
		const parsed = parsePhrase(raw);
		if (!parsed.ok)
			return {
				site: true,
				kind: "unsupported",
				message: "Include a word, short phrase or year, such as “Where do we mention backups?”",
			};
		return { site: true, kind: "phrase", phrase: parsed.phrase };
	}
	if (/\b(?:mentions?|contains?|site intelligence|site checks?)\b/i.test(text)) {
		return { site: true, kind: "unsupported", message: SITE_QUESTION_LIMITS };
	}
	return { site: false, kind: "none" };
}
