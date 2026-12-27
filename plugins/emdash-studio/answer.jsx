import * as React from "react";
import { CheckCircle, Info, WarningCircle } from "@phosphor-icons/react";
import { answerHTML, answerText, describeAnswer } from "./answer-text.mjs";
import { CopyText } from "./studio-ui.jsx";

const unlabeled = (block) => [{ ...block, label: undefined }];

function Block({ block, copy }) {
	const heading = block.label && (
		<div className="sp-between">
			<h4>{block.label}</h4>
			{copy && block.kind === "entries" && block.items.length > 1 && (
				<CopyText value={answerText(unlabeled(block))} html={answerHTML(unlabeled(block))}>
					Copy all
				</CopyText>
			)}
		</div>
	);
	switch (block.kind) {
		case "figure":
			return <p>{block.text}</p>;
		case "line":
			return (
				<p>
					{block.label && <strong>{block.label}: </strong>}
					{block.text}
				</p>
			);
		case "prose":
			return (
				<div className="sp-answer-part">
					{heading}
					{block.paragraphs.map((text, i) => (
						<p key={i}>{text}</p>
					))}
				</div>
			);
		case "list":
			return (
				<div className="sp-answer-part">
					{heading}
					<ul className="sp-bullets">
						{block.items.map((text, i) => (
							<li key={i}>{text}</li>
						))}
					</ul>
				</div>
			);
		case "entries":
			return (
				<div className="sp-answer-part">
					{heading}
					<ul className="sp-entries">
						{block.items.map((item, i) => (
							<li key={i} className="sp-between">
								<div className="sp-answer-part">
									{item.title && <h5>{item.title}</h5>}
									<Blocks blocks={item.blocks} />
								</div>
								{copy && (
									<CopyText
										value={answerText(unlabeled({ kind: "entries", items: [item] }))}
										html={answerHTML([{ kind: "entries", items: [item] }])}
										label={"Copy " + (item.title ?? "item " + (i + 1))}
									/>
								)}
							</li>
						))}
					</ul>
				</div>
			);
		case "group":
			return (
				<div className="sp-answer-part">
					{heading}
					<Blocks blocks={block.blocks} />
				</div>
			);
		default:
			return (
				<div className="sp-answer-part">
					{heading}
					<pre tabIndex={0}>{block.text}</pre>
				</div>
			);
	}
}

export function Blocks({ blocks, copy }) {
	return blocks.map((block, i) => <Block key={i} block={block} copy={copy} />);
}

export const sources = {
	saved: "Saved example, not from your text. No AI was used.",
	test: "No AI was used. AI steps show a saved example, so this won’t match your text.",
	real: "Written by AI, check it before you use it",
	none: "Worked out on your site",
};

export function Answer({ schema, value }) {
	const blocks = describeAnswer(schema, value);
	const several = blocks.filter((block) => block.kind === "entries" && block.items.length > 1);
	const listed = several.some((block) => block.label);
	return (
		<div className="sp-answer">
			<Blocks blocks={blocks} copy />
			{(!listed || blocks.length > 1) && (
				<div>
					<CopyText value={answerText(blocks)} html={answerHTML(blocks)}>
						{listed ? "Copy everything" : several.length ? "Copy all" : "Copy"}
					</CopyText>
				</div>
			)}
		</div>
	);
}

// The outcome in words, always first, with where the answer came from right under it.
export function Outcome({ title, tone = "good", source, children }) {
	const Icon = tone === "good" ? CheckCircle : tone === "bad" ? WarningCircle : Info;
	return (
		<div className="sp-outcome" data-tone={tone} role={tone === "bad" ? "alert" : "status"}>
			<Icon aria-hidden="true" />
			<div className="sp-field">
				<strong>{title}</strong>
				{source && <span>{sources[source]}</span>}
				{children}
			</div>
		</div>
	);
}
