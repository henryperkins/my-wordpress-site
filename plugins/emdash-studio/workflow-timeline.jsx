import * as React from "react";
import { Check, CaretRight, Minus, WarningCircle } from "@phosphor-icons/react";
import { CopyText, json, Plain, titleCase } from "./studio-ui.jsx";

export const stopped = (state) =>
	["succeeded", "failed", "canceled", "outcome_unknown", "expired"].includes(state);
export const stateLabel = (state) =>
	({
		waiting_review: "Awaiting review",
		ready_to_send: "Ready to send",
		dispatching: "Sending",
		outcome_unknown: "Outcome unknown",
		succeeded: "Completed",
		fixture: "Fixture",
		skipped: "Skipped",
		passed: "Passed",
		canceled: "Canceled",
	})[state] ?? titleCase(state ?? "pending");
export const date = (ms) => new Date(ms).toLocaleString();
const plainLabel = { pending: "Not run yet", fixture: "Sample", passed: "Done" };
const duration = (ms) => (ms >= 1000 ? (ms / 1000).toFixed(1) + " s" : ms + " ms");
const reported = (n) => n ?? "Not reported";
export function CodeValue({ label, value }) {
	return (
		<div className="sp-field">
			<strong>{label}</strong>
			<pre tabIndex={0}>{json(value)}</pre>
		</div>
	);
}
function Step({ step, entry, status, reason, index }) {
	const plain = React.useContext(Plain);
	const success = ["passed", "fixture"].includes(status);
	const icon = success ? (
		<Check weight="bold" />
	) : status === "skipped" ? (
		<Minus />
	) : ["failed", "outcome_unknown"].includes(status) ? (
		<WarningCircle />
	) : (
		index + 1
	);
	const caption = entry?.fixture
		? plain
			? "Saved answer"
			: "Fixture · " + entry.fixture.label
		: status === "skipped"
			? plain
				? "Not needed this time"
				: "Condition was false"
			: entry?.output?.words != null
				? entry.output.words + " words"
				: (reason ??
					(step.kind === "model" ? (plain ? "Uses AI" : "Model") : plain ? "Runs on your site" : "Local"));
	return (
		<li data-state={status}>
			<details>
				<summary>
					<span className="wf-marker">{icon}</span>
					<span className="wf-info">
						<span>{step.label}</span>
						<small>
							{caption}
							{step.conditional && (plain ? " · Only if needed" : " · Conditional")}
						</small>
					</span>
					<span className="wf-status">
						<span>{(plain && plainLabel[status]) || stateLabel(status)}</span>
						{entry?.elapsed != null && <small>{duration(entry.elapsed)}</small>}
					</span>
					<CaretRight className="wf-toggle" />
				</summary>
				<div className="sp-stack wf-step-body">
					<code>
						{step.id} · {step.ability} · {step.extensionVersion} · Contract {step.contractVersion}
					</code>
					{entry && (
						<p>
							{entry.attempts ?? 0} attempts
							{entry.waited != null ? " · Waited " + duration(entry.waited) : ""}
							{step.conditional ? " · Condition " + (status === "skipped" ? "false" : "true") : ""}
						</p>
					)}
					{entry?.fixture && (
						<p>
							Response from {entry.fixture.ability} · {entry.fixture.label}. Fixtures test the output
							structure with a fixed example.
						</p>
					)}
					{entry?.input && <CodeValue label="Mapped input" value={entry.input} />}
					{entry?.output && <CodeValue label="Output" value={entry.output} />}
					{entry?.delivery && (
						<p>
							{entry.delivery === "not_sent"
								? "Request withheld"
								: entry.delivery === "responded"
									? "Provider replied"
									: "Delivery unknown"}
							{entry.reserved != null ? " · " + entry.reserved + " tokens reserved" : ""}
							<br />
							Input tokens · {reported(entry.usage?.inputTokens)}
							<br />
							Output tokens · {reported(entry.usage?.outputTokens)}
						</p>
					)}
					{entry?.error && (
						<p className="sp-error">
							{entry.error.code} {entry.error.path?.join(".")}
						</p>
					)}
					<details>
						<summary>Step schemas</summary>
						<CodeValue label="Input schema" value={step.input_schema} />
						<CodeValue label="Output schema" value={step.output_schema} />
					</details>
				</div>
			</details>
		</li>
	);
}
export function Budget({ run }) {
	const budget = run.maxCalls > 0;
	return (
		<section className="sp-stack wf-usage" aria-label="Usage">
			{budget && (
				<table>
					<caption>Run budget</caption>
					<thead>
						<tr>
							<th>Unit</th>
							<th>Allowed</th>
							<th>Reserved</th>
							<th>Left</th>
						</tr>
					</thead>
					<tbody>
						{[
							["Model calls", run.maxCalls, run.reservedCalls],
							["Output tokens", run.maxTokens, run.reservedTokens],
						].map(([label, max, used]) => (
							<tr key={label}>
								<th>{label}</th>
								<td>{max}</td>
								<td>{used}</td>
								<td>{max - used}</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
			<p>
				{run.attempts ?? 0} model attempts{run.usage?.partial ? " · Partial usage" : ""}
				<br />
				Reported input tokens · {reported(run.usage?.inputTokens)}
				<br />
				Reported output tokens · {reported(run.usage?.outputTokens)}
			</p>
		</section>
	);
}
function resultLabel(schema, value) {
	const metrics = [];
	for (const [name, field] of Object.entries(schema.properties ?? {})) {
		const item = value[name];
		if (!field.title) continue;
		if (typeof item === "number") metrics.push(item + " " + field.title);
		else if (Array.isArray(item?.items)) metrics.push(item.items.length + " " + field.title);
		else if (Array.isArray(item)) metrics.push(item.length + " " + field.title);
		else if (item === null && field.anyOf?.some((t) => t.properties?.items?.type === "array"))
			metrics.push("0 " + field.title);
	}
	return metrics.join(" · ");
}
export function Timeline({ manifest, trace }) {
	const plain = React.useContext(Plain);
	const entries = trace?.steps ?? [];
	const elapsed = trace?.elapsed ?? trace?.updated - trace?.created;
	const wait = entries.reduce((n, s) => n + (s.waited ?? 0), 0);
	const diagnostics = trace && {
		workflow: manifest.name,
		version: manifest.version,
		runId: trace.runId,
		state: trace.state,
		mode: trace.mode,
		code: trace.code ?? trace.error?.code,
		attempts: trace.attempts,
		reservedCalls: trace.reservedCalls,
		reservedTokens: trace.reservedTokens,
		usage: trace.usage,
		steps: entries.map(({ id, status, elapsed, waited, attempts, invocationId, delivery, usage, error }) => ({
			id,
			status,
			elapsed,
			waited,
			attempts,
			invocationId,
			delivery,
			usage,
			code: error?.code,
		})),
	};
	const timing = trace && (
		<small>
			{duration(Math.max(0, elapsed || 0))} elapsed · {duration(wait)} waiting ·{" "}
			{trace.runId
				? duration(entries.reduce((n, s) => n + (s.elapsed ?? 0), 0)) + " working"
				: "No inference requests"}
		</small>
	);
	const copyDiagnostics = (
		<div>
			<CopyText value={json(diagnostics)}>Copy sanitized diagnostics</CopyText>
		</div>
	);
	return (
		<section className="sp-panel sp-stack wf-timeline" aria-label={plain ? "Steps" : "Timeline"}>
			<div className="sp-between">
				<h3>{plain ? "Steps" : "Timeline"}</h3>
				<small>
					{trace
						? stateLabel(trace.state)
						: manifest.steps.length + (manifest.steps.length === 1 ? " step" : " steps")}
				</small>
			</div>
			<ol>
				{manifest.steps.map((step, i) => {
					const entry =
						entries.find((s) => s.id === step.id) ??
						(trace?.prepared?.id === step.id ? trace.prepared : null);
					const current = trace?.stepId === step.id;
					const ended = trace && stopped(trace.state);
					const status =
						entry && entry.status !== "prepared"
							? entry.status
							: current
								? trace.state
								: ended
									? "not_run"
									: "pending";
					const reason =
						status === "not_run" ? "Stopped earlier" : current && trace.code ? trace.code : undefined;
					return <Step key={step.id} step={step} entry={entry} index={i} status={status} reason={reason} />;
				})}
			</ol>
			{trace ? (
				<>
					{plain && !trace.runId && <p>Nothing was sent to AI.</p>}
					{!plain && timing}
					{trace.error && (
						<p role="alert" className="sp-error">
							{trace.error.code} {trace.error.path?.join(".")}
						</p>
					)}
					{trace.result && (
						<div className="wf-result sp-stack">
							<div className="sp-between">
								<h3>Result</h3>
								<CopyText value={json(trace.result)}>Copy result</CopyText>
							</div>
							{resultLabel(manifest.output_schema, trace.result) && (
								<strong>{resultLabel(manifest.output_schema, trace.result)}</strong>
							)}
							{!plain && (
								<details>
									<summary>Validated JSON</summary>
									<pre tabIndex={0}>{json(trace.result)}</pre>
								</details>
							)}
						</div>
					)}
					{plain ? (
						<details className="sp-folded">
							<summary>Run details</summary>
							<div className="sp-stack">
								{timing}
								{trace.result && <pre tabIndex={0}>{json(trace.result)}</pre>}
								{copyDiagnostics}
							</div>
						</details>
					) : (
						copyDiagnostics
					)}
				</>
			) : (
				<p>
					{plain
						? "Run it to see what each step does. Open a step for the details."
						: "Open a step to inspect its contract. Run the workflow to see mapped values and timing."}
				</p>
			)}
		</section>
	);
}
