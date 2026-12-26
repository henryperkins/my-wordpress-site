import * as React from "react";
import { bindWorkflow, workflowRequest } from "./workflow-client.mjs";
import { Timeline, stopped, stateLabel, date, Budget, CodeValue } from "./workflow-timeline.jsx";
import { StepReview } from "./workflow-review.jsx";
import { Failure, Waiting } from "./studio-ui.jsx";

export function MyRuns({ open }) {
	const [data, set] = React.useState();
	const [error, fail] = React.useState();
	const [cursor, page] = React.useState();
	const [reload, refresh] = React.useReducer((n) => n + 1, 0);
	React.useEffect(() => {
		const controller = new AbortController(),
			signal = controller.signal;
		set(null);
		fail(null);
		workflowRequest("list", cursor ? { cursor } : {}, signal)
			.then((value) => {
				if (!signal.aborted) set(value);
			})
			.catch((error) => {
				if (!signal.aborted) fail(error);
			});
		return () => controller.abort();
	}, [cursor, reload]);
	return (
		<section className="sp-stack sp-panel">
			<div className="sp-between">
				<h2>My runs</h2>
				<button onClick={refresh}>Refresh list</button>
			</div>
			<p>Stored runs expire after 24 hours. In-request previews stay in the current tab.</p>
			<Failure error={error} />
			{!data && !error && <Waiting label="Loading runs" />}
			{data && !data.items.length && <p>No stored runs on this page.</p>}
			{data?.items.map((run) => (
				<article key={run.runId} className="sp-between sp-service">
					<div className="sp-field">
						<strong>
							{run.name} · {run.version}
						</strong>
						<span>
							{stateLabel(run.mode)} · {stateLabel(run.state)}
							{run.stepId ? " · " + run.stepId : ""}
						</span>
						<small>
							Updated {date(run.updated)} · Expires {date(run.expires)}
						</small>
					</div>
					<button onClick={() => open(run)}>Open run</button>
				</article>
			))}
			<div className="sp-row">
				{cursor && <button onClick={() => page(undefined)}>Newest runs</button>}
				{data?.cursor && <button onClick={() => page(data.cursor)}>Older runs</button>}
			</div>
		</section>
	);
}

function Recovery({ run, connections }) {
	if (run.state === "outcome_unknown")
		return (
			<div className="sp-review sp-stack">
				<strong>Usage may have been billed</strong>
				<p>Check provider records before starting another run. This request cannot be retried.</p>
				<code>{run.runId}</code>
			</div>
		);
	if (["BUDGET_EXCEEDED", "LIMIT_UNSUPPORTED"].includes(run.code))
		return <p>Start with an authorized budget. Check the selected limits in Connections.</p>;
	if (["PLAN_CHANGED", "POLICY_CHANGED", "MODEL_RETIRED", "DURABLE_UNAVAILABLE"].includes(run.code))
		return (
			<div className="sp-row">
				<span>Execution settings changed.</span>
				<button onClick={connections}>Review configuration</button>
			</div>
		);
	if (run.state === "failed")
		return <p>Execution stopped. Check the failing step before starting a new run.</p>;
	return null;
}

