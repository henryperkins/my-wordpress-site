import * as React from "react";
import { studioRequest } from "./studio-request.mjs";
import { clearFinished, closeEntry, dropEntry, openEntry } from "./visit-log.mjs";
import { workflowRequest } from "./workflow-client.mjs";

// Everything here lives under one signed-in identity. Replacing that identity replaces all of it.
const Studio = React.createContext(null);
const Visit = React.createContext(null);
const Status = React.createContext(null);

export const StudioProvider = Studio.Provider;
export const useStudio = () => React.useContext(Studio);
export const useVisit = () => React.useContext(Visit);

// Read what's needed when a screen opens. Only administrators may ask: a refusal would end the session.
export function useStatus(...parts) {
	const status = React.useContext(Status);
	const { refresh } = status;
	const wanted = parts.join();
	React.useEffect(() => {
		for (const part of wanted.split(",").filter(Boolean)) refresh(part);
	}, [refresh, wanted]);
	return status;
}

const readers = {
	ai: (signal) => studioRequest("connections", undefined, signal),
	background: (signal) => workflowRequest("connection", undefined, signal),
	workflows: async (signal) => (await workflowRequest("catalog", undefined, signal)).items,
};

export function StatusProvider({ children }) {
	const { access } = useStudio();
	const readable = access.canManage && access.sdk;
	const [state, setState] = React.useState({});
	const pending = React.useRef({});
	const put = React.useCallback((part, data) => {
		pending.current[part]?.abort();
		delete pending.current[part];
		setState((old) => ({ ...old, [part]: data, errors: { ...old.errors, [part]: null } }));
	}, []);
	const refresh = React.useCallback(
		async (part) => {
			if (!readable) return;
			pending.current[part]?.abort();
			const { signal } = (pending.current[part] = new AbortController());
			try {
				const data = await readers[part](signal);
				if (!signal.aborted) put(part, data);
			} catch (error) {
				if (signal.aborted) return;
				// Someone may have turned something off since. Don't keep saying what couldn't be confirmed.
				// The workflow catalog only changes when the site is deployed, so an open one can stay.
				setState((old) => ({
					...old,
					[part]: part === "workflows" ? old[part] : undefined,
					errors: { ...old.errors, [part]: error },
				}));
			}
		},
		[readable, put],
	);
	React.useEffect(
		() => () => {
			for (const controller of Object.values(pending.current)) controller.abort();
		},
		[],
	);
	const value = React.useMemo(
		() => ({ ...state, errors: state.errors ?? {}, refresh, put }),
		[state, refresh, put],
	);
	return <Status.Provider value={value}>{children}</Status.Provider>;
}

const reduce = (list, action) =>
	action.type === "open"
		? openEntry(list, action.entry)
		: action.type === "close"
			? closeEntry(list, action.id, action.outcome)
			: action.type === "drop"
				? dropEntry(list, action.id)
				: clearFinished(list);

// Keep only what a person can read about a failure. A response may carry more.
const describe = (error) => ({
	code: error?.code ?? "REQUEST_FAILED",
	message: error?.message ?? "Studio could not complete this request.",
	path: error?.details?.path,
	stages: error?.details?.stages,
	runId: error?.details?.runId,
});

export function VisitProvider({ children }) {
	const [runs, dispatch] = React.useReducer(reduce, []);
	const drafts = React.useRef(new Map());
	const active = React.useRef(new Map());
	const next = React.useRef(0);
	// The run belongs to the visit, not to the screen that started it, so opening another tab
	// doesn't throw away an answer that may already have been paid for.
	const start = React.useCallback((entry, work) => {
		const id = "visit-" + ++next.current;
		const controller = new AbortController();
		const { signal } = controller;
		active.current.set(id, controller);
		dispatch({ type: "open", entry: { ...entry, id } });
		const finish = (outcome) => {
			active.current.delete(id);
			if (!signal.aborted) dispatch({ type: "close", id, outcome });
			return signal.aborted ? null : outcome;
		};
		const done = Promise.resolve()
			.then(() => work(signal))
			.then(
				(outcome) => finish({ state: "succeeded", ...outcome }),
				(error) => finish({ state: "failed", error: describe(error) }),
			);
		return { id, done };
	}, []);
	const cancel = React.useCallback((id) => {
		active.current.get(id)?.abort();
		active.current.delete(id);
		dispatch({ type: "close", id, outcome: { state: "canceled" } });
	}, []);
	const drop = React.useCallback((id) => {
		active.current.get(id)?.abort();
		active.current.delete(id);
		dispatch({ type: "drop", id });
	}, []);
	const clear = React.useCallback(() => dispatch({ type: "clear" }), []);
	React.useEffect(
		() => () => {
			for (const controller of active.current.values()) controller.abort();
		},
		[],
	);
	const value = React.useMemo(
		() => ({ runs, start, cancel, drop, clear, drafts: drafts.current }),
		[runs, start, cancel, drop, clear],
	);
	return <Visit.Provider value={value}>{children}</Visit.Provider>;
}

// Only the run's reference travels between screens. Its text is read from the server each time. Each
// one gets a label of its own, so Back returns to the run that was open, not the last one opened.
export function useOpenRun() {
	const { drafts } = useVisit();
	const { go } = useStudio();
	return (run) => {
		const opened = crypto.randomUUID();
		drafts.set("run:" + opened, run);
		go({ view: "runs", page: "run", opened });
	};
}

// What someone typed, kept in memory while they move between tabs.
export function useDraft(key, initial) {
	const { drafts } = useVisit();
	const [value, set] = React.useState(() =>
		drafts.has(key) ? drafts.get(key) : typeof initial === "function" ? initial() : initial,
	);
	React.useEffect(() => {
		drafts.set(key, value);
	}, [drafts, key, value]);
	return [value, set];
}
