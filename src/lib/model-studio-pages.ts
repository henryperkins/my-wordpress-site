import type { PageContentBlock } from "../../emdash-env";

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const isRecord = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === "object" && !Array.isArray(value);
const rows = (value: unknown) => list(value).filter(isRecord);

export interface LakefrontPagePassage {
	location: string;
	field: string;
	text: string;
}

interface BlockCopyEntry {
	field: string;
	value: unknown;
	location?: string;
}

interface CopyFields {
	requiresHeadline?: boolean;
	entries(block: Record<string, unknown>, prefix: string): BlockCopyEntry[];
}

const named = (prefix: string, name: unknown) => {
	const title = text(name);
	return title ? prefix + " · " + title : prefix;
};

function sectionName(block: Record<string, unknown>) {
	return text(block.headline) || text(block.label) || text(block.eyebrow);
}

// Only reader-facing copy from the reviewed version of each block. Match the
// layout switches in src/components/blocks so an old variant's copy stays local.
const copy: Record<PageContentBlock["_type"], CopyFields> = {
	lf_hero: {
		requiresHeadline: true,
		entries: (block, prefix) =>
			["eyebrow", "headline", "lead", "stack"].map((field) => ({ field, value: block[field], location: prefix })),
	},
	lf_page_intro: {
		requiresHeadline: true,
		entries: (block, prefix) =>
			["eyebrow", "headline", "lead", "stats"].map((field) => ({ field, value: block[field], location: prefix })),
	},
	lf_card_grid: {
		entries(block, prefix) {
			const entries: BlockCopyEntry[] = ["eyebrow", "headline", "lead"].map((field) => ({
				field,
				value: block[field],
				location: prefix,
			}));
			const showBenefit = block.layout !== "columns" && block.layout !== "rows";
			for (const [index, card] of rows(block.cards).entries()) {
				const location = named(prefix, card.title);
				entries.push(
					{ field: `cards[${index}].title`, value: card.title, location },
					{ field: `cards[${index}].text`, value: card.text, location },
				);
				if (showBenefit) {
					entries.push({
						field: `cards[${index}].benefit`,
						value: card.benefit,
						location,
					});
				}
			}
			return entries;
		},
	},
	lf_split: {
		requiresHeadline: true,
		entries(block, prefix) {
			const entries: BlockCopyEntry[] = ["eyebrow", "headline", "lead", "body", "checklist"].map((field) => ({
				field,
				value: block[field],
				location: prefix,
			}));
			if (!block.no_photo || block.night) {
				const location = named(prefix, block.panel_title);
				entries.push(
					{ field: "panel_title", value: block.panel_title, location },
					{ field: "panel_rows", value: block.panel_rows, location },
				);
			}
			return entries;
		},
	},
	lf_steps: {
		requiresHeadline: true,
		entries(block, prefix) {
			const steps = rows(block.steps);
			const entries: BlockCopyEntry[] = ["eyebrow", "headline", "lead"].map((field) => ({
				field,
				value: block[field],
				location: prefix,
			}));
			if (block.layout === "split") {
				entries.push(
					{ field: "note", value: block.note, location: prefix },
					{ field: "list_title", value: steps.length > 0 && block.list_title, location: prefix },
				);
			}
			for (const [index, step] of steps.entries()) {
				const location = named(prefix, step.title);
				entries.push(
					{ field: `steps[${index}].title`, value: step.title, location },
					{ field: `steps[${index}].text`, value: step.text, location },
				);
			}
			return entries;
		},
	},
	lf_service_tabs: {
		entries(block, prefix) {
			const services = rows(block.services);
			const entries: BlockCopyEntry[] = [];
			if (services.length > 1) entries.push({ field: "label", value: block.label, location: prefix });
			for (const [index, item] of services.entries()) {
				const location = named(prefix, item.name);
				entries.push(
					{ field: `services[${index}].name`, value: item.name, location },
					{ field: `services[${index}].description`, value: item.description, location },
					{ field: `services[${index}].features`, value: item.features, location },
					{ field: `services[${index}].benefits`, value: item.benefits, location },
				);
			}
			return entries;
		},
	},
	lf_spec_tabs: {
		entries(block, prefix) {
			const specs = rows(block.specs);
			const tabbed = new Set(specs.map((spec) => text(spec.group) || "Specifications")).size > 1;
			const entries: BlockCopyEntry[] = ["eyebrow", "headline"].map((field) => ({
				field,
				value: block[field],
				location: prefix,
			}));
			for (const [index, spec] of specs.entries()) {
				const location = named(prefix, spec.title);
				if (tabbed) entries.push({ field: `specs[${index}].group`, value: spec.group, location });
				entries.push(
					{ field: `specs[${index}].title`, value: spec.title, location },
					{ field: `specs[${index}].text`, value: spec.text, location },
					{ field: `specs[${index}].tags`, value: spec.tags, location },
				);
				if (text(spec.tip_label)) {
					entries.push({ field: `specs[${index}].tip_text`, value: spec.tip_text, location });
				}
			}
			return entries;
		},
	},
	lf_offer: {
		requiresHeadline: true,
		entries: (block, prefix) =>
			["headline", "text", "benefit"].map((field) => ({ field, value: block[field], location: prefix })),
	},
	lf_cta_band: {
		requiresHeadline: true,
		entries: (block, prefix) =>
			["eyebrow", "headline", "text"].map((field) => ({ field, value: block[field], location: prefix })),
	},
	lf_product: {
		requiresHeadline: true,
		entries(block, prefix) {
			const entries: BlockCopyEntry[] = ["eyebrow", "headline", "intro", "note"].map((field) => ({
				field,
				value: block[field],
				location: prefix,
			}));
			for (const [index, item] of rows(block.items).entries()) {
				entries.push({
					field: `items[${index}].label`,
					value: item.label,
					location: named(prefix, item.label),
				});
			}
			return entries;
		},
	},
	lf_enquiry: {
		entries: (block, prefix) =>
			["eyebrow", "headline", "lead"].map((field) => ({ field, value: block[field], location: prefix })),
	},
};

