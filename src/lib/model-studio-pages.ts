import type { PageContentBlock } from "../../emdash-env";

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const isRecord = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === "object" && !Array.isArray(value);
const rows = (value: unknown) => list(value).filter(isRecord);

// Only reader-facing copy from the reviewed version of each block. Match the
// layout switches in src/components/blocks so an old variant's copy stays local.
interface CopyFields {
	text: string[];
	details?(block: Record<string, unknown>): unknown[];
	requiresHeadline?: boolean;
}
const copy: Record<PageContentBlock["_type"], CopyFields> = {
	lf_hero: { text: ["eyebrow", "headline", "lead", "stack"], requiresHeadline: true },
	lf_page_intro: { text: ["eyebrow", "headline", "lead", "stats"], requiresHeadline: true },
	lf_card_grid: {
		text: ["eyebrow", "headline", "lead"],
		details({ cards, layout }) {
			const showBenefit = layout !== "columns" && layout !== "rows";
			return rows(cards).flatMap((card) => [card.title, card.text, showBenefit && card.benefit]);
		},
	},
	lf_split: {
		text: ["eyebrow", "headline", "lead", "body", "checklist"],
		details: (block) => (!block.no_photo || block.night ? [block.panel_title, block.panel_rows] : []),
		requiresHeadline: true,
	},
	lf_steps: {
		text: ["eyebrow", "headline", "lead"],
		details(block) {
			const steps = rows(block.steps);
			const intro = block.layout === "split" ? [block.note, steps.length > 0 && block.list_title] : [];
			return intro.concat(steps.flatMap((step) => [step.title, step.text]));
		},
		requiresHeadline: true,
	},
	lf_service_tabs: {
		text: [],
		details(block) {
			const services = rows(block.services);
			const items = services.flatMap((item) => [item.name, item.description, item.features, item.benefits]);
			return services.length > 1 ? [block.label, ...items] : items;
		},
	},
	lf_spec_tabs: {
		text: ["eyebrow", "headline"],
		details(block) {
			const specs = rows(block.specs);
			const tabbed = new Set(specs.map((spec) => text(spec.group) || "Specifications")).size > 1;
			return specs.flatMap((spec) => [
				tabbed && spec.group,
				spec.title,
				spec.text,
				spec.tags,
				text(spec.tip_label) && spec.tip_text,
			]);
		},
	},
	lf_offer: { text: ["headline", "text", "benefit"], requiresHeadline: true },
	lf_cta_band: { text: ["eyebrow", "headline", "text"], requiresHeadline: true },
	lf_product: {
		text: ["eyebrow", "headline", "intro", "note"],
		details: (block) => rows(block.items).map((item) => item.label),
		requiresHeadline: true,
	},
	lf_enquiry: { text: ["eyebrow", "headline", "lead"] },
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
		for (const name of rule.text) parts.push(text(block[name]));
		if (rule.details) for (const value of rule.details(block)) parts.push(text(value));
	}
	if (skipped) notices.push("Unrecognized blocks were skipped. Review the page text before sending.");
	return { body: parts.filter(Boolean).join("\n\n"), headingIssue, notice: notices.join(" ") };
}
