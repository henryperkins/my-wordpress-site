import * as React from "react";
import { Badge, Button, Input, Loader, Select, Switch } from "@cloudflare/kumo";
import { Images, PaperPlaneTilt, Trash, TextAa } from "@phosphor-icons/react";
import { useLingui } from "@lingui/react";
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import { accessChecked } from "./studio-request.mjs";

import { useKeptSession } from "./check-source.jsx";
import { blankChat, useFull } from "./full-state.jsx";
import { LibraryLink, MediaResults } from "./media-results.jsx";
import { classifySiteQuestion } from "./site-questions.mjs";
import {
	appendPage,
	assistantTranslator,
	classifyTurn,
	filterImages,
	ordinalOf,
	parseFilters,
	resolveSelection,
} from "./media-view.mjs";

const endpoint = "/_emdash/api/plugins/model-studio/assistant";

function SiteHighlight({ text, matches }) {
	const parts = [];
	let cursor = 0;
	for (const [index, match] of (matches ?? []).entries()) {
		if (match.start > cursor) parts.push(text.slice(cursor, match.start));
		parts.push(
			<mark key={index} className="ms-si-mark">
				{text.slice(match.start, match.end)}
			</mark>,
		);
		cursor = match.end;
	}
	if (cursor < text.length) parts.push(text.slice(cursor));
	return <>{parts}</>;
}

const siteFindingLabels = {
	contradictory: "Contradicts reference",
	"missing-qualifier": "Needs qualifier",
	unsupported: "Not in reference",
};

function SiteAnswer({ result, t }) {
	if (result.kind === "help") {
		return (
			<div className="space-y-2">
				<h3 className="font-semibold">{t("Site checks")}</h3>
				<p>{result.message}</p>
				<ul>
					{(result.examples ?? []).map((example) => (
						<li key={example}>{example}</li>
					))}
				</ul>
			</div>
		);
	}
	if (result.kind === "unsupported" || !result.kind) return <p>{result.message || t("I can’t answer that question.")}</p>;
	const scope = result.scope;
	const sourceLabel = result.sourceLabel || (result.source === "example" ? t("Example data") : t("Published content"));
	const heading =
		result.kind === "phrase"
			? t("Phrase check")
			: result.kind === "links"
				? t("Places to add links")
				: t("Compared with approved wording");
	return (
		<div className="space-y-2 ms-site-answer">
			<div className="ms-actions">
				<h3 className="font-semibold">{heading}</h3>
				<Badge variant={result.status === "complete" ? "success" : "secondary"}>
					{result.status === "complete" ? t("Complete") : t("Partial check")}
				</Badge>
				<Badge variant="secondary">{sourceLabel}</Badge>
			</div>
			{result.kind === "phrase" && (
				<p>
					{t("Phrase")}: “{result.interpreted.phrase}” · {scope?.description || ""}
				</p>
			)}
			{result.kind === "links" && (
				<p>
					{t("Destination")}: {result.interpreted.destination.label} ({result.interpreted.destination.path}) ·{" "}
					{t("Topic")}: “{result.interpreted.topic}” · {scope?.description || ""}
				</p>
			)}
			{result.kind === "consistency" && (
				<p>
					{t("Reference")}: {result.interpreted.reference.label}
					{result.interpreted.reference.version ? " · " + result.interpreted.reference.version : ""} ·{" "}
					{scope?.description || ""}
				</p>
			)}
			<p className="text-xs text-kumo-subtle">
				{result.counts.checked} {t("checked")} · {result.counts.skipped} {t("skipped")} · {result.counts.incomplete}{" "}
				{t("incomplete")}
				{result.kind === "phrase" || result.kind === "links"
					? " · " + result.counts.matching + " " + t("matching entries")
					: " · " + result.counts.findings + " " + t("findings")}
				{result.kind === "links" &&
					" · " +
						result.counts.suppressedExisting +
						" " +
						t("already link") +
						" · " +
						result.counts.suppressedSelf +
						" " +
						t("destination skipped")}
				{result.kind === "consistency" &&
					" · " +
						result.counts.contradictions +
						" " +
						t("contradictory") +
						" · " +
						result.counts.missingQualifiers +
						" " +
						t("missing qualifier") +
						" · " +
						result.counts.unsupported +
						" " +
						t("not in reference")}
			</p>
			{result.status === "partial" && (
				<p className="text-xs text-kumo-subtle">
					{t("Partial check. Showing confirmed observations with their scope only.")}
				</p>
			)}
			{(result.kind === "phrase" || result.kind === "links") && result.entries?.length > 0 && (
				<ul className="ms-site-answer-list">
					{result.entries.map((entry) => (
						<li key={(entry.collection || "") + ":" + entry.id} className="border-t pt-2">
							<p className="font-medium">
								{entry.label}
								{entry.path ? " · " + entry.path : ""}
								<span className="text-xs text-kumo-subtle">
									{" · "}
									{entry.copyCount} {entry.copyCount === 1 ? t("passage") : t("passages")}
								</span>
							</p>
							{(entry.passages ?? []).map((passage, index) => (
								<p key={index} className="text-xs text-kumo-subtle">
									{passage.location}: <SiteHighlight text={passage.text} matches={passage.matches} />
								</p>
							))}
						</li>
					))}
				</ul>
			)}
			{(result.kind === "phrase" || result.kind === "links") && result.entries?.length === 0 && (
				<p>{t("No matching entries in the checked scope.")}</p>
			)}
			{result.kind === "consistency" && result.findings?.length > 0 && (
				<ul className="ms-site-answer-list">
					{result.findings.map((finding, index) => (
						<li key={index} className="border-t pt-2">
							<p className="font-medium">
								{finding.entry.label} · {finding.location} ·{" "}
								{t(siteFindingLabels[finding.status] || finding.status)}
							</p>
							<p className="text-xs">{finding.message}</p>
							<p className="text-xs text-kumo-subtle">
								<SiteHighlight text={finding.text} matches={finding.matches} />
							</p>
						</li>
					))}
				</ul>
			)}
			{result.kind === "consistency" && result.findings?.length === 0 && (
				<p>{t("No contradictions or unsupported claims found in the checked scope.")}</p>
			)}
			{result.truncated && <p className="text-xs text-kumo-subtle">{t("Showing the first bounded results.")}</p>}
			<p className="text-xs text-kumo-subtle">
				{t("Read only · no AI requests · no content changes.")}
			</p>
		</div>
	);
}

