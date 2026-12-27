import * as React from "react";
import { bindAbility } from "./client.mjs";
import { roomFor } from "./form.mjs";
import { canonical } from "./json.mjs";
import { studioRequest } from "./studio-request.mjs";
import { useVisit } from "./studio-state.jsx";

// Read one ability's examples and run modes, and check that the page and the server still agree.
export function useAbilityDetail(item, allowed = true) {
	const [state, setState] = React.useState({});
	const [attempt, refresh] = React.useReducer((n) => n + 1, 0);
	React.useEffect(() => {
		if (!allowed) return;
		const controller = new AbortController();
		const { signal } = controller;
		studioRequest("playground/" + item.name, undefined, signal)
			.then((detail) => {
				if (signal.aborted) return;
				if (
					["name", "protocolVersion", "contractVersion", "extensionVersion"].some(
						(field) => detail[field] !== item[field],
					)
				)
					throw new Error("The extension changed. Reload Studio.");
				setState({ detail });
			})
			.catch((error) => {
				if (!signal.aborted) setState({ error });
			});
		return () => controller.abort();
	}, [item, allowed, attempt]);
	return { ...state, refresh };
}

export const signature = (mode, value) => (["mock", "example"].includes(mode) ? "example:" + value : canonical(value));

// How large an input each kind of run can take. A live one also carries its approval.
export const inputRoom = (item, mode) =>
	roomFor(
		mode === "live"
			? {
					mode,
					confirmed: true,
					reviewedAt: Date.now(),
					reviewKey: "0".repeat(64),
					protocolVersion: item.protocolVersion,
					contractVersion: item.contractVersion,
				}
			: { mode },
	);

// One set of rules for running an ability, whichever screen it's on. Reviews stay in this component.
// Runs belong to the visit, so moving to another tab doesn't cancel one that may be billed.
export function useAbilityRun(item, where) {
	const visit = useVisit();
	const [client] = React.useState(() =>
		item.kind === "model" && item.playground ? bindAbility(item.name, item) : null,
	);
	const [review, setReview] = React.useState(null);
	const [error, setError] = React.useState(null);
	const [preparing, setPreparing] = React.useState(false);
	const [notice, setNotice] = React.useState("");
	const attempt = React.useRef(0);
	const sending = React.useRef(false);
	const latest = visit.runs.find((run) => run.kind === "ability" && run.name === item.name && run.where === where);
	const running = latest?.state === "running";

	function reset() {
		attempt.current++;
		if (!sending.current) client?.invalidate();
		setReview(null);
		setPreparing(false);
		setNotice("");
		setError(null);
	}
	React.useEffect(
		() => () => {
			attempt.current++;
			if (!sending.current) client?.invalidate();
		},
		[client],
	);
	function start(mode, input, work, extra) {
		setNotice("");
		setError(null);
		return visit.start(
			{
				kind: "ability",
				name: item.name,
				version: item.extensionVersion,
				label: item.label,
				origin: item.extensionName,
				where,
				mode,
				input,
				against: signature(mode, extra ?? input),
				ai: mode === "live" ? "real" : mode === "local" ? "none" : "saved",
			},
			async (signal) => {
				const { result, meta } = await work(signal);
				return { result, meta };
			},
		);
	}
	const post = (body) => (signal) => studioRequest("playground/" + item.name + "/run", body, signal);
	return {
		review,
		expire(why) {
			reset();
			setError(new Error(why + ", so this approval expired and nothing was sent. Review it again."));
		},
		error,
		setError,
		notice,
		setNotice,
		preparing,
		running,
		latest,
		reset,
		runLocal: (input) => start("local", input, post({ mode: "local", input })),
		runExample: (mode, example) =>
			start(mode, example.input, post({ mode, exampleId: example.id }), example.id),
		// Nothing leaves for a provider here. The server returns exactly what a send would contain.
		async prepare(input) {
			reset();
			const id = attempt.current;
			setPreparing(true);
			try {
				const value = await client.review(input);
				if (id === attempt.current) setReview(value);
			} catch (e) {
				if (id === attempt.current) setError(e);
			} finally {
				if (id === attempt.current) setPreparing(false);
			}
		},
		send(input) {
			const approved = review;
			setReview(null);
			sending.current = true;
			const run = start("live", input, async (signal) => {
				signal.addEventListener("abort", () => client.invalidate(), { once: true });
				return client.runReviewed(approved, input);
			});
			run.done.finally(() => {
				sending.current = false;
			});
			return run;
		},
		cancel() {
			if (!running) return reset();
			visit.cancel(latest.id);
			setNotice(latest.mode === "live" ? "Canceled. Usage may still be billed." : "Canceled.");
		},
	};
}
