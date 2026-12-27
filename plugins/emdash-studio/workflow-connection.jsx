import * as React from "react";
import { ArrowsClockwise } from "@phosphor-icons/react";
import { backgroundState, backgroundText, canListRuns, plural } from "./status-words.mjs";
import { useStatus, useStudio } from "./studio-state.jsx";
import { Fold, Problem, Properties, titleCase, To, Waiting } from "./studio-ui.jsx";
import { workflowRequest } from "./workflow-client.mjs";
import { date } from "./workflow-timeline.jsx";

export function WorkflowSetup({ open }) {
	return (
		<Fold title="How a developer sets this up" open={open}>
			<ol className="sp-numbers">
				<li>Register the workflow definitions and allow each local and model ability in your Studio entrypoint.</li>
				<li>
					Bind <code>STUDIO_WORKFLOWS</code> to the exported Workflow and <code>STUDIO_RUNS</code> to a separate D1
					database for this environment.
				</li>
				<li>
					Apply <code>0001_studio_runs.sql</code> to that database. Provision the deployment identity and enable the
					15-minute maintenance task.
				</li>
				<li>
					Check the storage notice, test the connection and turn it on. Approve a model separately for live runs.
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
		</Fold>
	);
}

const titles = {
	ready: "Background runs are on",
	off: "The test passed. Turn on background runs",
	untested: "Test the connection first",
	overdue: "New runs are paused",
	unavailable: "The background runner isn’t available",
	empty: "No workflows are registered now",
	unfinished: "Setup isn’t finished",
	missing: "Background runs aren’t set up yet",
	unreachable: "Background runs couldn’t be checked",
};

function explain(state, info) {
	switch (state) {
		case "ready":
			return info.target
				? "Workflows can use AI and carry on after you close the page. You still approve each run."
				: "Workflows can carry on after you close the page. Runs that use AI also need shared AI.";
		case "off":
			return "Administrators can then start stored runs. Turning it on starts nothing by itself.";
		case "untested":
			return "The test writes a small record, waits, resumes and deletes it. No AI is used.";
		case "overdue":
			return "The site’s scheduled maintenance hasn’t run on time, and it’s what deletes old runs. Whoever hosts the site can restore it. New runs can start once it completes a sweep.";
		case "unavailable":
			return "You can still see, stop and delete runs, and turn this off. Whoever hosts the site can check what’s missing below.";
		case "empty":
			return "You can still see, stop and delete earlier runs, and turn this off. New runs can start once a developer registers a workflow.";
		default:
			return info?.reason === "migration"
				? "Check the run database binding and apply its migration."
				: info?.reason === "deployment"
					? "Check the active deployment and provision its identity in the migrated store."
					: "They use Cloudflare Workflows and a database of their own, which a developer adds. Test runs work without them.";
	}
}

// What a person agrees to before each change.
function consequence({ verb, scope }) {
	if (verb === "test")
		return "This writes a small test record, waits for an event, resumes and deletes the record. Workflow and database usage may add hosting costs. No AI is used.";
	if (verb === "activate")
		return scope === "durable"
			? "Administrators can then start stored runs on this site. Each run still needs its own approval."
			: "This allows exactly the limits listed here. Someone still approves the text and the limits for each run.";
	return (
		"This stops new work at the next check. A request that’s already been sent may still be billed." +
		(verb === "disconnect" ? " Disconnecting also clears the connection test. It leaves your hosting in place." : "")
	);
}

