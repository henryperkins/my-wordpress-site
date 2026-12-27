import * as React from "react";
import { ArrowRight, ArrowsClockwise, Cloud, Desktop, SlidersHorizontal } from "@phosphor-icons/react";
import { hold, studioRequest } from "./studio-request.mjs";
import { ProviderSetup } from "./build-guide.jsx";
import { Review } from "./review.jsx";
import { useStatus, useStudio } from "./studio-state.jsx";
import { Choice, Failure, Waiting, titleCase } from "./studio-ui.jsx";

const services = {
	"workers-ai": "Workers AI",
	"ai-gateway": "AI Gateway",
	"ai-search": "AI Search",
	catalog: "Model search",
	schema: "Model schemas",
};
const remedies = {
	"public-schema":
		"Cloudflare publishes these for each model. The lookup sends only the model’s name, never a prompt or credential.",
	"configuration-invalid": "Select one transport and check host tuning.",
	"binding-missing": "Add an AI binding to the Worker, deploy it, then recheck.",
	"binding-incompatible": "Check that the host supplied a Workers AI binding with a run method.",
	"rest-incomplete": "Set the account ID and API token on the server, then restart the host.",
	"gateway-required": "Ask the host to configure the required Gateway.",
	"gateway-invalid": "Supply an existing, named Gateway on a Worker binding.",
	"inspection-unavailable": "Inspection unavailable. Test the provider explicitly.",
	"inspection-failed": "Ask the host to check its inspection hook and recheck.",
	"presence-only": "Outside Studio Release 1.",
	disabled: "The host disabled this service.",
	unsupported: "This route is unavailable on the configured transport.",
};
const pendingLabels = {
	discover: "Finding models",
	select: "Checking model",
	review: "Preparing review",
	test: "Testing model",
	activate: "Activating",
	disable: "Disabling",
	disconnect: "Disconnecting",
	recheck: "Checking setup",
};

function Detection({ status }) {
	const { extras } = useStudio();
	const binding = !status || !status.provider || status.inspection.transport === "binding";
	// Another provider brings its own setup. Cloudflare's steps would only send its owner the wrong way.
	const cloudflare = !status?.provider || status.inspection.services.some((row) => row.id === "workers-ai");
	return (
		<div className="sp-stack">
			{status?.inspection.services.map((row) => (
				<div className="sp-service" key={row.id}>
					<div className="sp-between">
						<strong>{services[row.id] ?? status.provider}</strong>
						<span className="sp-tag">
							{row.status === "detected" && (row.id === "ai-gateway" || status.inspection.transport === "rest")
								? "Configured"
								: row.reason === "public-schema"
									? "Using public copy"
									: titleCase(row.status)}
						</span>
					</div>
					{row.reason && <p>{remedies[row.reason]}</p>}
				</div>
			))}
			{status?.full && (
				<p>
					The settings above also apply. Workers AI must be on there, and its default model is the one used here.
				</p>
			)}
			{status && !status.ready && !status.switchedOff && (
				<div className="sp-stack">
					<h3>Set up the server connection</h3>
					{!cloudflare && (
						<p>
							The site’s code supplies {status.provider}. Check its configuration there, then recheck here.
						</p>
					)}
					{cloudflare && (
						<>
							<ProviderSetup
								kind={extras.kind}
								only={status?.provider ? (binding ? "binding" : "rest") : undefined}
							/>
							<p className="sp-row">
								{binding && (
									<a
										href="https://developers.cloudflare.com/workers-ai/configuration/bindings/"
										rel="noreferrer"
										target="_blank"
									>
										Worker binding guide
									</a>
								)}
								{(!status?.provider || !binding) && (
									<a
										href="https://developers.cloudflare.com/workers-ai/get-started/rest-api/"
										rel="noreferrer"
										target="_blank"
									>
										REST setup guide
									</a>
								)}
							</p>
						</>
					)}
					<p>Keep credentials on the server. Recheck after the host changes.</p>
				</div>
			)}
		</div>
	);
}

function Overview({ status, advanced }) {
	const last = status.lastTest;
	return (
		<dl className="sp-properties">
			<dt>Connection</dt>
			<dd>{titleCase(status.state)}</dd>
			<dt>Route</dt>
			<dd>
				{status.inspection.transport} · {status.gateway ?? "Direct"}
			</dd>
			<dt>Active model</dt>
			<dd>{status.activeModel ?? "None"}</dd>
			<dt>Candidate</dt>
			<dd>{status.candidate ?? "None"}</dd>
			<dt>Last test</dt>
			<dd>
				{last
					? (last.passed ? "Passed" : "Failed") + " · " + last.model + " · " + new Date(last.at).toLocaleString()
					: "Untested"}
			</dd>
			{advanced && (
				<>
					<dt>Revision</dt>
					<dd>{status.configRevision ?? "Unavailable"}</dd>
					<dt>Default</dt>
					<dd>{status.defaultModel ?? "No preference"}</dd>
					<dt>Host quota</dt>
					<dd>{status.quota ? "Configured" : "No host policy"}</dd>
					<dt>Run events</dt>
					<dd>{status.diagnostics ? "Host receives redacted events" : "Off"}</dd>
				</>
			)}
		</dl>
	);
}