function Answer({ result, t, media }) {
	if (result.kind) return <SiteAnswer result={result} t={t} />;
	if (result.view === "unsupported") {
		return (
			<p>
				{media
					? t("I can explain post fields and help find images. I can’t make changes.")
					: t("I can explain post fields. I can’t make changes.")}
			</p>
		);
	}
	const headings = {
		all: t("Blog post fields"),
		required: t("Required fields"),
		optional: t("Optional fields"),
		mapped: t("Fields Studio fills in a draft"),
	};
	const required = result.fields.filter((item) => item.required);
	const roles = { title: t("Title"), excerpt: t("Excerpt"), body: t("Body") };
	return (
		<div className="space-y-2">
			<h3 className="font-semibold">
				{headings[result.view]} ({result.fields.length})
			</h3>
			{result.fields.length === 0 && <p>{t("No fields match this question.")}</p>}
			{result.view === "all" && result.fields.length > 0 && (
				<p>
					{required.length === 0
						? t("All of these fields are optional.")
						: required.length === 1
							? t("Only {field} is required.", { field: required[0].label })
							: t("The schema marks {count} fields as required.", { count: required.length })}
				</p>
			)}
			{result.view === "mapped" && result.fields.length > 0 && (
				<p>{t("Studio sends these fields to EmDash when you save a reviewed draft.")}</p>
			)}
			<dl>
				{result.fields.map(({ slug, label, type, required, mapped }) => (
					<div key={slug} className="ms-field border-t">
						<dt>{label}</dt>
						<dd className="text-xs text-kumo-subtle">
							<code>{slug}</code> · {type} · {required ? t("Required") : t("Optional")}
							{result.view === "mapped" && <> · {roles[mapped]}</>}
						</dd>
					</div>
				))}
			</dl>
			<p className="text-xs text-kumo-subtle">
				{result.source === "example" ? t("Example schema") : t("Site schema")} · <code>{result.tool}</code> ·{" "}
				{result.collection}
			</p>
		</div>
	);
}

function filtersFor(text = "", previous) {
	const { terms, ...flags } = parseFilters(text, previous);
	return { ...flags, query: terms.join(" ") };
}
function mediaError(code, t) {
	switch (code) {
		case 401:
			return t("Sign in again to browse images.");
		case 403:
			return t("Image access denied. Check your permissions.");
		case 404:
			return t("This image is no longer available. Start a new search.");
		case 409:
			return t("Selection expired. Start a new search.");
		case 503:
			return t("Couldn’t connect to the example library. Try again.");
		default:
			return t("Couldn’t verify the image metadata. Try again.");
	}
}

