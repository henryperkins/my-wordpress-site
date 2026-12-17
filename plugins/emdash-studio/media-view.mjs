// Pure, in-memory operations. Free text and the filtered list stay in the browser.
const ordinalWords =
	"first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth".split(
		" ",
	);
const words = (text) =>
	text
		.toLowerCase()
		.replace(/[’']/g, "")
		.match(/[\p{L}\p{N}]+/gu) ?? [];
const mediaPattern =
	/\b(images?|photos?|photographs?|pictures?|pics?|uploads?|media|library|thumbnails?|attachments?|screenshots?|galler(?:y|ies)|videos?|files?|captions?|filenames?|landscape|portrait|alt(?:ernative)?(?:[- ]?text)?|jpe?g|webp|png|gif|avif|svg|assets?|illustrations?|graphics?)\b/i;
const fieldPattern = /\b(fields?|schema|post types?)\b/i;
const changePattern =
	/\b(add|use|place|insert|set|make|assign|change|replace|write|generate|upload|edit|crop|delete|remove|update|rename|fix|attach|publish|save|apply|move|create|embed|put)\b/i;
const blankPattern = /\b(blank|empty|missing|without|no|lack|lacking|dont|doesnt|unset|absent|havent|have no)\b/;

export function ordinalOf(text) {
	const matches = [];
	for (const token of text.toLowerCase().split(/[\s,?!;.]+/)) {
		if (ordinalWords.includes(token)) matches.push(ordinalWords.indexOf(token) + 1);
		else if (/^#?[1-9]\d?(?:st|nd|rd|th)?$/.test(token)) matches.push(parseInt(token.replace("#", ""), 10));
	}
	return matches.length === 1 ? matches[0] : null;
}

export function classifyTurn(text, topic = "fields") {
	const tokens = words(text);
	const normalized = tokens.join(" ");
	const media = mediaPattern.test(normalized);
	// A checked-set size isn't a selection. Deliberately count ambiguous
	// ordinals here as references, then ask the editor to resolve them.
	const withoutCount = normalized.replace(/\bfrom (those|these) \d+\b/g, "");
	const ordinalReference =
		/\b\d+(?:st|nd|rd|th)?\b/.test(withoutCount) || ordinalWords.some((word) => tokens.includes(word));
	const wantsDetail = /\b(details?|inspect|previews?)\b/.test(normalized) || ordinalReference;
	const pronoun = /\b(it|its|them|these|those|this|that|one)\b/.test(normalized);
	const edit = changePattern.test(normalized);
	if (fieldPattern.test(normalized)) {
		const selection = /\b(results?|selections?|matches)\b/.test(normalized);
		return media ||
			selection ||
			(pronoun && (topic === "media" || edit)) ||
			(ordinalReference && /\b(one|them|it)\b/.test(normalized)) ||
			(wantsDetail && edit)
			? "clarify"
			: "fields";
	}
	if (!media && topic !== "media") return "fields";
	if (edit) return "handoff";
	if (
		/^(?:(?:please|show|give|load|get|fetch|me|the) )*(?:more|next (?:page|batch))(?: of)?(?: (?:images?|photos?|pictures?|pics?|results?))?(?: please)?$/.test(
			normalized,
		)
	)
		return "more";
	if (wantsDetail) return "details";
	if (!media && pronoun && /\babout\b/.test(normalized)) return "clarify";
	if (
		/\b(about|containing|matching|named|with|landscape|without|blank|missing|only|filter|narrow|from those)\b/.test(
			normalized,
		) ||
		blankPattern.test(normalized)
	)
		return "filter";
	if (
		tokens.every((word) =>
			/^(please|show|me|the|list|recent|latest|newest|all|browse|find|my|our|library|media|images?|pictures?|photos?|uploads?|pics?|files?)$/.test(
				word,
			),
		) &&
		(media || /\b(recent|latest|newest)\b/.test(normalized))
	)
		return "recent";
	if (
		/^(find|search|filter|only|narrow)\b/.test(normalized) ||
		(media && !/\b(alt|portrait|caption|captions|dimensions)\b/.test(normalized))
	)
		return "filter";
	return "clarify";
}

const filler = new Set(
	(
		"a an the some any of with for and or in to that have has are is which ones from those these among our my " +
		"please show me review find search matching matches about by containing named list checked results filter narrow only " +
		"landscape images image media photo photos pictures picture pic pics files file uploads upload library post blank empty alt alternative text missing " +
		"without no lack lacking dont doesnt absent unset filename filenames caption captions"
	).split(" "),
);

export function parseFilters(text, previous = {}) {
	const normalized = words(text).join(" ");
	const narrow = /\b(of those matches|within (these|those)|among (these|those)|narrow|only)\b/.test(normalized);
	const base = narrow && previous ? previous : {};
	const terms = words(normalized.replace(/\bfrom (those|these) \d+\b/g, "")).filter((word) => !filler.has(word));
	return {
		terms: [...new Set([...(base.terms ?? []), ...terms])],
		landscape: !!base.landscape || /\blandscape\b/.test(normalized),
		blankAlt: !!base.blankAlt || (blankPattern.test(normalized) && /\b(alt|alternative|alttext)\b/.test(normalized)),
	};
}

const plain = (msg, values) => msg.replace(/\{(\w+)\}/g, (_, name) => values[name]);

export function assistantTranslator(i18n) {
	return (message, values) => {
		const translated = i18n._(message, values);
		// Production Lingui can return the raw ID for a missing catalog entry.
		// Format only that fallback, never a translation containing user data.
		return values && translated === message ? plain(message, values) : translated;
	};
}

export function filterImages(items, { terms = [], landscape, blankAlt } = {}, t = plain) {
	const found = [];
	for (const item of items) {
		const { width, height } = item;
		if (landscape && !(width > height && height > 0)) continue;
		if (blankAlt && item.altState !== "blank") continue;
		const reasons = [];
		if (landscape) reasons.push(t("Landscape, {width} × {height}", { width, height }));
		if (blankAlt) reasons.push(t("Blank alt text"));
		const matches = terms.every((term) => {
			const fields = [
				["filename", t("Filename")],
				["caption", t("Caption")],
				["alt", t("Alt text")],
			];
			const hits = fields.filter(([name]) => item[name]?.toLowerCase().includes(term.toLowerCase()));
			for (const [, label] of hits) reasons.push(t("{label} mentions {term}", { label, term }));
			return hits.length > 0;
		});
		if (matches) found.push({ ...item, reasons });
	}
	return found;
}

export function appendPage(state, page) {
	const entries = new Map((state?.items ?? []).map((item) => [item.key, item]));
	for (const item of page.items) entries.set(item.key, item);
	return { ...page, items: [...entries.values()] };
}
export function resolveSelection(visible, ordinal) {
	return Number.isInteger(ordinal) ? (visible[ordinal - 1]?.ref ?? null) : null;
}
export function summary(state, visible, t = plain) {
	const unknown = state.items.filter((item) => item.altState === "unknown").length;
	const counts = t(
		visible.length === 1
			? "1 match · {checked} checked · {unknown} unknown alt text."
			: "{count} matches · {checked} checked · {unknown} unknown alt text.",
		{
			count: visible.length,
			checked: state.items.length,
			unknown,
		},
	);
	const scope = state.nextRef
		? t("More images available.")
		: state.moreAvailable
			? t("Partial results. More images may exist.")
			: t("No more pages.");
	return counts + " " + scope;
}
