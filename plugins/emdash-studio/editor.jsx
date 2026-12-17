import * as React from "react";
import { Button, Checkbox, Radio, Select, Textarea } from "@cloudflare/kumo";
import { useLingui } from "@lingui/react";
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import { examples } from "./examples.mjs";
import { BriefReview } from "./brief-review.jsx";
import { PagePanel } from "./page-panel.jsx";
import {
	bodyPreview,
	clipFieldText,
	draftInputLimits,
	extractDraftText,
	limits,
	normalizeSingleLine,
	plainTextError,
	postSchema,
	reviewedBody,
} from "./content.mjs";

const apiRoot = "/_emdash/api/plugins/model-studio/";

// The host's SEO fields save independently, even on published entries.
// Only configured collection fields with compatible types may be changed.
function targets(snapshot, mapping) {
	const definitions = Array.isArray(snapshot?.fieldDefinitions) ? snapshot.fieldDefinitions : [];
	return Object.entries(mapping).flatMap(([key, field]) => {
		if (!field || field === "slug" || field.startsWith("seo.")) return [];
		const definition = definitions.find((d) => d.slug === field);
		const types = key === "body" ? ["portableText"] : ["string", "text"];
		return types.includes(definition?.type) ? [{ key, field, label: definition.label }] : [];
	});
}

function readDraft(snapshot, mapping) {
	const fields = snapshot?.fields && typeof snapshot.fields === "object" ? snapshot.fields : {};
	const title = mapping.title && typeof fields[mapping.title] === "string" ? fields[mapping.title].trim() : "";
	const excerpt = mapping.excerpt && typeof fields[mapping.excerpt] === "string" ? fields[mapping.excerpt].trim() : "";
	const body = mapping.body ? extractDraftText(fields[mapping.body]) : { text: "", truncated: false };
	return { title, excerpt, body };
}

function briefReview(snapshot, mapping, result) {
	const fields = targets(snapshot, mapping).map((item) => {
		const value = snapshot.fields?.[item.field];
		const current = item.key === "body" ? bodyPreview(value) : typeof value === "string" ? value : "";
		return { ...item, current };
	});
	return {
		kind: "brief",
		fields,
		revision: snapshot.revision,
		result,
		chosen: {},
		bodyMode: "append",
	};
}

function availableActions(snapshot, mapping) {
	const list = targets(snapshot, mapping);
	const actions = [];
	if (list.some((item) => item.key === "excerpt")) actions.push("excerpt");
	if (list.some((item) => item.key === "title")) actions.push("titles");
	if (list.length > 0) actions.push("brief");
	return actions;
}

function defaultAction(snapshot, mapping) {
	const actions = availableActions(snapshot, mapping);
	const { body } = readDraft(snapshot, mapping);
	if (body.text) {
		if (actions.includes("excerpt")) return "excerpt";
		if (actions.includes("titles")) return "titles";
	}
	return actions.includes("brief") ? "brief" : (actions[0] ?? "brief");
}

