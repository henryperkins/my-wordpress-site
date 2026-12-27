import * as React from "react";
import { ArrowClockwise, HourglassMedium } from "@phosphor-icons/react";
import { answerSummary } from "./answer-text.mjs";
import { Answer, Outcome } from "./answer.jsx";
import { Sending } from "./review.jsx";
import { RunTrace } from "./run-trace.jsx";
import { ended, modeWords, stateText } from "./run-words.mjs";
import { wouldReplace } from "./form.mjs";
import { canonical } from "./json.mjs";
import { backgroundState, canListRuns, hasRuns, readRuns, runsHidden } from "./status-words.mjs";
import { useOpenRun, useStatus, useStudio, useVisit } from "./studio-state.jsx";
import {
	AdminsOnly,
	Confirm,
	CopyText,
	Failure,
	Fold,
	json,
	PageHead,
	Problem,
	Row,
	Rows,
	To,
	Waiting,
} from "./studio-ui.jsx";
import { ToolFailure } from "./tools.jsx";
import { bindWorkflow } from "./workflow-client.mjs";
import { RunAnswer, RunFailure, WhatHappened } from "./workflow-result.jsx";
import { StepReview } from "./workflow-review.jsx";
import { Budget, CodeValue, date, Timeline } from "./workflow-timeline.jsx";

const back = { place: { view: "runs" }, label: "Runs" };
const background = { view: "settings", page: "background" };
const clock = { hour: "numeric", minute: "2-digit" };
const when = (ms) => {
	const then = new Date(ms);
	const today = then.toDateString() === new Date().toDateString();
	return then.toLocaleString(undefined, today ? clock : { ...clock, month: "short", day: "numeric" });
};
const plan = (workflows, run) => workflows?.find((flow) => flow.name === run.name && flow.version === run.version);
const position = (flow, id) => (flow?.steps.findIndex((step) => step.id === id) ?? -1) + 1;

function progress(run, flow) {
	const step = run.stepId && position(flow, run.stepId);
	const at = step ? " step " + step : "";
	if (run.state === "waiting_review") return at ? "Ready to send" + at + " to AI" : "Ready to send its next step to AI";
	if (run.state === "failed" && at) return "Stopped at" + at;
	return stateText(run.state) + (at && !ended(run.state) ? "," + at : "");
}

// What to say about stored runs in each state of the runner. Every state still shows this visit.
const notes = {
	missing: {
		text: "Background runs let a workflow use AI and carry on without this page. They aren’t set up on this site yet.",
		action: "See what’s needed",
	},
	unfinished: { text: "Background runs aren’t ready yet. Their setup isn’t finished.", action: "See what’s missing" },
	untested: { text: "Background runs need a test before new ones can start.", action: "Test them" },
	off: { text: "Background runs are turned off, so new ones can’t start.", action: "Turn them on" },
	overdue: {
		text: "New background runs are paused, because the site’s scheduled maintenance is overdue. You can still see, stop and delete your runs.",
		action: "See details",
	},
	unavailable: {
		text: "The background runner isn’t available. You can still see, stop and delete your runs. Their text and results will show again when it’s back.",
		action: "See details",
	},
	empty: {
		text: "No workflows are registered now, so new runs can’t start. You can still see, stop and delete earlier ones.",
		action: "See details",
	},
};

