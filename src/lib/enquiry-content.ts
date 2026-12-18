import type { PageContentBlock } from "../../emdash-env";
import copy from "../../seed/enquiry-copy.json" with { type: "json" };
import revisions from "../../seed/enquiry-journey.json" with { type: "json" };

// Apply the released wording only to the matching, published journey fields.
// Keep EmDash objects immutable. A renamed label, edited paragraph, new block
// version or redirected link always takes precedence over its old variant.
const meeting = "/consultation#enquiry";
const consulting = "/contact?service=consulting#enquiry";
const previousIntro = "Your first consultation is free. Everything after that is quoted.";
const quotedIntro = "Your first consultation is a free conversation about your site and goals. Everything after that is quoted: website analysis, business planning, recommendations for your goals and a growth roadmap.";
const tipCopy: Record<string, string> = {
	"Identify goals": "Decide what you want the site to do.",
	"Gather data": "Have your current website address ready, if you have one.",
	"Know your audience": "Know who you want the site to reach.",
	"Prepare questions": "Bring one question you want answered.",
	"Review competitors": "Pick one or two sites you think do this well.",
};
const tipTitles = Object.keys(tipCopy);
const app = "/contact?service=hosting&context=app#enquiry";
const previous = copy.previous;
const hero = revisions.home.home["home-hero"];
const contact = revisions.alex.contact["contact-form"];
const speed = revisions.context.services["services-tabs"].services.performance;
const request = (label?: string | null, url?: string | null) =>
	label === previous.consultation && url === meeting ? copy.consultation : label;

export function enquiryAction<T extends { label: string; url: string }>(item: T) {
	return item.url === meeting && item.label === previous.consultation ? { ...item, label: copy.consultation } : item;
}

type Enquiry = Extract<PageContentBlock, { _type: "lf_enquiry" }>;

function confirmation(block: Enquiry, project: boolean) {
	if (block.success_title !== previous.success_title || block.success_text !== (project ? previous.project : previous.meeting)) return {};
	return project ? copy.confirmations.project : copy.confirmations.consultation;
}

export function enquiryBlocks(pathname: string, blocks: PageContentBlock[]): PageContentBlock[] {
	const path = pathname.replace(/\/$/, "");
	return blocks.map((block): PageContentBlock => {
		if (block._version !== 1) return block;
		const key = block._key;
		if (!path && block._type === "lf_hero" && key === "home-hero"
			&& block.primary_cta_url === hero.primary_cta_url && block.secondary_cta_url === hero.secondary_cta_url) {
			return {
				...block,
				...(block.lead === hero.lead && block.note === hero.note ? { lead: copy.homepage, note: "" } : {}),
				...(block.primary_cta_label === hero.primary_cta_label ? { primary_cta_label: copy.button } : {}),
			};
		}
		if (!path && block._type === "lf_steps" && key === "home-consultation") {
			return { ...block, cta_label: request(block.cta_label, block.cta_url) };
		}
		if (!path && block._type === "lf_card_grid" && key === "home-services") {
			return { ...block, cards: block.cards.map(card =>
				card.icon === "code-xml" && card.link_url === "/contact?service=hosting#enquiry" ? { ...card, link_url: app } : card) };
		}
		if (path === "/hosting" && block._type === "lf_offer" && key === "hosting-apps" && block.cta_url === "/contact?service=hosting#enquiry") {
			return { ...block, cta_url: app };
		}
		if (path === "/services" && block._type === "lf_service_tabs" && key === "services-tabs") {
			return { ...block, services: block.services.map(service => {
				const { slug, secondary_cta_label: label, secondary_cta_url: url } = service;
				if (slug === "performance" && url === speed.secondary_cta_url && label === speed.secondary_cta_label) {
					return { ...service, secondary_cta_label: copy.alex.invitations.performance };
				}
				return ["social", "analytics", "wordpress", "seo", "content"].includes(slug)
					? { ...service, secondary_cta_label: request(label, url) } : service;
			}) };
		}
		if (path === "/services" && block._type === "lf_card_grid" && key === "services-more") {
			return { ...block, cards: block.cards.map(card => card.icon === "lightbulb"
				? { ...card, link_label: request(card.link_label, card.link_url) } : card) };
		}
		if (path === "/contact" && block._type === "lf_enquiry" && key === "contact-form") {
			return {
				...block,
				...confirmation(block, true),
				headline: block.headline === contact.headline ? copy.project.general[0] : block.headline,
				aside_items: block.aside_items?.map(item => ({ ...item, title: request(item.title, item.url) ?? item.title })),
			};
		}
		if (path === "/consultation" && block._type === "lf_product" && key === "consultation-summary") {
			const primary = block.primary_cta_url === "#enquiry" && block.primary_cta_label === previous.consultation
				? copy.consultation : block.primary_cta_label;
			const secondary = block.secondary_cta_label === "Ask a question" && block.secondary_cta_url === consulting
				? "Ask about consulting" : block.secondary_cta_label;
			const intro = block.intro === previousIntro ? quotedIntro : block.intro;
			if (primary === block.primary_cta_label && secondary === block.secondary_cta_label && intro === block.intro) return block;
			return { ...block, primary_cta_label: primary, secondary_cta_label: secondary, intro };
		}
		if (path === "/consultation" && block._type === "lf_steps" && key === "consultation-tips"
			&& block.eyebrow === "Before your consultation" && block.headline === "Preparation tips"
			&& block.steps?.length === tipTitles.length && tipTitles.every((title, index) => {
				const step = block.steps[index];
				return step?.title === title && !step.text;
			})) {
			return {
				...block,
				eyebrow: "What helps the conversation",
				steps: block.steps.map((step) => ({ ...step, text: tipCopy[step.title] })),
			};
		}
		if (path === "/consultation" && block._type === "lf_enquiry" && key === "consultation-form") {
			return { ...block, ...confirmation(block, false), eyebrow: block.eyebrow === previous.consultation ? copy.consultation : block.eyebrow };
		}
		return block;
	});
}

// Use the CMS introduction for a general, cleared or multiple selection. The
// same finite list supplies the server, no-script and enhanced presentations.
export function projectIntroductions(block: Pick<Enquiry, "headline" | "lead">) {
	const { reply, general, ...topics } = copy.project;
	const intro = (key: keyof typeof topics) => [topics[key][0], topics[key][1] + " " + reply];
	return {
		general: [block.headline ?? general[0], block.lead ?? general[1] + " " + reply],
		wordpress: intro("wordpress"), hosting: intro("hosting"), performance: intro("performance"),
		seo: intro("seo"), store: intro("store"), app: intro("app"),
	};
}
