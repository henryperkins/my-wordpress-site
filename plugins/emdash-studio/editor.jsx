import * as React from "react";
import { Button, Checkbox, Textarea } from "@cloudflare/kumo";
import { useLingui } from "@lingui/react";
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import { examples } from "./examples.mjs";
import { portableText } from "./content.mjs";

// The host's SEO fields save independently, even on published entries.
// Only configured collection fields with compatible types may be replaced.
function targets(snapshot, mapping) {
	return Object.entries(mapping).flatMap(([key, field]) => {
		if (!field || field === "slug" || field.startsWith("seo.")) return [];
		const definition = snapshot.fieldDefinitions.find((d) => d.slug === field);
		const types = key === "body" ? ["portableText"] : ["string", "text"];
		return types.includes(definition?.type) ? [{ key, field, label: definition.label }] : [];
	});
}

function PostPanel({ editorDraft, mapping }) {
	const { i18n } = useLingui();
	const t = (id, message) => i18n._({ id: "studio.panel." + id, message });
	const [prompt, setPrompt] = React.useState("");
	const [busy, setBusy] = React.useState(false);
	const [review, setReview] = React.useState(null);
	const [chosen, setChosen] = React.useState({});
	const [error, setError] = React.useState("");
	const [done, setDone] = React.useState(false);
	const [ai, setAI] = React.useState(null);
	React.useEffect(() => {
		apiFetch("/_emdash/api/plugins/model-studio/ai/status")
			.then((response) => parseApiResponse(response))
			.then(setAI)
			.catch(() => setAI(null));
	}, []);
	const readOnly = t("locked", "This post is read-only. Return to an editable draft to try again.");
	const invalid = t("invalid", "Check the post field types and try again.");
	const stale = t("stale", "The post changed. Review the current text and select the fields again.");

	async function generate(example = false) {
		setDone(false);
		const snapshot = editorDraft.get();
		if (snapshot.readOnly) return setError(readOnly);
		const fields = targets(snapshot, mapping);
		if (!fields.length) return setError(invalid);
		if (example) {
			setError("");
			setChosen({});
			setReview({ fields, result: examples.post, revision: snapshot.revision });
			return;
		}
		setBusy(true);
		setError("");
		try {
			const response = await apiFetch("/_emdash/api/plugins/model-studio/abilities/studio/generate-post/run", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ prompt: prompt.trim() }),
			});
			const { result } = await parseApiResponse(response);
			setChosen({});
			setReview({ fields, result, revision: snapshot.revision });
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : t("error", "Generation failed. Try again."));
		} finally {
			setBusy(false);
		}
	}

	function insert() {
		const current = editorDraft.get();
		if (current.readOnly) return setError(readOnly);
		const operations = review.fields
			.filter(({ key }) => chosen[key])
			.map(({ key, field }) => ({
				op: "set",
				field,
				value: key === "body" ? portableText(review.result.body) : review.result[key],
			}));
		// Skip a known stale review. Keep the host's atomic revision check for races.
		const result = current.revision === review.revision
			? editorDraft.patch(operations, { expectedRevision: review.revision })
			: { ok: false, code: "EDITOR_DRAFT_STALE" };
		if (!result.ok) {
			if (result.code === "EDITOR_DRAFT_STALE") {
				const latest = editorDraft.get();
				setChosen({});
				setReview({ ...review, revision: latest.revision, fields: targets(latest, mapping) });
				return setError(latest.readOnly ? readOnly : stale);
			}
			return setError(result.code === "EDITOR_DRAFT_READ_ONLY" ? readOnly : invalid);
		}
		setReview(null);
		setError("");
		setDone(true);
	}

	return (
		<div className="space-y-3 text-sm">
			<Textarea
				label={t("brief", "Post brief")}
				value={prompt}
				onValueChange={setPrompt}
				rows={4}
				maxLength={3000}
				disabled={busy}
				size="sm"
				description={
					ai?.canManage === false
						? t("permission", "Generation requires plugin management access. You can still try an example.")
						: ai?.ready
							? ai.models.post +
								" · " +
								t("privacy", "Cloudflare Workers AI receives your brief. The post stays in the editor.")
							: t("offline", "Workers AI is unavailable. You can still try an example.")
				}
			/>
			<div className="flex flex-wrap gap-2">
				<Button
					type="button"
					size="sm"
					loading={busy}
					disabled={!prompt.trim() || busy || !ai?.ready || !ai?.canManage}
					onClick={() => generate()}
				>
					{t("generate", "Generate suggestion")}
				</Button>
				<Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => generate(true)}>
					{t("example", "Try example")}
				</Button>
			</div>
			{review && (
				<>
					<p>{t("review", "Select fields to replace. The editor’s usual autosave applies after insertion.")}</p>
					{review.fields.map(({ key, label }) => (
						<div className="grid gap-2" key={key}>
							<Checkbox
								label={label}
								checked={!!chosen[key]}
								disabled={busy}
								onCheckedChange={(checked) => setChosen((old) => ({ ...old, [key]: checked }))}
							/>
							<Textarea
								className="w-full"
								readOnly
								aria-label={label}
								value={review.result[key]}
								rows={key === "body" ? 6 : 2}
								size="sm"
							/>
						</div>
					))}
					<div className="flex flex-wrap gap-2">
						<Button
							type="button"
							size="sm"
							variant="primary"
							onClick={insert}
							disabled={busy || !Object.values(chosen).some(Boolean)}
						>
							{t("insert", "Replace selected")}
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
				</>
			)}
			{error && (
				<p role="alert" className="text-kumo-danger">
					{error}
				</p>
			)}
			{done && <p role="status">{t("done", "Selected fields updated in the editor.")}</p>}
		</div>
	);
}

export function createEditorPanels({
	collection = "posts",
	titleField = "title",
	excerptField = "excerpt",
	bodyField = "content",
} = {}) {
	const mapping = { title: titleField, excerpt: excerptField, body: bodyField };
	return [
		{
			id: "post-suggestion",
			title: "Model Studio",
			collections: [collection],
			minRole: 50, // The generation route requires plugins:manage.
			isVisible: ({ editorDraft }) => Boolean(editorDraft),
			component: ({ editorDraft, entry, locale }) => (
				<PostPanel key={entry.id + "/" + locale} editorDraft={editorDraft} mapping={mapping} />
			),
		},
	];
}

export const contentEditorPanels = createEditorPanels();
