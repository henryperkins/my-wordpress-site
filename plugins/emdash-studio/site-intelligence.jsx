import * as React from "react";
import { Badge, Banner, Button, Input, LinkButton, Loader } from "@cloudflare/kumo";
import {
	ArrowLeft,
	ArrowSquareOut,
	ArrowsClockwise,
	CaretLeft,
	CaretRight,
	CheckCircle,
	MagnifyingGlass,
	StopCircle,
	WarningCircle,
} from "@phosphor-icons/react";
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import { buildCheck, findMatches, normalizeLines, parsePhrase } from "./site-intelligence-core.mjs";
import { ConsistencyIntelligence, LinkIntelligence } from "./site-intelligence-reviews.jsx";

const endpoint = "/_emdash/api/plugins/model-studio/site-intelligence";
const stateLabels = { present: "Present", absent: "Absent", unknown: "Unknown" };

function joinNames(labels) {
	const names = labels.filter(Boolean);
	if (names.length <= 1) return names[0] ?? "";
	if (names.length === 2) return names[0] + " or " + names[1];
	return names.slice(0, -1).join(", ") + " or " + names.at(-1);
}

function formatTime(iso) {
	const date = new Date(iso);
	return Number.isNaN(date.getTime())
		? ""
		: date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatDateTime(iso) {
	const date = new Date(iso);
	return Number.isNaN(date.getTime()) ? "" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function scopeText(scope, { count = null, published = false } = {}) {
	const parts = [];
	if (count !== null) parts.push(count + " " + scope.description);
	else parts.push((published ? "Published " : "") + scope.description);
	if (scope.excludes) parts.push(scope.excludes);
	return parts.join(" · ");
}

function countsText(result) {
	const { checked, skipped, incomplete, mentions } = result.counts;
	const noun = result.scope.noun || "pages";
	const checkedPart =
		result.status === "partial" && result.total && result.total > checked
			? checked + " of " + result.total + " " + noun + " checked"
			: checked + " " + noun + " checked";
	return (
		checkedPart +
		" · " +
		skipped +
		" skipped · " +
		incomplete +
		" incomplete · " +
		mentions +
		" " +
		(mentions === 1 ? "mention" : "mentions") +
		" in page copy"
	);
}

function passageKind(entry) {
	if (entry.copy.count > 0 && entry.searchFields.length === 0) return "Page copy only";
	if (entry.copy.count > 0) return "Also in search fields";
	return "Search fields only";
}

function editorPath(collection, id) {
	return "/_emdash/admin/content/" + encodeURIComponent(collection) + "/" + encodeURIComponent(id);
}

function Highlighted({ text, matches, currentIndex = -1 }) {
	const parts = [];
	let cursor = 0;
	matches.forEach((match, index) => {
		if (match.start > cursor) parts.push(text.slice(cursor, match.start));
		parts.push(
			<mark key={index} className={index === currentIndex ? "ms-si-mark is-current" : "ms-si-mark"}>
				{text.slice(match.start, match.end)}
			</mark>,
		);
		cursor = match.end;
	});
	if (cursor < text.length) parts.push(text.slice(cursor));
	return <>{parts}</>;
}

function FieldValue({ value, phrase }) {
	const normalized = normalizeLines(value);
	const matches = findMatches(phrase, normalized);
	if (!normalized) return <em>Empty</em>;
	return <Highlighted text={normalized} matches={matches} />;
}

function passageLines(text, matches) {
	if (!text.includes("\n")) return null;
	if (matches.some((match) => text.slice(match.start, match.end).includes("\n"))) return null;
	const lines = [];
	let start = 0;
	for (const lineText of text.split("\n")) {
		const end = start + lineText.length;
		const lineMatches = matches
			.map((match, index) => ({ ...match, index }))
			.filter((match) => match.start >= start && match.end <= end)
			.map((match) => ({ start: match.start - start, end: match.end - start, index: match.index }));
		lines.push({ text: lineText, matches: lineMatches });
		start = end + 1;
	}
	return lines;
}

function PassageText({ text, matches, currentIndex }) {
	const lines = passageLines(text, matches);
	if (!lines) {
		return (
			<p className="ms-si-passage">
				<Highlighted text={text} matches={matches} currentIndex={currentIndex} />
			</p>
		);
	}
	return (
		<ul className="ms-si-passage-list">
			{lines.map((line, lineIndex) => (
				<li key={lineIndex} className="ms-si-passage-line">
					<Highlighted
						text={line.text}
						matches={line.matches}
						currentIndex={line.matches.findIndex((match) => match.index === currentIndex)}
					/>
				</li>
			))}
		</ul>
	);
}

function StatusBadge({ state }) {
	const variant = state === "present" ? "success" : state === "unknown" ? "warning" : "secondary";
	return <Badge variant={variant}>{stateLabels[state] ?? "Unknown"}</Badge>;
}

function PhraseIntelligence() {
	const [status, setStatus] = React.useState(null);
	const [checkingAccess, setCheckingAccess] = React.useState(true);
	const [source, setSource] = React.useState(null);
	const [phrase, setPhrase] = React.useState("");
	const [busy, setBusy] = React.useState(null);
	const [result, setResult] = React.useState(null);
	const [view, setView] = React.useState("check");
	const [selectedId, setSelectedId] = React.useState(null);
	const [occurrence, setOccurrence] = React.useState(0);
	const [reviewedIds, setReviewedIds] = React.useState([]);
	const [message, setMessage] = React.useState("");
	const [error, setError] = React.useState("");
	const [stale, setStale] = React.useState(null);
	const [exampleData, setExampleData] = React.useState(null);

	const phraseInputRef = React.useRef(null);
	const rowRefs = React.useRef(new Map());
	const inspectHeadingRef = React.useRef(null);
	const resultsHeadingRef = React.useRef(null);
	const returnFocusRef = React.useRef(null);
	const focusPhraseRef = React.useRef(false);
	const checkControllerRef = React.useRef(null);
	const sessionRef = React.useRef(null);
	const revalidatingRef = React.useRef(false);
	const statusRefreshRef = React.useRef(null);
	const resultRef = React.useRef(result);
	const busyRef = React.useRef(busy);
	const statusRef = React.useRef(status);
	const sourceRef = React.useRef(source);
	const phraseRef = React.useRef(phrase);
	const exampleDataRef = React.useRef(exampleData);
	resultRef.current = result;
	busyRef.current = busy;
	statusRef.current = status;
	sourceRef.current = source;
	phraseRef.current = phrase;
	exampleDataRef.current = exampleData;

	function clearReview(messageText = "", { resetForm = false } = {}) {
		checkControllerRef.current?.abort();
		checkControllerRef.current = null;
		busyRef.current = null;
		setBusy(null);
		resultRef.current = null;
		setResult(null);
		setReviewedIds([]);
		setSelectedId(null);
		setOccurrence(0);
		setView("check");
		setMessage("");
		setStale(null);
		if (resetForm) {
			setSource(null);
			setPhrase("");
		}
		setError(messageText);
	}

	function invalidateResult(messageText, captured) {
		if (resultRef.current !== captured) return;
		resultRef.current = null;
		setResult(null);
		setReviewedIds([]);
		setSelectedId(null);
		setOccurrence(0);
		setView("check");
		setMessage("");
		setSource(captured.source);
		setPhrase(captured.phrase);
		setStale({ message: messageText, source: captured.source, phrase: captured.phrase });
		setError("");
	}

	React.useEffect(() => {
		let disposed = false;
		let statusController = null;
		let revalidateController = null;

		async function revalidate(data) {
			const current = resultRef.current;
			if (!current || current.source !== "live" || busyRef.current || !data.live) return;
			if (revalidatingRef.current) return;
			revalidatingRef.current = true;
			revalidateController?.abort();
			revalidateController = new AbortController();
			const controller = revalidateController;
			const captured = current;
			try {
				const response = await apiFetch(endpoint + "/revalidate", {
					method: "POST",
					signal: controller.signal,
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						phrase: captured.phrase,
						entries: captured.checked.map(({ id, fingerprint }) => ({ id, fingerprint })),
					}),
				});
				const statusCode = response.status;
				let payload;
				try {
					payload = await parseApiResponse(response);
				} catch (cause) {
					if (controller.signal.aborted || disposed || resultRef.current !== captured) return;
					if (statusCode === 401 || statusCode === 403) {
						clearReview("Access changed. Reconnect to check again.");
						return;
					}
					if (statusCode === 503) {
						clearReview(cause?.message || "Published content isn’t connected. Reconnect to check again.");
						return;
					}
					invalidateResult("Couldn’t verify the last check. Check again before relying on it.", captured);
					return;
				}
				if (controller.signal.aborted || disposed || resultRef.current !== captured) return;
				if (payload?.changed) {
					invalidateResult(
						payload.unverified
							? "Couldn’t verify the last check. Check again before relying on it."
							: "This page changed since the check.",
						captured,
					);
				}
			} catch {
				if (controller.signal.aborted || disposed || resultRef.current !== captured) return;
				invalidateResult("Couldn’t verify the last check. Check again before relying on it.", captured);
			} finally {
				if (revalidateController === controller) revalidatingRef.current = false;
			}
		}

		async function refreshStatus(returning) {
			statusController?.abort();
			statusController = new AbortController();
			const { signal } = statusController;
			try {
				const response = await apiFetch(endpoint, { signal });
				const statusCode = response.status;
				let data;
				try {
					data = await parseApiResponse(response);
				} catch (cause) {
					if (statusCode === 401 || statusCode === 403) {
						if (disposed || signal.aborted) return;
						checkControllerRef.current?.abort();
						revalidateController?.abort();
						sessionRef.current = null;
						clearReview("Access changed. Reconnect to check again.", { resetForm: true });
						setStatus(null);
						setCheckingAccess(false);
						return;
					}
					throw cause;
				}
				if (disposed || signal.aborted) return;
				const identity = JSON.stringify([
					data.accessKey,
					data.example,
					data.live,
					data.site,
					data.collection,
					data.locale,
				]);
				const previous = sessionRef.current;
				if (previous && previous !== identity) {
					checkControllerRef.current?.abort();
					revalidateController?.abort();
					clearReview("Access changed. Reconnect to check again.", { resetForm: true });
					sessionRef.current = identity;
					setStatus(data);
					setCheckingAccess(false);
					setError("");
					return;
				}
				sessionRef.current = identity;
				setStatus(data);
				setCheckingAccess(false);
				setError((current) =>
					current === "Couldn’t check Site intelligence access. Reopen the tab to retry." ||
					current === "Access changed. Reconnect to check again."
						? ""
						: current,
				);
				if (returning && previous === identity) void revalidate(data);
			} catch {
				if (disposed || signal.aborted) return;
				checkControllerRef.current?.abort();
				revalidateController?.abort();
				sessionRef.current = null;
				clearReview("Couldn’t check Site intelligence access. Reopen the tab to retry.", { resetForm: true });
				setStatus(null);
				setCheckingAccess(false);
			}
		}

		function onFocus() {
			if (document.hidden) return;
			void refreshStatus(true);
		}
		function onVisibility() {
			if (!document.hidden) void refreshStatus(true);
		}
		statusRefreshRef.current = () => {
			setError("");
			setCheckingAccess(true);
			void refreshStatus(false);
		};
		void refreshStatus(false);
		window.addEventListener("focus", onFocus);
		document.addEventListener("visibilitychange", onVisibility);
		return () => {
			disposed = true;
			statusRefreshRef.current = null;
			window.removeEventListener("focus", onFocus);
			document.removeEventListener("visibilitychange", onVisibility);
			statusController?.abort();
			revalidateController?.abort();
			checkControllerRef.current?.abort();
		};
	}, []);

	React.useEffect(() => {
		if (view === "inspect") inspectHeadingRef.current?.focus();
	}, [view, selectedId]);

	React.useEffect(() => {
		if (view === "results" && returnFocusRef.current) {
			const id = returnFocusRef.current;
			returnFocusRef.current = null;
			rowRefs.current.get(id)?.focus();
		}
	}, [view, result]);

	React.useEffect(() => {
		if (view === "check" && focusPhraseRef.current) {
			focusPhraseRef.current = false;
			phraseInputRef.current?.focus();
		}
	}, [view]);

	function selectSource(next) {
		if (busyRef.current || next === source) return;
		setSource(next);
		setStale(null);
		setError("");
		setMessage("");
		if (resultRef.current && resultRef.current.source !== next) {
			resultRef.current = null;
			setResult(null);
			setReviewedIds([]);
			setView("check");
			setSelectedId(null);
			setOccurrence(0);
		}
	}

	async function startCheck(nextSource, nextPhrase) {
		if (busyRef.current) return;
		if (!nextSource) {
			setError("Choose a source to start.");
			return;
		}
		if (nextSource === "live" && !statusRef.current?.live) {
			setError("Published content isn’t connected. Ask the site owner to enable access and grant your account.");
			return;
		}
		const parsed = parsePhrase(nextPhrase);
		if (!parsed.ok) {
			setError(parsed.message);
			phraseInputRef.current?.focus();
			return;
		}
		const busyState = {
			source: nextSource,
			phrase: parsed.phrase,
			startedAt: new Date().toISOString(),
		};
		setError("");
		setStale(null);
		setMessage("");
		setReviewedIds([]);
		busyRef.current = busyState;
		setBusy(busyState);
		const controller = new AbortController();
		checkControllerRef.current = controller;
		const { signal } = controller;
		try {
			let built;
			if (nextSource === "example") {
				let data = exampleDataRef.current;
				if (!data) {
					const response = await apiFetch(endpoint + "/example", { signal });
					const loaded = await parseApiResponse(response);
					if (signal.aborted) return;
					if (
						!loaded ||
						loaded.source !== "example" ||
						!Array.isArray(loaded.entries) ||
						!loaded.scope ||
						!Array.isArray(loaded.scope.fields)
					)
						throw new Error("Couldn’t load the Site intelligence example. Try again.");
					data = loaded;
					exampleDataRef.current = data;
					setExampleData(data);
				}
				if (signal.aborted) return;
				built = await buildCheck({
					phrase: parsed.phrase,
					entries: data.entries,
					skipped: 0,
					source: "example",
					sourceLabel: data.sourceLabel || statusRef.current?.labels?.example || "Example data",
					scope: data.scope,
					startedAt: busyState.startedAt,
					checkedAt: new Date().toISOString(),
					status: "complete",
					total: data.entries.length,
					remaining: 0,
				});
			} else {
				const response = await apiFetch(endpoint + "/check", {
					method: "POST",
					signal,
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ phrase: parsed.phrase }),
				});
				const statusCode = response.status;
				let data;
				try {
					data = await parseApiResponse(response);
				} catch (cause) {
					if (signal.aborted) return;
					if (statusCode === 401 || statusCode === 403) {
						clearReview("Access changed. Reconnect to check again.");
						return;
					}
					throw cause;
				}
				if (signal.aborted) return;
				if (
					!data ||
					data.source !== "live" ||
					data.phrase !== parsed.phrase ||
					!Array.isArray(data.entries) ||
					!Array.isArray(data.checked) ||
					!data.scope ||
					!data.counts
				)
					throw new Error("The check returned an incomplete result. Try again.");
				if (
					data.scope.collection !== statusRef.current?.collection ||
					data.scope.locale !== statusRef.current?.locale
				)
					throw new Error("The check scope changed. Check again.");
				built = data;
			}
			if (signal.aborted || checkControllerRef.current !== controller) return;
			resultRef.current = built;
			setResult(built);
			setReviewedIds([]);
			setSelectedId(null);
			setOccurrence(0);
			setView("results");
			setMessage("");
			setError("");
			setStale(null);
		} catch (cause) {
			if (signal.aborted || checkControllerRef.current !== controller) return;
			setError(cause instanceof Error ? cause.message : "Couldn’t check pages. Try again.");
		} finally {
			if (checkControllerRef.current === controller) {
				checkControllerRef.current = null;
				busyRef.current = null;
				setBusy(null);
			}
		}
	}

	function stopCheck() {
		const had = Boolean(busyRef.current);
		checkControllerRef.current?.abort();
		checkControllerRef.current = null;
		busyRef.current = null;
		setBusy(null);
		if (had) setMessage(resultRef.current ? "Check stopped. The last completed check is unchanged." : "Check stopped.");
	}

	function changePhrase() {
		setStale(null);
		setError("");
		setMessage("");
		setView("check");
		focusPhraseRef.current = true;
	}

	function startFresh() {
		if (!resultRef.current) return;
		const { source: nextSource, phrase: nextPhrase } = resultRef.current;
		void startCheck(nextSource, nextPhrase);
	}

	function openInspect(entryId) {
		setSelectedId(entryId);
		setOccurrence(0);
		setMessage("");
		setView("inspect");
	}

	function backToResults() {
		if (selectedId) returnFocusRef.current = selectedId;
		setSelectedId(null);
		setOccurrence(0);
		setView("results");
	}

	function keepAsIs(entry) {
		setReviewedIds((current) => (current.includes(entry.id) ? current : [...current, entry.id]));
		setMessage(entry.label + " marked reviewed. No content changed.");
		returnFocusRef.current = entry.id;
		setSelectedId(null);
		setOccurrence(0);
		setView("results");
	}

	function undoReview(id) {
		const target = id ?? reviewedIds.at(-1);
		if (!target) return;
		setReviewedIds((current) => current.filter((item) => item !== target));
		setMessage("");
	}

	const fieldDefs = result?.scope?.fields ?? status?.fields ?? [];
	const scope = result?.scope ?? status?.scope ?? null;
	const selectedEntry = selectedId ? result?.entries.find((entry) => entry.id === selectedId) : null;
	const occurrences = [];
	if (selectedEntry) {
		selectedEntry.copy.passages.forEach((passage, passageIndex) => {
			passage.matches.forEach((match, matchIndex) => {
				occurrences.push({ passageIndex, matchIndex, ...match });
			});
		});
	}
	const currentOccurrence = occurrences.length
		? occurrences[Math.min(Math.max(occurrence, 0), occurrences.length - 1)]
		: null;
	const currentPassage =
		selectedEntry && currentOccurrence ? selectedEntry.copy.passages[currentOccurrence.passageIndex] : null;
	const matchingCount = result?.counts?.matching ?? 0;
	const zeroMatches = result ? result.checked.filter((item) => !item.matched) : [];
	const searchFieldEntries = result ? result.entries.filter((entry) => entry.searchFields.length > 0) : [];
	const copyOnlyEntries = result ? result.entries.filter((entry) => entry.copyOnly) : [];
	const insightPrefix = result?.status === "partial" ? "Among the checked pages, " : "";
	const insightFields = result
		? searchFieldEntries.length === 1
			? (insightPrefix ? "only " : "Only ") +
				searchFieldEntries[0].label +
				" includes “" +
				result.phrase +
				"” in its search fields."
			: searchFieldEntries.length > 1
				? joinNames(searchFieldEntries.map((entry) => entry.label)) +
					" include “" +
					result.phrase +
					"” in their search fields."
				: (insightPrefix ? "none " : "None ") +
					"of the matching pages include “" +
					result.phrase +
					"” in the checked search fields."
		: "";
	const exampleScopeText =
		status && source === "example" && status.scope.exampleCount !== null
			? scopeText(status.scope, { count: status.scope.exampleCount })
			: status
				? scopeText(status.scope, { published: source === "live" })
				: "";

	if (checkingAccess)
		return (
			<div role="status" className="ms-actions text-sm">
				<Loader size="sm" /> Checking access…
			</div>
		);

	if (!status)
		return (
			<section className="ms-si text-sm" aria-label="Site intelligence">
				{error && (
					<div role="alert">
						<Banner variant="error" title={error} />
					</div>
				)}
				<Button variant="secondary" onClick={() => statusRefreshRef.current?.()}>
					Try again
				</Button>
			</section>
		);

	if (!status.configured)
		return (
			<section className="ms-si text-sm" aria-label="Site intelligence">
				<h2 className="text-base font-semibold">Check a phrase</h2>
				<p>Site intelligence isn’t configured for this site. Add a site reader to enable phrase checks.</p>
			</section>
		);

	const canCheck = Boolean(source && phrase.trim() && !busy && (source !== "live" || status.live));
	const noMatchHeadline = result
		? result.status === "partial"
			? "No matches in the " + result.counts.checked + " " + (result.scope.noun || "pages") + " checked so far."
			: "No matches in the " + result.counts.checked + " " + (result.scope.noun || "pages") + " checked."
		: "";
	const headline =
		matchingCount > 0
			? matchingCount +
				" " +
				(matchingCount === 1 ? "page " : "pages ") +
				(result.entries.some((entry) => entry.copy.count === 0)
					? matchingCount === 1
						? "matches"
						: "match"
					: matchingCount === 1
						? "mentions"
						: "mention") +
				" “" +
				result.phrase +
				"”"
			: noMatchHeadline;

	return (
		<section className="ms-si text-sm" aria-label="Site intelligence">
			<div className="ms-row">
				<div>
					<h2 className="text-base font-semibold">Check a phrase</h2>
					<p className="text-kumo-subtle">Compare page copy with the fields used for site search.</p>
				</div>
				<div className="ms-actions">
					<Badge variant="secondary">Read only</Badge>
					{source === "example" && <Badge variant="secondary">Example data</Badge>}
				</div>
			</div>

			{error && (
				<div role="alert" className="ms-si-banner">
					<Banner variant="error" title={error} />
				</div>
			)}

			{message && reviewedIds.length === 0 && (
				<p className="ms-si-note text-xs text-kumo-subtle" role="status">
					{message}
				</p>
			)}

			{busy && (
				<div className="ms-si-progress rounded-md border p-3" role="status">
					<div className="ms-row">
						<div className="ms-actions">
							<Loader size="sm" />
							<span>
								Checking {busy.source === "live" ? "published pages" : "example pages"} for “{busy.phrase}”…
							</span>
						</div>
						<Button
							type="button"
							size="sm"
							variant="secondary"
							icon={<StopCircle aria-hidden="true" />}
							onClick={stopCheck}
						>
							Stop
						</Button>
					</div>
					<p className="text-xs text-kumo-subtle">
						Started {formatTime(busy.startedAt)} · Scope: {scopeText(status.scope, {
							count: busy.source === "example" ? status.scope.exampleCount : null,
							published: busy.source === "live",
						})}
					</p>
				</div>
			)}

			{view === "check" && (
				<form
					className="ms-si-form"
					onSubmit={(event) => {
						event.preventDefault();
						void startCheck(source, phrase);
					}}
				>
					{stale && (
						<div className="ms-si-stale rounded-md border p-3" role="status">
							<p className="font-medium">{stale.message}</p>
							<div className="ms-actions">
								<Button
									type="button"
									size="sm"
									variant="secondary"
									icon={<ArrowsClockwise aria-hidden="true" />}
									disabled={!!busy}
									onClick={() => {
										const { source: staleSource, phrase: stalePhrase } = stale;
										setStale(null);
										void startCheck(staleSource, stalePhrase);
									}}
								>
									Check again
								</Button>
							</div>
						</div>
					)}

					<fieldset className="ms-si-sources" disabled={!!busy}>
						<legend className="text-sm font-medium">Source</legend>
						<div className="ms-si-source-grid">
							<label className={"ms-si-source rounded-md border p-3" + (source === "example" ? " is-selected" : "")}>
								<input
									type="radio"
									name="ms-si-source"
									value="example"
									checked={source === "example"}
									disabled={!status.example || !!busy}
									onChange={() => selectSource("example")}
								/>
								<span className="ms-si-source-body">
									<span className="font-medium">{status.labels.example}</span>
									<span className="text-xs text-kumo-subtle">
										{status.scope.exampleCount !== null
											? status.scope.exampleCount + " " + status.scope.description
											: status.scope.description}
										{status.scope.excludes ? " · " + status.scope.excludes : ""}
									</span>
									<span className="text-xs text-kumo-subtle">
										The example stays on this device. No edits or AI requests.
									</span>
								</span>
							</label>
							<label className={"ms-si-source rounded-md border p-3" + (source === "live" ? " is-selected" : "")}>
								<input
									type="radio"
									name="ms-si-source"
									value="live"
									checked={source === "live"}
									disabled={!status.live || !!busy}
									onChange={() => selectSource("live")}
								/>
								<span className="ms-si-source-body">
									<span className="ms-actions">
										<span className="font-medium">{status.labels.live}</span>
										{!status.live && <Badge variant="secondary">Not connected</Badge>}
									</span>
									<span className="text-xs text-kumo-subtle">
										Reads this site’s published {status.scope.description} on request.
									</span>
								</span>
							</label>
						</div>
					</fieldset>

					{!source && !busy && <p className="text-kumo-subtle">Choose a source to start.</p>}

					{source === "live" && (
						<div className="ms-si-access rounded-md border p-3">
							<p className="font-medium">Before a live check</p>
							<dl className="ms-si-access-list">
								<dt>Site</dt>
								<dd>{status.site || "This site"}</dd>
								<dt>Account</dt>
								<dd>{status.account?.email || status.account?.name || "Your account"}</dd>
								<dt>Reads</dt>
								<dd>
									Published {status.scope.description} in <code>{status.collection}</code>
								</dd>
								<dt>Fields</dt>
								<dd>{status.scope.compareWith}</dd>
								<dt>Access</dt>
								<dd>Read only · only after you start the check</dd>
							</dl>
							{!status.live && (
								<p className="text-xs text-kumo-subtle">
									Published content isn’t connected. The site owner must enable access and you must grant read-only
									content access before Studio can check published pages.
								</p>
							)}
						</div>
					)}

					<Input
						ref={phraseInputRef}
						label="Word, phrase or year"
						placeholder="backups"
						maxLength={80}
						value={phrase}
						disabled={!!busy}
						description="Whole words only. “Backups” and “backup” are separate checks."
						onChange={(event) => {
							setPhrase(event.target.value);
							setError("");
							setStale(null);
						}}
					/>

					<div className="ms-si-scope text-xs text-kumo-subtle">
						<p>
							<strong>Scope</strong> {exampleScopeText}
						</p>
						<p>
							<strong>Compare with</strong> {status.scope.compareWith}
						</p>
						<p>
							{source === "example"
								? "The example stays on this device. No edits or AI requests."
								: "Published content only. Draft changes stay out of results."}
						</p>
					</div>

					<div className="ms-actions">
						<Button
							type="submit"
							variant="primary"
							icon={<MagnifyingGlass aria-hidden="true" />}
							loading={!!busy && busy.source === source}
							disabled={!canCheck}
						>
							Check pages
						</Button>
						<Button
							type="button"
							variant="secondary"
							disabled={!!busy || !status.example}
							onClick={() => {
								setSource("example");
								setPhrase("backups");
								setStale(null);
								void startCheck("example", "backups");
							}}
						>
							Try example
						</Button>
					</div>

					{result && (
						<div className="ms-si-last rounded-md border p-3" role="status">
							<p className="text-xs font-medium text-kumo-subtle">Last completed check</p>
							<p>
								{result.counts.matching} {result.counts.matching === 1 ? "page" : "pages"}{" "}
								{result.counts.matching === 1 ? "matches" : "match"} “{result.phrase}” · {result.sourceLabel}
							</p>
							<div className="ms-actions">
								<Button type="button" size="sm" variant="secondary" onClick={() => setView("results")}>
									View results
								</Button>
							</div>
						</div>
					)}
				</form>
			)}

			{view === "results" && result && (
				<div className="ms-si-results">
					<div className="ms-row">
						<div>
							<h3 ref={resultsHeadingRef} tabIndex={-1} className="text-base font-semibold">
								{headline}
							</h3>
							<div className="ms-actions">
								<Badge variant={result.status === "complete" ? "success" : "secondary"}>
									{result.status === "complete" ? "Complete" : "Partial check"}
								</Badge>
								{result.source === "example" && <Badge variant="secondary">Example data</Badge>}
								<span className="text-xs text-kumo-subtle">{countsText(result)}</span>
							</div>
						</div>
						<div className="ms-actions">
							<Button type="button" size="sm" variant="secondary" onClick={changePhrase} disabled={!!busy}>
								Change phrase
							</Button>
							<Button
								type="button"
								size="sm"
								variant="secondary"
								icon={<ArrowsClockwise aria-hidden="true" />}
								disabled={!!busy}
								onClick={() => void startCheck(result.source, result.phrase)}
							>
								Check again
							</Button>
						</div>
					</div>

					<p className="ms-si-meta text-xs text-kumo-subtle">
						Source: {result.sourceLabel} · Scope: {scopeText(result.scope)} · Compare with: {result.scope.compareWith}
					</p>

					{result.status === "partial" && (
						<div className="ms-si-partial rounded-md border p-3" role="status">
							<p className="font-medium">
								<WarningCircle aria-hidden="true" /> Partial check. {result.counts.checked}{" "}
								{result.scope.noun || "pages"} checked.
							</p>
							<p className="text-xs text-kumo-subtle">
								{result.partialReason === "truncated"
									? "The check stopped before every page was read."
									: "The connection stopped."}{" "}
								Showing confirmed observations with their scope only.
							</p>
							<div className="ms-actions">
								<Button
									type="button"
									size="sm"
									variant="secondary"
									disabled={!!busy}
									onClick={startFresh}
								>
									Start a fresh check
								</Button>
							</div>
						</div>
					)}

					{result.counts.incomplete > 0 && (
						<p className="ms-si-note text-xs text-kumo-subtle">
							Some text was skipped. Counts cover readable page copy only.
						</p>
					)}

					{reviewedIds.length > 0 && (
						<div className="ms-si-review rounded-md border p-3" role="status">
							<div className="ms-row">
								<div>
									<p className="font-medium">
										Review “{result.phrase}” · {reviewedIds.length} of {matchingCount} reviewed
									</p>
									{message && <p className="text-xs text-kumo-subtle">{message}</p>}
								</div>
								<Button type="button" size="sm" variant="secondary" onClick={() => undoReview()}>
									Undo
								</Button>
							</div>
						</div>
					)}

					{result.entries.length > 0 && (
						<div className="ms-si-table-wrap rounded-md border">
							<table className="ms-si-table">
								<thead>
									<tr>
										<th scope="col">Page</th>
										<th scope="col">Mentions</th>
										{fieldDefs.map((field) => (
											<th key={field.key} scope="col">
												{field.label}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{result.entries.map((entry) => (
										<tr key={entry.id}>
											<th scope="row" data-label="Page">
												<div className="ms-actions">
													<button
														type="button"
														className="ms-si-page-button"
														aria-label={"Inspect " + entry.label}
														ref={(element) => {
															if (element) rowRefs.current.set(entry.id, element);
															else rowRefs.current.delete(entry.id);
														}}
														onClick={() => openInspect(entry.id)}
													>
														{entry.label}
													</button>
													{reviewedIds.includes(entry.id) && <Badge variant="success">Reviewed</Badge>}
													{entry.incomplete && <Badge variant="secondary">Incomplete</Badge>}
												</div>
											</th>
											<td data-label="Mentions">{entry.copy.count}</td>
											{fieldDefs.map((field) => {
												const state = entry.fields[field.key]?.state ?? "unknown";
												return (
													<td key={field.key} data-label={field.label}>
														<StatusBadge state={state} />
													</td>
												);
											})}
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}

					{result.entries.length > 0 && (
						<p className="ms-si-insight">
							{insightPrefix}
							{insightFields}
							{searchFieldEntries.length > 0 && copyOnlyEntries.length > 0
								? " Review the copy-only matches to decide whether another result would help."
								: ""}
						</p>
					)}

					{result.status === "complete" && result.counts.matching > 0 && zeroMatches.length > 0 && (
						<p className="ms-si-nomatch">No match in {joinNames(zeroMatches.map((item) => item.label))}.</p>
					)}

					{result.status === "complete" && result.counts.matching === 0 && (
						<p className="ms-si-meta text-xs text-kumo-subtle">
							Phrase: “{result.phrase}” · {scopeText(result.scope)}
						</p>
					)}

					<div className="ms-actions">
						{result.entries.length > 0 && (
							<Button
								type="button"
								size="sm"
								variant="secondary"
								onClick={() => openInspect(result.entries[0].id)}
							>
								Inspect {result.entries[0].label}
							</Button>
						)}
						<Button
							type="button"
							size="sm"
							variant="ghost"
							onClick={() => {
								focusPhraseRef.current = true;
								changePhrase();
							}}
						>
							{result.counts.matching === 0 ? "Check another phrase" : "New check"}
						</Button>
					</div>

					<details className="ms-si-checked">
						<summary>Checked pages ({result.checked.length})</summary>
						<ul>
							{result.checked.map((item) => (
								<li key={item.id}>
									<span>{item.label}</span>
									<span className="text-xs text-kumo-subtle">
										{item.incomplete ? "Some text skipped · " : ""}
										{item.copyCount > 0
											? item.copyCount + " " + (item.copyCount === 1 ? "mention" : "mentions")
											: item.matched
												? "Search fields only"
												: "No match"}
									</span>
								</li>
							))}
						</ul>
					</details>
				</div>
			)}

			{view === "inspect" && result && selectedEntry && (
				<div className="ms-si-inspect">
					<Button
						type="button"
						variant="ghost"
						size="sm"
						icon={<ArrowLeft aria-hidden="true" />}
						onClick={backToResults}
					>
						Back to results
					</Button>
					<div className="ms-row">
						<div>
							<h3 ref={inspectHeadingRef} tabIndex={-1} className="text-base font-semibold">
								{selectedEntry.label}
							</h3>
							<div className="ms-actions">
								<Badge variant="secondary">{passageKind(selectedEntry)}</Badge>
								{selectedEntry.incomplete && <Badge variant="secondary">Incomplete</Badge>}
								{reviewedIds.includes(selectedEntry.id) && <Badge variant="success">Reviewed</Badge>}
							</div>
						</div>
					</div>

					{selectedEntry.incomplete && (
						<p className="ms-si-note text-xs text-kumo-subtle" role="note">
							Some text was skipped. Counts cover readable copy only.
							{selectedEntry.skippedDetails.length > 0
								? " " + selectedEntry.skippedDetails.join(" · ") + "."
								: ""}
						</p>
					)}

					{selectedEntry.copy.count > 0 && currentPassage && currentOccurrence ? (
						<section className="ms-si-evidence rounded-md border p-3" aria-label="Page copy evidence">
							<p className="ms-si-location text-xs font-medium text-kumo-subtle">
								{currentPassage.location}
							</p>
							<PassageText
								text={currentPassage.text}
								matches={currentPassage.matches}
								currentIndex={currentOccurrence.matchIndex}
							/>
							<div className="ms-row">
								<span className="text-xs text-kumo-subtle">
									Match {Math.min(occurrence, occurrences.length - 1) + 1} of {occurrences.length} in page copy
								</span>
								<div className="ms-actions">
									<Button
										type="button"
										size="sm"
										variant="secondary"
										icon={<CaretLeft aria-hidden="true" />}
										aria-label="Previous match"
										disabled={occurrence <= 0}
										onClick={() => setOccurrence((value) => Math.max(0, value - 1))}
									>
										Previous
									</Button>
									<Button
										type="button"
										size="sm"
										variant="secondary"
										icon={<CaretRight aria-hidden="true" />}
										aria-label="Next match"
										disabled={occurrence >= occurrences.length - 1}
										onClick={() => setOccurrence((value) => Math.min(occurrences.length - 1, value + 1))}
									>
										Next
									</Button>
								</div>
							</div>
						</section>
					) : (
						<p className="ms-si-note rounded-md border p-3">
							No match in supported page copy. This page matched a search field.
						</p>
					)}

					<p className="ms-si-meta text-xs text-kumo-subtle">
						{result.source === "example" ? "Example of the published version" : "Published version"} · Source:{" "}
						{result.sourceLabel} · Source version: {selectedEntry.version ?? selectedEntry.fingerprint.slice(0, 16)} ·
						Checked {formatDateTime(selectedEntry.checkedAt)}
					</p>

					<section className="ms-si-fields">
						<h4 className="font-medium">Search fields</h4>
						<dl className="ms-si-field-list">
							{fieldDefs.map((field) => {
								const value = selectedEntry.fields[field.key] ?? { state: "unknown", value: "" };
								return (
									<div key={field.key} className="ms-si-field-row">
										<dt>{field.detailLabel}</dt>
										<dd>
											{value.state === "unknown" ? (
												<em>Unavailable</em>
											) : (
												<FieldValue value={value.value} phrase={result.phrase} />
											)}
											<span className="sr-only"> ({stateLabels[value.state] ?? "Unknown"})</span>
										</dd>
									</div>
								);
							})}
						</dl>
					</section>

					<section className="ms-si-preview rounded-md border p-3">
						<p className="text-xs font-medium text-kumo-subtle">Search preview (illustration)</p>
						<p className="ms-si-preview-title">
							{selectedEntry.fields.title?.state !== "unknown" && selectedEntry.fields.title?.value
								? selectedEntry.fields.title.value
								: "No title set"}
						</p>
						<p className="text-xs text-kumo-subtle">
							{selectedEntry.fields.summary?.state !== "unknown" && selectedEntry.fields.summary?.value
								? selectedEntry.fields.summary.value
								: "No summary set"}
						</p>
						<p className="text-xs text-kumo-subtle">
							Illustration of how the title and summary could appear. Not an actual search result.
						</p>
					</section>

					<div className="ms-actions">
						{reviewedIds.includes(selectedEntry.id) ? (
							<Button type="button" variant="secondary" onClick={() => undoReview(selectedEntry.id)}>
								Undo review
							</Button>
						) : (
							<Button
								type="button"
								variant="primary"
								icon={<CheckCircle aria-hidden="true" />}
								onClick={() => keepAsIs(selectedEntry)}
							>
								Keep as is
							</Button>
						)}
						{result.source === "example" ? (
							<Button
								type="button"
								variant="secondary"
								icon={<ArrowSquareOut aria-hidden="true" />}
								onClick={() => setView("handoff")}
							>
								Open in EmDash
							</Button>
						) : (
							<LinkButton
								href={editorPath(result.scope.collection, selectedEntry.id)}
								external
								variant="secondary"
								icon={<ArrowSquareOut aria-hidden="true" />}
							>
								Open in EmDash
							</LinkButton>
						)}
					</div>
					<p className="text-xs text-kumo-subtle">
						Opening the entry leaves its fields untouched. EmDash handles editing, autosave and publication. Studio
						never copies or applies text.
					</p>
				</div>
			)}

			{view === "handoff" && result && selectedEntry && (
				<div className="ms-si-handoff">
					<Button
						type="button"
						variant="ghost"
						size="sm"
						icon={<ArrowLeft aria-hidden="true" />}
						onClick={() => setView("inspect")}
					>
						Back to evidence
					</Button>
					<div className="ms-row">
						<div>
							<p className="text-xs text-kumo-subtle">
								EmDash / {result.scope.collection} / {selectedEntry.label}
							</p>
							<h3 className="text-base font-semibold">{selectedEntry.label}</h3>
						</div>
						<Badge variant="secondary">Simulated handoff</Badge>
					</div>
					<div className="ms-si-handoff-card rounded-md border p-4">
						<div className="ms-actions">
							<Badge variant="secondary">Draft example</Badge>
							<span className="text-xs text-kumo-subtle">
								Illustration of the entry an editor could see in a separate tab. Example data has no live draft.
							</span>
						</div>
						<dl className="ms-si-field-list">
							{fieldDefs.map((field) => {
								const value = selectedEntry.fields[field.key] ?? { state: "unknown", value: "" };
								return (
									<div key={field.key} className="ms-si-field-row">
										<dt>{field.detailLabel}</dt>
										<dd>
											{value.state === "unknown" ? (
												<em>Unavailable</em>
											) : value.value ? (
												value.value
											) : (
												<em>Empty</em>
											)}
										</dd>
									</div>
								);
							})}
						</dl>
						<p className="text-xs text-kumo-subtle">
							EmDash handles editing and publication. Studio leaves all fields untouched.
						</p>
					</div>
					<div className="ms-si-handoff-note rounded-md border p-3">
						<p className="font-medium">Published check</p>
						<p>
							When Studio checked, the published fields were:{" "}
							{fieldDefs
								.map((field) => {
									const value = selectedEntry.fields[field.key] ?? { state: "unknown", value: "" };
									return field.detailLabel + " " + (stateLabels[value.state] ?? "Unknown").toLowerCase();
								})
								.join(" · ")}
							.
						</p>
						<p className="text-xs text-kumo-subtle">
							Opening the entry may show newer unpublished changes. A change that exists only in a draft stays out
							of results. Recheck the published version when you return.
						</p>
					</div>
					<div className="ms-actions">
						<Button
							type="button"
							variant="secondary"
							icon={<ArrowsClockwise aria-hidden="true" />}
							disabled={!!busy}
							onClick={() => {
								setView("inspect");
								void startCheck("example", result.phrase);
							}}
						>
							Check example again
						</Button>
						<Button type="button" variant="ghost" onClick={() => setView("inspect")}>
							Back to evidence
						</Button>
					</div>
				</div>
			)}
		</section>
	);
}

const reviewModes = [
	["phrase", "Check a phrase"],
	["links", "Internal links"],
	["consistency", "Editorial consistency"],
];

export function SiteIntelligence() {
	const [mode, setMode] = React.useState("phrase");
	return (
		<div className="ms-si-shell">
			<div className="ms-si-tabs" role="tablist" aria-label="Site intelligence review">
				{reviewModes.map(([value, label]) => (
					<button
						key={value}
						type="button"
						role="tab"
						aria-selected={mode === value}
						className={"ms-si-tab" + (mode === value ? " is-selected" : "")}
						onClick={() => setMode(value)}
					>
						{label}
					</button>
				))}
			</div>
			{mode === "phrase" ? (
				<PhraseIntelligence />
			) : mode === "links" ? (
				<LinkIntelligence />
			) : (
				<ConsistencyIntelligence />
			)}
		</div>
	);
}
