import * as React from "react";
import { Button, Checkbox, Radio, Textarea } from "@cloudflare/kumo";
import { limits, postLines } from "./content.mjs";

// Render text only. Never make draft links, media URLs or custom blocks active.
const FormattedText = React.memo(function FormattedText({ lines }) {
	const groups = [];
	for (const { style, text, listItem, start } of lines) {
		const tag = listItem ? (listItem === "number" ? "ol" : "ul") : style === "normal" ? "p" : style;
		if (listItem && !start && groups.at(-1)?.tag === tag) groups.at(-1).items.push(text);
		else groups.push({ tag, start, items: [text] });
	}
	return groups.map(({ tag: Tag, items, start }, index) => (
		<Tag key={index} start={start}>
			{Tag === "ol" || Tag === "ul" ? items.map((text, i) => <li key={i}>{text}</li>) : items[0]}
		</Tag>
	));
});

function CurrentBody({ current, t }) {
	if (!current.blocks) return <p className="text-kumo-subtle">{t("noBody", "No body yet.")}</p>;
	return (
		<>
			<p className="text-xs text-kumo-subtle">
				{current.blocks} {current.blocks === 1 ? t("block", "block") : t("blocks", "blocks")}
				{current.embeds > 0 && (
					<>
						{" "}
						· {current.embeds} {current.embeds === 1 ? t("embed", "embedded item") : t("embeds", "embedded items")}
					</>
				)}
			</p>
			{current.lines.length > 0 && (
				<div className="ms-formatted" tabIndex={0} role="region" aria-label={t("currentBody", "Current body")}>
					<FormattedText lines={current.lines} />
				</div>
			)}
			{current.truncated && (
				<p className="text-xs text-kumo-subtle">{t("shortPreview", "Only the start of the body is shown.")}</p>
			)}
		</>
	);
}

function FormattingPreview({ body, t }) {
	const [open, setOpen] = React.useState(false);
	const lines = React.useMemo(() => postLines(body), [body]);
	return (
		<details onToggle={(event) => setOpen(event.currentTarget.open)}>
			<summary className="text-xs font-medium">
				{t("formatPreview", "Preview formatting")} · {lines.length}{" "}
				{lines.length === 1 ? t("block", "block") : t("blocks", "blocks")}
			</summary>
			<p className="text-xs text-kumo-subtle">
				{t("formatGuide", "Start a line with ## or ### for headings, - for bullets or 1. for a numbered list.")}
			</p>
			{open && (
				<div
					className="ms-formatted rounded-md border p-2.5"
					tabIndex={0}
					role="region"
					aria-label={t("formattedBody", "Formatted suggestion")}
				>
					<FormattedText lines={lines} />
				</div>
			)}
		</details>
	);
}

function BodyPlacement({ review, onChange, busy, t }) {
	return (
		<>
			<Radio.Group
				legend={t("placement", "Body placement")}
				value={review.bodyMode}
				onValueChange={(bodyMode) => onChange({ ...review, bodyMode })}
				disabled={busy}
			>
				<Radio.Item value="append" label={t("append", "Append to body")} />
				<Radio.Item value="replace" label={t("replaceBody", "Replace body")} />
			</Radio.Group>
			<div aria-live="polite" className="text-xs">
				{review.bodyMode === "replace" ? (
					<p className="text-kumo-danger">
						{t(
							"replaceWarning",
							"This removes the entire current body, including images, links, formatting and custom blocks.",
						)}
					</p>
				) : (
					<p className="text-kumo-subtle">
						{t("keepBody", "The new text goes at the end. All existing blocks, images and links stay in place.")}
					</p>
				)}
			</div>
		</>
	);
}

export function BriefReview({ review, onChange, onApply, busy, t }) {
	const { fields, chosen, result, bodyMode } = review;
	const selected = fields.filter(({ key }) => chosen[key]);
	const hasBody = fields.some(({ key, current }) => key === "body" && current.blocks > 0);
	const labels = {
		title: [t("currentTitle", "Current title"), t("suggestedTitle", "Suggested title")],
		excerpt: [t("currentExcerpt", "Current excerpt"), t("suggestedExcerpt", "Suggested excerpt")],
		body: [t("currentBody", "Current body"), t("suggestedBody", "Suggested body")],
	};
	let applyLabel = selected.length === 0 ? t("applySelected", "Apply selected") : t("insert", "Replace selected");
	if (chosen.body && bodyMode === "append") {
		if (selected.length > 1) applyLabel = t("applySelected", "Apply selected");
		else applyLabel = hasBody ? t("append", "Append to body") : t("insertBody", "Insert body");
	}
	return (
		<div className="ms-brief space-y-3">
			<p className="font-medium">{t("reviewChanges", "Review changes")}</p>
			<p className="text-xs text-kumo-subtle">
				{t(
					"chooseChanges",
					"Edit the suggestions and check only the fields you want to change. The editor’s usual autosave applies.",
				)}
			</p>
			{fields.map(({ key, label, current }) => {
				const body = key === "body";
				const unavailable = body && !current.supported;
				const [currentLabel, suggestedLabel] = labels[key];
				return (
					<div key={key} className="ms-brief-field border-t pt-3">
						<Checkbox
							label={label}
							checked={!!chosen[key]}
							disabled={busy || unavailable}
							onCheckedChange={(checked) =>
								onChange({
									...review,
									chosen: { ...chosen, [key]: checked },
									bodyMode: body ? "append" : bodyMode,
								})
							}
						/>
						{unavailable ? (
							<p className="text-kumo-danger">
								{t(
									"unsupportedBody",
									"Studio can’t read this body format. Edit the body in EmDash to keep its contents safe.",
								)}
							</p>
						) : (
							<>
								<div className="space-y-1 rounded-md border bg-kumo-tint p-2.5">
									<p className="text-xs font-medium text-kumo-subtle">{currentLabel}</p>
									{body ? (
										<CurrentBody current={current} t={t} />
									) : (
										<p className="ms-current-text">{current || t("empty", "Empty")}</p>
									)}
								</div>
								<Textarea
									className="w-full"
									label={suggestedLabel}
									value={result[key]}
									rows={body ? 6 : key === "title" ? 2 : 3}
									size="sm"
									maxLength={limits[key]}
									disabled={busy}
									onValueChange={(value) =>
										onChange({
											...review,
											result: { ...result, [key]: key === "title" ? value.replace(/[\r\n]+/g, " ") : value },
										})
									}
								/>
								{body && <FormattingPreview body={result.body} t={t} />}
								{body && hasBody && chosen.body && (
									<BodyPlacement review={review} onChange={onChange} busy={busy} t={t} />
								)}
							</>
						)}
					</div>
				);
			})}
			{selected.length > 1 && (
				<p className="text-xs text-kumo-subtle" aria-live="polite">
					{selected
						.map(({ key }) => {
							if (key === "title") return t("replaceTitle", "Replace title");
							if (key === "excerpt") return t("replaceExcerpt", "Replace excerpt");
							if (!hasBody) return t("insertBody", "Insert body");
							return bodyMode === "append" ? t("append", "Append to body") : t("replaceBody", "Replace body");
						})
						.join(" · ")}
				</p>
			)}
			<div className="flex flex-wrap gap-2">
				<Button type="button" size="sm" variant="primary" onClick={onApply} disabled={busy || !selected.length}>
					{applyLabel}
				</Button>
				<Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => onChange(null)}>
					{t("discard", "Discard")}
				</Button>
			</div>
		</div>
	);
}