export function BackgroundConnection() {
	const { ai, background: info, errors, put } = useStatus("background", "ai");
	const { items, extras } = useStudio();
	const [action, setAction] = React.useState(null);
	const [busy, setBusy] = React.useState(false);
	const [error, setError] = React.useState(null);
	const gate = React.useRef(null);
	const state = backgroundState(info, errors.background);
	async function submit(verb = "connection", scope = "durable") {
		gate.current?.abort();
		const { signal } = (gate.current = new AbortController());
		setAction(null);
		setBusy(true);
		setError(null);
		try {
			const result = await workflowRequest(
				verb,
				verb === "connection" ? undefined : { scope, confirmed: true, revision: info.revision },
				signal,
			);
			if (!signal.aborted) put("background", result);
		} catch (e) {
			if (signal.aborted) return;
			setError(e);
			// The attempt itself can change what's stored. Without this, the next one would be refused.
			const latest = await workflowRequest("connection", undefined, signal).catch(() => null);
			if (latest && !signal.aborted) put("background", latest);
		} finally {
			if (!signal.aborted) setBusy(false);
		}
	}
	React.useEffect(() => () => gate.current?.abort(), []);
	const ask = (label, verb, scope = "durable", primary = false) => (
		<button
			type="button"
			className={primary ? "sp-primary" : undefined}
			disabled={busy}
			onClick={() => setAction({ label, verb, scope })}
		>
			{label}
		</button>
	);
	const confirming = (scope) =>
		action?.scope === scope && (
			<section className="sp-review sp-stack" aria-label={action.label}>
				<h3>{action.label}?</h3>
				<p>{consequence(action)}</p>
				<div className="sp-row">
					<button type="button" className="sp-primary" onClick={() => submit(action.verb, action.scope)}>
						Confirm
					</button>
					<button type="button" onClick={() => setAction(null)}>
						Cancel
					</button>
				</div>
			</section>
		);
	const detected = info?.status === "detected";
	const label = (grant) => items.find((item) => item.name === grant.ability)?.label ?? grant.ability;
	return (
		<>
			<section className="sp-panel sp-stack" aria-label="Background runs">
				{state === "checking" ? (
					<Waiting label="Checking background runs" />
				) : (
					<>
						<div className="sp-between">
							<h3>{titles[state]}</h3>
							<span className="sp-tag">{backgroundText[state]}</span>
						</div>
						<p>{state === "unreachable" ? "Try again in a moment. Runs that are active may still be going." : explain(state, info)}</p>
						{info?.storageNotice && <p>{info.storageNotice}</p>}
						{detected && !info.target && ai?.activeModel && (
							<p role="status">
								<strong>These runs can’t use {ai.activeModel} yet.</strong> Turn shared AI off, then test the model
								and turn it on again. If that doesn’t help, a developer can check the setup.
								{extras.kind === "full" && (
									<>
										{" "}
										<code>fullPluginModel</code> must name the default model set in the site’s code.
									</>
								)}
							</p>
						)}
						<div className="sp-row">
							{detected && info.maintenanceHealthy && ask(info.testedAt ? "Test again" : "Test the connection", "test", "durable", !info.testedAt)}
							{state === "off" && ask("Turn on", "activate", "durable", true)}
							{info?.enabled && ask("Turn off", "disable")}
							{canListRuns(info) && (info.enabled || info.testedAt) && ask("Disconnect", "disconnect")}
							<button type="button" disabled={busy} onClick={() => submit()}>
								<ArrowsClockwise aria-hidden="true" />
								Check again
							</button>
						</div>
						{info?.probeFailed && !info.testedAt && !busy && (
							<p role="status">The last test didn’t finish, so background runs stay off.</p>
						)}
						{confirming("durable")}
					</>
				)}
				{busy && <Waiting label="Working" />}
				<Problem error={error} />
			</section>
			{detected && (
				<section className="sp-panel sp-stack" aria-label="Runs that don’t ask each time">
					<div className="sp-between">
						<h3>Runs that don’t ask each time</h3>
						{info.policy?.eligible && <span className="sp-tag">{info.unattended ? "On" : "Off"}</span>}
					</div>
					{info.policy?.eligible ? (
						<>
							<p>
								Whoever hosts this site allows these workflows to use <strong>{info.target?.model}</strong> without
								pausing. You still approve the text and the limits before each run.
							</p>
							{info.policy.grants.map((grant) => (
								<div className="sp-field" key={grant.workflow + grant.version}>
									<strong>
										<To place={{ view: "workflows", workflow: grant.workflow }}>
											{grant.workflow} {grant.version}
										</To>
									</strong>
									<p>
										Up to {plural(grant.budget.maxCalls, "AI request")} and{" "}
										{grant.budget.maxRequestedOutputTokens.toLocaleString("en-US")} tokens of answer for each run.
									</p>
									<ul className="sp-bullets">
										{grant.steps.map((step) => (
											<li key={step.id}>
												{label(step)} · {step.maxOutputTokens.toLocaleString("en-US")} tokens ·{" "}
												<code>
													{step.id} · {step.ability} · Contract {step.contractVersion}
												</code>
											</li>
										))}
									</ul>
								</div>
							))}
							<div>
								{info.unattended
									? ask("Turn off runs that don’t ask", "disable", "unattended")
									: info.ready && ask("Turn on runs that don’t ask", "activate", "unattended")}
							</div>
							{confirming("unattended")}
						</>
					) : (
						<p>
							Not available. This needs an approved model on a direct Workers AI binding, a policy from your host with
							exact limits for each step, and a successful check of the request.
						</p>
					)}
				</section>
			)}
			{info && (
				<Fold title="Connection details">
					<Properties
						rows={
							detected
								? [
										["Connection", info.alias + " · " + info.environment + " · Adapter " + info.adapterVersion],
										[
											"Maintenance",
											(info.heartbeat ? date(info.heartbeat) : "No completed sweep") +
												(info.backlog ? " · Cleanup pending" : ""),
										],
										["Last test", info.testedAt ? date(info.testedAt) : "No successful test"],
										["Live model", info.target?.model ?? "None approved"],
										["Policy", info.policy?.revision && "Revision " + info.policy.revision + " · Direct Workers AI binding"],
									]
								: (info.services ?? []).map((service) => [titleCase(service.id), titleCase(service.status)])
						}
					/>
				</Fold>
			)}
			<WorkflowSetup open={["missing", "unfinished"].includes(state)} />
		</>
	);
}
