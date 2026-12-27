import * as React from "react";
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import { hold, studioRequest } from "./studio-request.mjs";
import { useStudio } from "./studio-state.jsx";
import { To } from "./studio-ui.jsx";

// What the built-in tools remember while someone moves between tabs. It lives under the signed-in
// identity like everything else, so a different account starts with none of it.
const Full = React.createContext(null);
export const useFull = () => React.useContext(Full);
export const blankPost = { title: "", excerpt: "", body: "" };
export const blankChat = {
	question: "",
	turns: [],
	pending: "",
	error: "",
	topic: null,
	siteSource: null,
	media: null,
	retry: null,
};

// These abilities report a provider's own refusal as a 403. That's not a lost session, so they don't
// go through the shared request, which would end the visit.
export async function runAbility(name, input = {}) {
	// Reading the current theme sends and changes nothing.
	if (name !== "get-theme") await hold.passed();
	const response = await apiFetch("/_emdash/api/plugins/model-studio/abilities/studio/" + name + "/run", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return (await parseApiResponse(response)).result;
}

const idle = { busy: "", error: "", message: "" };
export function FullProvider({ children }) {
	const { ai: initial, target } = useStudio();
	const [ai, setAI] = React.useState(initial);
	const [writing, setWriting] = React.useState({ prompt: "", post: blankPost, saved: null });
	const [design, setDesign] = React.useState({ prompt: "", site: null, theme: null, page: "/" });
	const [jobs, setJobs] = React.useState({ post: idle, theme: idle });
	const [chat, setChat] = React.useState(blankChat);
	// The question on its way. Only a different account, a refusal or leaving Model Studio cancels it.
	const asking = React.useRef(null);
	React.useEffect(() => () => asking.current?.controller.abort(), []);
	// One failed check when Studio opened shouldn't turn generating off for the whole visit.
	const checkAI = React.useCallback(
		() => studioRequest("ai/status").then(setAI, () => setAI(null)),
		[],
	);
	const value = React.useMemo(() => {
		const note = (task, next) => setJobs((old) => ({ ...old, [task]: { ...old[task], error: "", message: "", ...next } }));
		return {
			ai,
			setAI,
			checkAI,
			target,
			writing,
			setWriting,
			design,
			setDesign,
			chat,
			setChat,
			asking,
			jobs,
			note,
			async perform(task, label, work) {
				setJobs((old) => ({ ...old, [task]: { ...idle, busy: label } }));
				try {
					await work();
				} catch (error) {
					note(task, { error: error.message });
				} finally {
					setJobs((old) => ({ ...old, [task]: { ...old[task], busy: "" } }));
				}
			},
		};
	}, [ai, target, writing, design, chat, jobs]);
	return <Full.Provider value={value}>{children}</Full.Provider>;
}

// What a brief is sent to, or why it can't be sent, right under its button.
export function BriefNote({ task }) {
	const { ai, checkAI } = useFull();
	const [check, setCheck] = React.useState({ busy: false, again: false });
	async function recheck() {
		setCheck({ ...check, busy: true });
		await checkAI();
		setCheck({ busy: false, again: true });
	}
	const settings = (text) => (
		<To className="text-kumo-link underline" place={{ view: "settings", page: "ai" }}>
			{text}
		</To>
	);
	return (
		<p className="text-sm text-kumo-subtle">
			{!ai ? (
				<>
					The AI connection {check.again && "still "}couldn’t be checked.{" "}
					<button type="button" className="text-kumo-link underline" disabled={check.busy} onClick={recheck}>
						{check.busy ? "Checking…" : "Check again"}
					</button>
					. You can still use the example and edit everything yourself.
				</>
			) : !ai.canManage ? (
				"Only administrators can generate with AI. You can still use the example and edit everything yourself."
			) : ai.ready ? (
				<>
					Generating sends your brief to Cloudflare Workers AI, using {ai.models[task].split("/").pop()}. It uses
					your Cloudflare account’s quota and may be billed. Leave out sensitive information.
				</>
			) : (
				<>
					{ai.enabled ? "AI isn’t connected. " : "AI is turned off for this site. "}
					{settings(ai.enabled ? "See what’s needed" : "Turn it on in Settings")}. You can still use the example and
					edit everything yourself.
				</>
			)}
		</p>
	);
}