export function RunView({ initial, manifest, edit, list, connections }) {
	const [flow] = React.useState(() =>
		bindWorkflow(initial.name, { workflowProtocol: 1, version: initial.version }),
	);
	const [row, setRow] = React.useState(initial);
	const [details, setDetails] = React.useState();
	const [approval, setApproval] = React.useState();
	const [busy, working] = React.useState(false);
	const [error, fail] = React.useState();
	const [lost, deny] = React.useState(false);
	const [remove, ask] = React.useState(false);
	const latest = React.useRef(initial.revision);
	const loaded = React.useRef();
	const op = React.useRef(0);
	const { runId } = initial;
	function dismiss() {
		flow.invalidate();
		setApproval(null);
	}
	function accept(item) {
		if (item.revision < latest.current) return false;
		if (item.revision !== latest.current) {
			latest.current = item.revision;
			dismiss();
			loaded.current = undefined;
			setDetails(null);
			ask(false);
		}
		setRow(item);
		return true;
	}
	function refused(err) {
		if ([401, 403, 404, 410].includes(err.status)) {
			deny(true);
			loaded.current = undefined;
			setDetails(null);
			dismiss();
			op.current++;
		}
		fail(err);
	}
	React.useEffect(
		() => () => {
			flow.invalidate();
			op.current++;
		},
		[flow],
	);
	React.useEffect(() => {
		if (!approval) return;
		const timer = setTimeout(
			() => {
				dismiss();
				fail(new Error("This review expired. Review the request again."));
			},
			Math.max(1, approval.reviewedAt + 300000 - Date.now()),
		);
		return () => clearTimeout(timer);
	}, [approval]);
	React.useEffect(() => {
		if (lost) return;
		const deadline = setTimeout(
			() => refused({ status: 410, message: "This run has expired." }),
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
				if (!active || signal.aborted || !accept(current)) return;
				if (manifest && current.revision !== loaded.current) {
					const value = await flow.detail(runId, signal);
					if (!active || signal.aborted || value.revision < latest.current) return;
					if (value.redacted) dismiss();
					if (value.revision === current.revision) {
						loaded.current = value.revision;
						setDetails(value);
					}
				}
				if (!stopped(current.state)) {
					timer = setTimeout(poll, delay);
					delay = Math.min(5000, Math.ceil(delay * 1.55));
				}
			} catch (e) {
				if (!active || signal.aborted) return;
				refused(e);
				if (![401, 403, 404, 410].includes(e.status)) timer = setTimeout(poll, 5000);
			}
		}
		function focus() {
			if (!document.hidden) {
				delay = 900;
				loaded.current = undefined;
				setDetails(null);
				poll();
			} else {
				clearTimeout(timer);
				controller?.abort();
			}
		}
		// An action can return the final summary itself. Fetch only the authorized detail then.
		poll(stopped(row.state) ? row : undefined);
		document.addEventListener("visibilitychange", focus);
		window.addEventListener("focus", focus);
		return () => {
			active = false;
			controller?.abort();
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", focus);
			window.removeEventListener("focus", focus);
		};
	}, [flow, runId, manifest, row.revision, lost]);
	async function act(action) {
		const id = ++op.current;
		working(true);
		fail(null);
		try {
			if (action === "review") {
				const review = await flow.review(runId, row.stepId, row.revision);
				if (id === op.current && review.revision === latest.current) setApproval(review);
				return;
			}
			if (action === "delete") {
				await flow.delete(runId, row.revision);
				if (id === op.current) list();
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
			if (id === op.current) accept(result);
		} catch (e) {
			if (id === op.current) refused(e);
		} finally {
			if (id === op.current) working(false);
		}
	}
	if (lost)
		return (
			<section className="sp-stack">
				<Failure error={error} />
				<button onClick={list}>Back to runs</button>
			</section>
		);
	const terminal = stopped(row.state);
	return (
		<section className="sp-stack">
			<div className="sp-between">
				<div className="sp-field">
					<h2>{manifest?.label ?? row.name}</h2>
					<code>{runId}</code>
				</div>
				<strong className="sp-tag" role="status">
					{stateLabel(row.state)}
					{row.stepId ? " · " + row.stepId : ""}
				</strong>
			</div>
			<div className="sp-columns">
				<div className="sp-stack sp-panel">
					<h3>{stateLabel(row.mode)} · Cloudflare Workflows</h3>
					<p>
						Started {date(row.created)}
						<br />
						Expires {date(row.expires)}
					</p>
					{row.code && <code>{row.code}</code>}
					<Recovery run={row} connections={connections} />
					{!terminal && (
						<p>
							Closing this page leaves the run active. Sync checks progress without sending another model
							request.
						</p>
					)}
					{row.state === "waiting_review" && !details?.redacted && manifest && !approval && (
						<div>
							<button className="sp-primary" disabled={busy} onClick={() => act("review")}>
								Review request
							</button>
						</div>
					)}
					{approval && (
						<StepReview review={approval} busy={busy} dismiss={dismiss} confirm={() => act("confirm")} />
					)}
					{row.mode !== "mock" && row.mode !== "local" && <Budget run={row} />}
					{details?.input && (
						<details>
							<summary>Original input</summary>
							<CodeValue label="Workflow input" value={details.input} />
						</details>
					)}
					<Failure error={error} />
					<div className="sp-row">
						{!terminal && (
							<>
								<button disabled={busy} onClick={() => act("sync")}>
									Sync run
								</button>
								<button className="sp-danger" disabled={busy} onClick={() => act("cancel")}>
									Cancel run
								</button>
							</>
						)}
						{details?.input && <button onClick={() => edit(details.input)}>Edit as new</button>}
						{terminal && !remove && (
							<button className="sp-danger" onClick={() => ask(true)}>
								Delete result
							</button>
						)}
					</div>
					{remove && (
						<div className="sp-review sp-stack">
							<p>This removes the stored input and result. A receipt reference remains until expiry.</p>
							<div className="sp-row">
								<button onClick={() => ask(false)}>Keep result</button>
								<button className="sp-danger" disabled={busy} onClick={() => act("delete")}>
									Confirm deletion
								</button>
							</div>
						</div>
					)}
				</div>
				{!manifest || details?.redacted ? (
					<section className="sp-panel">
						<p>The current definition or permissions prevent access to the stored content.</p>
					</section>
				) : details ? (
					<Timeline trace={details} manifest={manifest} />
				) : (
					<Waiting label="Loading current steps" />
				)}
			</div>
		</section>
	);
}