function StoredRuns() {
	const openRun = useOpenRun();
	const { background: info, workflows, errors, refresh } = useStatus("background", "workflows");
	const state = backgroundState(info, errors.background);
	const listable = canListRuns(info);
	const [data, setData] = React.useState(null);
	const [error, setError] = React.useState(null);
	const [loading, setLoading] = React.useState(false);
	const pending = React.useRef(null);
	async function load(cursor) {
		pending.current?.abort();
		const { signal } = (pending.current = new AbortController());
		setLoading(true);
		setError(null);
		try {
			const next = await readRuns(signal, cursor);
			if (signal.aborted) return;
			setData((old) => ({ items: cursor ? [...old.items, ...next.items] : next.items, cursor: next.cursor }));
		} catch (e) {
			if (signal.aborted) return;
			// Never leave rows on screen that the server has just refused to confirm.
			setData(null);
			setError(e);
		}
		if (!signal.aborted) setLoading(false);
	}
	React.useEffect(() => {
		if (listable) load();
		return () => pending.current?.abort();
	}, [listable]);
	const note = notes[state];
	const unreachable = state === "unreachable" || error;
	const items = (listable && data?.items) || [];
	const waiting = items.filter((run) => run.state === "waiting_review");
	const others = items.filter((run) => run.state !== "waiting_review");
	const row = (run, tag) => {
		const flow = plan(workflows, run);
		return (
			<Row
				key={run.runId}
				icon={run.state === "waiting_review" ? HourglassMedium : undefined}
				title={flow?.label ?? run.name}
				text={progress(run, flow) + " · " + (modeWords[run.mode] ?? run.mode)}
				tag={tag ?? when(run.updated)}
				onOpen={() => openRun(run)}
			/>
		);
	};
	return (
		<>
			{unreachable && (
				<div className="sp-notice sp-between">
					<p>Your background runs couldn’t be loaded. Any that are active may still be going.</p>
					<button type="button" onClick={() => (listable ? load() : refresh("background"))}>
						Try again
					</button>
				</div>
			)}
			{note && !unreachable && (
				<div className="sp-notice sp-between">
					<p>{note.text}</p>
					<To place={background}>{note.action}</To>
				</div>
			)}
			{waiting.length > 0 && (
				<section className="sp-section">
					<h3>Waiting for you</h3>
					<Rows label="Waiting for you">{waiting.map((run) => row(run, "Continue"))}</Rows>
				</section>
			)}
			{(state === "checking" || (listable && !error)) && (
				<section className="sp-section">
					<div className="sp-between">
						<h3>
							Background runs <small>kept for 24 hours</small>
						</h3>
						{data && (
							<button type="button" disabled={loading} onClick={() => load()}>
								<ArrowClockwise aria-hidden="true" />
								Refresh
							</button>
						)}
					</div>
					{others.length > 0 && <Rows label="Background runs">{others.map((run) => row(run))}</Rows>}
					{data && !data.items.length && <p>None in the last 24 hours. Real workflow runs appear here.</p>}
					{(loading || state === "checking") && <Waiting label="Loading your runs" />}
					{data?.cursor && !loading && (
						<div>
							<button type="button" onClick={() => load(data.cursor)}>
								Show older runs
							</button>
						</div>
					)}
				</section>
			)}
		</>
	);
}

function visitText(run, items, workflows) {
	if (run.state !== "succeeded") return stateText(run.state);
	const schema =
		run.kind === "ability"
			? items.find((item) => item.name === run.name)?.output_schema
			: plan(workflows, run)?.output_schema;
	const result = run.kind === "ability" ? run.result : run.trace?.result;
	const summary = schema && result ? answerSummary(schema, result) : "";
	return "Finished" + (summary ? ", " + summary : "");
}

function ThisVisit() {
	const { runs, clear } = useVisit();
	const { items } = useStudio();
	const { workflows } = useStatus();
	const openRun = useOpenRun();
	return (
		<section className="sp-section">
			<div className="sp-between">
				<h3>
					This visit <small>gone when you leave Model Studio</small>
				</h3>
				{runs.some((run) => run.state !== "running") && (
					<button type="button" onClick={clear}>
						Clear finished
					</button>
				)}
			</div>
			{runs.length ? (
				<Rows label="This visit">
					{runs.map((run) => (
						<Row
							key={run.id}
							title={run.label}
							text={visitText(run, items, workflows) + " · " + modeWords[run.mode] + " · " + run.where}
							tag={when(run.at)}
							onOpen={() => openRun({ visit: run.id })}
						/>
					))}
				</Rows>
			) : (
				<p>Tools and test runs you use appear here, the last 20 of them. They stay in this browser tab only.</p>
			)}
		</section>
	);
}

function Diagnostics({ open, children }) {
	return (
		<Fold title="Diagnostics" open={open}>
			{children}
		</Fold>
	);
}

// Put the same text back where it can be edited, then go there.
function UseAgain({ kind, name, schema, input, where }) {
	const { drafts } = useVisit();
	const { go } = useStudio();
	const [asking, setAsking] = React.useState(false);
	const key = kind + ":" + name;
	function use() {
		drafts.set(key, json(input));
		go({ view: where === "Playground" ? "playground" : kind === "workflow" ? "workflows" : "tools", [kind]: name });
	}
	return (
		<>
			<button type="button" onClick={() => (wouldReplace(drafts.get(key), input, schema) ? setAsking(true) : use())}>
				Use this text again
			</button>
			{asking && (
				<Confirm title="Replace your text?" label="Replace" onCancel={() => setAsking(false)} onConfirm={use}>
					This takes the place of what you’ve typed there since.
				</Confirm>
			)}
		</>
	);
}

