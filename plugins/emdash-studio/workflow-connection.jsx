import * as React from "react";
import { workflowRequest } from "./workflow-client.mjs";
import { Failure, Waiting, titleCase } from "./studio-ui.jsx";
import { date } from "./workflow-timeline.jsx";

export function WorkflowSetup() {
	return (
		<details>
			<summary>Host setup</summary>
			<ol>
				<li>
					Register the workflow definitions and allow each local and model ability in your Studio entrypoint.
				</li>
				<li>
					Bind <code>STUDIO_WORKFLOWS</code> to the exported Workflow and <code>STUDIO_RUNS</code> to a
					separate D1 database for this environment.
				</li>
				<li>
					Apply <code>0001_studio_runs.sql</code> to that database. Provision the deployment identity and
					enable the 15-minute maintenance task.
				</li>
				<li>
					Check the storage notice, test the connection and enable it. Approve a model separately for live
					runs.
				</li>
			</ol>
			<p>
				See <code>emdash-studio/WORKFLOWS.md</code> for the deployment example and rollback steps.{" "}
				<a
					target="_blank"
					rel="noreferrer"
					href="https://developers.cloudflare.com/workflows/get-started/guide/"
				>
					Cloudflare Workflows guide
				</a>
			</p>
		</details>
	);
}

export function WorkflowConnection({ onOpen }) {
	const [info, setInfo] = React.useState();
	const [action, setAction] = React.useState();
	const [busy, setBusy] = React.useState(false);
	const [error, setError] = React.useState();
	const gate = React.useRef();
	async function submit(verb = "connection", scope = "durable") {
		gate.current?.abort();
		const controller = new AbortController();
		gate.current = controller;
		setAction(null);
		setBusy(true);
		setError(null);
		try {
			const result = await workflowRequest(
				verb,
				verb === "connection" ? undefined : { scope, confirmed: true, revision: info.revision },
				controller.signal,
			);
			if (!controller.signal.aborted) setInfo(result);
		} catch (e) {
			if (!controller.signal.aborted) setError(e);
		} finally {
			if (!controller.signal.aborted) setBusy(false);
		}
	}
	React.useEffect(() => {
		submit();
		return () => gate.current?.abort();
	}, []);
	const enabled = !!info?.ready;
	const title = enabled
		? "Enabled"
		: info?.status === "detected"
			? info.maintenanceHealthy
				? "Ready to test"
				: "Maintenance overdue"
			: "Setup needed";
	const ask = (label, verb, scope = "durable") => (
		<button disabled={busy} onClick={() => setAction({ label, verb, scope })}>
			{label}
		</button>
	);
	return (
		<section aria-label="Workflow connection" className="sp-stack sp-panel">
			<div className="sp-between">
				<h2>Cloudflare Workflows</h2>
				{info && <span className="sp-tag">{title}</span>}
			</div>
			<p>Run after you close the browser. Local tests remain available without this connection.</p>
			{info && (
				<>
					{info.status === "detected" ? (
						<>
							<dl className="sp-properties">
								<dt>Connection</dt>
								<dd>
									{info.alias} · {info.environment} · Adapter {info.adapterVersion}
								</dd>
								<dt>Maintenance</dt>
								<dd>
									{info.heartbeat ? date(info.heartbeat) : "No completed sweep"}
									{info.backlog ? " · Cleanup pending" : ""}
								</dd>
								<dt>Last test</dt>
								<dd>{info.testedAt ? date(info.testedAt) : "No successful test"}</dd>
								<dt>Live model</dt>
								<dd>{info.target?.model ?? "Approve a model for live runs"}</dd>
							</dl>
							<p>{info.storageNotice}</p>
							{!info.maintenanceHealthy && (
								<p>Restore scheduled maintenance and complete a sweep before starting new runs.</p>
							)}
							<div className="sp-row">
								{info.maintenanceHealthy && ask("Test workflow connection", "test")}
								{info.enabled
									? ask("Disable durable runs", "disable")
									: info.testedAt && info.maintenanceHealthy && ask("Enable durable runs", "activate")}
								{info.testedAt && ask("Disconnect workflows", "disconnect")}
							</div>
							<h3>Unattended AI</h3>
							{info.policy?.eligible ? (
								<>
									<p>
										Policy {info.policy.revision} · {info.target?.model} · Direct Workers AI binding ·{" "}
										{info.unattended ? "Enabled" : "Disabled"}
									</p>
									{info.policy.grants.map((g) => (
										<div className="sp-stack" key={g.workflow}>
											<strong>
												{g.workflow} · {g.version}
											</strong>
											<p>
												Up to {g.budget.maxCalls} {g.budget.maxCalls === 1 ? "call" : "calls"} and{" "}
												{g.budget.maxRequestedOutputTokens} requested output tokens per run.
											</p>
											<ul>
												{g.steps.map((s) => (
													<li key={s.id}>
														{s.id} · {s.ability} · Contract {s.contractVersion} · {s.maxOutputTokens} tokens
													</li>
												))}
											</ul>
										</div>
									))}
									<div>
										{info.unattended
											? ask("Disable unattended AI", "disable", "unattended")
											: enabled && ask("Enable unattended AI", "activate", "unattended")}
									</div>
								</>
							) : (
								<p>
									Requires an approved direct binding, a host policy with exact step limits and a successful
									request check. Each run still needs authorization.
								</p>
							)}
						</>
					) : (
						<>
							{info.reason === "migration" ? (
								<p>Check the run database binding and apply its migration.</p>
							) : info.reason === "deployment" ? (
								<p>Check the active deployment and provision its identity in the migrated store.</p>
							) : (
								<p>
									Check the Workflow binding, dedicated D1 store and scheduled maintenance for this
									environment.
								</p>
							)}
							{info.services?.length > 0 && (
								<dl className="sp-properties">
									{info.services.map((s) => (
										<React.Fragment key={s.id}>
											<dt>{titleCase(s.id)}</dt>
											<dd>{titleCase(s.status)}</dd>
										</React.Fragment>
									))}
								</dl>
							)}
							{Number.isSafeInteger(info.revision) && (info.enabled || info.testedAt) && (
								<>
									<p>You can still stop new work or clear this deployment’s connection test.</p>
									<div className="sp-row">
										{info.enabled && ask("Disable durable runs", "disable")}
										{ask("Disconnect workflows", "disconnect")}
									</div>
								</>
							)}
						</>
					)}
					<WorkflowSetup />
				</>
			)}
			{action && (
				<section className="sp-review sp-stack">
					<h3>{action.label}</h3>
					<p>
						{action.verb === "test"
							? "This writes a synthetic checkpoint, waits for an event, resumes and deletes the checkpoint. Workflow and D1 usage may incur charges. No inference will run."
							: action.verb === "activate"
								? action.scope === "durable"
									? "Allow owners to start stored runs on this deployment."
									: "Permit the exact grants listed above. Each owner must still approve the input and budget for a single run."
								: "This stops new work at the next check. In-flight requests may still incur charges. Disconnecting also clears test evidence and leaves infrastructure in place."}
					</p>
					<div className="sp-row">
						<button onClick={() => setAction(null)}>Cancel</button>
						<button className="sp-primary" onClick={() => submit(action.verb, action.scope)}>
							Confirm {action.verb}
						</button>
					</div>
				</section>
			)}
			{busy && <Waiting label="Checking workflows" />}
			<Failure error={error} />
			<div className="sp-row">
				<button disabled={busy} onClick={() => submit()}>
					Refresh workflow status
				</button>
				<button onClick={onOpen}>Open workflows</button>
			</div>
		</section>
	);
}