function PostPanel({ editorDraft, initialMapping, overrides }) {
	const { i18n } = useLingui();
	const t = (id, message) => i18n._({ id: "studio.panel." + id, message });
	const needsTarget = !overrides.title || !overrides.excerpt || !overrides.body;
	const [targetState, setTargetState] = React.useState(needsTarget ? "loading" : "ready");
	const [targetError, setTargetError] = React.useState("");
	const [mapping, setMapping] = React.useState(initialMapping);
	const [readySnapshot, setReadySnapshot] = React.useState(() => (needsTarget ? null : editorDraft.get()));
	const [action, setAction] = React.useState(() =>
		needsTarget ? "brief" : defaultAction(editorDraft.get(), initialMapping),
	);
	const [prompt, setPrompt] = React.useState("");
	const [instructions, setInstructions] = React.useState("");
	// Consent stays in memory for the current entry/locale and resets on remount.
	const [consent, setConsent] = React.useState(false);
	const [busy, setBusy] = React.useState(false);
	const [review, setReview] = React.useState(null);
	const [error, setError] = React.useState("");
	const [done, setDone] = React.useState("");
	const [ai, setAI] = React.useState(null);
	const mounted = React.useRef(true);
	const mappingError = t("mappingError", "Could not load the site’s field mapping. Retry to continue.");

	const loadTarget = React.useCallback(() => {
		setTargetState("loading");
		setTargetError("");
		setReview(null);
		setError("");
		setDone("");
		apiFetch(apiRoot + "post-target")
			.then((response) => parseApiResponse(response))
			.then((target) => {
				if (!mounted.current) return;
				const hasField = (key, allowNull = false) =>
					overrides[key] ||
					(key + "Field" in target &&
						(typeof target[key + "Field"] === "string" || (allowNull && target[key + "Field"] === null)));
				if (
					!target ||
					typeof target !== "object" ||
					!hasField("title") ||
					!hasField("excerpt", true) ||
					!hasField("body")
				)
					throw new Error(mappingError);
				const next = {
					title: overrides.title ? initialMapping.title : target.titleField,
					excerpt: overrides.excerpt ? initialMapping.excerpt : target.excerptField,
					body: overrides.body ? initialMapping.body : target.bodyField,
				};
				const snapshot = editorDraft.get();
				setMapping(next);
				setReadySnapshot(snapshot);
				setAction(defaultAction(snapshot, next));
				setTargetState("ready");
			})
			.catch((cause) => {
				if (!mounted.current) return;
				setTargetState("error");
				setTargetError(cause instanceof Error && cause.message ? cause.message : mappingError);
			});
	}, [editorDraft, initialMapping, mappingError, overrides]);

	React.useEffect(() => {
		mounted.current = true;
		apiFetch(apiRoot + "ai/status")
			.then((response) => parseApiResponse(response))
			.then((status) => {
				if (mounted.current) setAI(status);
			})
			.catch(() => {
				if (mounted.current) setAI(null);
			});
		if (needsTarget) loadTarget();
		return () => {
			mounted.current = false;
		};
	}, [loadTarget, needsTarget]);

	const readOnly = t("locked", "This post is read-only. Return to an editable draft to try again.");
	const invalid = t("invalid", "Check the post field types and try again.");
	const stale = t("stale", "The post changed. Review the current text and select the fields again.");
	const staleSingle = t("staleSingle", "The post changed. Review the current text and apply again.");
	const emptyDraft = t("emptyDraft", "Add body text to this post before generating from the draft.");

	const actions = React.useMemo(
		() => (readySnapshot ? availableActions(readySnapshot, mapping) : []),
		[readySnapshot, mapping],
	);
	const activeAction = actions.includes(action) ? action : (actions[0] ?? "brief");
	const actionLabels = {
		excerpt: t("actionExcerpt", "Write an excerpt"),
		titles: t("actionTitles", "Suggest titles"),
		brief: t("actionBrief", "Draft from brief"),
	};
	const actionItems = actions.map((value) => ({ value, label: actionLabels[value] }));
	const isDraftAction = activeAction === "excerpt" || activeAction === "titles";

	if (targetState === "loading") {
		return (
			<div className="space-y-3 text-sm">
				<p role="status" className="text-kumo-subtle">
					{t("loadingMapping", "Loading field settings…")}
				</p>
			</div>
		);
	}

	if (targetState === "error") {
		return (
			<div className="space-y-3 text-sm">
				<p role="alert" className="text-kumo-danger">
					{targetError || mappingError}
				</p>
				<Button type="button" size="sm" variant="secondary" onClick={loadTarget}>
					{t("retry", "Retry")}
				</Button>
			</div>
		);
	}

	async function generate(example = false) {
		setDone("");
		const snapshot = editorDraft.get();
		if (snapshot.readOnly) return setError(readOnly);
		const fields = targets(snapshot, mapping);
		if (!fields.length) return setError(invalid);

		if (activeAction === "brief") {
			if (example) {
				setError("");
				setReview(briefReview(snapshot, mapping, examples.post));
				return;
			}
			setBusy(true);
			setError("");
			try {
				const response = await apiFetch(apiRoot + "abilities/studio/generate-post/run", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ prompt: prompt.trim() }),
				});
				const { result } = await parseApiResponse(response);
				if (!mounted.current) return;
				const parsed = postSchema.safeParse(result);
				if (!parsed.success) return setError(t("invalidPost", "The suggestion was incomplete or invalid. Try again."));
				// The request contains only the brief. Compare with the draft as it is now.
				const latest = editorDraft.get();
				if (latest.readOnly) return setError(readOnly);
				if (!targets(latest, mapping).length) return setError(invalid);
				setReview(briefReview(latest, mapping, { ...parsed.data, title: normalizeSingleLine(parsed.data.title) }));
			} catch (cause) {
				if (mounted.current)
					setError(cause instanceof Error ? cause.message : t("error", "Generation failed. Try again."));
			} finally {
				if (mounted.current) setBusy(false);
			}
			return;
		}

		const targetKey = activeAction === "excerpt" ? "excerpt" : "title";
		const target = fields.find((item) => item.key === targetKey);
		if (!target) return setError(invalid);
		const draft = readDraft(snapshot, mapping);

		if (example) {
			setError("");
			if (activeAction === "excerpt") {
				setReview({
					kind: "excerpt",
					field: target,
					current: draft.excerpt,
					value: examples.excerpt.excerpt,
					truncated: false,
					revision: snapshot.revision,
				});
			} else {
				const options = examples.titles.titles;
				setReview({
					kind: "titles",
					field: target,
					current: draft.title,
					options,
					selected: "0",
					value: normalizeSingleLine(options[0].title),
					truncated: false,
					revision: snapshot.revision,
				});
			}
			return;
		}

		if (!consent) return setError(t("consentRequired", "Approve sending this draft’s text to Cloudflare Workers AI."));
		if (!draft.body.text) return setError(emptyDraft);

		setBusy(true);
		setError("");
		try {
			const ability = activeAction === "excerpt" ? "suggest-excerpt" : "suggest-titles";
			const clippedTitle = clipFieldText(draft.title, draftInputLimits.title);
			const clippedExcerpt = clipFieldText(draft.excerpt, draftInputLimits.excerpt);
			const payload = {
				draft: {
					...(clippedTitle ? { title: clippedTitle } : {}),
					...(clippedExcerpt ? { excerpt: clippedExcerpt } : {}),
					body: draft.body.text,
				},
				...(instructions.trim() ? { instructions: instructions.trim() } : {}),
			};
			const response = await apiFetch(apiRoot + "abilities/studio/" + ability + "/run", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			});
			const { result } = await parseApiResponse(response);
			if (!mounted.current) return;
			if (activeAction === "excerpt") {
				setReview({
					kind: "excerpt",
					field: target,
					current: draft.excerpt,
					value: result.excerpt,
					truncated: draft.body.truncated,
					revision: snapshot.revision,
				});
			} else {
				const options = result.titles.map((item) => ({
					angle: normalizeSingleLine(item.angle),
					title: normalizeSingleLine(item.title),
				}));
				setReview({
					kind: "titles",
					field: target,
					current: draft.title,
					options,
					selected: "0",
					value: options[0]?.title ?? "",
					truncated: draft.body.truncated,
					revision: snapshot.revision,
				});
			}
		} catch (cause) {
			if (mounted.current)
				setError(cause instanceof Error ? cause.message : t("error", "Generation failed. Try again."));
		} finally {
			if (mounted.current) setBusy(false);
		}
	}

	function refreshBrief(snapshot) {
		const next = briefReview(snapshot, mapping, review.result);
		setReview(next.fields.length ? next : null);
		setError(snapshot.readOnly ? readOnly : next.fields.length ? stale : invalid);
	}

	function insertBrief() {
		const current = editorDraft.get();
		if (current.readOnly) return setError(readOnly);
		if (current.revision !== review.revision) return refreshBrief(current);
		const currentTargets = targets(current, mapping);
		const selectedFields = review.fields.filter(({ key }) => review.chosen[key]);
		if (
			!selectedFields.length ||
			!selectedFields.every(({ key, field }) => currentTargets.some((item) => item.key === key && item.field === field))
		) {
			setReview(null);
			return setError(invalid);
		}
		// Build the whole patch first. The preview may be clipped, so append only
		// to the original blocks from this exact revision, never to preview text.
		const operations = [];
		for (const { key, field, label } of selectedFields) {
			const text = key === "title" ? normalizeSingleLine(review.result.title) : review.result[key];
			const problem = plainTextError(text, limits[key]);
			if (problem) return setError(label + " — " + problem);
			const value = key === "body" ? reviewedBody(current.fields?.[field], text, review.bodyMode) : text.trim();
			if (value === null) return setError(invalid);
			operations.push({ op: "set", field, value });
		}
		const result = editorDraft.patch(operations, { expectedRevision: review.revision });
		if (!result.ok) {
			if (result.code === "EDITOR_DRAFT_STALE") return refreshBrief(editorDraft.get());
			return setError(result.code === "EDITOR_DRAFT_READ_ONLY" ? readOnly : invalid);
		}
		setReview(null);
		setError("");
		setDone(t("done", "Selected fields updated in the editor."));
	}

	function applySingleField() {
		const current = editorDraft.get();
		if (current.readOnly) return setError(readOnly);
		const isTitle = review.kind === "titles";
		const max = isTitle ? limits.title : limits.excerpt;
		const prepared = isTitle ? normalizeSingleLine(review.value) : review.value.trim();
		const problem = plainTextError(prepared, max, { singleLine: isTitle });
		if (problem) return setError(problem);
		// Bind the patch strictly to the exact field slug that was reviewed.
		const target = targets(current, mapping).find(
			(item) => item.key === review.field.key && item.field === review.field.field,
		);
		if (!target) {
			setReview(null);
			return setError(invalid);
		}
		const operations = [{ op: "set", field: target.field, value: prepared }];
		const result =
			current.revision === review.revision
				? editorDraft.patch(operations, { expectedRevision: review.revision })
				: { ok: false, code: "EDITOR_DRAFT_STALE" };
		if (!result.ok) {
			if (result.code === "EDITOR_DRAFT_STALE") {
				const latest = editorDraft.get();
				const refreshed = targets(latest, mapping).find(
					(item) => item.key === review.field.key && item.field === review.field.field,
				);
				if (!refreshed) {
					setReview(null);
					return setError(invalid);
				}
				const latestFields = latest?.fields && typeof latest.fields === "object" ? latest.fields : {};
				const latestValue =
					typeof latestFields[refreshed.field] === "string" ? latestFields[refreshed.field].trim() : "";
				setReview({
					...review,
					field: refreshed,
					current: latestValue,
					revision: latest.revision,
				});
				return setError(latest.readOnly ? readOnly : staleSingle);
			}
			return setError(result.code === "EDITOR_DRAFT_READ_ONLY" ? readOnly : invalid);
		}
		setReview(null);
		setError("");
		setDone(
			review.kind === "excerpt"
				? t("excerptDone", "Excerpt updated in the editor.")
				: t("titleDone", "Title updated in the editor."),
		);
	}

	const aiDescription =
		ai?.canManage === false
			? t("permission", "Generation requires plugin management access. You can still try an example.")
			: ai?.ready
				? ai.models.post +
					" · " +
					(isDraftAction
						? t("draftPrivacy", "Cloudflare Workers AI receives your draft text only when you approve below.")
						: t("privacy", "Cloudflare Workers AI receives your brief. The post stays in the editor."))
				: t("offline", "Workers AI is unavailable. You can still try an example.");

	return (
		<div className="space-y-3 text-sm">
			{actionItems.length > 1 && (
				<Select
					className="w-full"
					size="sm"
					label={t("action", "Action")}
					value={activeAction}
					disabled={busy}
					items={actionItems}
					onValueChange={(value) => {
						if (!value) return;
						setAction(value);
						setReview(null);
						setError("");
						setDone("");
					}}
				/>
			)}
			{isDraftAction ? (
				<>
					<Textarea
						label={t("instructions", "Instructions (optional)")}
						value={instructions}
						onValueChange={setInstructions}
						rows={2}
						maxLength={draftInputLimits.instructions}
						disabled={busy}
						size="sm"
						placeholder={
							activeAction === "excerpt"
								? t("excerptPlaceholder", "Keep it conversational. Focus on the reader.")
								: t("titlesPlaceholder", "Keep it specific. Avoid clickbait.")
						}
						description={aiDescription}
					/>
					<Checkbox
						label={t("consent", "Send this draft’s text to Cloudflare Workers AI")}
						checked={consent}
						disabled={busy || !ai?.ready || !ai?.canManage}
						onCheckedChange={(checked) => {
							setConsent(Boolean(checked));
							if (checked) setError("");
						}}
					/>
					<div className="flex flex-wrap gap-2">
						<Button
							type="button"
							size="sm"
							loading={busy}
							disabled={!consent || busy || !ai?.ready || !ai?.canManage}
							onClick={() => generate(false)}
						>
							{activeAction === "titles"
								? t("generateTitles", "Generate suggestions")
								: t("generateExcerpt", "Generate suggestion")}
						</Button>
						<Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => generate(true)}>
							{t("example", "Try example")}
						</Button>
					</div>
				</>
			) : (
				<>
					<Textarea
						label={t("brief", "Post brief")}
						placeholder={t("briefPlaceholder", "Write a short checklist for testing a contact form.")}
						value={prompt}
						onValueChange={setPrompt}
						rows={4}
						maxLength={3000}
						disabled={busy}
						size="sm"
						description={aiDescription}
					/>
					<div className="flex flex-wrap gap-2">
						<Button
							type="button"
							size="sm"
							loading={busy}
							disabled={!prompt.trim() || busy || !ai?.ready || !ai?.canManage}
							onClick={() => generate(false)}
						>
							{t("generate", "Generate suggestion")}
						</Button>
						<Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => generate(true)}>
							{t("example", "Try example")}
						</Button>
					</div>
				</>
			)}
			{review?.kind === "excerpt" && (
				<div className="space-y-3 border-t pt-3">
					{review.truncated && (
						<p className="text-xs text-kumo-subtle">
							{t("truncated", "Only the first part of a long draft was sent.")}
						</p>
					)}
					<div className="space-y-1">
						<p className="text-xs font-medium text-kumo-subtle">{t("currentExcerpt", "Current excerpt")}</p>
						<p className="rounded-md border bg-kumo-tint p-2.5 text-sm">
							{review.current || <span className="text-kumo-subtle">{t("noExcerpt", "No excerpt yet.")}</span>}
						</p>
					</div>
					<Textarea
						className="w-full"
						label={t("suggestedExcerpt", "Suggested excerpt")}
						value={review.value}
						onValueChange={(value) => {
							setError("");
							setReview((old) => (old ? { ...old, value } : old));
						}}
						rows={4}
						maxLength={limits.excerpt}
						disabled={busy}
						size="sm"
						description={`${review.value.trim().length} / ${limits.excerpt} · ${t("autosave", "The editor’s usual autosave applies after insertion.")}`}
					/>
					<div className="flex flex-wrap gap-2">
						<Button
							type="button"
							size="sm"
							variant="primary"
							onClick={applySingleField}
							disabled={busy || !review.value.trim()}
						>
							{t("useExcerpt", "Use excerpt")}
						</Button>
						<Button
							type="button"
							size="sm"
							variant="ghost"
							disabled={busy}
							onClick={() => {
								setReview(null);
								setError("");
							}}
						>
							{t("discard", "Discard")}
						</Button>
					</div>
				</div>
			)}
			{review?.kind === "titles" && (
				<div className="space-y-3 border-t pt-3">
					{review.truncated && (
						<p className="text-xs text-kumo-subtle">
							{t("truncated", "Only the first part of a long draft was sent.")}
						</p>
					)}
					<div className="space-y-1">
						<p className="text-xs font-medium text-kumo-subtle">{t("currentTitle", "Current title")}</p>
						<p className="rounded-md border bg-kumo-tint p-2.5 text-sm">
							{review.current || <span className="text-kumo-subtle">{t("noTitle", "No title yet.")}</span>}
						</p>
					</div>
					<Radio.Group
						appearance="card"
						legend={t("suggestedTitles", "Suggested titles")}
						value={review.selected}
						disabled={busy}
						onValueChange={(value) => {
							const option = review.options[Number(value)];
							setError("");
							setReview((old) =>
								old && option ? { ...old, selected: value, value: normalizeSingleLine(option.title) } : old,
							);
						}}
					>
						{review.options.map((option, index) => (
							<Radio.Item key={index} value={String(index)} label={option.title} description={option.angle} />
						))}
					</Radio.Group>
					<Textarea
						className="w-full"
						label={t("selectedTitle", "Selected title")}
						value={review.value}
						onValueChange={(value) => {
							setError("");
							setReview((old) => (old ? { ...old, value: value.replace(/[\r\n]+/g, " ") } : old));
						}}
						rows={2}
						maxLength={limits.title}
						disabled={busy}
						size="sm"
						description={`${normalizeSingleLine(review.value).length} / ${limits.title} · ${t("autosave", "The editor’s usual autosave applies after insertion.")}`}
					/>
					<div className="flex flex-wrap gap-2">
						<Button
							type="button"
							size="sm"
							variant="primary"
							onClick={applySingleField}
							disabled={busy || !normalizeSingleLine(review.value)}
						>
							{t("useTitle", "Use title")}
						</Button>
						<Button
							type="button"
							size="sm"
							variant="ghost"
							disabled={busy}
							onClick={() => {
								setReview(null);
								setError("");
							}}
						>
							{t("discard", "Discard")}
						</Button>
					</div>
				</div>
			)}
			{review?.kind === "brief" && (
				<BriefReview
					t={t}
					review={review}
					busy={busy}
					onChange={(next) => {
						setError("");
						setReview(next);
					}}
					onApply={insertBrief}
				/>
			)}
			{error && (
				<p role="alert" className="text-kumo-danger">
					{error}
				</p>
			)}
			{done && <p role="status">{done}</p>}
		</div>
	);
}

