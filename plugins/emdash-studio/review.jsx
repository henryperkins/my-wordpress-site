import * as React from "react";
import { describeAnswer } from "./answer-text.mjs";
import { Blocks } from "./answer.jsx";
import { Fold, Hidden, json, Properties } from "./studio-ui.jsx";

// An approval lasts five minutes. Count them from when it arrived, because this device's clock may be wrong.
// Showing the same one again gives it no more time.
export const approvalLasts = 5 * 60 * 1000;
// It also ends when access has to be checked again, because the decision was made before that. `onExpire`
// gets the reason, to show with what to do next.
const arrivals = new WeakMap();
const reasons = { time: "Five minutes passed", access: "Your access had to be checked again" };
export function useDeadline(value, onExpire, busy) {
	const hidden = React.useContext(Hidden);
	if (!arrivals.has(value)) arrivals.set(value, Date.now());
	const until = arrivals.get(value) + approvalLasts;
	const expire = React.useRef(onExpire);
	expire.current = onExpire;
	React.useEffect(() => {
		if (busy) return;
		if (hidden) {
			expire.current(reasons.access);
			return;
		}
		const late = () => expire.current(reasons.time);
		const timer = setTimeout(late, Math.max(1, until - Date.now()));
		// A timer stops while the device sleeps, so look again when someone comes back.
		const look = () => Date.now() >= until && late();
		window.addEventListener("focus", look);
		return () => {
			clearTimeout(timer);
			window.removeEventListener("focus", look);
		};
	}, [until, busy, hidden]);
	return {
		time: new Date(until).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }),
		inTime: (approve) => () => (Date.now() < until ? approve() : expire.current(reasons.time)),
	};
}

// Hosts write their own notice. Say that a request can cost money even when that notice doesn't.
export const withCost = (notice) =>
	/\b(bill|charge|cost|price|paid)/i.test(notice) ? notice : notice + " Each request may be billed.";

// The text itself, laid out to be read. The exact JSON is in the technical details.
export function Sending({ input, schema }) {
	return (
		<div className="sp-sending" tabIndex={0} role="group" aria-label="Text to send">
			<Blocks blocks={describeAnswer(schema ?? {}, input)} />
		</div>
	);
}

export function ReviewFacts({ value }) {
	return (
		<>
			<Properties
				rows={[
					["Provider", value.provider],
					["Model", value.model],
					["Transport", value.transport],
					["Gateway", value.gateway ?? "Direct"],
					["Run", value.runId && value.runId + " · " + value.stepId],
				]}
			/>
			{value.instructions && (
				<div className="sp-field">
					<strong>Instructions</strong>
					<p>{value.instructions}</p>
				</div>
			)}
			<div className="sp-field">
				<strong>Exact input</strong>
				<pre tabIndex={0}>{json(value.input)}</pre>
			</div>
			<details>
				<summary>Output schema</summary>
				<pre tabIndex={0}>{json(value.schema)}</pre>
			</details>
			<p>This approves one request. A provider can retry it on its own side, which can add usage.</p>
			{value.gateway && (
				<p>
					Studio requests no Gateway caching or logging. Verify host exports and billing metadata with your
					operator.
				</p>
			)}
		</>
	);
}

// One approval for one request. Moving focus here tells a screen reader that a decision is waiting.
export function Review({ value, schema, title, label, onRun, onCancel, onExpire, cancel = "Cancel", busy, detailed, children }) {
	const { time, inTime } = useDeadline(value, onExpire, busy);
	const heading = React.useRef();
	React.useLayoutEffect(() => heading.current?.focus(), []);
	const empty = !Object.keys(value.input ?? {}).length;
	return (
		<section className="sp-review sp-stack" aria-label={title}>
			<h3 ref={heading} tabIndex={-1}>
				{title}
			</h3>
			{children ?? (
				<p>
					{empty ? "This sends a short, fixed message with none of your text to " : "This text goes to "}
					<strong>{value.model}</strong> through {value.provider}
					{empty ? "." : ":"}
				</p>
			)}
			{!empty && <Sending input={value.input} schema={schema} />}
			<p>
				{withCost(value.processingNotice)} Approve it by {time}, or review it again.
			</p>
			<div className="sp-row">
				<button type="button" className="sp-primary" disabled={busy} onClick={inTime(onRun)}>
					{label}
				</button>
				<button type="button" disabled={busy} onClick={onCancel}>
					{cancel}
				</button>
			</div>
			<Fold title="Technical details" open={detailed}>
				<ReviewFacts value={value} />
			</Fold>
		</section>
	);
}
