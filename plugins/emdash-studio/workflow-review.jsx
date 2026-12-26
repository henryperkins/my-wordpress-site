import * as React from "react";
import { CodeValue, date } from "./workflow-timeline.jsx";

export function Processing({ target }) {
	return (
		<>
			<dl className="sp-properties">
				<dt>Provider</dt>
				<dd>{target.provider}</dd>
				<dt>Model</dt>
				<dd>{target.model}</dd>
				<dt>Route</dt>
				<dd>
					{target.transport}
					{target.gateway ? " · Gateway " + target.gateway : ""}
				</dd>
			</dl>
			<p>{target.processingNotice} Inference can incur charges and counts against provider quota.</p>
		</>
	);
}
// Move focus only when the user explicitly opens a new review.
function ReviewHeading({ children }) {
	const heading = React.useRef();
	React.useEffect(() => {
		heading.current?.focus();
	}, []);
	return (
		<h3 tabIndex={-1} ref={heading}>
			{children}
		</h3>
	);
}
export function RunReview({ review, manifest, dismiss, confirm, busy }) {
	const automatic = review.mode === "unattended";
	const model = review.target;
	return (
		<section className="sp-stack sp-review" aria-label="Review this run">
			<div className="sp-between">
				<ReviewHeading>Review this run</ReviewHeading>
				<span className="sp-tag">
					{automatic ? "Unattended" : review.mode === "reviewed" ? "Review each step" : review.mode}
				</span>
			</div>
			<strong>
				{manifest.label} · {manifest.steps.length} {manifest.steps.length === 1 ? "step" : "steps"} ·{" "}
				{manifest.steps.filter((s) => s.conditional).length} conditional
			</strong>
			<dl className="sp-properties">
				<dt>Maximum AI calls</dt>
				<dd>{model ? review.calls.length : 0}</dd>
				{automatic && (
					<>
						<dt>Maximum requested output tokens</dt>
						<dd>{review.calls.reduce((sum, s) => sum + s.limit, 0)}</dd>
						<dt>Authorized</dt>
						<dd>
							{review.budget.maxCalls} {review.budget.maxCalls === 1 ? "call" : "calls"} ·{" "}
							{review.budget.maxRequestedOutputTokens} output tokens
						</dd>
					</>
				)}
				<dt>Storage</dt>
				<dd>Cloudflare D1 · 24 hours from start</dd>
				<dt>Review expires</dt>
				<dd>{date(review.expires)}</dd>
			</dl>
			<CodeValue label="Initial input" value={review.input} />
			<p>{review.storageNotice}</p>
			<p>
				Stored input, intermediate values and results expire after 24 hours. Backups, Workflow history and
				provider records have separate retention policies. Infrastructure usage can incur charges.
			</p>
			<p>Closing the tab or signing out leaves the run active. Open My runs to cancel future steps.</p>
			{model ? (
				<>
					<Processing target={model} />
					<p>
						{automatic
							? "Later steps can receive earlier model output and any prior values. Their exact inputs may change with each response. The token and call limits do not cap charges."
							: "Each model step will wait for you to confirm its exact input."}
					</p>
					{review.calls.map((c) => (
						<div key={c.stepId} className="sp-stack">
							<strong>
								{c.stepId} · {c.ability}
								{c.limit ? " · " + c.limit + " tokens" : ""}
							</strong>
							<p>{c.instructions}</p>
							<details>
								<summary>Output schema</summary>
								<pre tabIndex={0}>{JSON.stringify(c.schema, null, 2)}</pre>
							</details>
						</div>
					))}
				</>
			) : (
				<p>No inference requests.</p>
			)}
			<div className="sp-row">
				<button disabled={busy} onClick={dismiss}>
					Cancel
				</button>
				<button disabled={busy} className="sp-primary" onClick={confirm}>
					Authorize and run
				</button>
			</div>
		</section>
	);
}
export function StepReview({ review, dismiss, confirm, busy }) {
	return (
		<section className="sp-stack sp-review" aria-label="Review this request">
			<ReviewHeading>Review this request</ReviewHeading>
			<code>
				{review.runId} · {review.stepId}
			</code>
			<Processing target={review} />
			<strong>{review.instructions}</strong>
			<CodeValue label="Exact input" value={review.input} />
			<CodeValue label="Output schema" value={review.schema} />
			<p>Confirm one model call. Review expires at {date(review.reviewedAt + 300000)}.</p>
			<div className="sp-row">
				<button disabled={busy} onClick={dismiss}>
					Dismiss
				</button>
				<button disabled={busy} className="sp-primary" onClick={confirm}>
					Confirm request
				</button>
			</div>
		</section>
	);
}