function VisitRun({ run }) {
	const { items, go } = useStudio();
	const { drop, cancel } = useVisit();
	const { workflows, errors } = useStatus(run.kind === "workflow" ? "workflows" : "");
	const source = (run.kind === "workflow" ? workflows : items)?.find((entry) => entry.name === run.name);
	const flow = run.kind === "workflow" ? plan(workflows, run) : null;
	const shown = ["example", "mock"].includes(run.mode) && run.kind === "ability";
	const waiting = run.kind === "workflow" && !workflows && !errors.workflows;
	return (
		<div className="ms-platform sp-page">
			<PageHead back={back} title={run.label} note={modeWords[run.mode] + " · " + run.where + " · " + when(run.at)} />
			{run.state === "running" ? (
				<Waiting label="Running" onCancel={() => cancel(run.id)} />
			) : run.state === "canceled" ? (
				<Outcome tone="info" title="Stopped by you">
					{run.mode === "live" && <span>If it had already been sent, it may still be billed.</span>}
				</Outcome>
			) : waiting ? (
				<Waiting label="Loading this run" />
			) : run.kind === "workflow" ? (
				<section className="sp-panel sp-stack" aria-label="Result">
					{run.state === "failed" ? (
						<RunFailure
							manifest={flow}
							trace={run.trace}
							code={run.error?.code}
							origin={run.origin}
							diagnostics="below"
						/>
					) : flow ? (
						<RunAnswer manifest={flow} trace={run.trace} mode={run.mode} />
					) : (
						<>
							<Outcome title="Finished">
								<span>
									{errors.workflows
										? "This workflow’s details couldn’t be loaded, so its steps aren’t shown."
										: "This workflow has changed since, so its steps can’t be shown."}
								</span>
							</Outcome>
							{run.trace?.result && <Answer schema={{}} value={run.trace.result} />}
						</>
					)}
					{flow && run.trace && <WhatHappened manifest={flow} trace={run.trace} />}
				</section>
			) : (
				<section className="sp-panel sp-stack" aria-label="Result">
					{run.state === "failed" ? (
						<ToolFailure error={run.error} origin={run.origin} ai={run.mode === "live"} diagnostics="below" />
					) : (
						<>
							<Outcome title={shown ? "Example answer" : "Finished"} source={run.ai} />
							<Answer schema={source?.output_schema ?? {}} value={run.result} />
						</>
					)}
				</section>
			)}
			{run.input !== undefined && (
				<section className="sp-section">
					<h3>{shown ? "The text this example used" : "What you ran it on"}</h3>
					<Sending input={run.input} schema={source?.input_schema} />
				</section>
			)}
			<div className="sp-row">
				{run.input !== undefined && source && (
					<UseAgain
						kind={run.kind}
						name={run.name}
						schema={source?.input_schema}
						input={run.input}
						where={run.where}
					/>
				)}
				{run.state !== "running" && (
					<button
						type="button"
						onClick={() => {
							drop(run.id);
							go({ view: "runs" });
						}}
					>
						Remove from this visit
					</button>
				)}
			</div>
			{ended(run.state) && run.state !== "canceled" && (
				<Diagnostics open={run.where === "Playground"}>
					{run.trace && flow ? (
						<Timeline manifest={flow} trace={run.trace} />
					) : (
						<>
							{run.error && <code>{run.error.code}</code>}
							<RunTrace meta={run.meta ?? { ...run.error, mode: run.mode }} />
							{run.result && <CodeValue label="Result" value={run.result} />}
							<div>
								<CopyText
									value={json({
										ability: run.name,
										version: run.version,
										mode: run.mode,
										state: run.state,
										code: run.error?.code,
										stage: run.error?.stages?.find((stage) => stage.status === "failed")?.stage,
										...run.meta,
										runId: run.meta?.runId ?? run.error?.runId,
										stages: run.meta?.stages ?? run.error?.stages,
									})}
								>
									Copy sanitized diagnostics
								</CopyText>
							</div>
						</>
					)}
				</Diagnostics>
			)}
		</div>
	);
}

// A rule can refuse one action on a run that's still there. Only reading it says whether it's gone.
const gone = [401, 404, 410];
const unreadable = (error) => gone.includes(error.status) || (error.status === 403 && error.code !== "POLICY_DENIED");