// Every connection control the SDK has, for whoever set the site up. The steps above this panel cover
// the usual path, and both use the same requests.
export function ConnectionPanel() {
	const { ai: status, errors, put } = useStatus();
	const { items, access, go } = useStudio();
	const [mode, setMode] = React.useState("Connection");
	const setStatus = (next) => put("ai", next);
	const external = items.find(
		(item) => item.playground && item.kind === "model" && access.allowed.includes(item.name),
	);
	const local = items.find(
		(item) => item.playground && item.kind === "local" && access.allowed.includes(item.name),
	);
	const open = (item) => go({ view: "playground", ability: item?.name });
	const [review, setReview] = React.useState(null);
	const [catalog, setCatalog] = React.useState(null);
	const [model, setModel] = React.useState("");
	const [confirm, setConfirm] = React.useState("");
	const [error, setError] = React.useState(null);
	const [busy, setBusy] = React.useState("");
	const pending = React.useRef();
	const advanced = mode === "Advanced";
	const suggested = catalog?.models.find((item) => item.id === status?.defaultModel && item.eligible);
	const eligible = catalog?.models.filter((item) => item.eligible) ?? [];
	React.useEffect(
		() => () => {
			pending.current?.abort();
		},
		[],
	);
	function cancel() {
		pending.current?.abort();
		pending.current = null;
		setBusy("");
		setReview(null);
		setConfirm("");
	}
	async function action(operation, params = {}) {
		if (pending.current) return;
		const controller = new AbortController();
		pending.current = controller;
		const { signal } = controller;
		setBusy(operation);
		setError(null);
		setReview(null);
		setConfirm("");
		const since = hold.mark();
		const post = (op, revision, args = {}) =>
			studioRequest("connections/" + op, { revision, ...args }, signal, since);
		const current = () => studioRequest("connections", undefined, signal);
		try {
			if (operation === "discover") {
				setCatalog(null);
				setModel("");
				const next = status.enabled ? status : await post("enable", status.revision);
				if (signal.aborted) return;
				setStatus(next);
				const found = await post("discover", next.revision);
				const fresh = await current();
				if (signal.aborted) return;
				setStatus(fresh);
				if (found.revision !== fresh.revision) throw new Error("Settings changed. Find models again.");
				setCatalog(found);
			} else {
				const next = await (operation === "recheck" ? current() : post(operation, status.revision, params));
				if (signal.aborted) return;
				if (operation === "review") setReview(next);
				else {
					setStatus(next);
					setCatalog(null);
					setModel("");
				}
			}
		} catch (e) {
			if (signal.aborted) return;
			setCatalog(null);
			setError(new Error(pendingLabels[operation] + " failed. " + e.message));
			try {
				const next = await current();
				if (!signal.aborted) setStatus(next);
			} catch {
				/* Recheck is always available. */
			}
		} finally {
			if (!signal.aborted) {
				pending.current = null;
				setBusy("");
			}
		}
	}
	return (
		<section className="sp-stack" aria-label="Advanced connection controls">
			<div>
				<Choice
					label="Setup mode"
					options={["Local", "Connection", "Advanced"]}
					value={mode}
					onChange={(next) => {
						cancel();
						setMode(next);
					}}
				/>
			</div>
			{mode === "Local" ? (
				<div className="sp-setup-columns">
					<section className="sp-panel sp-stack">
						<Desktop size={25} />
						<h3>Try an ability locally</h3>
						<p>Run a local computation or inspect a bundled example. No account or API key needed.</p>
						<p>No data sent to an AI service.</p>
						{status?.activeModel && <strong>Live services remain active for this site.</strong>}
						<div>
							<button className="sp-primary" onClick={() => open(local)}>
								Continue locally <ArrowRight />
							</button>
						</div>
					</section>
					<section className="sp-panel sp-stack">
						<Cloud size={25} />
						<h3>{status?.provider ?? "AI provider"}</h3>
						<p>
							{status?.provider
								? titleCase(status.state) + " · " + status.inspection.transport
								: "No provider configured"}
						</p>
						<p>Connect a shared model for all registered plugins. You can return here at any time.</p>
						<div>
							<button onClick={() => setMode("Connection")}>Check setup</button>
						</div>
					</section>
				</div>
			) : (
				<div className="sp-setup-columns">
					<section className="sp-panel sp-stack">
						<div className="sp-between">
							<h3>{status?.provider ?? "AI provider"}</h3>
							<button disabled={!!busy} onClick={() => action("recheck")}>
								<ArrowsClockwise /> Recheck
							</button>
						</div>
						<Detection status={status} />
						{status && <Overview status={status} advanced={advanced} />}
						{advanced && (
							<>
								<h3 className="sp-row">
									<SlidersHorizontal />
									Host controls
								</h3>
								<p>
									The site operator sets routing, quotas and diagnostics. Update the server configuration and its
									revision when processing policy changes. Recheck, test and approve again.
								</p>
								{status?.gateway && (
									<p>
										Gateway routing is required. Check provider retries, billing records and Logpush. Studio asks
										the Gateway to skip caching and log collection.
									</p>
								)}
							</>
						)}
						<button onClick={() => go({ view: "playground" })}>Open the Playground</button>
					</section>
					<section className="sp-panel sp-stack">
						<h3>{status?.activeModel ? "Shared model" : "Connect a model"}</h3>
						{status?.processingNotice && <p>{status.processingNotice}</p>}
						{status?.state === "attention" && (
							<p>Configuration changed or a model is unavailable. Check the route and test a current model.</p>
						)}
						{status?.ready && (
							<>
								<p>Finding models requests metadata. Tests and live generation may consume paid quota.</p>
								{status.activeModel && external && (
									<div>
										<button className="sp-primary" disabled={!!busy} onClick={() => open(external)}>
											Try in Playground <ArrowRight />
										</button>
									</div>
								)}
								{status.pausedModel && (
									<p>
										{status.pausedModel} was tested and turned on before. Connecting again removes that approval, so
										going back to it would need a new test.
									</p>
								)}
								<button disabled={!!busy} onClick={() => action("discover")}>
									{status.enabled ? "Find models" : "Connect and find models"}
								</button>
								{catalog && (
									<>
										<p>
											{catalog.completeness === "complete"
												? "Catalog loaded."
												: titleCase(catalog.completeness) + " catalog. Recheck for missing entries."}{" "}
											{eligible.length} eligible.
										</p>
										{suggested && <p>Suggested by the host for structured output · {suggested.label}</p>}
										{eligible.length ? (
											<>
												<label>
													Choose model
													<select
														value={model}
														disabled={!!busy}
														onChange={(event) => {
															setReview(null);
															setModel(event.target.value);
														}}
													>
														<option value="">Select an eligible model</option>
														{catalog.models.map((m) => (
															<option key={m.id} value={m.id} disabled={!m.eligible}>
																{m.label}
																{m.eligible ? "" : " · " + (m.status === "available" ? "Incompatible" : m.status)}
															</option>
														))}
													</select>
												</label>
												<button
													className="sp-primary"
													disabled={!model || !!busy}
													onClick={() => action("select", { model })}
												>
													Select model
												</button>
											</>
										) : (
											<p>Check structured output support, account access and the host allowlist.</p>
										)}
									</>
								)}
								{status.candidate && !review && !catalog && (
									<>
										<p>Test {status.candidate} with a fixed JSON request. No draft is included.</p>
										<button disabled={!!busy} onClick={() => action("review")}>
											{status.canActivate ? "Review retest" : "Review test"}
										</button>
										{status.canActivate && (
											<>
												<p role="status">
													Test passed. Activation makes this model available to all eligible abilities on this
													site. Live runs can incur charges.
												</p>
												<button className="sp-primary" disabled={!!busy} onClick={() => action("activate")}>
													Activate model
												</button>
											</>
										)}
									</>
								)}
								{review && (
									<Review
										value={review}
										title="Send a short test?"
										label="Run test"
										detailed
										onCancel={cancel}
										onExpire={(why) => {
											cancel();
											setError(new Error(why + ", so nothing was sent. Review the test again."));
										}}
										onRun={() =>
											action("test", {
												reviewKey: review.reviewKey,
												reviewedAt: review.reviewedAt,
												confirmed: true,
											})
										}
									/>
								)}
							</>
						)}
						{!status?.ready && (
							<p>Check the server configuration to use live generation. Local runs remain available.</p>
						)}
						{busy && (
							<Waiting
								label={pendingLabels[busy]}
								onCancel={() => {
									cancel();
									setError(new Error("Canceled. Usage may still be billed. Recheck for saved changes."));
								}}
							/>
						)}
						{status?.revision && !confirm && (
							<div className="sp-row">
								{(status.enabled || status.state === "attention") && (
									<button
										disabled={!!busy}
										onClick={() => {
											cancel();
											setConfirm("disable");
										}}
									>
										Disable SDK services
									</button>
								)}
								<button
									disabled={!!busy}
									onClick={() => {
										cancel();
										setConfirm("disconnect");
									}}
								>
									Disconnect
								</button>
							</div>
						)}
						{confirm && (
							<div className="sp-stack">
								<p>
									Stop new SDK requests and revoke approvals for this site.
									{confirm === "disconnect" ? " Clear selection and test history." : ""} The host keeps its
									credentials, resources and legacy services.
								</p>
								<div className="sp-row">
									<button className="sp-danger" onClick={() => action(confirm)}>
										Confirm {confirm}
									</button>
									<button onClick={cancel}>Cancel</button>
								</div>
							</div>
						)}
					</section>
				</div>
			)}
			<Failure error={error ?? (status ? null : errors.ai)} />
		</section>
	);
}
