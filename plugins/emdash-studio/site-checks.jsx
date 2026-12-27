import * as React from "react";
import { ChatCircleText, LinkSimple, MagnifyingGlass, SealCheck } from "@phosphor-icons/react";
import { Assistant } from "./assistant.jsx";
import { useFull } from "./full-state.jsx";
import { PhraseIntelligence } from "./site-intelligence.jsx";
import { ConsistencyIntelligence, LinkIntelligence } from "./site-intelligence-reviews.jsx";
import { PageHead, Row, Rows } from "./studio-ui.jsx";

// Each check opens on its own page. Opening one reads nothing but whether you may use it.
function check(id, title, icon, text, intro, Check) {
	return {
		id,
		title,
		icon,
		text,
		Page: ({ back }) => (
			<div className="sp-page">
				<div className="ms-platform">
					<PageHead back={back} title={title} note="Model Studio · built in">
						<p>{intro}</p>
					</PageHead>
				</div>
				<div className="ms-studio">
					<Check />
				</div>
			</div>
		),
	};
}

function Ask() {
	const { ai } = useFull();
	return <Assistant ready={!!ai?.ready} />;
}

export const checks = [
	check(
		"phrase",
		"Find a phrase",
		MagnifyingGlass,
		"See which pages use a word or phrase.",
		"See where a word, phrase or year appears in your pages, and whether site search can find it.",
		PhraseIntelligence,
	),
	check(
		"links",
		"Find places to add links",
		LinkSimple,
		"Pages that mention a topic but don’t link to it yet.",
		"Choose a page you want people to reach. This finds passages that mention its topic without linking to it.",
		LinkIntelligence,
	),
	check(
		"wording",
		"Compare with approved wording",
		SealCheck,
		"Flags copy that doesn’t match the wording you approved.",
		"Compares your copy with the wording the site’s owner approved, and cites every passage. It can’t tell you whether a fact is true.",
		ConsistencyIntelligence,
	),
	check(
		"ask",
		"Ask about your site",
		ChatCircleText,
		"Type a question, like “Where do we mention backups?”",
		"Ask in your own words. Answers come from the site checks, and from post fields and images where they’re connected.",
		Ask,
	),
];

export function SiteChecks({ back }) {
	return (
		<div className="ms-platform sp-page">
			<PageHead back={back} title="Check your site">
				<p>Four ways to look over what’s already published. They use no AI unless you turn it on for a question, and they never change your site.</p>
			</PageHead>
			<Rows label="Check your site">
				{checks.map((item) => (
					<Row
						key={item.id}
						icon={item.icon}
						place={{ view: "tools", page: item.id }}
						title={item.title}
						text={item.text}
					/>
				))}
			</Rows>
		</div>
	);
}