// Read a stored run from the server every time. A newer revision, an expiry or a refusal replaces
// what's on screen, so nothing stays visible that the server wouldn't return now.
function StoredRun({ initial, flow: manifest }) {
	const { go, place } = useStudio();
	const { drafts } = useVisit();
	const { background: info, refresh } = useStatus("background");
	const [flow] = React.useState(() =>
		bindWorkflow(initial.name, { workflowProtocol: 1, version: initial.version }),
	);
	const [row, setRow] = React.useState(initial);
	// What was read belongs to the definition it was read with. A new catalog can replace or remove that one
	// while this page is open, and then none of it is shown, starting with the same render.
	const defined = React.useMemo(() => (manifest ? canonical(manifest) : null), [manifest]);
	const [shown, setShown] = React.useState({ defined });
	const { details = null, approval = null } = shown.defined === defined ? shown : {};
	const setDetails = (details) => setShown({ defined, details });
	const setApproval = (approval) => setShown((old) => (old.defined === defined ? { ...old, approval } : old));
	const [busy, setBusy] = React.useState("");
	const [error, setError] = React.useState(null);
	const [stalled, setStalled] = React.useState(false);
	const [lost, setLost] = React.useState(false);
	const [asking, setAsking] = React.useState(false);
	const latest = React.useRef(initial.revision);
	const loaded = React.useRef();
	const op = React.useRef(0);
	const [reading, read] = React.useReducer((n) => n + 1, 0);
	const { runId } = initial;
	const missed = React.useRef(false);
	const forget = () => drafts.delete("run:" + place.opened);
	const leave = () => {
		forget();
		go({ view: "runs" });
	};
	function dismiss() {
		flow.invalidate();
		setApproval(null);
	}
	// What was read before may be something the server wouldn't return now. Drop it and ask again, even when
	// nothing about the run itself has changed.
	function reread(value = null) {
		loaded.current = undefined;
		setDetails(value);
		dismiss();
	}
	function accept(item) {
		if (item.revision < latest.current) return false;
		if (item.revision !== latest.current) {
			latest.current = item.revision;
			reread();
			setAsking(false);
		}
		setRow(item);
		return true;
	}
	function refused(err, missing = gone.includes(err.status)) {
		if (missing) {
			setLost(true);
			missed.current = true;
			reread();
			op.current++;
		}
		setError(err);
	}
	React.useEffect(
		() => () => {
			flow.invalidate();
			op.current++;
			// Its explanation stays until someone leaves. After that there's nothing to come back to.
			if (missed.current) forget();
		},
		[flow],
	);
	const redacted = !!details?.redacted;
	// The runner may have gone away since this page opened. Ask, before giving another reason.
	React.useEffect(() => {
		if (redacted || !defined) refresh("background");
	}, [redacted, defined, refresh]);
	const known = React.useRef(defined);
	React.useEffect(() => {
		if (known.current === defined) return;
		known.current = defined;
		reread();
	}, [defined]);
	React.useEffect(() => {
		if (lost) return;
		const deadline = setTimeout(
			() => refused({ status: 410, message: "This run’s 24 hours are up, so its text and result are gone." }),
			Math.max(1, row.expires - Date.now()),
		);
		return () => clearTimeout(deadline);
	}, [row.expires, lost]);
	React.useEffect(() => {
		if (lost) return;
		let timer,
			active = true,
			controller,
			delay = 900;
		async function poll(snapshot) {
			if (!active || document.hidden) return;
			clearTimeout(timer);
			controller?.abort();
			controller = new AbortController();
			const { signal } = controller;
			try {
				const current = snapshot ?? (await flow.status(runId, signal));
				if (!active || signal.aborted) return;
				setStalled(false);
				if (!accept(current)) return;
				let outage = !!current.redacted;
				if (outage) reread(current);
				else if (defined && current.revision !== loaded.current) {
					const value = await flow.detail(runId, signal);
					if (!active || signal.aborted || value.revision < latest.current) return;
					if (value.revision === current.revision) {
						if (value.redacted) reread(value);
						else {
							loaded.current = value.revision;
							setDetails(value);
							// Its text is back, so an earlier message about an outage isn't true any more.
							setError((old) => (old?.code === "DURABLE_UNAVAILABLE" ? null : old));
						}
					}
					outage = !!snapshot && value.redacted;
				}
				// A run that's over has nothing new to say, unless its text is hidden for now.
				if (!ended(current.state) || outage) {
					timer = setTimeout(poll, delay);
					delay = Math.min(5000, Math.ceil(delay * 1.55));
				}
			} catch (e) {
				if (!active || signal.aborted) return;
				if (unreadable(e)) return refused(e, true);
				// Nobody confirmed that this may still be read. Show it again once a check succeeds.
				reread();
				setStalled(true);
				timer = setTimeout(poll, 5000);
			}
		}
		function focus() {
			if (!document.hidden) {
				delay = 900;
				reread();
				poll();
			} else {
				clearTimeout(timer);
				controller?.abort();
			}
		}
		// An action can return the final summary itself. Fetch only the authorized detail then.
		poll(ended(row.state) ? row : undefined);
		document.addEventListener("visibilitychange", focus);
		window.addEventListener("focus", focus);
		return () => {
			active = false;
			controller?.abort();
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", focus);
			window.removeEventListener("focus", focus);
		};
	}, [flow, runId, defined, row.revision, lost, reading]);
	async function act(action) {
		const id = ++op.current;
		setBusy(action);
		setError(null);
		try {
			if (action === "review") {
				const review = await flow.review(runId, row.stepId, row.revision);
				if (id === op.current && review.revision === latest.current) setApproval(review);
				return;
			}
			if (action === "delete") {
				await flow.delete(runId, row.revision);
				if (id === op.current) leave();
				return;
			}
			const request =
				action === "confirm"
					? flow.confirm(approval, approval.input)
					: action === "cancel"
						? flow.cancel(runId, row.revision)
						: flow.sync(runId);
			setApproval(null);
			const result = await request;
			if (id !== op.current) return;
			accept(result);
			if (action === "sync") {
				loaded.current = undefined;
				read();
			}
		} catch (e) {
			if (id !== op.current) return;
			refused(e);
			// The runner has gone, so its text may no longer be shown. Checking again says what may be.
			if (e.code === "DURABLE_UNAVAILABLE") {
				reread();
				read();
			}
		} finally {
			if (id === op.current) setBusy("");
		}
	}
	const title = manifest?.label ?? row.name;
	if (lost)
		return (
			<div className="ms-platform sp-page">
				<PageHead back={back} title={title} />
				<Problem error={error} />
			</div>
		);
	const done = ended(row.state);
	const hidden = !manifest || redacted;
	const step = position(manifest, row.stepId);
	const waiting = row.state === "waiting_review";
	return (
		<div className="ms-platform sp-page">
			<PageHead back={back} title={title} note={(modeWords[row.mode] ?? row.mode) + " · Started " + when(row.created)} />
			<section className="sp-panel sp-stack" aria-label="Result">
				{row.state === "succeeded" && details?.result ? (
					<RunAnswer manifest={manifest} trace={details} mode={row.mode} />
				) : row.state === "failed" ? (
					<RunFailure
						manifest={hidden ? null : manifest}
						trace={details ?? row}
						code={row.code}
						origin={manifest?.namespace}
						diagnostics="below"
					/>
				) : row.state === "outcome_unknown" ? (
					<RunFailure
						manifest={hidden ? null : manifest}
						trace={details ?? row}
						code="OUTCOME_UNKNOWN"
						diagnostics="below"
					>
						<span>Give your provider this run’s ID, which is under Diagnostics.</span>
					</RunFailure>
				) : (
					<Outcome
						tone={row.state === "succeeded" ? "good" : "info"}
						title={waiting && step ? "Step " + step + " of " + manifest.steps.length + " is ready to send" : stateText(row.state)}
					>
						{waiting && <span>Nothing goes to AI until you approve exactly what’s sent.</span>}
						{!done && (
							<span>
								You can close this page. The run {waiting ? "waits for you" : "carries on"}, and this page updates by
								itself.
							</span>
						)}
						{row.state === "canceled" && (
							<span>A request that had already been sent may still be billed. What finished is below.</span>
						)}
					</Outcome>
				)}
				{hidden && (
					<p>
						{backgroundState(info) === "empty"
							? "This workflow isn’t registered any more, so its text and result can’t be shown."
							: runsHidden(info)
								? "The background runner isn’t available, so this run’s text and result are hidden until it’s back."
								: "This workflow or who can use it changed after the run started, so its text and result can’t be shown."}
					</p>
				)}
				{waiting && !hidden && details && !approval && (
					<div>
						<button type="button" className="sp-primary" disabled={!!busy} onClick={() => act("review")}>
							Review and send
						</button>
					</div>
				)}
				{approval && (
					<StepReview
						review={approval}
						manifest={manifest}
						busy={!!busy}
						dismiss={dismiss}
						confirm={() => act("confirm")}
						expire={(why) => {
							dismiss();
							setError(new Error(why + ", so nothing was sent. The run is still waiting. Review it again."));
						}}
						detailed={initial.detailed}
					/>
				)}
				<Problem error={error} origin={manifest?.namespace} diagnostics="below" />
				{stalled && (
					<p role="status">
						This page couldn’t check on the run just now, so its text is hidden. {!done && "It may still be going. "}
						Trying again shortly.
					</p>
				)}
				{!hidden && details && <WhatHappened manifest={manifest} trace={details} />}
				{!hidden && !details && !stalled && <Waiting label="Loading its steps" />}
			</section>
			{details?.input && (
				<section className="sp-section">
					<h3>What you ran it on</h3>
					<Sending input={details.input} schema={manifest.input_schema} />
				</section>
			)}
			<div className="sp-row">
				{!done && (
					<>
						<button type="button" disabled={!!busy} onClick={() => act("sync")}>
							Check progress
						</button>
						<button type="button" className="sp-danger" disabled={!!busy} onClick={() => act("cancel")}>
							Stop
						</button>
					</>
				)}
				{details?.input && (
					<UseAgain
						kind="workflow"
						name={row.name}
						schema={manifest?.input_schema}
						input={details.input}
						where={initial.detailed ? "Playground" : "Workflows"}
					/>
				)}
				{done && (
					<button type="button" className="sp-danger" disabled={!!busy} onClick={() => setAsking(true)}>
						Delete
					</button>
				)}
				<small>
					{!done && "Stopping can’t take back a request that’s already sent. "}Kept until {date(row.expires)}.
				</small>
			</div>
			<Diagnostics open={initial.detailed}>
				{!hidden && details && <Timeline trace={details} manifest={manifest} />}
				{row.mode !== "mock" && row.mode !== "local" && <Budget run={row} />}
				{details?.input && <CodeValue label="Workflow input" value={details.input} />}
				<p>
					Run <code>{runId}</code>
					{row.code && (
						<>
							{" "}
							· <code>{row.code}</code>
						</>
					)}
				</p>
			</Diagnostics>
			{asking && (
				<Confirm
					danger
					title="Delete this run?"
					label="Delete"
					onCancel={() => setAsking(false)}
					onConfirm={() => {
						setAsking(false);
						act("delete");
					}}
				>
					This removes its stored text and result now. A reference to its approval stays until the 24 hours are up.
				</Confirm>
			)}
		</div>
	);
}

