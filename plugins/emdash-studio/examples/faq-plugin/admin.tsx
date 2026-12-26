import * as React from "react";
import { apiFetch } from "emdash/plugin-utils";
import { bindAbility, type Review } from "emdash-studio/client";
import type { faq } from "@example/writing-tools/studio";
import "./admin.css";

const name = "writing/generate-faq";
const sample = "The museum opens at noon. Entry costs five dollars.";
const connect = () => bindAbility<typeof faq>(name, { protocolVersion: 1, contractVersion: 1 });
type Result = Awaited<ReturnType<ReturnType<typeof connect>["runReviewed"]>>["result"];

function Composer() {
	const [generate] = React.useState(connect);
	const field = React.useRef<HTMLTextAreaElement>(null);
	const generation = React.useRef(0);
	const pending = React.useRef(false);
	const [busy, setBusy] = React.useState(false);
	const [review, setReview] = React.useState<Review<typeof faq>>();
	const [result, setResult] = React.useState<Result>();
	const [error, setError] = React.useState("");
	React.useEffect(
		() => () => {
			generation.current++;
			generate.invalidate();
		},
		[generate],
	);
	function invalidate() {
		generation.current++;
		generate.invalidate();
		pending.current = false;
		setBusy(false);
		setReview(undefined);
		setResult(undefined);
		setError("");
	}
	async function request(approved?: Review<typeof faq>) {
		if (pending.current) return;
		const current = { content: field.current?.value ?? "" };
		const id = ++generation.current;
		pending.current = true;
		setBusy(true);
		setReview(undefined);
		setResult(undefined);
		setError("");
		try {
			if (approved) {
				const { result } = await generate.runReviewed(approved, current);
				if (id === generation.current) setResult(result);
			} else {
				const next = await generate.review(current);
				if (id === generation.current) setReview(next);
			}
		} catch (error) {
			if (id !== generation.current) return;
			setError(error instanceof Error ? error.message : "Check the Model Studio connection.");
		} finally {
			if (id === generation.current) {
				pending.current = false;
				setBusy(false);
			}
		}
	}
	return (
		<div className="faq-composer">
			<p>Draft two FAQs from a short source. Check both answers against the text before using them.</p>
			<label>
				Source text
				<textarea ref={field} rows={7} onChange={invalidate} minLength={20} maxLength={16000} />
			</label>
			<div className="faq-actions">
				<button
					onClick={() => {
						invalidate();
						if (field.current) field.current.value = sample;
					}}
				>
					Load museum example
				</button>
				{busy ? (
					<button
						onClick={() => {
							invalidate();
							setError("Canceled. A dispatched request may still incur charges.");
						}}
					>
						Cancel
					</button>
				) : (
					!review && (
						<button className="faq-primary" onClick={() => request()}>
							Review FAQ request
						</button>
					)
				)}
			</div>
			{busy && <p role="status">Working…</p>}
			{error && <p role="alert">{error}</p>}
			{review && (
				<section>
					<h2>Review external processing</h2>
					<p>
						{review.provider} · {review.model} · {review.transport} · {review.gateway ?? "Direct"}
					</p>
					<p>{review.processingNotice}</p>
					{review.gateway && (
						<p>
							Studio requests no Gateway logging or caching. Check host exports and provider billing records
							separately.
						</p>
					)}
					<p>{review.instructions}</p>
					<pre tabIndex={0}>{JSON.stringify(review.input, null, 2)}</pre>
					<details>
						<summary>Output schema</summary>
						<pre tabIndex={0}>{JSON.stringify(review.schema, null, 2)}</pre>
					</details>
					<p>
						Confirmation sends this source for processing and can incur charges. Review expires in five minutes.
					</p>
					<div className="faq-actions">
						<button className="faq-primary" onClick={() => request(review)}>
							Generate FAQs
						</button>
						<button onClick={invalidate}>Cancel review</button>
					</div>
				</section>
			)}
			{result && (
				<section aria-live="polite">
					<h2>Proposed FAQs</h2>
					{result.items.map(({ question, answer }, index) => (
						<div key={index}>
							<h3>{question}</h3>
							<p>{answer}</p>
						</div>
					))}
				</section>
			)}
		</div>
	);
}

function FaqPage() {
	const [identity, setIdentity] = React.useState("");
	const [error, setError] = React.useState("");
	React.useEffect(() => {
		let current: AbortController | undefined;
		async function check() {
			current?.abort();
			current = new AbortController();
			const { signal } = current;
			try {
				const response = await apiFetch("/_emdash/api/plugins/model-studio/playground", {
					signal,
					cache: "no-store",
					redirect: "error",
					mode: "same-origin",
				});
				const { data } = await response.json();
				if (signal.aborted) return;
				if (!response.ok || !data?.allowed?.includes(name) || !data.identity) throw new Error();
				setIdentity(data.identity);
				setError("");
			} catch {
				if (!signal.aborted) {
					setIdentity("");
					setError("Ask an administrator to register the FAQ ability in Model Studio and check your access.");
				}
			}
		}
		void check();
		const revoke = () => {
			current?.abort();
			setIdentity("");
			setError("Sign in again or ask an administrator to check FAQ access.");
		};
		window.addEventListener("model-studio:access-lost", revoke);
		window.addEventListener("focus", check);
		return () => {
			current?.abort();
			window.removeEventListener("model-studio:access-lost", revoke);
			window.removeEventListener("focus", check);
		};
	}, []);
	return (
		<div className="writing-faq">
			<h1>FAQ drafts</h1>
			{error ? (
				<p role="alert">{error}</p>
			) : identity ? (
				<Composer key={identity} />
			) : (
				<p role="status">Checking access…</p>
			)}
		</div>
	);
}

export const pages = { "/faq": FaqPage };
