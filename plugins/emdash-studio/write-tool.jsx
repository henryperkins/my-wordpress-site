import * as React from "react";
import { Banner, Button, Input, InputArea, Loader } from "@cloudflare/kumo";
import { FloppyDisk, MagicWand } from "@phosphor-icons/react";
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import { accessChecked } from "./studio-request.mjs";
import { draftRequest, limits } from "./content.mjs";
import { examples } from "./examples.mjs";
import { blankPost, BriefNote, runAbility, useFull } from "./full-state.jsx";
import { Confirm, PageHead } from "./studio-ui.jsx";

export function WriteTool({ back }) {
	const { ai, target, writing, setWriting, jobs, perform, note } = useFull();
	const [replacing, setReplacing] = React.useState(null);
	const { busy, error, message } = jobs.post;
	const { prompt, post, saved } = writing;
	const fields = { title: "Title", ...(target.excerptField && { excerpt: "Excerpt" }), body: "Body" };
	const written = Object.values(post).some((value) => value.trim());
	const update = (next) => setWriting((old) => ({ ...old, ...next }));
	function suggest(value, source) {
		update({ post: value, saved: null });
		note("post", { message: source + " loaded. Review it before saving." });
	}
	// Ask before a suggestion takes the place of text nobody has saved.
	const replace = (action) => (written && !saved ? setReplacing(() => action) : action());
	const generate = () =>
		perform("post", "Generating…", async () => suggest(await runAbility("generate-post", { prompt }), "Suggestion"));
	const save = () =>
		perform("post", "Saving…", async () => {
			const { collection } = target;
			await accessChecked();
			const response = await apiFetch("/_emdash/api/content/" + encodeURIComponent(collection), {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(draftRequest(target, post)),
			});
			const { item } = await parseApiResponse(response);
			update({ saved: { collection, id: item.id } });
			note("post", { message: "Draft saved. It stays private until you publish it in EmDash." });
		});
	return (
		<div className="sp-page sp-wide">
			<div className="ms-platform">
				<PageHead back={back} title="Write a post" note="Model Studio · built in">
					<p>Turn a short brief into a draft you can edit, or write it yourself. Nothing is saved until you say so.</p>
				</PageHead>
			</div>
			<div className="ms-studio space-y-4">
				{error && (
					<div role="alert">
						<Banner variant="error" title={error} />
					</div>
				)}
				{(busy || message) && (
					<div role="status" className="ms-actions text-sm text-kumo-subtle">
						{busy && <Loader size="sm" />}
						{busy || message}
					</div>
				)}
				<div className="ms-grid">
					<fieldset disabled={!!busy} className="ms-panel rounded-lg border bg-kumo-base" aria-label="Brief">
						<InputArea
							rows={5}
							label="Article brief"
							maxLength={3000}
							value={prompt}
							placeholder="Describe the reader, topic and facts to include…"
							onChange={(event) => update({ prompt: event.target.value })}
						/>
						<div className="ms-actions">
							<Button
								variant={written ? "secondary" : "primary"}
								icon={<MagicWand />}
								loading={busy === "Generating…"}
								disabled={!ai?.ready || !ai.canManage || !prompt.trim()}
								onClick={() => replace(generate)}
							>
								Generate post
							</Button>
							<Button variant="secondary" onClick={() => replace(() => suggest(examples.post, "Example"))}>
								Try example
							</Button>
						</div>
						<BriefNote task="post" />
					</fieldset>
					<fieldset className="ms-panel rounded-lg border bg-kumo-base" disabled={!!busy} aria-label="Your draft">
						<h3 className="text-base font-semibold">{saved ? "Saved draft" : "Your draft"}</h3>
						{Object.entries(fields).map(([key, label]) => {
							const Field = key === "title" ? Input : InputArea;
							return (
								<Field
									key={key}
									label={label}
									value={post[key]}
									rows={{ excerpt: 3, body: 12 }[key]}
									maxLength={limits[key]}
									disabled={!!saved}
									onChange={(event) => {
										note("post", {});
										update({ post: { ...post, [key]: event.target.value } });
									}}
								/>
							);
						})}
						<p className="text-sm text-kumo-subtle">
							Use a new line for each paragraph. Start a line with ## or ### for headings, - for bullets or 1. for a
							numbered list. Check all claims before publishing in EmDash.
						</p>
						<div className="ms-actions">
							{saved ? (
								<>
									<a
										className="text-kumo-link underline"
										href={
											"/_emdash/admin/content/" +
											encodeURIComponent(saved.collection) +
											"/" +
											encodeURIComponent(saved.id)
										}
									>
										Open saved draft →
									</a>
									<Button
										variant="secondary"
										onClick={() => {
											note("post", {});
											update({ saved: null, post: blankPost });
										}}
									>
										New post
									</Button>
								</>
							) : (
								<Button
									variant={written ? "primary" : "secondary"}
									icon={<FloppyDisk />}
									disabled={!!busy || !Object.keys(fields).every((key) => post[key].trim())}
									onClick={save}
								>
									Save as draft
								</Button>
							)}
						</div>
					</fieldset>
				</div>
			</div>
			{replacing && (
				<div className="ms-platform">
					<Confirm
						title="Replace unsaved text?"
						label="Replace"
						onCancel={() => setReplacing(null)}
						onConfirm={() => {
							setReplacing(null);
							replacing();
						}}
					>
						This replaces the post text in Model Studio.
					</Confirm>
				</div>
			)}
		</div>
	);
}
