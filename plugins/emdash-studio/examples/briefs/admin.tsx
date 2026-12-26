import * as React from "react";
import type { brief } from "./studio.mjs";
import type { WorkflowOutput } from "emdash-studio/workflows";
import { bindWorkflow, type StartReview, type Summary } from "emdash-studio/workflows/client";
const connect = () =>
	bindWorkflow<typeof brief>("briefs/faq-brief", { workflowProtocol: 1, version: "1.0.0" });

function Briefs() {
	const [flow] = React.useState(connect);
	const [text, setText] = React.useState("The museum opens at noon. Entry costs five dollars.");
	const [review, setReview] = React.useState<StartReview<typeof brief>>();
	const [result, setResult] = React.useState<WorkflowOutput<typeof brief>>();
	const [runs, setRuns] = React.useState<Summary[]>([]);
	const [notice, setNotice] = React.useState("");
	const [busy, setBusy] = React.useState(false);
	const revision = React.useRef(0);
	function clear() {
		flow.invalidate();
		revision.current++;
		setBusy(false);
		setReview(undefined);
		setNotice("");
		setResult(undefined);
	}
	React.useEffect(() => {
		function revoke() {
			clear();
			setText("");
			setRuns([]);
		}
		window.addEventListener("model-studio:access-lost", revoke);
		window.addEventListener("pagehide", revoke);
		window.addEventListener("blur", revoke);
		return () => {
			revision.current++;
			flow.invalidate();
			window.removeEventListener("model-studio:access-lost", revoke);
			window.removeEventListener("pagehide", revoke);
			window.removeEventListener("blur", revoke);
		};
	}, [flow]);
	async function run(action: "preview" | "review" | "start" | "list" | "open", id?: string) {
		const current = ++revision.current;
		setBusy(true);
		setNotice("");
		setResult(undefined);
		setReview(undefined);
		const draft = { input: { text }, mode: "mock" as const };
		try {
			if (action === "preview") {
				const trace = await flow.preview(draft.input, { mode: "mock" });
				if (current !== revision.current) return;
				if (trace.ok) setResult(trace.result);
				else setNotice(trace.error.code);
			} else if (action === "review") {
				const consent = await flow.reviewStart(draft, crypto.randomUUID());
				if (current === revision.current) setReview(consent);
			} else if (action === "open" && id) {
				const status = await flow.status(id);
				if (current !== revision.current) return;
				if (status.state !== "succeeded") {
					setNotice("Run status · " + status.state);
					return;
				}
				const detail = await flow.detail(id);
				if (current !== revision.current) return;
				if (!detail.redacted && detail.result) setResult(detail.result);
				else setNotice("Content unavailable.");
			} else {
				if (action === "start" && review) await flow.start(review, draft);
				if (current !== revision.current) return;
				const page = await flow.list();
				if (current === revision.current) {
					const items = page.items.filter((item) => item.mode === "mock");
					setRuns(items);
					setNotice(items.length ? "Choose a run to check its progress." : "No recent mock runs.");
				}
			}
		} catch {
			if (current === revision.current)
				setNotice("Check access and the workflow connection in Model Studio.");
		} finally {
			if (current === revision.current) setBusy(false);
		}
	}
	return (
		<section>
			<h1>FAQ briefs</h1>
			<p>Test the workflow with the museum fixture. The two answers are examples for any passage.</p>
			<label>
				Source text
				<textarea
					rows={5}
					value={text}
					onChange={(e) => {
						clear();
						setText(e.target.value);
					}}
				/>
			</label>
			<div>
				<button disabled={busy} onClick={() => run("preview")}>
					Preview offline
				</button>
				<button disabled={busy} onClick={() => run("review")}>
					Review stored mock
				</button>
				<button disabled={busy} onClick={() => run("list")}>
					My recent mock runs
				</button>
			</div>
			{review && (
				<div>
					<p>{review.storageNotice}</p>
					<pre style={{ whiteSpace: "pre-wrap" }}>{review.input.text}</pre>
					<p>Storage and workflow execution may incur charges. This run uses no inference.</p>
					<button disabled={busy} onClick={() => run("start")}>
						Start stored mock
					</button>
					<button onClick={clear}>Cancel</button>
				</div>
			)}
			<p role="status">{busy ? "Working…" : notice}</p>
			<ul>
				{runs.map((item) => (
					<li key={item.runId}>
						<button disabled={busy} onClick={() => run("open", item.runId)}>
							Open {new Date(item.created).toLocaleString()} · {item.state}
						</button>
					</li>
				))}
			</ul>
			{result && (
				<>
					<h2>Brief</h2>
					<p>
						{result.sourceWords} source words · {result.answerWords} answer words
					</p>
					{result.faqs ? (
						result.faqs.items.map(({ question, answer }, i) => (
							<div key={i}>
								<h3>{question}</h3>
								<p>{answer}</p>
							</div>
						))
					) : (
						<p>Fewer than eight words. No FAQs needed.</p>
					)}
				</>
			)}
		</section>
	);
}
export const pages = { "/briefs": Briefs };
