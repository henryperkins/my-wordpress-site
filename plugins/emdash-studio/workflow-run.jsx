import * as React from "react";
import { canonical } from "./json.mjs";
import { useDraft, useOpenRun, useVisit } from "./studio-state.jsx";
import { bindWorkflow } from "./workflow-client.mjs";

export const offlineMode = (manifest) => (manifest.maxCalls ? "mock" : "local");

// One set of rules for testing and starting a workflow, shared by its page and the Playground.
// A test run belongs to the visit. A stored run belongs to the server, and opens in Runs.
export function useWorkflowRun(header, where) {
	const visit = useVisit();
	const openRun = useOpenRun();
	const [flow] = React.useState(() => bindWorkflow(header.name, header));
	const [detail, setDetail] = React.useState(null);
	const [noExamples, setNoExamples] = React.useState(false);
	const [reading, readExamples] = React.useReducer((n) => n + 1, 0);
	const [raw, setRaw] = useDraft("workflow:" + header.name, "{}");
	const [plan, setPlan] = useDraft("plan:" + where + ":" + header.name, {
		mode: offlineMode(header),
		durable: false,
	});
	const [review, setReview] = React.useState(null);
	const [error, setError] = React.useState(null);
	const [busy, setBusy] = React.useState("");
	const [uncertain, setUncertain] = React.useState(false);
	const attempt = React.useRef(0);
	const starting = React.useRef(false);
	const approved = React.useRef(null);
	const latest = visit.runs.find(
		(run) => run.kind === "workflow" && run.name === header.name && run.where === where,
	);

	function reset() {
		if (starting.current) return;
		attempt.current++;
		flow.invalidate();
		approved.current = null;
		setReview(null);
		setError(null);
		setBusy("");
		setUncertain(false);
	}
	// Examples help someone start. A run doesn't need them, so it never waits for them.
	React.useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		setNoExamples(false);
		flow
			.describe(signal)
			.then((data) => !signal.aborted && setDetail(data))
			.catch(() => !signal.aborted && setNoExamples(true));
		return () => controller.abort();
	}, [flow, reading]);
	React.useEffect(
		() => () => {
			attempt.current++;
			// Leaving doesn't take back an approval that's already on its way.
			if (!starting.current) flow.invalidate();
		},
		[flow],
	);
	const request = (input) => ({ mode: plan.mode, input, ...(plan.budget && { budget: plan.budget }) });
	return {
		header,
		examples: detail?.examples ?? [],
		noExamples,
		readExamples,
		raw,
		plan,
		review,
		error,
		setError,
		busy,
		uncertain,
		latest,
		running: latest?.state === "running",
		reset,
		expire() {
			reset();
			setError(new Error("Five minutes passed, so this approval expired and nothing was started. Review it again."));
		},
		edit(text) {
			reset();
			setRaw(text);
		},
		choose(next) {
			reset();
			setPlan({ durable: false, ...next });
		},
		test(input) {
			reset();
			const { mode } = plan;
			return visit.start(
				{
					kind: "workflow",
					name: header.name,
					version: header.version,
					label: header.label,
					origin: header.namespace,
					where,
					mode,
					input,
					against: mode + canonical(input),
				},
				async (signal) => {
					const trace = await flow.preview(input, { mode, signal });
					return { state: trace.ok ? "succeeded" : "failed", trace, error: trace.error };
				},
			);
		},
		// This prepares an approval on the server. Nothing runs, and nothing goes to AI.
		async prepare(input) {
			reset();
			const id = attempt.current;
			setBusy("review");
			try {
				approved.current = request(input);
				const value = await flow.reviewStart(approved.current, crypto.randomUUID());
				if (id === attempt.current) setReview(value);
			} catch (e) {
				if (id === attempt.current) setError(e);
			} finally {
				if (id === attempt.current) setBusy("");
			}
		},
		async start(recover = false) {
			if (starting.current || !approved.current) return;
			const id = attempt.current;
			starting.current = true;
			setBusy("start");
			setError(null);
			try {
				const run = recover
					? await flow.recoverStart(approved.current)
					: await flow.start(review, approved.current);
				if (id === attempt.current) openRun({ ...run, detailed: where === "Playground" });
			} catch (e) {
				if (id !== attempt.current) return;
				setReview(null);
				setError(e);
				// The start may have arrived. Asking again with the same receipt can't start it twice.
				setUncertain(e.code === "NETWORK_ERROR");
			} finally {
				starting.current = false;
				if (id === attempt.current) setBusy("");
			}
		},
	};
}
