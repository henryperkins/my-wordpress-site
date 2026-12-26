import * as React from "react";
import { Copy, Check, WarningCircle } from "@phosphor-icons/react";

// True inside the full Model Studio, where the reader runs the site instead of building extensions.
export const Plain = React.createContext(false);

export const json = (value) => JSON.stringify(value, null, 2);
export const titleCase = (value) =>
	value.slice(0, 1).toUpperCase() +
	value
		.slice(1)
		.replace(/([a-z])([A-Z])/g, "$1 $2")
		.replaceAll(/[-_]/g, " ");

// Developer controls stay complete inside Model Studio, behind a heading that says what they are.
export function Folded({ title, open, children }) {
	return (
		<details className="sp-folded" open={open}>
			<summary>{title}</summary>
			<Plain.Provider value={false}>{children}</Plain.Provider>
		</details>
	);
}

export function CopyText({ value, children = "Copy" }) {
	const [status, setStatus] = React.useState("");
	React.useEffect(() => {
		if (!status) return;
		const timer = setTimeout(() => setStatus(""), 2500);
		return () => clearTimeout(timer);
	}, [status]);
	return (
		<button
			type="button"
			onClick={async () => {
				try {
					await navigator.clipboard.writeText(value);
					setStatus("Copied");
				} catch {
					setStatus("Select and copy manually");
				}
			}}
		>
			{status === "Copied" ? <Check /> : <Copy />}
			<span aria-live="polite">{status || children}</span>
		</button>
	);
}

export function Choice({ options, value, onChange, label }) {
	return (
		<div role="group" aria-label={label} className="sp-choice">
			{options.map((item) => (
				<button type="button" key={item} aria-pressed={item === value} onClick={() => onChange(item)}>
					{item}
				</button>
			))}
		</div>
	);
}

export function Failure({ error }) {
	if (!error) return null;
	const path = error.details?.path?.join?.(".");
	return (
		<div className="sp-error" role="alert">
			<WarningCircle />
			<span>
				{path && <strong>{path} · </strong>}
				{error.message}
			</span>
		</div>
	);
}

export function Waiting({ label, onCancel }) {
	const [start] = React.useState(Date.now);
	const [seconds, setSeconds] = React.useState(0);
	React.useEffect(() => {
		const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
		return () => clearInterval(timer);
	}, [start]);
	return (
		<div className="sp-row">
			<span role="status">{label}…</span> {seconds}s
			{onCancel && (
				<button type="button" onClick={onCancel}>
					Cancel
				</button>
			)}
		</div>
	);
}

export function Review({ value, label, onRun, onCancel }) {
	const plain = React.useContext(Plain);
	if (plain) return <PlainReview value={value} label={label} onRun={onRun} onCancel={onCancel} />;
	return (
		<section className="sp-review sp-stack" aria-label="Review external processing">
			<h3>Review external processing</h3>
			<p>{value.processingNotice}</p>
			<ReviewFacts value={value} />
			<div className="sp-row">
				<button type="button" className="sp-primary" onClick={onRun}>
					{label}
				</button>
				<button type="button" onClick={onCancel}>
					Cancel review
				</button>
			</div>
		</section>
	);
}

function ReviewFacts({ value }) {
	return (
		<>
			<dl className="sp-properties">
				<dt>Provider</dt>
				<dd>{value.provider}</dd>
				<dt>Model</dt>
				<dd>{value.model}</dd>
				<dt>Transport</dt>
				<dd>{value.transport}</dd>
				<dt>Gateway</dt>
				<dd>{value.gateway ?? "Direct"}</dd>
			</dl>
			<p>{value.instructions}</p>
			<pre tabIndex={0}>{json(value.input)}</pre>
			<details>
				<summary>Output schema</summary>
				<pre tabIndex={0}>{json(value.schema)}</pre>
			</details>
			{value.gateway && (
				<p>
					Studio requests no Gateway caching or logging. Verify host exports and billing metadata with your
					operator.
				</p>
			)}
			<p>One request may incur charges. Provider retries can increase usage. Review expires after five minutes.</p>
		</>
	);
}

function PlainReview({ value, label, onRun, onCancel }) {
	const sent = Object.values(value.input).map((item) => (typeof item === "string" ? item : json(item)));
	const title = sent.length ? "Ready to send?" : "Send a short test?";
	return (
		<section className="sp-review sp-stack" aria-label={title}>
			<h3>{title}</h3>
			<p>
				{sent.length ? "This text goes to " : "It contains none of your content. It goes to "}
				<strong>{value.model}</strong>
				{sent.length ? ":" : "."}
			</p>
			{sent.length > 0 && <pre tabIndex={0}>{sent.join("\n\n")}</pre>}
			<p>{value.processingNotice} You have five minutes to send it.</p>
			<div className="sp-row">
				<button type="button" className="sp-primary" onClick={onRun}>
					{label}
				</button>
				<button type="button" onClick={onCancel}>
					Cancel
				</button>
			</div>
			<Folded title="Technical details">
				<div className="sp-stack">
					<ReviewFacts value={value} />
				</div>
			</Folded>
		</section>
	);
}
