import * as React from "react";
import { Badge, Banner, Button, Input, LinkButton, Loader, Select } from "@cloudflare/kumo";
import {
	ArrowsClockwise,
	ArrowSquareOut,
	MagnifyingGlass,
	WarningCircle,
} from "@phosphor-icons/react";
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import { accessChanged, accessError as unavailable, accountName, CheckSource, useDefaultSource, useKeptSession } from "./check-source.jsx";
import { useDraft } from "./studio-state.jsx";
import { parsePhrase } from "./site-intelligence-core.mjs";
import { buildConsistencyCheck } from "./site-intelligence-consistency.mjs";
import { buildLinkCheck } from "./site-intelligence-links.mjs";

const endpoint = "/_emdash/api/plugins/model-studio/site-intelligence";

function editorPath(collection, id) {
	return "/_emdash/admin/content/" + encodeURIComponent(collection) + "/" + encodeURIComponent(id);
}

function formatDateTime(iso) {
	const date = new Date(iso);
	return Number.isNaN(date.getTime()) ? "" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function Highlighted({ text, matches }) {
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

function PassageText({ text, matches }) {
	const lines = text.includes("\n") ? text.split("\n") : null;
	if (!lines) {
		return (
			<p className="ms-si-passage">
				<Highlighted text={text} matches={matches} />
			</p>
		);
	}
	let start = 0;
	return (
		<ul className="ms-si-passage-list">
			{lines.map((lineText, lineIndex) => {
				const end = start + lineText.length;
				const lineMatches = (matches ?? [])
					.filter((match) => match.start >= start && match.end <= end)
					.map((match) => ({ start: match.start - start, end: match.end - start }));
				start = end + 1;
				return (
					<li key={lineIndex} className="ms-si-passage-line">
						<Highlighted text={lineText} matches={lineMatches} />
					</li>
				);
			})}
		</ul>
	);
}

function destinationKey(destination) {
	return destination.collection + ":" + destination.id;
}

function collectionLabel(scope, collection) {
	const match = scope?.collections?.find((item) => item.collection === collection);
	return match?.label || collection || "Entry";
}

function reasonLabel(reason) {
	if (reason === "candidate") return "Relevant passage";
	if (reason === "existing") return "Already links";
	if (reason === "self") return "Destination itself";
	return "No matching passage";
}

// `onChecked` hears each time the same account's access is confirmed, so a kept result can be verified.
function useAccessStatus({ configuredKey, onAccessChange, onChecked }) {
	const [status, setStatus] = React.useState(null);
	const [checking, setChecking] = React.useState(true);
	const [error, setError] = React.useState("");
	const sessionRef = useKeptSession(configuredKey + ":session");
	const refreshRef = React.useRef(null);
	const disposedRef = React.useRef(false);
	const onAccessChangeRef = React.useRef(onAccessChange);
	const onCheckedRef = React.useRef(onChecked);
	onAccessChangeRef.current = onAccessChange;
	onCheckedRef.current = onChecked;

	React.useEffect(() => {
		disposedRef.current = false;
		let controller;
		async function refresh() {
			controller?.abort();
			controller = new AbortController();
			const { signal } = controller;
			try {
				const response = await apiFetch(endpoint, { signal });
				const code = response.status;
				let data;
				try {
					data = await parseApiResponse(response);
				} catch (cause) {
					if (code === 401 || code === 403) {
						if (signal.aborted || disposedRef.current) return;
						sessionRef.current = null;
						setStatus(null);
						setChecking(false);
						setError(accessChanged);
						onAccessChangeRef.current?.(accessChanged, { reset: true });
						return;
					}
					throw cause;
				}
				if (signal.aborted || disposedRef.current) return;
				const feature = data?.[configuredKey];
				const identity = JSON.stringify([
					data.accessKey,
					feature?.example,
					feature?.live,
					data.site,
					data.locale,
					data.collection,
				]);
				const previous = sessionRef.current;
				if (previous && previous !== identity) {
					onAccessChangeRef.current?.(accessChanged, { reset: true });
					sessionRef.current = identity;
					setStatus(data);
					setChecking(false);
					setError("");
					return;
				}
				sessionRef.current = identity;
				setStatus(data);
				setChecking(false);
				setError("");
				onCheckedRef.current?.(data);
			} catch {
				if (signal.aborted || disposedRef.current) return;
				// This may only be a dropped connection. Hide the work, and remember whose it is.
				setStatus(null);
				setChecking(false);
				setError(unavailable);
			}
		}
		refreshRef.current = () => {
			setChecking(true);
			setError("");
			void refresh();
		};
		void refresh();
		const onFocus = () => {
			if (!document.hidden) void refresh();
		};
		const onVisibility = () => {
			if (!document.hidden) void refresh();
		};
		window.addEventListener("focus", onFocus);
		document.addEventListener("visibilitychange", onVisibility);
		return () => {
			disposedRef.current = true;
			controller?.abort();
			window.removeEventListener("focus", onFocus);
			document.removeEventListener("visibilitychange", onVisibility);
		};
	}, [configuredKey]);

	return { status, checking, error, setError, refresh: () => refreshRef.current?.() };
}

function PartialNotice({ result, onFresh, busy }) {
	if (result.status !== "partial") return null;
	return (
		<div className="ms-si-partial rounded-md border p-3" role="status">
			<p className="font-medium">
				<WarningCircle aria-hidden="true" /> Partial check. {result.counts.checked}{" "}
				{result.scope?.noun || "entries"} checked.
			</p>
			<p className="text-xs text-kumo-subtle">
				{result.partialReason === "truncated"
					? "The check stopped before every entry was read."
					: "The connection stopped."}{" "}
				Showing confirmed observations with their scope only.
			</p>
			<div className="ms-actions">
				<Button type="button" size="sm" variant="secondary" disabled={!!busy} onClick={onFresh}>
					Start a fresh check
				</Button>
			</div>
		</div>
	);
}

export function LinkIntelligence() {
	const exampleRef = React.useRef(null);
	const [source, setSource] = useDraft("links:source", null);
	const [destinations, setDestinations] = useDraft("links:destinations", []);
	const [destinationKeyState, setDestinationKeyState] = useDraft("links:destination", "");
	const [topic, setTopic] = useDraft("links:topic", "");
	const [loadingDestinations, setLoadingDestinations] = React.useState(false);
	const [busy, setBusy] = React.useState(null);
	const [result, setResult] = useDraft("links:result", null);
	const [view, setView] = useDraft("links:view", "form");
	const [error, setError] = React.useState("");
	const [message, setMessage] = React.useState("");
	const [stale, setStale] = useDraft("links:stale", null);
	const [loaded, setLoaded] = useDraft("links:loaded", null);
	const [partial, setPartial] = useDraft("links:partial", false);
	const busyRef = React.useRef(busy);
	const resultRef = React.useRef(result);
	const sourceRef = React.useRef(source);
	const destinationsRef = React.useRef(destinations);
	const statusRef = React.useRef(null);
	const checkControllerRef = React.useRef(null);
	const revalidatingRef = React.useRef(false);
	const topicRef = React.useRef(null);
	const chooserRef = React.useRef(null);
	const arrivedRef = React.useRef(false);
	busyRef.current = busy;
	resultRef.current = result;
	sourceRef.current = source;
	destinationsRef.current = destinations;

	function clearReview(messageText = "", { reset = false } = {}) {
		checkControllerRef.current?.abort();
		checkControllerRef.current = null;
		busyRef.current = null;
		setBusy(null);
		resultRef.current = null;
		setResult(null);
		setView("form");
		setMessage("");
		setStale(null);
		if (reset) {
			setSource(null);
			setLoaded(null);
			setDestinations([]);
			setDestinationKeyState("");
			setTopic("");
		}
		setError(messageText);
	}

	// A result kept from earlier in this visit is verified again before anyone relies on it.
	async function revalidateLive(status) {
		const current = resultRef.current;
		if (!current || current.source !== "live" || busyRef.current || !status.links?.live) return;
		if (revalidatingRef.current) return;
		revalidatingRef.current = true;
		const captured = current;
		try {
			const response = await apiFetch(endpoint + "/links/revalidate", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					entries: captured.checked.map((entry) => ({
						collection: entry.collection,
						id: entry.id,
						fingerprint: entry.fingerprint,
					})),
				}),
			});
			const code = response.status;
			let payload;
			try {
				payload = await parseApiResponse(response);
			} catch (cause) {
				if (resultRef.current !== captured) return;
				if (code === 401 || code === 403) {
					clearReview(accessChanged, { reset: true });
					return;
				}
				if (code === 503) {
					clearReview(cause?.message || "Published content isn’t connected. Reconnect to check again.");
					return;
				}
				invalidate(captured, "Couldn’t verify the last check. Check again before relying on it.");
				return;
			}
			if (resultRef.current !== captured) return;
			if (payload?.changed) {
				invalidate(
					captured,
					payload.unverified
						? "Couldn’t verify the last check. Check again before relying on it."
						: "This content changed since the check.",
				);
			}
		} catch {
			if (resultRef.current !== captured) return;
			invalidate(captured, "Couldn’t verify the last check. Check again before relying on it.");
		} finally {
			revalidatingRef.current = false;
		}
	}

	function invalidate(captured, messageText) {
		if (resultRef.current !== captured) return;
		resultRef.current = null;
		setResult(null);
		setView("form");
		setMessage("");
		setSource(captured.source);
		const key = destinationKey(captured.destination);
		setDestinationKeyState(key);
		setTopic(captured.topic);
		setStale({
			message: messageText,
			source: captured.source,
			destinationKey: key,
			topic: captured.topic,
		});
		setError("");
	}

	const access = useAccessStatus({
		configuredKey: "links",
		onAccessChange: clearReview,
		onChecked: revalidateLive,
	});
	const { status, checking, error: accessError } = access;
	statusRef.current = status;

	useDefaultSource(source, setSource, status?.links);

	async function ensureExample() {
		if (exampleRef.current) return exampleRef.current;
		const response = await apiFetch(endpoint + "/links/example");
		const data = await parseApiResponse(response);
		if (
			!data ||
			data.source !== "example" ||
			!Array.isArray(data.entries) ||
			!data.scope ||
			!Array.isArray(data.scope.collections)
		)
			throw new Error("Couldn’t load the internal link example. Try again.");
		exampleRef.current = data;
		return data;
	}

	async function loadDestinations(nextSource) {
		setLoadingDestinations(true);
		setError("");
		setDestinations([]);
		destinationsRef.current = [];
		setDestinationKeyState("");
		setTopic("");
		setPartial(false);
		try {
			let list;
			if (nextSource === "example") {
				const data = await ensureExample();
				list = data.entries.map((entry) => ({
					collection: entry.collection,
					id: entry.id,
					slug: entry.slug,
					label: entry.label,
					path: entry.path || "/",
					aliases: entry.aliases || [],
				}));
			} else {
				const response = await apiFetch(endpoint + "/links/destinations", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({}),
				});
				const code = response.status;
				let data;
				try {
					data = await parseApiResponse(response);
				} catch (cause) {
					if (code === 401 || code === 403) {
						clearReview(accessChanged, { reset: true });
						return;
					}
					throw cause;
				}
				if (!data || !Array.isArray(data.destinations))
					throw new Error("The destination list is incomplete. Try again.");
				list = data.destinations;
				setPartial(data.status === "partial");
			}
			list.sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" }));
			destinationsRef.current = list;
			setDestinations(list);
			setLoaded(nextSource);
			arrivedRef.current = true;
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Couldn’t load destinations. Try again.");
		} finally {
			setLoadingDestinations(false);
		}
	}

	// The button that loaded the list has become the next step, which needs a destination first.
	React.useLayoutEffect(() => {
		if (!arrivedRef.current || loadingDestinations) return;
		arrivedRef.current = false;
		if (document.activeElement === document.body) chooserRef.current?.querySelector("[role=combobox]")?.focus();
	}, [loadingDestinations]);

	function selectSource(next) {
		if (busyRef.current || next === source) return;
		setSource(next);
		setStale(null);
		setError("");
		setMessage("");
		setResult(null);
		setView("form");
		// The list belongs to the other source. Nothing is read until someone asks for the new one.
		setDestinations([]);
		setDestinationKeyState("");
		setTopic("");
		setLoaded(null);
	}

	function chooseDestination(key) {
		setDestinationKeyState(key);
		const destination = destinations.find((item) => destinationKey(item) === key);
		if (!destination) return;
		const parsed = parsePhrase(destination.label);
		setTopic(parsed.ok ? parsed.phrase : "");
		setError("");
		setStale(null);
	}

	async function startCheck(nextSource = source, nextKey = destinationKeyState, nextTopic = topic) {
		if (busyRef.current) return;
		if (!nextSource) {
			setError("Choose a source to start.");
			return;
		}
		if (nextSource === "live" && !statusRef.current?.links?.live) {
			setError("Published content isn’t connected. Ask the site owner to enable access and grant your account.");
			return;
		}
		const destination = destinationsRef.current.find((item) => destinationKey(item) === nextKey);
		if (!destination) {
			setError("Choose a published destination.");
			return;
		}
		const parsed = parsePhrase(nextTopic);
		if (!parsed.ok) {
			setError(parsed.message);
			topicRef.current?.focus();
			return;
		}
		const busyState = {
			source: nextSource,
			destination: destination.label,
			topic: parsed.phrase,
			startedAt: new Date().toISOString(),
		};
		setError("");
		setStale(null);
		setMessage("");
		busyRef.current = busyState;
		setBusy(busyState);
		const controller = new AbortController();
		checkControllerRef.current = controller;
		const { signal } = controller;
		try {
			let built;
			if (nextSource === "example") {
				const data = await ensureExample();
				if (signal.aborted) return;
				const entry = data.entries.find(
					(item) => item.collection === destination.collection && item.id === destination.id,
				);
				if (!entry) throw new Error("Choose a published destination.");
				built = await buildLinkCheck({
					destination: {
						id: entry.id,
						collection: entry.collection,
						label: entry.label,
						slug: entry.slug,
						path: entry.path || "/",
						aliases: entry.aliases || [],
						version: entry.version,
					},
					topic: parsed.phrase,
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
				const response = await apiFetch(endpoint + "/links/check", {
					method: "POST",
					signal,
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						destination: { collection: destination.collection, id: destination.id },
						topic: parsed.phrase,
					}),
				});
				const code = response.status;
				let data;
				try {
					data = await parseApiResponse(response);
				} catch (cause) {
					if (signal.aborted) return;
					if (code === 401 || code === 403) {
						clearReview(accessChanged, { reset: true });
						return;
					}
					throw cause;
				}
				if (signal.aborted) return;
				if (
					!data ||
					data.mode !== "links" ||
					data.topic !== parsed.phrase ||
					!Array.isArray(data.entries) ||
					!Array.isArray(data.checked) ||
					!data.destination ||
					data.destination.collection !== destination.collection ||
					data.destination.id !== destination.id ||
					!data.counts
				)
					throw new Error("The check returned an incomplete result. Try again.");
				built = data;
			}
			if (signal.aborted || checkControllerRef.current !== controller) return;
			resultRef.current = built;
			setResult(built);
			setView("results");
			setMessage("");
			setError("");
			setStale(null);
		} catch (cause) {
			if (signal.aborted || checkControllerRef.current !== controller) return;
			setError(cause instanceof Error ? cause.message : "Couldn’t check link opportunities. Try again.");
		} finally {
			if (checkControllerRef.current === controller) {
				checkControllerRef.current = null;
				busyRef.current = null;
				setBusy(null);
			}
		}
	}

	async function tryExample() {
		if (busyRef.current) return;
		setSource("example");
		setError("");
		setMessage("");
		setStale(null);
		setResult(null);
		setView("form");
		setLoadingDestinations(true);
		try {
			const data = await ensureExample();
			const list = data.entries
				.map((entry) => ({
					collection: entry.collection,
					id: entry.id,
					slug: entry.slug,
					label: entry.label,
					path: entry.path || "/",
					aliases: entry.aliases || [],
				}))
				.sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" }));
			destinationsRef.current = list;
			setDestinations(list);
			setLoaded("example");
			const destination =
				list.find((item) => item.label === "Hosting") ||
				list.find((item) => item.slug === "hosting") ||
				list[0];
			if (!destination) throw new Error("The internal link example has no destination.");
			const parsed = parsePhrase(destination.label);
			if (!parsed.ok) throw new Error("The example destination needs a shorter topic phrase.");
			const key = destinationKey(destination);
			setDestinationKeyState(key);
			setTopic(parsed.phrase);
			setLoadingDestinations(false);
			await startCheck("example", key, parsed.phrase);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Couldn’t load the internal link example. Try again.");
		} finally {
			setLoadingDestinations(false);
		}
	}

	function changeDestination() {
		setStale(null);
		setError("");
		setMessage("");
		setView("form");
	}

	const links = status?.links;
	if (checking)
		return (
			<div role="status" className="ms-actions text-sm">
				<Loader size="sm" /> Checking access…
			</div>
		);
	if (!status)
		return (
			<section className="ms-si text-sm" aria-label="Find places to add links">
				{accessError && (
					<div role="alert">
						<Banner variant="error" title={accessError} />
					</div>
				)}
				<Button variant="secondary" onClick={access.refresh}>
					Try again
				</Button>
			</section>
		);
	if (!links?.configured)
		return (
			<section className="ms-si text-sm" aria-label="Find places to add links">
				<p>This check isn’t set up for this site. A developer adds link readers to enable it.</p>
			</section>
		);

	const canCheck = Boolean(
		source &&
			destinationKeyState &&
			topic.trim() &&
			!busy &&
			!loadingDestinations &&
			(source !== "live" || links.live),
	);
	const selectedDestination = destinations.find((item) => destinationKey(item) === destinationKeyState);
	const headline = result
		? result.counts.matching > 0
			? result.counts.matching +
				" " +
				(result.counts.matching === 1 ? "entry" : "entries") +
				" could link to “" +
				result.destination.label +
				"”"
			: "No link suggestions for “" + result.destination.label + "”"
		: "";
	const countsLine = result
		? result.counts.checked +
			" " +
			(result.scope?.noun || "entries") +
			" checked · " +
			result.counts.suppressedExisting +
			" already link · " +
			result.counts.suppressedSelf +
			" destination skipped · " +
			result.counts.skipped +
			" skipped · " +
			result.counts.incomplete +
			" incomplete · " +
			result.counts.mentions +
			" matching " +
			(result.counts.mentions === 1 ? "passage" : "passages")
		: "";

	return (
		<section className="ms-si text-sm" aria-label="Find places to add links">
			<div className="ms-actions">
				<Badge variant="secondary">Read only</Badge>
				{source === "example" && <Badge variant="secondary">Example data</Badge>}
			</div>

			{(error || accessError) && (
				<div role="alert" className="ms-si-banner">
					<Banner variant="error" title={error || accessError} />
				</div>
			)}

			{message && (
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
								Checking {busy.source === "live" ? "published content" : "example content"} for “{busy.topic}”…
							</span>
						</div>
						<Button
							type="button"
							size="sm"
							variant="secondary"
							onClick={() => {
								checkControllerRef.current?.abort();
								checkControllerRef.current = null;
								busyRef.current = null;
								setBusy(null);
								setMessage(resultRef.current ? "Check stopped. The last completed check is unchanged." : "Check stopped.");
							}}
						>
							Stop
						</Button>
					</div>
					<p className="text-xs text-kumo-subtle">
						Destination: {busy.destination} · Started {new Date(busy.startedAt).toLocaleTimeString()}
					</p>
				</div>
			)}

			{view === "form" && (
				<form
					className="ms-si-form"
					onSubmit={(event) => {
						event.preventDefault();
						void startCheck();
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
										const { source: staleSource, destinationKey: staleKey, topic: staleTopic } = stale;
										setStale(null);
										void startCheck(staleSource, staleKey, staleTopic);
									}}
								>
									Check again
								</Button>
							</div>
						</div>
					)}

					{loadingDestinations && (
						<p className="ms-actions text-xs text-kumo-subtle" role="status">
							<Loader size="sm" /> {source === "live" ? "Loading published destinations…" : "Loading example pages…"}
						</p>
					)}
					{source && loaded === source && !loadingDestinations && (
						<>
							{partial && <p role="status">Partial destination list. Some published entries may be missing.</p>}
							{destinations.length > 0 && (
								<div ref={chooserRef}>
									<Select
										className="w-full"
										label="Destination"
										value={destinationKeyState}
										disabled={!!busy || loadingDestinations}
										items={destinations.map((item) => ({
											value: destinationKey(item),
											label:
												item.label +
												" · " +
												collectionLabel(status.links, item.collection) +
												" · " +
												item.path,
										}))}
										onValueChange={(value) => value && chooseDestination(value)}
									/>
								</div>
							)}
							{destinations.length === 0 && (
								<p className="text-kumo-subtle">No published destinations are available.</p>
							)}
							<Input
								ref={topicRef}
								label="Topic phrase"
								placeholder="Hosting"
								maxLength={80}
								value={topic}
								disabled={!!busy}
								description="Whole words only. Defaults to the destination title; edit it to check a different topic."
								onChange={(event) => {
									setTopic(event.target.value);
									setError("");
									setStale(null);
								}}
							/>
							{selectedDestination && (
								<p className="ms-si-meta text-xs text-kumo-subtle">
									Destination: {selectedDestination.label} · {selectedDestination.path}
								</p>
							)}
						</>
					)}

					<CheckSource
						name="ms-si-link-source"
						source={source}
						onSelect={selectSource}
						disabled={!!busy || loadingDestinations}
						feature={links}
						labels={status.labels}
						live={"Reads published " + links.description + " when you ask. " + links.excludes + "."}
						example={"Sample " + links.description + ". Stays on this device."}
						details={[
							["Reads", (source === "live" ? "Published " : "Sample ") + links.description],
							["Leaves out", links.excludes],
							["Site", source === "live" && (status.site || "This site")],
							["Account", source === "live" && accountName(status)],
							["Collections", source === "live" && links.collections.map((item) => item.collection).join(", ")],
							["Access", source === "live" && "Read only. The check reads the pages again, so its result is current"],
						]}
					/>

					<div className="ms-actions">
						{loaded === source ? (
							<Button
								type="submit"
								variant="primary"
								icon={<MagnifyingGlass aria-hidden="true" />}
								loading={!!busy && busy.source === source}
								disabled={!canCheck}
							>
								Check link opportunities
							</Button>
						) : (
							<Button
								type="button"
								variant="primary"
								disabled={!source || loadingDestinations || !!busy}
								onClick={() => void loadDestinations(source)}
							>
								{source === "live" ? "Load published destinations" : "Load example pages"}
							</Button>
						)}
						<Button
							type="button"
							variant="secondary"
							disabled={!!busy || !links.example || loadingDestinations}
							onClick={() => void tryExample()}
						>
							Try example
						</Button>
					</div>
					{loaded !== source && !loadingDestinations && (
						<p className="text-kumo-subtle">
							{source === "live"
								? "Reads every published page and article on this site to build the list. Nothing leaves your site."
								: "Loads a list of sample pages to choose from."}
						</p>
					)}
				</form>
			)}

			{view === "results" && result && (
				<div className="ms-si-results">
					<div className="ms-row">
						<div>
							<h3 className="text-base font-semibold">{headline}</h3>
							<div className="ms-actions">
								<Badge variant={result.status === "complete" ? "success" : "secondary"}>
									{result.status === "complete" ? "Complete" : "Partial check"}
								</Badge>
								{result.source === "example" && <Badge variant="secondary">Example data</Badge>}
								<span className="text-xs text-kumo-subtle">{countsLine}</span>
							</div>
						</div>
						<div className="ms-actions">
							<Button type="button" size="sm" variant="secondary" onClick={changeDestination} disabled={!!busy}>
								Change destination
							</Button>
							<Button
								type="button"
								size="sm"
								variant="secondary"
								icon={<ArrowsClockwise aria-hidden="true" />}
								disabled={!!busy}
								onClick={() => void startCheck(result.source, destinationKey(result.destination), result.topic)}
							>
								Check again
							</Button>
						</div>
					</div>

					<p className="ms-si-meta text-xs text-kumo-subtle">
						Source: {result.sourceLabel} · Scope: {result.scope?.description || "published content"} · Topic: “
						{result.topic}” · Checked {formatDateTime(result.checkedAt)}
					</p>

					<PartialNotice
						result={result}
						busy={busy}
						onFresh={() =>
							void startCheck(result.source, destinationKey(result.destination), result.topic)
						}
					/>

					<div className="ms-si-destination rounded-md border p-3">
						<p className="text-xs font-medium text-kumo-subtle">Destination</p>
						<div className="ms-row">
							<div>
								<p className="font-semibold">{result.destination.label}</p>
								<p className="text-xs text-kumo-subtle">
									{collectionLabel(result.scope, result.destination.collection)} · {result.destination.path}
									{result.destination.aliases?.length
										? " · Aliases: " + result.destination.aliases.join(", ")
										: ""}
								</p>
							</div>
							{result.source === "live" ? (
								<LinkButton
									href={editorPath(result.destination.collection, result.destination.id)}
									external
									variant="secondary"
									size="sm"
									icon={<ArrowSquareOut aria-hidden="true" />}
								>
									Open destination in EmDash
								</LinkButton>
							) : (
								<Badge variant="secondary">Example destination</Badge>
							)}
						</div>
					</div>

					{result.entries.length > 0 && (
						<div className="ms-si-candidates">
							{result.entries.map((entry) => (
								<article key={entry.collection + ":" + entry.id} className="ms-si-candidate rounded-md border p-3">
									<div className="ms-row">
										<div className="ms-actions">
											<h4 className="font-semibold">{entry.label}</h4>
											<Badge variant="secondary">{collectionLabel(result.scope, entry.collection)}</Badge>
											{entry.incomplete && <Badge variant="secondary">Incomplete</Badge>}
											<span className="text-xs text-kumo-subtle">
												{entry.copy.count} {entry.copy.count === 1 ? "passage" : "passages"}
											</span>
										</div>
										{result.source === "live" && (
											<LinkButton
												href={editorPath(entry.collection, entry.id)}
												external
												variant="secondary"
												size="sm"
												icon={<ArrowSquareOut aria-hidden="true" />}
											>
												Open source in EmDash
											</LinkButton>
										)}
									</div>
									{entry.copy.passages.map((passage, index) => (
										<div key={index} className="ms-si-evidence rounded-md border p-3">
											<p className="ms-si-location text-xs font-medium text-kumo-subtle">{passage.location}</p>
											<PassageText text={passage.text} matches={passage.matches} />
										</div>
									))}
									{entry.incomplete && entry.skippedDetails?.length > 0 && (
										<p className="text-xs text-kumo-subtle">Some text was skipped: {entry.skippedDetails.join(" · ")}.</p>
									)}
								</article>
							))}
						</div>
					)}

					{result.counts.matching === 0 && (
						<p className="ms-si-meta text-xs text-kumo-subtle">
							No passages in the checked entries matched “{result.topic}” outside existing links and the destination
							itself.
						</p>
					)}

					<details className="ms-si-checked">
						<summary>Checked entries ({result.checked.length})</summary>
						<ul>
							{result.checked.map((item) => (
								<li key={(item.collection || "") + ":" + item.id}>
									<span>{item.label}</span>
									<span className="text-xs text-kumo-subtle">
										{item.incomplete ? "Some text skipped · " : ""}
										{reasonLabel(item.reason)}
										{item.copyCount > 0 ? " · " + item.copyCount + " matching" : ""}
									</span>
								</li>
							))}
						</ul>
					</details>

					<div className="ms-actions">
						<Button
							type="button"
							size="sm"
							variant="ghost"
							onClick={() => {
								changeDestination();
							}}
						>
							New check
						</Button>
					</div>
				</div>
			)}
		</section>
	);
}

