import * as React from "react";
import { Button, Checkbox, Textarea } from "@cloudflare/kumo";
import { useLingui } from "@lingui/react";
import { CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import { draftInputLimits } from "./content.mjs";
import { examples } from "./examples.mjs";
import { fieldIssue, metadataSchema, prepareMetadata, readPage } from "./page-metadata.mjs";

function Checklist({ page, labels, t }) {
	const rows = [
		{ label: t("title", "Title"), issue: !page.draft.title && t("missingTitle", "Add a page title.") },
		{ label: t("headings", "Headings"), issue: page.headingIssue },
		...page.targets.map((target) => ({
			label: labels[target.key],
			issue: fieldIssue(target, target.current),
			detail:
				target.key === "summary"
					? prepareMetadata(target.key, target.current).length + " / " + target.max
					: target.current.includes(",")
						? target.current.split(",").length + " " + t("terms", "terms")
						: t("oneTerm", "1 term"),
		})),
		...page.unavailable.map((key) => ({ label: labels[key], issue: t("missing", "No matching text field.") })),
	];
	if (!page.draft.body)
		rows.push({ label: t("copy", "Page text"), issue: t("empty", "No supported page text to send.") });
	const issues = rows.filter((row) => row.issue).length;
	return (
		<div className="ms-checklist rounded-md border p-2.5">
			<p role="status" className="font-medium">
				{issues ? t("attention", "Checks to review") + " (" + issues + ")" : t("passed", "All checks passed")}
			</p>
			<ul>
				{rows.map(({ label, issue, detail }) => (
					<li key={label}>
						{issue ? <WarningCircle aria-hidden="true" /> : <CheckCircle aria-hidden="true" />}
						<div>
							{label}
							{issue ? (
								<p className="text-xs text-kumo-subtle">{issue}</p>
							) : (
								<span className="sr-only"> {t("ok", "Passed")}</span>
							)}
						</div>
						{!issue && detail && <span className="text-xs text-kumo-subtle">{detail}</span>}
					</li>
				))}
			</ul>
		</div>
	);
}

function MetadataReview({ page, review, labels, t, onChange, onApply, onDiscard }) {
	const { chosen, values } = review;
	const selected = page.targets.filter(({ key }) => chosen[key]);
	return (
		<>
			{review.example && <p>{t("sample", "Edit this example to match your page.")}</p>}
			<p className="text-xs text-kumo-subtle">
				{t(
					"approval",
					"Only checked fields change. EmDash autosaves the draft. The separate SEO settings stay as they are.",
				)}
			</p>
			{page.targets.map((target) => {
				const { key, current, max } = target;
				const summary = key === "summary";
				const issue = fieldIssue(target, values[key]);
				return (
					<div key={key} className="ms-brief-field border-t pt-3">
						<Checkbox
							label={labels[key]}
							checked={!!chosen[key]}
							onCheckedChange={(checked) => onChange({ ...review, chosen: { ...chosen, [key]: checked } })}
						/>
						<div className="space-y-1 rounded-md border bg-kumo-tint p-2.5">
							<p className="text-xs font-medium text-kumo-subtle">
								{summary ? t("currentSummary", "Current summary") : t("currentKeywords", "Current keywords")}
							</p>
							<p className="ms-current-text">{current.trim() || t("blank", "Empty")}</p>
						</div>
						<Textarea
							className="w-full"
							label={
								summary ? t("suggestedSummary", "Suggested summary") : t("suggestedKeywords", "Suggested keywords")
							}
							value={values[key]}
							rows={3}
							size="sm"
							onValueChange={(value) => onChange({ ...review, values: { ...values, [key]: value } })}
							description={
								(summary ? "" : t("commas", "Separate terms with commas.") + " ") +
								prepareMetadata(key, values[key]).length +
								" / " +
								max
							}
						/>
						{issue && (
							<p role="alert" className="text-kumo-danger">
								{issue}
							</p>
						)}
					</div>
				);
			})}
			<div className="flex flex-wrap gap-2">
				<Button
					type="button"
					size="sm"
					variant="primary"
					disabled={!selected.length || selected.some((target) => fieldIssue(target, values[target.key]))}
					onClick={onApply}
				>
					{t("apply", "Apply selected")}
				</Button>
				<Button type="button" size="sm" variant="ghost" onClick={onDiscard}>
					{t("discard", "Discard")}
				</Button>
			</div>
		</>
	);
}

// EmDash revisions identify values. Check the schema too, since a field can be
// removed, remapped or given a shorter limit while a review is open.
function samePage(page, latest) {
	return (
		page.revision === latest.revision &&
		page.draft.body === latest.draft.body &&
		page.draft.title === latest.draft.title &&
		page.targets.length === latest.targets.length &&
		page.targets.every(({ key, field, current, max }) =>
			latest.targets.some((t) => t.key === key && t.field === field && t.current === current && t.max === max),
		)
	);
}

export function PagePanel({ editorDraft, options, apiRoot }) {
	const { i18n } = useLingui();
	const t = (id, message) => i18n._({ id: "studio.page." + id, message });
	const labels = { summary: t("summary", "Summary"), keywords: t("keywords", "Search keywords") };
	const [page, setPage] = React.useState(null);
	const [review, setReview] = React.useState(null);
	const [instructions, setInstructions] = React.useState("");
	const [consent, setConsent] = React.useState(false);
	const [ai, setAI] = React.useState();
	const [busy, setBusy] = React.useState(false);
	const [error, setError] = React.useState("");
	const [done, setDone] = React.useState(false);
	const request = React.useRef(null);
	const heading = React.useRef(null);
	const alert = React.useRef(null);
	const reviewing = Boolean(review);

	// The action that opened the review disappears. Keep keyboard navigation in
	// the panel, unless the editor has moved elsewhere during an AI request.
	React.useEffect(() => {
		if (
			page &&
			(document.activeElement === document.body || heading.current?.parentElement.contains(document.activeElement))
		) {
			heading.current?.focus();
		}
	}, [page, reviewing]);
	React.useEffect(() => {
		if (
			error &&
			(document.activeElement === document.body || heading.current?.parentElement.contains(document.activeElement))
		) {
			alert.current?.focus();
		}
	}, [error]);

	React.useEffect(() => {
		const status = new AbortController();
		apiFetch(apiRoot + "ai/status", { signal: status.signal })
			.then(parseApiResponse)
			.then((info) => {
				if (!status.signal.aborted) setAI(info);
			})
			.catch(() => {
				if (!status.signal.aborted) setAI(null);
			});
		return () => {
			status.abort();
			request.current?.abort();
		};
	}, [apiRoot]);

	const read = () => readPage(editorDraft.get(), options);
	const ready = ai?.ready === true && ai?.canManage === true;
	const locked = t("locked", "This page is read-only. Return to an editable draft to make changes.");
	const invalid = t("invalid", "Check the page field types and try again.");
	const stale = t("stale", "The page changed. Review the latest values and select the fields again.");

	function refresh(current, pending = null, message = "") {
		setPage(current);
		setDone(false);
		setConsent(false);
		setReview(pending && !current.readOnly && current.targets.length ? { ...pending, chosen: {} } : null);
		setError(current.readOnly ? "" : message);
	}

	async function generate(example) {
		if (busy || (!example && (!ready || !consent || !page.draft.body))) return;
		const current = read();
		if (current.readOnly || !samePage(page, current))
			return refresh(current, null, t("recheck", "The page changed. Review the page text again before continuing."));
		setError("");
		setDone(false);
		if (example) return setReview({ chosen: {}, values: examples.metadata, example: true });
		const controller = new AbortController();
		request.current = controller;
		setBusy(true);
		try {
			const response = await apiFetch(apiRoot + "abilities/studio/suggest-page-metadata/run", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					draft: page.draft,
					...(instructions.trim() ? { instructions: instructions.trim() } : {}),
				}),
				signal: controller.signal,
			});
			const data = await parseApiResponse(response);
			if (controller.signal.aborted) return;
			const result = metadataSchema.safeParse(data?.result);
			if (!result.success) return setError(t("badResponse", "The suggestions were incomplete or invalid. Try again."));
			const next = { chosen: {}, values: result.data };
			const latest = read();
			if (latest.readOnly || !samePage(page, latest)) return refresh(latest, next, stale);
			setReview(next);
		} catch (cause) {
			if (!controller.signal.aborted)
				setError(cause instanceof Error ? cause.message : t("failed", "Generation failed. Try again."));
		} finally {
			if (!controller.signal.aborted) setBusy(false);
		}
	}

	function apply() {
		const current = read();
		if (current.readOnly || !samePage(page, current)) return refresh(current, review, stale);
		const operations = [];
		for (const target of current.targets) {
			if (!review.chosen[target.key]) continue;
			const value = prepareMetadata(target.key, review.values[target.key]);
			const issue = fieldIssue(target, value);
			if (issue) return setError(issue);
			operations.push({ op: "set", field: target.field, value });
		}
		if (!operations.length) return setError(invalid);
		const result = editorDraft.patch(operations, { expectedRevision: page.revision });
		if (!result.ok) {
			if (result.code === "EDITOR_DRAFT_STALE") return refresh(read(), review, stale);
			return setError(result.code === "EDITOR_DRAFT_READ_ONLY" ? locked : invalid);
		}
		refresh(read());
		setDone(true);
	}

	return (
		<div className="ms-page-search space-y-3 text-sm">
			<h3 ref={heading} tabIndex={-1} className="text-sm font-medium">
				{review ? t("review", "Review search text") : t("checklist", "Pre-publish checklist")}
			</h3>
			{!review && (
				<>
					{!page && (
						<p>
							{t(
								"local",
								"Check the title, headings, summary and search keywords in your browser. No page text is sent.",
							)}
						</p>
					)}
					{page && <Checklist page={page} labels={labels} t={t} />}
					<Button type="button" size="sm" variant="secondary" onClick={() => refresh(read())} disabled={busy}>
						{page ? t("recheckButton", "Check again") : t("check", "Check page")}
					</Button>
				</>
			)}
			{done && <p role="status">{t("done", "Selected fields updated in the editor.")}</p>}
			{error && (
				<p role="alert" tabIndex={-1} ref={alert} className="text-kumo-danger">
					{error}
				</p>
			)}
			{page?.notice && <p className="text-xs text-kumo-subtle">{page.notice}</p>}
			{page?.readOnly ? (
				<p>{locked}</p>
			) : page && !page.targets.length ? (
				<p>{t("unavailable", "This page has no compatible summary or keyword fields.")}</p>
			) : review ? (
				<MetadataReview
					page={page}
					labels={labels}
					review={review}
					t={t}
					onChange={(next) => {
						setError("");
						setReview(next);
					}}
					onApply={apply}
					onDiscard={() => refresh(read())}
				/>
			) : (
				page && (
					<div className="space-y-3 border-t pt-3">
						<p className="font-medium">{t("search", "Search suggestions")}</p>
						{page.draft.body && (
							<details>
								<summary>{t("source", "Page text to send")}</summary>
								<div
									className="ms-current-text rounded-md border p-2.5"
									tabIndex={0}
									role="region"
									aria-label={t("preview", "Page text preview")}
								>
									{[page.draft.title, page.draft.body].filter(Boolean).join("\n\n")}
								</div>
							</details>
						)}
						{page.truncated && (
							<p>{t("truncated", "Only the text in the preview will be sent. Long text has been shortened.")}</p>
						)}
						{ready && page.draft.body ? (
							<>
								<Textarea
									size="sm"
									label={t("instructions", "Instructions (optional)")}
									rows={2}
									value={instructions}
									onValueChange={setInstructions}
									maxLength={draftInputLimits.instructions}
									description={ai.models?.post}
									disabled={busy}
								/>
								<Checkbox
									label={t("consent", "Send this page’s text to Cloudflare Workers AI")}
									checked={consent}
									onCheckedChange={(checked) => setConsent(Boolean(checked))}
									disabled={busy}
								/>
							</>
						) : (
							<p className="text-xs text-kumo-subtle">
								{!page.draft.body
									? t("noSource", "Add page text to generate suggestions. You can still try an example.")
									: ai === undefined
										? t("loading", "Checking Workers AI availability…")
										: t("offline", "Workers AI is unavailable. You can still try an example.")}
							</p>
						)}
						<div className="flex flex-wrap gap-2">
							{ready && page.draft.body && (
								<Button
									type="button"
									size="sm"
									disabled={busy || !consent}
									loading={busy}
									onClick={() => generate(false)}
								>
									{t("generate", "Generate suggestions")}
								</Button>
							)}
							<Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => generate(true)}>
								{t("example", "Try example")}
							</Button>
						</div>
					</div>
				)
			)}
		</div>
	);
}
