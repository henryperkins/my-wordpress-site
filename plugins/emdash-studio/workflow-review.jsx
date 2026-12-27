import * as React from "react";
import { plural } from "./status-words.mjs";
import { Review, Sending, useDeadline, withCost } from "./review.jsx";
import { stepText } from "./run-words.mjs";
import { useStudio } from "./studio-state.jsx";
import { Fold, json, Properties } from "./studio-ui.jsx";
import { CodeValue, date } from "./workflow-timeline.jsx";

// What someone agrees to before a stored run starts. The facts come first, the contract is one fold away.
export function RunReview({ review, manifest, dismiss, confirm, expire, busy, detailed }) {
	const { time, inTime } = useDeadline(review, expire, busy);
	const heading = React.useRef();
	React.useLayoutEffect(() => heading.current?.focus(), []);
	const automatic = review.mode === "unattended";
	const model = review.target;
	const calls = model ? review.calls.length : 0;
	return (
		<section className="sp-review sp-stack" aria-label="Review this run">
			<h3 ref={heading} tabIndex={-1}>
				Ready to start?
			</h3>
			{!model ? (
				<p>No AI is used. The run carries on if you close this page.</p>
			) : automatic ? (
				<p>
					This can send up to {plural(review.budget.maxCalls, "request")} to <strong>{model.model}</strong> through{" "}
					{model.provider}, without asking you again.{" "}
					{calls > 1
						? "A later request can include earlier AI answers, so you won’t see each one first."
						: "You won’t see the exact request first."}
				</p>
			) : (
				<p>
					Nothing goes to AI yet. The run pauses before each AI step until you approve exactly what’s sent, up to{" "}
					{plural(calls, "request")} to <strong>{model.model}</strong> through {model.provider}.
				</p>
			)}
			<Sending input={review.input} schema={manifest.input_schema} />
			{automatic && (
				<p>
					Answers are limited to {review.budget.maxRequestedOutputTokens.toLocaleString("en-US")} tokens in total.
					The limits cap requests and answer length, not the bill.
				</p>
			)}
			<p>
				{model && withCost(model.processingNotice) + " "}Your text and the result are stored on this site’s hosting for 24
				hours, which can add hosting costs. {review.storageNotice}
			</p>
			<p>Closing this page or signing out doesn’t stop the run. You can stop it in Runs.</p>
			<div className="sp-row">
				<button type="button" className="sp-primary" disabled={busy} onClick={inTime(confirm)}>
					{automatic ? "Approve and start" : "Start run"}
				</button>
				<button type="button" disabled={busy} onClick={dismiss}>
					Cancel
				</button>
				<small>Approve it by {time}, or review it again.</small>
			</div>
			<Fold title="Technical details" open={detailed}>
				<Properties
					rows={[
						["Mode", review.mode],
						["Steps", manifest.steps.length + " · " + manifest.steps.filter((s) => s.conditional).length + " conditional"],
						["Maximum AI calls", calls],
						automatic && ["Maximum requested output tokens", review.calls.reduce((sum, s) => sum + s.limit, 0)],
						automatic && [
							"Authorized",
							plural(review.budget.maxCalls, "call") + " · " + review.budget.maxRequestedOutputTokens + " output tokens",
						],
						model && ["Provider", model.provider],
						model && ["Model", model.model],
						model && ["Route", model.transport + (model.gateway ? " · Gateway " + model.gateway : "")],
						["Storage", "Site run store · 24 hours from start"],
						["Review expires", date(review.expires)],
					].filter(Boolean)}
				/>
				<CodeValue label="Initial input" value={review.input} />
				<p>
					Stored input, intermediate values and results expire after 24 hours. Backups, workflow history and
					provider records have separate retention policies.
				</p>
				{model &&
					review.calls.map((call) => (
						<div key={call.stepId} className="sp-stack">
							<strong>
								{call.stepId} · {call.ability}
								{call.limit ? " · " + call.limit + " tokens" : ""}
							</strong>
							<p>{call.instructions}</p>
							<details>
								<summary>Output schema</summary>
								<pre tabIndex={0}>{json(call.schema)}</pre>
							</details>
						</div>
					))}
			</Fold>
		</section>
	);
}

// One AI request inside a run that's waiting. The receipt covers this exact input and nothing else.
export function StepReview({ review, manifest, dismiss, confirm, expire, busy, detailed }) {
	const { items } = useStudio();
	const index = manifest.steps.findIndex((step) => step.id === review.stepId);
	const step = manifest.steps[index];
	return (
		<Review
			value={review}
			schema={step?.input_schema}
			title={"Send step " + (index + 1) + " to AI?"}
			label="Send"
			cancel="Not now"
			busy={busy}
			detailed={detailed}
			onRun={confirm}
			onCancel={dismiss}
			onExpire={expire}
		>
			<p>
				{step && stepText(step, items)} This text goes to <strong>{review.model}</strong> through {review.provider}:
			</p>
		</Review>
	);
}