export function Assistant({ ready }) {
	const { i18n } = useLingui();
	const t = assistantTranslator(i18n);
	const [status, setStatus] = React.useState(null);
	const [checking, setChecking] = React.useState(true);
	const [refused, setRefused] = React.useState("");
	// The conversation stays while someone looks at another tab, and so does a question on its way: its
	// answer may be billed. Turning on AI help doesn't stay. That's a choice about sending text.
	const { chat, setChat, asking: active } = useFull();
	const { question, turns, pending, error, topic, siteSource, media, retry } = chat;
	const [setQuestion, setTurns, setPending, setError, setTopic, setSiteSource, setMedia, setRetry] = React.useMemo(
		() =>
			["question", "turns", "pending", "error", "topic", "siteSource", "media", "retry"].map(
				(key) => (next) =>
					setChat((old) => ({ ...old, [key]: typeof next === "function" ? next(old[key]) : next })),
			),
		[setChat],
	);
	const [useAI, setUseAI] = React.useState(false);
	const session = useKeptSession("ask:session");
	const recheck = React.useRef(null);
	const log = React.useRef(null);
	const form = React.useRef(null);
	const composedOrder = React.useRef(null);
	const filters = media && { ...media.filters, terms: media.filters.query.toLowerCase().split(/\s+/).filter(Boolean) };
	const visible = media ? filterImages(media.items, filters, t) : [];
	const order = visible.map((item) => item.key).join(",");
	const library = status?.mediaSource === "example";
	// Site checks answer without a connection to post fields.
	const available = !!status?.source || !!status?.site?.configured;
	const examples = [
		[t("Which fields does a blog post have?"), t("All fields")],
		[t("Which ones are required?"), t("Required")],
		[t("Which ones are optional?"), t("Optional")],
		[t("Which fields does Studio fill?"), t("Draft fields")],
	];

	function reset() {
		active.current?.controller.abort();
		active.current = null;
		composedOrder.current = null;
		setChat(blankChat);
		setUseAI(false);
	}

	React.useEffect(() => {
		let check;
		async function refresh() {
			// Hide the conversation until the server says whose it is. An answer can arrive meanwhile, and
			// a different account clears it before anything shows.
			check?.abort();
			setChecking(true);
			if (document.hidden) return;
			check = new AbortController();
			const { signal } = check;
			let code;
			try {
				const response = await apiFetch(endpoint, { signal });
				code = response.status;
				const data = await parseApiResponse(response);
				if (signal.aborted) return;
				const identity = JSON.stringify([data.accessKey, data.source, data.mediaSource, data.canUseAI, data.site]);
				if (session.current !== identity) reset();
				session.current = identity;
				setStatus(data);
			} catch {
				if (signal.aborted) return;
				const lost = code === 401 || code === 403;
				if (lost) {
					session.current = null;
					reset();
				}
				setStatus(null);
				setRefused(
					lost
						? t("Access changed. Sign in again or ask an administrator to check access.")
						: t("Couldn’t check your access. Anything you’ve asked is hidden until it’s checked."),
				);
			} finally {
				if (!signal.aborted) setChecking(false);
			}
		}
		recheck.current = refresh;
		refresh();
		window.addEventListener("focus", refresh);
		document.addEventListener("visibilitychange", refresh);
		return () => {
			window.removeEventListener("focus", refresh);
			document.removeEventListener("visibilitychange", refresh);
			check?.abort();
		};
	}, []);
	React.useEffect(() => {
		const last = log.current?.lastElementChild;
		if (last) log.current.scrollTop = last.offsetTop;
		if (!pending && (turns.length || error)) form.current?.querySelector("input")?.focus();
	}, [turns, pending, error]);

	React.useEffect(() => {
		if (status?.site?.configured && !siteSource) setSiteSource(status.site.live ? "live" : "example");
	}, [status, siteSource]);

	function filter(next = filtersFor()) {
		setMedia({ ...media, filters: next, detail: null, preview: null });
		setRetry(null);
		setError("");
	}

	async function preview() {
		const selection = media.detail;
		try {
			const { previewImage } = await import("./media-preview.mjs");
			setMedia((current) =>
				current?.detail === selection ? { ...current, preview: previewImage(selection.filename) } : current,
			);
		} catch {
			setMedia((current) => (current?.detail === selection ? { ...current, previewFailed: true } : current));
		}
	}

	async function send(value, forced, selection, source = media) {
		const text = value.trim();
		if (!text || active.current) return;
		const intent = forced ?? classifyTurn(text, topic ?? "fields");
		const siteTurn = !forced ? classifySiteQuestion(text) : null;
		const isSite = forced === "site" || Boolean(siteTurn?.site);
		const schema = !isSite && intent === "fields";
		const changed = !forced && composedOrder.current !== null && composedOrder.current !== order;
		composedOrder.current = null;
		setQuestion("");
		setError("");
		setRetry(null);
		setTopic(isSite || !status.source ? "site" : schema || status.mediaSource !== "example" ? "fields" : "media");
		function record(message, result) {
			setTurns((items) => [...items.slice(-9), { text, message, result }]);
		}
		if (isSite) {
			if (!status?.site?.configured)
				return record(t("Site checks aren’t configured for this site."));
			const nextSource = siteSource || (status.site.live ? "live" : "example");
			if (nextSource === "live" && !status.site.live)
				return record(t("Published content isn’t connected. Choose Example data or reconnect."));
			if (nextSource === "example" && !status.site.example)
				return record(t("Example data isn’t available. Choose Published content."));
			const controller = new AbortController();
			active.current = { controller, text };
			const { signal } = controller;
			setPending(text);
			try {
				const response = await apiFetch(endpoint + "/site", {
					method: "POST",
					signal,
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ question: text, source: nextSource }),
				});
				const data = await parseApiResponse(response);
				if (signal.aborted) return;
				record(null, data);
			} catch (cause) {
				if (signal.aborted) return;
				setQuestion(text);
				setError(cause.message || t("Couldn’t check the site. Try again."));
			} finally {
				if (!signal.aborted) {
					active.current = null;
					setPending("");
				}
			}
			return;
		}
		if (!status.source)
			return record(
				t("This site isn’t connected to post fields or images. Ask about a phrase, places to add links or approved wording."),
			);
		if (intent === "clarify")
			return record(
				t(
					library
						? "Choose one topic. Ask about post fields or try an image filter such as “landscape”."
						: "Ask about post fields only. Image browsing isn’t connected.",
				),
			);
		if (intent === "handoff")
			return record(
				t(
					"Use the native picker in EmDash. Choose Open saved draft → Featured image, or Image → Insert image in the body. Review metadata changes in the Media Library. Example files are fictional.",
				),
			);
		if (!schema && status.mediaSource !== "example")
			return record(t("Image browsing isn’t connected. Use the Media Library or ask about post fields."));
		const nextFilters = intent === "filter" ? filtersFor(text, filters) : filtersFor();
		if (intent === "filter" && media) {
			filter(nextFilters);
			const matches = filterImages(media.items, {
				...nextFilters,
				terms: nextFilters.query.split(" ").filter(Boolean),
			});
			return record(
				t("{matches} of {checked} checked images match.", { matches: matches.length, checked: media.items.length }),
			);
		}
		let command;
		if (schema) {
			const previousView = turns.findLast(({ result }) => result && result.view !== "unsupported")?.result.view;
			command = { question: text, previousView };
		} else if (intent === "details") {
			const ordinal = selection?.position ?? ordinalOf(text);
			const ref = resolveSelection(visible, ordinal);
			if (changed || !ref || (selection && ref !== selection.ref) || !source?.canInspect)
				return record(t("Choose a current result by number or use its Details button."));
			command = { action: "details", ref };
		} else if (intent === "more") {
			if (!source?.nextRef) return record(t("No next page is available. Try Recent images or the Media Library."));
			command = { action: "more", ref: source.nextRef };
		} else {
			setMedia(null);
			command = { action: "recent" };
		}
		const controller = new AbortController();
		active.current = { controller, text };
		const { signal } = controller;
		setPending(text);
		let code;
		try {
			await accessChecked();
			const response = await apiFetch(endpoint + (schema ? (useAI ? "/ask-ai" : "/ask") : "/media"), {
				method: "POST",
				signal,
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(command),
			});
			code = response.status;
			const data = await parseApiResponse(response);
			if (signal.aborted) return;
			if (schema) return record(null, data);
			if (data.source !== status.mediaSource) throw new Error();
			if (command.action === "details") {
				if (data.item.key !== visible.find((row) => row.ref === command.ref)?.key) throw new Error();
				setMedia({ ...source, detail: data.item, preview: null, previewFailed: false });
			} else {
				const previous = command.action === "more" ? source : null;
				setMedia({ ...appendPage(previous, data), filters: previous?.filters ?? nextFilters });
			}
			record(
				command.action === "details"
					? t("Refreshed the metadata for {filename}.", { filename: data.item.filename })
					: t("Checked {count} images on this page.", { count: data.items.length }),
			);
		} catch (cause) {
			if (signal.aborted) return;
			setQuestion(text);
			setError(schema ? cause.message || t("Couldn’t answer. Try again.") : mediaError(code, t));
			if (!schema) {
				const stale = [401, 403, 404, 409].includes(code);
				if (code === 401 || code === 403) setMedia(null);
				else if (source && command.action !== "recent") {
					const list = { ...source, detail: null, preview: null };
					if (command.action === "more" || code === 409) {
						setMedia({ ...list, canInspect: false, nextRef: null });
					} else if (code === 404) {
						// A removed selection does not invalidate its neighbors or the page.
						setMedia({
							...list,
							items: list.items.map((item) => (item.ref === command.ref ? { ...item, ref: null } : item)),
						});
					} else {
						setMedia({ ...list, canInspect: false });
					}
				}
				if (!stale || command.action === "recent")
					setRetry({ text, intent, selection, previous: command.action === "recent" ? null : source });
			}
		} finally {
			if (!signal.aborted) {
				active.current = null;
				setPending("");
			}
		}
	}
	if (checking)
		return (
			<div role="status">
				<Loader size="sm" /> {t("Checking access…")}
			</div>
		);
	if (!status)
		return (
			<div className="ms-actions rounded-md bg-kumo-danger/10 p-3">
				<p className="text-kumo-danger" role="alert">
					{refused}
				</p>
				<Button size="sm" variant="secondary" onClick={() => recheck.current()}>
					{t("Try again")}
				</Button>
			</div>
		);
	return (
		<section className="ms-chat text-sm" aria-label={t("Ask about your site")}>
			<div className="ms-row">
				<div className="ms-actions">
					{topic && (
						<h3 className="text-base font-semibold">
							{topic === "media" ? t("Images") : topic === "site" ? t("Site checks") : t("Post fields")}
						</h3>
					)}
					<Badge variant="secondary">{t("Read only")}</Badge>
					{library && <Badge variant="secondary">{t("Example library")}</Badge>}
				</div>
				<div className="ms-actions">
					{library && <LibraryLink />}
					{(turns.length > 0 || pending || retry || media) && (
						<Button variant="ghost" size="sm" icon={<Trash aria-hidden="true" />} onClick={reset}>
							{t("Clear chat")}
						</Button>
					)}
				</div>
			</div>
			{!available && (
				<p>{t("Nothing is connected for this yet. A developer adds site checks or post fields to enable it.")}</p>
			)}
			{available && (
				<>
					<p className="text-kumo-subtle">
						{!status.source
							? t("Answers come from the site checks. Nothing here can change your site.")
							: status.source === "example"
							? library
								? t(
										"Ask about the example schema or browse fictional images. The mock MCP server has no live site access.",
									)
								: t("The mock MCP server uses the starter schema. Live site access is off.")
							: t("Answers come from your site’s post schema. The assistant can’t make changes.")}
					</p>
					<div ref={log} role="log" aria-label={t("Conversation")} className="ms-log">
						{turns.map(({ text, message, result }, index) => (
							<div key={index} className="ms-turn">
								<p className="ms-question rounded-lg bg-kumo-tint">{text}</p>
								{result ? <Answer result={result} t={t} media={library} /> : message && <p>{message}</p>}
								{index === turns.length - 1 && topic === "media" && media && (
									<MediaResults
										t={t}
										result={media}
										visible={visible}
										pending={!!pending}
										onFilter={filter}
										onMore={() => send(t("More images"), "more")}
										onDetails={(position, ref) =>
											send(t("Details for image {position}", { position }), "details", { position, ref })
										}
										onPreview={preview}
									/>
								)}
							</div>
						))}
						{pending && (
							<div className="ms-turn">
								<p className="ms-question rounded-lg bg-kumo-tint">{pending}</p>
								<p className="ms-actions" role="status">
									<Loader size="sm" />{" "}
									{topic === "media"
										? t("Checking images…")
										: topic === "site"
											? t("Checking the site…")
											: t("Checking post fields…")}
								</p>
							</div>
						)}
					</div>
					<div className="ms-actions ms-suggestions">
						{library && (
							<div className="ms-actions">
								<Button
									icon={<Images aria-hidden="true" />}
									variant="outline"
									disabled={!!pending}
									onClick={() => send(t("Recent images"), "recent")}
								>
									{t("Recent images")}
								</Button>
								<Button
									variant="outline"
									icon={<TextAa aria-hidden="true" />}
									disabled={!!pending}
									onClick={() => send(t("Review blank alt text"), "filter")}
								>
									{t("Review blank alt text")}
								</Button>
							</div>
						)}
						{status.source && (
							<div className="ms-actions">
								{examples
									.filter((_, index) => turns.length || index !== 2)
									.map(([text, label]) => (
										<Button key={text} variant="ghost" disabled={!!pending} onClick={() => send(text, "fields")}>
											{turns.length ? label : text}
										</Button>
									))}
							</div>
						)}
						{status.site?.configured && (
							<div className="ms-actions ms-site-suggestions">
								<Select
									label={t("Site source")}
									value={siteSource || (status.site.live ? "live" : "example")}
									items={[
										...(status.site.example
											? [{ value: "example", label: status.site.labels?.example || t("Example data") }]
											: []),
										...(status.site.live
											? [{ value: "live", label: status.site.labels?.live || t("Published content") }]
											: []),
									]}
									onValueChange={(value) => value && setSiteSource(value)}
								/>
								{status.site.phrase && (
									<Button variant="ghost" disabled={!!pending} onClick={() => send(t("Where do we mention backups?"), "site")}>
										{t("Where do we mention backups?")}
									</Button>
								)}
								{status.site.links && (
									<Button variant="ghost" disabled={!!pending} onClick={() => send(t("Which articles could link to Hosting?"), "site")}>
										{t("Which articles could link to Hosting?")}
									</Button>
								)}
								{status.site.consistency && (
									<Button variant="ghost" disabled={!!pending} onClick={() => send(t("Does our copy match the approved wording?"), "site")}>
										{t("Does our copy match the approved wording?")}
									</Button>
								)}
							</div>
						)}
					</div>
					<form
						ref={form}
						className="ms-composer"
						onSubmit={(event) => {
							event.preventDefault();
							send(question);
						}}
					>
						<Input
							aria-label={t("Question")}
							placeholder={
								library
									? t("Ask about images or post fields…")
									: status.source
										? t("Ask about post fields…")
										: t("Where do we mention backups?")
							}
							maxLength={500}
							readOnly={!!pending}
							value={question}
							onChange={(event) => {
								if (!question || !event.target.value) composedOrder.current = order;
								setQuestion(event.target.value);
								setRetry(null);
							}}
						/>
						<Button
							type="submit"
							variant="primary"
							icon={<PaperPlaneTilt aria-hidden="true" />}
							disabled={!!pending || !question.trim()}
						>
							{t("Send")}
						</Button>
					</form>
					{ready && status.source && status.canUseAI && (
						<Switch
							checked={useAI}
							onCheckedChange={setUseAI}
							disabled={!!pending}
							label={t("Use Workers AI to interpret field questions")}
						/>
					)}
					<div className="text-xs text-kumo-subtle space-y-1">
						<p>
							{useAI
								? t(
										"Field questions go to Cloudflare Workers AI and use inference quota. Leave out sensitive information.",
									)
								: status.source
									? t("No AI requests. Ask about all, required, optional or mapped fields.")
									: t("No AI requests.")}
						</p>
						{library && (
							<p>
								{t(
									"Image searches check metadata only and never use AI. Decorative images can have blank alt text. Check alt text and crops for each placement.",
								)}
							</p>
						)}
					</div>
				</>
			)}
			{error && (
				<div className="ms-actions rounded-md bg-kumo-danger/10 p-3">
					<p className="text-kumo-danger" role="alert">
						{error}
					</p>
					{retry && (
						<Button
							size="sm"
							variant="secondary"
							onClick={() => send(retry.text, retry.intent, retry.selection, retry.previous)}
						>
							{t("Retry")}
						</Button>
					)}
				</div>
			)}
		</section>
	);
}