function legalHeadings(body: unknown[]) {
	let level = 1;
	for (const block of body) {
		if (!isRecord(block) || block._type !== "block" || typeof block.style !== "string" || !/^h[1-6]$/.test(block.style))
			continue;
		const next = Number(block.style[1]);
		if (next === 1) return "The page title is already a level 1 heading. Use level 2 for sections.";
		if (!list(block.children).some((span) => isRecord(span) && span._type === "span" && text(span.text)))
			return "Fill in the empty heading or remove it.";
		if (next > level + 1) return "Avoid skipping a heading level. Start sections at level 2.";
		level = next;
	}
	if (level === 1) return "Use level 2 headings to build the table of contents.";
}

function blockPrefix(index: number, block: Record<string, unknown>) {
	const section = sectionName(block);
	return "Block " + (index + 1) + (section ? " · " + section : "");
}

function blockEntries(block: Record<string, unknown>, index: number) {
	const rule = copy[block._type as keyof typeof copy];
	return rule.entries(block, blockPrefix(index, block));
}

export function readLakefrontPage(fields: Record<string, unknown>) {
	// The blog and home routes always render blocks. Other pages have a separate legal layout.
	const blog = fields.slug === "blog";
	if (!blog && fields.slug !== "home" && fields.template === "legal") {
		const body = list(fields.body);
		return {
			body,
			headingIssue: legalHeadings(body),
			notice: "The summary also appears in the legal page introduction.",
		};
	}

	const blocks = list(fields.content);
	const parts: string[] = [];
	const notices: string[] = [];
	let headingIssue: string | undefined;
	// PageBlocks supplies a title fallback unless the first block renders its own h1.
	if (blog) {
		notices.push("The summary is the public blog introduction. Suggestions use it as source text.");
		parts.push(text(fields.summary));
		if (isRecord(blocks[0]) && ["lf_hero", "lf_page_intro", "lf_product"].includes(text(blocks[0]._type)))
			headingIssue = "The blog already has a title. This first block adds a second level 1 heading.";
	} else if (!blocks.length) {
		notices.push("Without blocks, the summary also appears in the page introduction.");
	}
	let skipped = false;
	for (const [index, block] of blocks.entries()) {
		if (
			!isRecord(block) ||
			typeof block._type !== "string" ||
			!Object.hasOwn(copy, block._type) ||
			(block._version != null && block._version !== 1)
		) {
			skipped = true;
			continue;
		}
		const rule = copy[block._type as keyof typeof copy];
		if (rule.requiresHeadline && !text(block.headline)) headingIssue ??= "Add a headline to block " + (index + 1) + ".";
		for (const entry of blockEntries(block, index)) parts.push(text(entry.value));
	}
	if (skipped) notices.push("Unrecognized blocks were skipped. Review the page text before sending.");
	return { body: parts.filter(Boolean).join("\n\n"), headingIssue, notice: notices.join(" ") };
}

// Site intelligence reads the same active-layout copy but keeps the block,
// repeater and field locations. Legal pages are excluded in 0.2 because their
// Portable Text bodies have different search rules.
export function readLakefrontPageIntelligence(
	fields: Record<string, unknown>,
	meta: { slug?: string | null } = {},
) {
	const slug = text(fields.slug) || text(meta.slug);
	const legal = slug !== "blog" && slug !== "home" && fields.template === "legal";
	if (legal) return { excluded: true as const };

	const passages: LakefrontPagePassage[] = [];
	const skippedDetails: string[] = [];
	const blocks = list(fields.content);
	for (const [index, block] of blocks.entries()) {
		if (
			!isRecord(block) ||
			typeof block._type !== "string" ||
			!Object.hasOwn(copy, block._type) ||
			(block._version != null && block._version !== 1)
		) {
			skippedDetails.push("Block " + (index + 1) + " uses unsupported content");
			continue;
		}
		for (const entry of blockEntries(block, index)) {
			const value = text(entry.value);
			if (!value) continue;
			passages.push({
				location: entry.location ?? blockPrefix(index, block),
				field: entry.field,
				text: value,
			});
		}
	}
	return {
		passages,
		skipped: skippedDetails.length > 0,
		...(skippedDetails.length > 0 ? { skippedDetails } : {}),
	};
}
