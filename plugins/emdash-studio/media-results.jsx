import * as React from "react";
import { Badge, Button, Checkbox, InputGroup, LayerCard, LinkButton } from "@cloudflare/kumo";
import { ArrowSquareOut, ImageSquare, MagnifyingGlass, FileImage } from "@phosphor-icons/react";
import { useLingui } from "@lingui/react";
import { summary } from "./media-view.mjs";

export function LibraryLink() {
	const { i18n } = useLingui();
	return (
		<LinkButton variant="outline" href="/_emdash/admin/media" target="_blank" rel="noopener noreferrer">
			{i18n._("Open Media Library")} <ArrowSquareOut aria-hidden="true" />
		</LinkButton>
	);
}

function dimensions(item, t) {
	return item.width && item.height ? t("{width} × {height}", item) : t("Unknown dimensions");
}

function Details({ item, onPreview, preview, previewFailed, pending, t }) {
	const available = !previewFailed && ["shore.jpg", "lake-walk.webp"].includes(item.filename);
	return (
		<section className="ms-inspect rounded-lg border bg-kumo-base" aria-label={t("Image details")}>
			<div className="ms-row">
				<h3 className="font-semibold">{item.filename}</h3>
				{available && !preview && (
					<Button
						size="sm"
						variant="outline"
						icon={<ImageSquare aria-hidden="true" />}
						disabled={pending}
						onClick={onPreview}
					>
						{t("Preview")}
					</Button>
				)}
			</div>
			{preview && <img src={preview} alt={t("Fictional illustration of a lake shore")} />}
			<p>
				{item.mimeType} · {dimensions(item, t)} ·{" "}
				{item.size == null ? t("Unknown size") : t("{size} bytes", { size: item.size })}
			</p>
			<dl>
				<dt>{t("Alt text")}</dt>
				<dd>{item.altState === "blank" ? t("Blank") : item.altState === "present" ? item.alt : t("Unknown")}</dd>
				<dt>{t("Caption")}</dt>
				<dd>{item.caption || t("None available")}</dd>
			</dl>
			{!available && <p>{t("Preview unavailable. You can still review the metadata.")}</p>}
		</section>
	);
}

export function MediaResults({ result, visible, onFilter, onMore, onDetails, onPreview, pending }) {
	const { i18n } = useLingui();
	const t = (message, values) => i18n._(message, values);
	const { filters, detail, preview } = result;
	return (
		<div className="ms-media">
			<div className="ms-row">
				<h3 className="font-semibold">{t("Image results")}</h3>
				{result.nextRef && (
					<Button variant="outline" size="sm" disabled={pending} onClick={onMore}>
						{t("More images")}
					</Button>
				)}
			</div>
			<p role="status" aria-live="polite" aria-atomic="true">
				{summary(result, visible, t)}
			</p>
			{detail && (
				<Details
					previewFailed={result.previewFailed}
					item={detail}
					onPreview={onPreview}
					preview={preview}
					pending={pending}
					t={t}
				/>
			)}
			<div className="ms-find">
				<InputGroup size="base" className="w-full min-w-0">
					<InputGroup.Addon>
						<MagnifyingGlass className="h-4 w-4" aria-hidden="true" />
					</InputGroup.Addon>
					<InputGroup.Input
						type="search"
						aria-label={t("Filter images")}
						placeholder={t("Filter filename, caption or alt text")}
						maxLength={500}
						readOnly={pending}
						value={filters.query}
						onChange={(event) => onFilter({ ...filters, query: event.target.value })}
					/>
				</InputGroup>
				<Checkbox
					label={t("Landscape")}
					checked={filters.landscape}
					disabled={pending}
					onCheckedChange={(landscape) => onFilter({ ...filters, landscape })}
				/>
				<Checkbox
					label={t("Blank alt text")}
					checked={filters.blankAlt}
					disabled={pending}
					onCheckedChange={(blankAlt) => onFilter({ ...filters, blankAlt })}
				/>
				<Button variant="ghost" size="sm" disabled={pending} onClick={() => onFilter()}>
					{t("Clear filters")}
				</Button>
			</div>
			{!result.items.length ? (
				<p>{t("No images returned. Try the Media Library.")}</p>
			) : (
				!visible.length && (
					<p>{t("No matches among the images checked. Try a different filter or the Media Library.")}</p>
				)
			)}
			{!result.canInspect && result.items.length > 0 && (
				<p>{t("Details unavailable. Start a new search to check again.")}</p>
			)}
			<ol className="ms-gallery">
				{visible.map((item, index) => (
					<li key={item.key}>
						<LayerCard className="ms-file">
							<div className="ms-file-icon rounded-md bg-kumo-tint text-kumo-subtle" aria-hidden="true">
								<FileImage size={24} />
							</div>
							<div className="min-w-0">
								<p className="text-sm font-medium">
									<span className="text-kumo-subtle">{index + 1}. </span>
									<bdi>{item.filename}</bdi>
								</p>
								<p className="text-sm text-kumo-subtle">
									{item.mimeType} · {dimensions(item, t)}
								</p>
								{item.reasons.length > 0 && <p className="text-xs text-kumo-subtle">{item.reasons.join(" · ")}</p>}
							</div>
							<div className="ms-file-actions">
								<Badge variant="secondary">
									{item.altState === "unknown"
										? t("Unknown alt text")
										: item.altState === "blank"
											? t("Blank alt text")
											: t("Has alt text")}
								</Badge>
								<Button
									size="sm"
									variant="outline"
									aria-label={t("Details for {filename}, result {position}", {
										filename: item.filename,
										position: index + 1,
									})}
									disabled={pending || !result.canInspect || !item.ref}
									onClick={() => onDetails(index + 1, item.ref)}
								>
									{t("Details")}
								</Button>
							</div>
						</LayerCard>
					</li>
				))}
			</ol>
		</div>
	);
}