function OpenedRun({ opened }) {
	const { runs } = useVisit();
	const { access } = useStudio();
	const listed = access.canManage && access.workflows;
	const { workflows, errors, refresh } = useStatus(listed ? "workflows" : "");
	if (opened.visit) {
		const run = runs.find((entry) => entry.id === opened.visit);
		return run ? <VisitRun run={run} /> : <RunList />;
	}
	if (listed && !workflows)
		return (
			<div className="ms-platform sp-page">
				<PageHead back={back} title="Run" />
				{errors.workflows ? (
					<>
						<Failure error={errors.workflows} />
						<div>
							<button type="button" onClick={() => refresh("workflows")}>
								Try again
							</button>
						</div>
					</>
				) : (
					<Waiting label="Loading this run" />
				)}
			</div>
		);
	return <StoredRun key={opened.runId} initial={opened} flow={plan(workflows, opened)} />;
}

function RunList() {
	const { access } = useStudio();
	return (
		<div className="ms-platform sp-page">
			<PageHead title="Runs">
				<p>What you’ve run, and what’s waiting for you.</p>
			</PageHead>
			{access.canManage
				? hasRuns(access) && <StoredRuns />
				: access.workflows && <AdminsOnly>Only administrators can start or see background runs.</AdminsOnly>}
			<ThisVisit />
		</div>
	);
}

export function Runs() {
	const { place } = useStudio();
	const { drafts } = useVisit();
	// The address says a run is open, never which one. Reloading the page goes back to the list.
	const opened = place.page === "run" ? drafts.get("run:" + place.opened) : null;
	return opened ? <OpenedRun key={place.opened} opened={opened} /> : <RunList />;
}
