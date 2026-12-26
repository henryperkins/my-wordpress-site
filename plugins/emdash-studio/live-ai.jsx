import * as React from "react";
import { ArrowRight } from "@phosphor-icons/react";
import { studioRequest } from "./studio-request.mjs";
import { Failure, Review, Waiting } from "./studio-ui.jsx";

// Say what to do next where the server's message only names the failure.
const otherModel = " choose a different default model in the Settings tab.";
const advice = {
	PROVIDER_UNAVAILABLE:
		"Cloudflare AI couldn’t set up this model. Try again in a few minutes. If it still fails," + otherModel,
	INVALID_OUTPUT: "The model’s answer wasn’t in a form these tools can use. To fix this," + otherModel,
	INCOMPLETE: "The model stopped before it finished its answer. If it happens again," + otherModel,
};

// The connection screen inside Model Studio. The Settings tab already decides the model there,
// so setup is one test and one switch. The complete connection controls arrive as children.
export function LiveAI({ status, setStatus, initialError, onTry, children }) {
	const [review, setReview] = React.useState(null);
	const [error, setError] = React.useState(initialError);
	const [busy, setBusy] = React.useState("");
	const pending = React.useRef();
	React.useEffect(() => () => pending.current?.abort(), []);

	async function run(label, work) {
		if (pending.current) return;
		const { signal } = (pending.current = new AbortController());
		const read = () => studioRequest("connections", undefined, signal);
		const post = (op, { revision }, args) => studioRequest("connections/" + op, { revision, ...args }, signal);
		setBusy(label);
		setError(null);
		setReview(null);
		try {
			const [next, sending = null] = await work(post, read);
			if (signal.aborted) return;
			setStatus(next);
			setReview(sending);
		} catch (e) {
			if (signal.aborted) return;
			setError(new Error(advice[e.code] ?? e.message));
			const next = await read().catch(() => null);
			if (next && !signal.aborted) setStatus(next);
		}
		if (signal.aborted) return;
		pending.current = null;
		setBusy("");
	}
	// None of these requests sends text to a model. Selecting again takes over a setup that another
	// administrator left unfinished.
	const prepare = () =>
		run("Getting the test ready", async (post) => {
			const enabled = status.enabled ? status : await post("enable", status);
			const selected = await post("select", enabled, { model: enabled.defaultModel });
			return [selected, await post("review", selected)];
		});
	const test = () =>
		run("Testing the model", async (post) => [
			await post("test", status, {
				reviewKey: review.reviewKey,
				reviewedAt: review.reviewedAt,
				confirmed: true,
			}),
		]);
	const turn = (op, label) => run(label, async (post) => [await post(op, status)]);
	const on = !!status?.activeModel;
	const tested = !on && status?.canActivate;

	return (
		<section className="sp-setup sp-stack">
			<section className="sp-panel sp-stack">
				<h2>{on ? "Live AI is on" : tested ? "The test passed" : "Live AI is off"}</h2>
				{!status ? (
					<div>
						<button disabled={!!busy} onClick={() => run("Checking", async (_, read) => [await read()])}>
							Try again
						</button>
					</div>
				) : on ? (
					<>
						<p>
							The Playground’s AI tools can now run on your own text, using <strong>{status.activeModel}</strong>.
							You see what will be sent each time before it goes.
						</p>
						<div className="sp-row">
							<button className="sp-primary" disabled={!!busy} onClick={onTry}>
								Try it <ArrowRight />
							</button>
							<button disabled={!!busy} onClick={() => turn("disable", "Turning off")}>
								Turn off
							</button>
						</div>
					</>
				) : tested ? (
					<>
						<p>
							Turn on live AI to run the Playground’s AI tools on your own text. Nothing is sent until you run
							one.
						</p>
						<div>
							<button
								className="sp-primary"
								disabled={!!busy}
								onClick={() => turn("activate", "Turning on")}
							>
								Turn on live AI
							</button>
						</div>
					</>
				) : (
					<>
						<p>
							You only need this to run the Playground’s AI tools on your own text. The samples work without it,
							and so do Post draft, Theme and Assistant.
						</p>
						{status.state === "attention" && status.ready && (
							<p>Something changed since live AI was last set up, so it needs a new test.</p>
						)}
						{status.switchedOff ? (
							<p>
								<strong>Workers AI is turned off for this site.</strong> Turn it on in the Settings tab first.
							</p>
						) : !status.ready ? (
							<p>
								<strong>This site isn’t connected to Cloudflare AI.</strong> Whoever looks after its hosting
								can use the advanced controls below.
							</p>
						) : (
							!review && (
								<>
									<p>
										Setup is one short test of your default model, <strong>{status.defaultModel}</strong>. You
										can change that model in the Settings tab.
									</p>
									<div>
										<button className="sp-primary" disabled={!!busy} onClick={prepare}>
											Set up live AI
										</button>
									</div>
									<small>{status.processingNotice}</small>
								</>
							)
						)}
						{review && <Review value={review} label="Send test" onRun={test} onCancel={() => setReview(null)} />}
					</>
				)}
				{busy && <Waiting label={busy} />}
				<Failure error={error} />
			</section>
			{children}
		</section>
	);
}