export function createEditorPanels(options = {}) {
	const {
		collection = "posts",
		titleField = "title",
		excerptField = "excerpt",
		bodyField = "content",
	} = options;
	const mapping = { title: titleField, excerpt: excerptField, body: bodyField };
	const overrides = {
		title: "titleField" in options,
		excerpt: "excerptField" in options,
		body: "bodyField" in options,
	};
	const panels = [
		{
			id: "post-suggestion",
			title: "Model Studio",
			collections: [collection],
			minRole: 50, // The generation route requires plugins:manage.
			isVisible: ({ editorDraft }) => Boolean(editorDraft),
			component: ({ editorDraft, entry, locale }) => (
				<PostPanel
					key={entry.id + "/" + locale}
					editorDraft={editorDraft}
					initialMapping={mapping}
					overrides={overrides}
				/>
			),
		},
	];
	const page = options.page;
	if (page) {
		panels.push({
			id: "page-search",
			title: "Model Studio",
			collections: [page.collection ?? "pages"],
			minRole: 50,
			isVisible: ({ editorDraft }) => Boolean(editorDraft),
			component: ({ editorDraft, entry, locale }) => (
				<PagePanel key={entry.id + "/" + locale} editorDraft={editorDraft} options={page} apiRoot={apiRoot} />
			),
		});
	}
	return panels;
}

export const contentEditorPanels = createEditorPanels();
