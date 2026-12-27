import * as React from "react";
import { clientError, hold, studioRequest } from "./studio-request.mjs";
import { Review } from "./review.jsx";
import { explainFailure } from "./run-words.mjs";
import { aiState } from "./status-words.mjs";
import { useStatus, useStudio } from "./studio-state.jsx";
import { Confirm, Failure, To, Waiting } from "./studio-ui.jsx";

const day = 24 * 60 * 60 * 1000;
const settings = { view: "settings", page: "ai" };

// Why this waits for a save, by what the save will do.
const saveFirst = {
	resumes: "Saving your changes turns shared AI back on, without a new test.",
	off: "Save your changes first.",
	test: "Save your changes first. Then you can test the model your plugins will share.",
};

// Testing a model and turning it on stay two separate decisions, with one provider or another.
export function SharedAI({ onReady, onClose, home = false, waiting = false }) {
	const { ai, errors, put, refresh } = useStatus("ai");
	const { extras } = useStudio();
	const [review, setReview] = React.useState(null);
	const [models, setModels] = React.useState(null);
	const [choice, setChoice] = React.useState("");
	const [choosing, setChoosing] = React.useState(false);
	const [asking, setAsking] = React.useState(false);
	const [error, setError] = React.useState(null);
	const [busy, setBusy] = React.useState("");
	const pending = React.useRef(null);
	const begun = React.useRef(false);
	const state = aiState(ai, errors.ai);

	// `seen` is the version on screen. The server refuses a decision about anything newer, so nobody can
	// approve what another administrator changed. Without one, start from what's stored now.
	// `settled` recognizes a step that did finish, even though its answer never arrived.
	// `sends` marks the one step whose request may already have gone out when it fails.
	async function run(label, work, { seen, settled, sends } = {}) {
		if (pending.current) return;
		const { signal } = (pending.current = new AbortController());
		// A step can take several requests. If access can't be checked in between, the rest don't go out.
		const since = hold.mark();
		const read = () => studioRequest("connections", undefined, signal);
		const post = (op, { revision }, args) =>
			studioRequest("connections/" + op, { revision, ...args }, signal, since);
		setBusy(label);
		setError(null);
		setReview(null);
		let next;
		try {
			next = await work(post, seen ?? (await read()));
			if (signal.aborted) return;
			put("ai", next.status);
			setReview(next.review ? { ...next.review, revision: next.status.revision } : null);
		} catch (e) {
			if (signal.aborted) return;
			const latest = await read().catch(() => null);
			if (signal.aborted) return;
			if (latest) put("ai", latest);
			if (latest && settled?.(latest)) next = { status: latest };
			else setError({ cause: e, sends });
		}
		if (signal.aborted) return;
		pending.current = null;
		setBusy("");
		return next;
	}
	React.useEffect(
		() => () => {
			pending.current?.abort();
			pending.current = null;
			begun.current = false;
		},
		[],
	);
	// Selecting again also takes over a setup that another administrator left unfinished, and throws away any
	// test they've passed. So this goes ahead only while what's stored is still what's on screen.
	async function prepare(model) {
		const done = await run(
			"Getting the test ready",
			async (post, status) => {
				if (["revision", "candidate", "defaultModel"].some((key) => status[key] !== ai[key]))
					throw clientError("REVIEW_CHANGED", "Shared AI changed.");
				const enabled = status.enabled ? status : await post("enable", status);
				const selected = await post("select", enabled, { model: model ?? enabled.candidate ?? enabled.defaultModel });
				return { status: selected, review: await post("review", selected) };
			},
			// This person's own test may have passed since, or someone turned it on. Then there's nothing left to test.
			{ settled: (latest) => ["on", "tested"].includes(aiState(latest)) },
		);
		if (!done) return;
		setChoosing(false);
		setModels(null);
	}
	const find = () =>
		run("Finding models", async (post, status) => {
			const enabled = status.enabled ? status : await post("enable", status);
			const found = await post("discover", enabled);
			setModels(found);
			setChoice("");
			return { status: await studioRequest("connections", undefined, pending.current?.signal) };
		});
	const test = () =>
		run(
			"Testing the model",
			async (post, seen) => ({
				status: await post("test", seen, {
					reviewKey: review.reviewKey,
					reviewedAt: review.reviewedAt,
					confirmed: true,
				}),
			}),
			{ seen: review, settled: (latest) => latest.canActivate, sends: true },
		);
	async function turnOn() {
		const done = await run("Turning it on", async (post, seen) => ({ status: await post("activate", seen) }), {
			seen: ai,
			settled: (latest) => latest.activeModel === ai.candidate,
		});
		if (done?.status.activeModel) onReady?.();
	}
	const turnOff = () =>
		run("Turning it off", async (post, seen) => ({ status: await post("disable", seen) }), {
			seen: ai,
			settled: (latest) => !latest.enabled,
		});

	// Unsaved settings could change which model this is about, so an open approval doesn't outlive them.
	React.useEffect(() => {
		if (waiting) setReview(null);
	}, [waiting]);
	// Someone who pressed "Set up shared AI" on a tool has already asked for this step. If it would cost
	// them an earlier approval, they haven't been told that yet.
	React.useEffect(() => {
		if (home || begun.current || state !== "untested" || ai.pausedModel) return;
		begun.current = true;
		prepare();
	}, [home, state]);
	React.useEffect(() => {
		if (!home && state === "on") onReady?.();
	}, [home, state]);

	const target = ai?.candidate ?? ai?.defaultModel;
	const last = ai?.lastTest;
	const lapsed = last?.passed && last.model === ai.candidate && Date.now() - last.at >= day;
	const later = onClose && (
		<button type="button" disabled={!!busy} onClick={onClose}>
			Not now
		</button>
	);
	const testing = ["untested", "theirs", "choose"].includes(state);
	const picker = (state === "choose" || choosing) && !review;
	const eligible = models?.models.filter((item) => item.eligible) ?? [];
	const step =
		state === "tested"
			? "Step 2 of 2: turn it on for this site"
			: testing && (picker ? "Step 1 of 2: choose a model to test" : state !== "theirs" && "Step 1 of 2: test the model");
	const theirs = state === "theirs" && (
		<p>
			Another administrator tested <strong>{target}</strong>, and only they can use that test to turn it on. You can
			run your own instead. Getting it ready removes theirs, and sending it may be billed.
		</p>
	);
	const stuck = ["checking", "unreachable", "off", "missing", "attention"].includes(state);
	return (
		<section className="sp-setup sp-stack" aria-label="Shared AI">
			<div className="sp-field">
				<h3>{state === "on" ? "Shared AI is on" : home ? "Shared AI for your plugins" : "Set up shared AI"}</h3>
				{step && !waiting && <strong>{step}</strong>}
			</div>
			{state === "checking" && <Waiting label="Checking shared AI" />}
			{state === "unreachable" && (
				<>
					<Failure error={errors.ai} />
					<div>
						<button type="button" onClick={() => refresh("ai")}>
							Try again
						</button>
					</div>
				</>
			)}
			{state === "off" && (
				<p>
					AI is turned off for this whole site.{" "}
					{home ? "Turn it on above first." : <To place={settings}>Turn it on in Settings</To>}
				</p>
			)}
			{state === "missing" && (
				<p>
					{home ? (
						"This needs an AI provider in the site’s code. The advanced controls below show a developer how."
					) : (
						<>
							This site has no AI provider yet. A developer or whoever hosts the site adds one in its code.{" "}
							<To place={settings}>See what’s needed</To>
						</>
					)}
				</p>
			)}
			{state === "attention" && (
				<p>
					{ai.provider} isn’t ready to use. Whoever hosts the site can check its setup.{" "}
					{home ? "The advanced controls below say what’s missing." : <To place={settings}>See what’s missing</To>}
				</p>
			)}
			{state === "on" && (
				<>
					<p>
						<strong>{ai.activeModel}</strong> through {ai.provider}. Every registered ability, workflow and plugin on
						this site can use it.
					</p>
					<div className="sp-row">
						{home && (
							<To className="sp-button" place={{ view: "tools" }}>
								Open Tools
							</To>
						)}
						<button type="button" disabled={!!busy} onClick={() => setAsking(true)}>
							Turn off
						</button>
					</div>
				</>
			)}
			{!waiting && state === "tested" && !busy && (
				<>
					<p>
						<strong>{ai.candidate}</strong> passed its test. Once it’s on, every registered ability, workflow and
						plugin on this site can use it, and each use may be billed.
					</p>
					<p>
						Turning it on sends nothing. In Model Studio, you still approve what’s sent, each time or within limits
						you set.
					</p>
					<div className="sp-row">
						<button type="button" className="sp-primary" onClick={turnOn}>
							Turn on for this site
						</button>
						{later}
					</div>
				</>
			)}
			{waiting && <p role="status">{saveFirst[waiting]}</p>}
			{!waiting && testing && !busy && !review && (
				<>
					{ai.state === "attention" && (
						<p>Something changed since shared AI was last set up, so it needs a new test.</p>
					)}
					{lapsed && <p>The last test was more than 24 hours ago, so it needs a new one.</p>}
					{theirs}
					{picker ? (
						models ? (
							<>
								{eligible.length ? (
									<label>
										Model
										<select value={choice} onChange={(event) => setChoice(event.target.value)}>
											<option value="">Choose a model</option>
											{eligible.map((item) => (
												<option key={item.id} value={item.id}>
													{item.label}
												</option>
											))}
										</select>
									</label>
								) : (
									<p>
										{ai.provider} listed no model that these abilities can use. Whoever hosts the site can check
										the models it allows.
									</p>
								)}
								{models.completeness !== "complete" && <p>This may not be every model.</p>}
								<div className="sp-row">
									{eligible.length > 0 && (
										<button
											type="button"
											className="sp-primary"
											disabled={!choice}
											onClick={() => prepare(choice)}
										>
											Get the test ready
										</button>
									)}
									<button type="button" onClick={find}>
										Find models again
									</button>
									{later}
								</div>
							</>
						) : (
							<>
								<p>
									Your plugins will share one model from {ai.provider}. Finding models asks for a list. It sends none
									of your text.
								</p>
								<div className="sp-row">
									<button type="button" className="sp-primary" onClick={find}>
										Find models
									</button>
									{later}
								</div>
							</>
						)
					) : (
						<>
							{!theirs && (
								<p>
									Your plugins will share <strong>{target}</strong> through {ai.provider}.{" "}
									{ai.full && "It’s this site’s default model."}
								</p>
							)}
							{ai.pausedModel && (
								<p>
									<strong>{ai.pausedModel}</strong> was tested and turned on before. Getting this test ready removes
									that approval, so going back to it would need a new test, which may be billed.
								</p>
							)}
							<div className="sp-row">
								<button type="button" className={state === "theirs" ? undefined : "sp-primary"} onClick={() => prepare()}>
									{state === "theirs" ? "Run my own test" : "Set up shared AI"}
								</button>
								{!ai.full && (
									<button type="button" onClick={() => setChoosing(true)}>
										Choose another model
									</button>
								)}
								{later}
							</div>
						</>
					)}
				</>
			)}
			{stuck && later && <div>{later}</div>}
			{review && !waiting && (
				<Review
					value={review}
					title="Send a short test?"
					label="Send test"
					cancel="Not now"
					onExpire={(why) => {
						setReview(null);
						setError({ cause: new Error(why + ", so nothing was sent. Get the test ready again.") });
					}}
					onRun={test}
					onCancel={() => {
						setReview(null);
						onClose?.();
					}}
				/>
			)}
			{busy && <Waiting label={busy} />}
			{error && <SetupFailure {...error} ai={ai} kind={extras.kind} />}
			{asking && (
				<Confirm
					title="Turn off shared AI?"
					label="Turn off"
					onCancel={() => setAsking(false)}
					onConfirm={() => {
						setAsking(false);
						turnOff();
					}}
				>
					Every registered ability, workflow and plugin stops using this model at its next request.{" "}
					{extras.kind === "full" && "Model Studio’s own tools keep using AI until you turn it off for the whole site. "}
					Turning shared AI on again needs a new test, which may be billed.
				</Confirm>
			)}
		</section>
	);
}

function SetupFailure({ cause: error, sends, ai, kind }) {
	const provider = ai?.provider ?? "The AI provider";
	const other =
		kind === "full" ? "choose a different default model in Settings." : "choose a different model.";
	const advice = {
		PROVIDER_UNAVAILABLE: `${provider} couldn’t set up this model. Try again in a few minutes. If it still fails, ${other}`,
		INVALID_OUTPUT: `The model’s answer wasn’t in a form these tools can use. To fix this, ${other}`,
		INCOMPLETE: `The model stopped before it finished its answer. If it happens again, ${other}`,
		REVIEW_CHANGED: sends
			? "Shared AI changed, so this test doesn’t count. If it had already been sent, it may be billed. What’s above is up to date now."
			: "Shared AI changed while you were here, so nothing was sent or turned on. What’s above is up to date now.",
	};
	const { known, text, next } = explainFailure(error.code);
	return <Failure error={{ message: advice[error.code] ?? (known ? text + " " + next : error.message) }} />;
}