const findingLabels = {
	contradictory: "Contradicts reference",
	"missing-qualifier": "Needs qualifier",
	unsupported: "Not in reference",
};
const findingVariants = {
	contradictory: "error",
	"missing-qualifier": "warning",
	unsupported: "warning",
};

export function ConsistencyIntelligence() {
	const exampleRef = React.useRef(null);
	const [source, setSource] = useDraft("wording:source", null);
	const [busy, setBusy] = React.useState(null);
	const [result, setResult] = useDraft("wording:result", null);
	const [view, setView] = useDraft("wording:view", "form");
	const [error, setError] = React.useState("");
	const [message, setMessage] = React.useState("");
	const [stale, setStale] = useDraft("wording:stale", null);
	const [changing, setChanging] = React.useState(false);
	const busyRef = React.useRef(busy);
	const resultRef = React.useRef(result);
	const statusRef = React.useRef(null);
	const checkControllerRef = React.useRef(null);
	const revalidatingRef = React.useRef(false);
	busyRef.current = busy;
	resultRef.current = result;

	function clearReview(messageText = "", { reset = false } = {}) {
		checkControllerRef.current?.abort();
		checkControllerRef.current = null;
		busyRef.current = null;
		setBusy(null);
		resultRef.current = null;
		setResult(null);
		setView("form");
		setMessage("");
		setStale(null);
		if (reset) setSource(null);
		setError(messageText);
	}

	function invalidate(captured, messageText) {
		if (resultRef.current !== captured) return;
		resultRef.current = null;
		setResult(null);
		setView("form");
		setMessage("");
		setSource(captured.source);
		setStale({ message: messageText, source: captured.source });
		setError("");
	}

	async function revalidateLive(status) {
		const current = resultRef.current;
		if (!current || current.source !== "live" || busyRef.current || !status.consistency?.live) return;
		if (revalidatingRef.current) return;
		revalidatingRef.current = true;
		const captured = current;
		try {
			const response = await apiFetch(endpoint + "/consistency/revalidate", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					entries: captured.checked.map((entry) => ({
						collection: entry.collection,
						id: entry.id,
						fingerprint: entry.fingerprint,
					})),
				}),
			});
			const code = response.status;
			let payload;
			try {
				payload = await parseApiResponse(response);
			} catch (cause) {
				if (resultRef.current !== captured) return;
				if (code === 401 || code === 403) {
					clearReview(accessChanged);
					return;
				}
				if (code === 503) {
					clearReview(cause?.message || "Published content isn’t connected. Reconnect to check again.");
					return;
				}
				invalidate(captured, "Couldn’t verify the last check. Check again before relying on it.");
				return;
			}
			if (resultRef.current !== captured) return;
			if (payload?.changed) {
				invalidate(
					captured,
					payload.unverified
						? "Couldn’t verify the last check. Check again before relying on it."
						: "This content changed since the check.",
				);
			}
		} catch {
			if (resultRef.current !== captured) return;
			invalidate(captured, "Couldn’t verify the last check. Check again before relying on it.");
		} finally {
			revalidatingRef.current = false;
		}
	}

	const access = useAccessStatus({
		configuredKey: "consistency",
		onAccessChange: clearReview,
		onChecked: revalidateLive,
	});
	const { status, checking, error: accessError } = access;
	statusRef.current = status;

	useDefaultSource(source, setSource, status?.consistency);

	async function ensureExample() {
		if (exampleRef.current) return exampleRef.current;
		const response = await apiFetch(endpoint + "/consistency/example");
		const data = await parseApiResponse(response);
		if (!data || data.source !== "example" || !Array.isArray(data.entries) || !data.reference || !data.scope)
			throw new Error("Couldn’t load the example. Try again.");
		exampleRef.current = data;
		return data;
	}

	function selectSource(next) {
		if (busyRef.current || next === source) return;
		setSource(next);
		setStale(null);
		setError("");
		setMessage("");
		setResult(null);
		setView("form");
	}

	async function startCheck(nextSource = source) {
		if (busyRef.current) return;
		if (!nextSource) {
			setError("Choose a source to start.");
			return;
		}
		if (nextSource === "live" && !statusRef.current?.consistency?.live) {
			setError("Published content isn’t connected. Ask the site owner to enable access and grant your account.");
			return;
		}
		const busyState = { source: nextSource, startedAt: new Date().toISOString() };
		setError("");
		setStale(null);
		setMessage("");
		busyRef.current = busyState;
		setBusy(busyState);
		const controller = new AbortController();
		checkControllerRef.current = controller;
		const { signal } = controller;
		try {
			let built;
			if (nextSource === "example") {
				const data = await ensureExample();
				if (signal.aborted) return;
				built = await buildConsistencyCheck({
					reference: data.reference,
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
				const response = await apiFetch(endpoint + "/consistency/check", {
					method: "POST",
					signal,
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({}),
				});
				const code = response.status;
				let data;
				try {
					data = await parseApiResponse(response);
				} catch (cause) {
					if (signal.aborted) return;
					if (code === 401 || code === 403) {
						clearReview(accessChanged);
						return;
					}
					throw cause;
				}
				if (signal.aborted) return;
				if (
					!data ||
					data.mode !== "consistency" ||
					!Array.isArray(data.findings) ||
					!Array.isArray(data.checked) ||
					!data.counts
				)
					throw new Error("The check returned an incomplete result. Try again.");
				built = data;
			}
			if (signal.aborted || checkControllerRef.current !== controller) return;
			resultRef.current = built;
			setResult(built);
			setView("results");
			setMessage("");
			setError("");
			setStale(null);
		} catch (cause) {
			if (signal.aborted || checkControllerRef.current !== controller) return;
			setError(cause instanceof Error ? cause.message : "Couldn’t compare the wording. Try again.");
		} finally {
			if (checkControllerRef.current === controller) {
				checkControllerRef.current = null;
				busyRef.current = null;
				setBusy(null);
			}
		}
	}

	const consistency = status?.consistency;
	if (checking)
		return (
			<div role="status" className="ms-actions text-sm">
				<Loader size="sm" /> Checking access…
			</div>
		);
	if (!status)
		return (
			<section className="ms-si text-sm" aria-label="Compare with approved wording">
				{accessError && (
					<div role="alert">
						<Banner variant="error" title={accessError} />
					</div>
				)}
				<Button variant="secondary" onClick={access.refresh}>
					Try again
				</Button>
			</section>
		);
	if (!consistency?.configured)
		return (
			<section className="ms-si text-sm" aria-label="Compare with approved wording">
				<p>This check isn’t set up for this site. A developer adds your approved wording to enable it.</p>
			</section>
		);

	const nouns = (consistency.collections ?? []).map((item) => item.noun).join(" and ");
	const canCheck = Boolean(source && !busy && (source !== "live" || consistency.live));
	const headline = result
		? result.counts.findings > 0
			? result.counts.findings +
				" " +
				(result.counts.findings === 1 ? "finding" : "findings") +
				" in " +
				result.counts.entriesWithFindings +
				" " +
				(result.counts.entriesWithFindings === 1 ? "entry" : "entries")
			: "No contradictions in " + result.counts.checked + " " + (result.scope?.noun || "entries")
		: "";
	const countsLine = result
		? result.counts.checked +
			" " +
			(result.scope?.noun || "entries") +
			" checked · " +
			result.counts.contradictions +
			" contradictory · " +
			result.counts.missingQualifiers +
			" missing qualifier · " +
			result.counts.unsupported +
			" not in reference · " +
			result.counts.skipped +
			" skipped · " +
			result.counts.incomplete +
			" incomplete"
		: "";

	return (
		<section className="ms-si text-sm" aria-label="Compare with approved wording">
			<div className="ms-actions">
				<Badge variant="secondary">Read only</Badge>
				{source === "example" && <Badge variant="secondary">Example data</Badge>}
			</div>

			{(error || accessError) && (
				<div role="alert" className="ms-si-banner">
					<Banner variant="error" title={error || accessError} />
				</div>
			)}

			{message && (
				<p className="ms-si-note text-xs text-kumo-subtle" role="status">
					{message}
				</p>
			)}

			{busy && (
				<div className="ms-si-progress rounded-md border p-3" role="status">
					<div className="ms-row">
						<div className="ms-actions">
							<Loader size="sm" />
							<span>Checking {busy.source === "live" ? "published content" : "example content"} for consistency…</span>
						</div>
						<Button
							type="button"
							size="sm"
							variant="secondary"
							onClick={() => {
								checkControllerRef.current?.abort();
								checkControllerRef.current = null;
								busyRef.current = null;
								setBusy(null);
								setMessage(resultRef.current ? "Check stopped. The last completed check is unchanged." : "Check stopped.");
							}}
						>
							Stop
						</Button>
					</div>
				</div>
			)}

			{view === "form" && (
				<form
					className="ms-si-form"
					onSubmit={(event) => {
						event.preventDefault();
						void startCheck();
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
										const { source: staleSource } = stale;
										setStale(null);
										void startCheck(staleSource);
									}}
								>
									Check again
								</Button>
							</div>
						</div>
					)}

					<div className="ms-si-reference rounded-md border p-3">
						<p className="text-xs font-medium text-kumo-subtle">Owner-approved reference</p>
						<p className="font-semibold">{consistency.label}</p>
						<p className="text-xs text-kumo-subtle">Version {consistency.version || "current"}</p>
					</div>

					<CheckSource
						name="ms-si-consistency-source"
						source={source}
						onSelect={selectSource}
						disabled={!!busy}
						changing={changing}
						feature={consistency}
						labels={status.labels}
						live={"Reads published " + nouns + " when you press Check wording."}
						example={"Sample " + nouns + ". Stays on this device."}
						details={[
							["Reads", (source === "live" ? "Published " : "Sample ") + nouns],
							["Compares with", consistency.label],
							["Site", source === "live" && (status.site || "This site")],
							["Account", source === "live" && accountName(status)],
							[
								"Collections",
								source === "live" && consistency.collections.map((item) => item.collection).join(", "),
							],
							["Access", source === "live" && "Read only, and only after you start the check"],
						]}
					/>

					<div className="ms-actions">
						<Button
							type="submit"
							variant="primary"
							icon={<MagnifyingGlass aria-hidden="true" />}
							loading={!!busy && busy.source === source}
							disabled={!canCheck}
						>
							Check wording
						</Button>
						<Button
							type="button"
							variant="secondary"
							disabled={!!busy || !consistency.example}
							onClick={() => {
								setSource("example");
								void startCheck("example");
							}}
						>
							Try example
						</Button>
					</div>
				</form>
			)}

			{view === "results" && result && (
				<div className="ms-si-results">
					<div className="ms-row">
						<div>
							<h3 className="text-base font-semibold">{headline}</h3>
							<div className="ms-actions">
								<Badge variant={result.status === "complete" ? "success" : "secondary"}>
									{result.status === "complete" ? "Complete" : "Partial check"}
								</Badge>
								{result.source === "example" && <Badge variant="secondary">Example data</Badge>}
								<span className="text-xs text-kumo-subtle">{countsLine}</span>
							</div>
						</div>
						<div className="ms-actions">
							<Button
								type="button"
								size="sm"
								variant="secondary"
								disabled={!!busy}
								onClick={() => {
									setChanging(true);
									setView("form");
								}}
							>
								Change source
							</Button>
							<Button
								type="button"
								size="sm"
								variant="secondary"
								icon={<ArrowsClockwise aria-hidden="true" />}
								disabled={!!busy}
								onClick={() => void startCheck(result.source)}
							>
								Check again
							</Button>
						</div>
					</div>

					<p className="ms-si-meta text-xs text-kumo-subtle">
						Source: {result.sourceLabel} · Reference: {result.reference.label} · Version{" "}
						{result.reference.version || "current"} · Checked {formatDateTime(result.checkedAt)}
					</p>

					<PartialNotice result={result} busy={busy} onFresh={() => void startCheck(result.source)} />

					<details className="ms-si-reference rounded-md border p-3">
						<summary>View reference</summary>
						<p className="text-xs text-kumo-subtle">{result.reference.approvedText}</p>
						{result.reference.rules.length > 0 && (
							<ul>
								{result.reference.rules.map((rule) => (
									<li key={rule.id}>
										<strong>{rule.label}</strong>
										{rule.approved ? ": " + rule.approved : ""}
									</li>
								))}
							</ul>
						)}
					</details>

					{result.findings.length > 0 && (
						<div className="ms-si-findings">
							{result.findings.map((finding) => (
								<article key={finding.entry.collection + ":" + finding.entry.id + ":" + finding.location + ":" + finding.matches[0]?.start + ":" + finding.status} className="ms-si-finding rounded-md border p-3">
									<div className="ms-row">
										<div className="ms-actions">
											<Badge variant={findingVariants[finding.status] || "secondary"}>
												{findingLabels[finding.status] || finding.status}
											</Badge>
											<h4 className="font-semibold">{finding.rule?.label || "Unsupported claim"}</h4>
										</div>
										{result.source === "live" && finding.entry.collection && (
											<LinkButton
												href={editorPath(finding.entry.collection, finding.entry.id)}
												external
												variant="secondary"
												size="sm"
												icon={<ArrowSquareOut aria-hidden="true" />}
											>
												Open in EmDash
											</LinkButton>
										)}
									</div>
									<p>{finding.message}</p>
									<p className="ms-si-location text-xs font-medium text-kumo-subtle">
										{finding.entry.label} · {collectionLabel(result.scope, finding.entry.collection)} ·{" "}
										{finding.location}
										{finding.field ? " · " + finding.field : ""}
									</p>
									<div className="ms-si-evidence rounded-md border p-3">
										<PassageText text={finding.text} matches={finding.matches} />
									</div>
								</article>
							))}
						</div>
					)}

					{result.counts.findings === 0 && (
						<p className="ms-si-meta text-xs text-kumo-subtle">
							No contradictions, missing qualifiers or claim-like terms outside the reference were found.
						</p>
					)}

					<details className="ms-si-checked">
						<summary>Checked entries ({result.checked.length})</summary>
						<ul>
							{result.checked.map((item) => (
								<li key={(item.collection || "") + ":" + item.id}>
									<span>{item.label}</span>
									<span className="text-xs text-kumo-subtle">
										{item.incomplete ? "Some text skipped · " : ""}
										{item.findings > 0
											? item.findings + " " + (item.findings === 1 ? "finding" : "findings")
											: "No findings"}
									</span>
								</li>
							))}
						</ul>
					</details>

					<div className="ms-actions">
						<Button type="button" size="sm" variant="ghost" onClick={() => setView("form")}>
							New check
						</Button>
					</div>
				</div>
			)}
		</section>
	);
}
