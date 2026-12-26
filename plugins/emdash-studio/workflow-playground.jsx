import * as React from "react";
import { ClockCounterClockwise, Play, ArrowRight, TreeStructure } from "@phosphor-icons/react";
import { Fields } from "./playground.jsx";
import { Choice, Failure, json, Plain, Waiting } from "./studio-ui.jsx";
import { isFormSafe, validateDraft, parseDraft } from "./form.mjs";
import { bindWorkflow, workflowRequest } from "./workflow-client.mjs";
import { Timeline, CodeValue } from "./workflow-timeline.jsx";
import { RunReview } from "./workflow-review.jsx";
import { MyRuns, RunView } from "./workflow-runs.jsx";
import { WorkflowSetup } from "./workflow-connection.jsx";

function Draft({ manifest: header, initial, open, connections }) {
	const plain = React.useContext(Plain);
	const [now, later] = plain ? ["Run now", "Run in the background"] : ["In this request", "Cloudflare Workflows"];
	const [flow] = React.useState(() => bindWorkflow(header.name, header));
	const [manifest, setManifest] = React.useState();
	const [value, setValue] = React.useState(initial ?? {});
	const [raw, setRaw] = React.useState(json(value));
	const [asJSON, showJSON] = React.useState(!isFormSafe(header.input_schema, value));
	const [durable, setDurable] = React.useState(false);
	const offline = header.maxCalls ? "mock" : "local";
	const [mode, setMode] = React.useState(offline);
	const [connection, setConnection] = React.useState();
	const [budget, setBudget] = React.useState();
	const [review, setReview] = React.useState();
	const [trace, show] = React.useState();
	const [error, fail] = React.useState();
	const [issue, invalid] = React.useState();
	const [busy, working] = React.useState(false);
	const [uncertain, setUncertain] = React.useState(false);
	const current = React.useRef(0);
	const authorize = React.useRef(false);
	function clear() {
		if (authorize.current) return;
		current.current++;
		flow.invalidate();
		setReview(undefined);
		show(undefined);
		fail(undefined);
		invalid(undefined);
		working(false);
		setUncertain(false);
	}
	React.useEffect(() => {
		const c = new AbortController();
		flow
			.describe(c.signal)
			.then((m) => {
				if (!c.signal.aborted) setManifest(m);
			})
			.catch((e) => {
				if (!c.signal.aborted) fail(e);
			});
		return () => {
			c.abort();
			current.current++;
			flow.invalidate();
		};
	}, [flow]);
	React.useEffect(() => {
		if (!durable) return;
		const c = new AbortController();
		workflowRequest("connection", undefined, c.signal)
			.then((data) => {
				if (!c.signal.aborted) setConnection(data);
			})
			.catch((e) => {
				if (!c.signal.aborted) fail(e);
			});
		return () => c.abort();
	}, [durable]);
	React.useEffect(() => {
		if (!review || authorize.current) return;
		const t = setTimeout(
			() => {
				clear();
				fail(new Error("This review expired. Review your current draft again."));
			},
			Math.max(1, review.expires - Date.now()),
		);
		return () => clearTimeout(t);
	}, [review, busy]);
	function edit(next) {
		clear();
		setValue(next);
		setRaw(json(next));
		if (!isFormSafe(header.input_schema, next)) showJSON(true);
	}
	function switchEditor(next) {
		if (next === "JSON") {
			showJSON(true);
			clear();
			return;
		}
		try {
			const parsed = parseDraft(raw);
			if (!isFormSafe(header.input_schema, parsed))
				throw Error("Use JSON for this schema or remove unknown fields.");
			edit(parsed);
			showJSON(false);
		} catch (e) {
			fail(e);
		}
	}
	const grant =
		connection?.unattended &&
		connection.policy?.grants.find((g) => g.workflow === header.name && g.version === header.version);
	const live = durable && !!connection?.target && header.maxCalls > 0;
	const missing = mode === "mock" && header.missingFixtures.length > 0;
	function choose(next) {
		clear();
		setMode(next);
		setBudget(next === "unattended" ? { ...grant.budget } : undefined);
	}
	function runner(next) {
		if (durable === (next === later)) return;
		setDurable(!durable);
		setConnection(undefined);
		choose(offline);
	}
	async function submit(action) {
		if (busy) return;
		const id = ++current.current;
		fail(null);
		invalid(null);
		working(true);
		show(null);
		try {
			const input = asJSON ? parseDraft(raw) : value;
			const result = validateDraft(header.input_schema, input);
			if (result) {
				invalid(result);
				return;
			}
			if (
				mode === "unattended" &&
				Object.keys(minimum).some(
					(key) =>
						!Number.isSafeInteger(budget[key]) ||
						budget[key] < minimum[key] ||
						budget[key] > grant.budget[key],
				)
			)
				throw new Error("Enter whole numbers within the allowed call and token limits.");
			const draft = { mode, input, ...(mode === "unattended" ? { budget } : {}) };
			if (action === "authorize" || action === "recover") {
				authorize.current = true;
				const started =
					action === "recover" ? await flow.recoverStart(draft) : await flow.start(review, draft);
				if (id === current.current) open(started);
			} else if (durable) {
				const approval = await flow.reviewStart(draft, crypto.randomUUID());
				if (id === current.current) setReview(approval);
			} else {
				const result = await flow.preview(input, { mode });
				if (id === current.current) show(result);
			}
		} catch (e) {
			if (id === current.current) {
				setReview(undefined);
				fail(e);
				if (authorize.current && e.code === "NETWORK_ERROR") setUncertain(true);
			}
		} finally {
			if (id === current.current) {
				authorize.current = false;
				working(false);
			}
		}
	}
	if (!manifest) return error ? <Failure error={error} /> : <Waiting label="Loading workflow" />;
	const auto = mode === "unattended";
	const minimum = grant && {
		maxCalls: grant.steps.length,
		maxRequestedOutputTokens: grant.steps.reduce((n, s) => n + s.maxOutputTokens, 0),
	};
	const name = (
		<code>
			{manifest.name} · {manifest.version}
		</code>
	);
	const editor = (
		<Choice
			label="Input editor"
			options={["Form", "JSON"]}
			value={asJSON ? "JSON" : "Form"}
			onChange={switchEditor}
		/>
	);
	const schemas = (
		<details>
			<summary>Workflow schemas</summary>
			<CodeValue label="Input schema" value={manifest.input_schema} />
			<CodeValue label="Output schema" value={manifest.output_schema} />
		</details>
	);
	const place = (
		<Choice label="Runner" options={[now, later]} value={durable ? later : now} onChange={runner} />
	);
	const facts = (
		<small>
			{manifest.steps.length} {manifest.steps.length === 1 ? "step" : "steps"} · Up to {manifest.maxCalls} model{" "}
			{manifest.maxCalls === 1 ? "call" : "calls"} in Live · {manifest.namespace}
		</small>
	);
	return (
		<div className="sp-stack">
			<header className="sp-field">
				<div className="sp-between">
					<h2>{manifest.label}</h2>
					{!plain && name}
				</div>
				<p>{manifest.description}</p>
				{!plain && facts}
			</header>
			<div className="sp-columns">
				<section className="sp-panel sp-stack" aria-label="Workflow input">
					<div className="sp-between">
						<h3>Input</h3>
						{!plain && editor}
					</div>
					<fieldset className="wf-editor sp-stack" disabled={busy && authorize.current}>
						{manifest.examples.length > 0 && (
							<div className="sp-row">
								<small>{plain ? "Use sample text" : "Examples"}</small>
								{manifest.examples.map((ex) => (
									<button key={ex.id} onClick={() => edit(ex.input)}>
										{ex.label}
									</button>
								))}
							</div>
						)}
						{asJSON ? (
							<textarea
								aria-label="Workflow JSON"
								className="sp-code"
								rows={7}
								spellCheck={false}
								value={raw}
								onChange={(e) => {
									clear();
									setRaw(e.target.value);
								}}
							/>
						) : (
							<Fields schema={manifest.input_schema} value={value} update={edit} issue={issue} />
						)}
						{issue && (
							<p role="alert" className="sp-error">
								{issue.path} · {issue.message}
							</p>
						)}
						{!plain && (
							<>
								{schemas}
								<div className="wf-divider" />
								{place}
							</>
						)}
						{durable && !connection && !error && <Waiting label="Checking workflow connection" />}
						{durable && connection && !connection.ready ? (
							<div className="sp-stack">
								<p>
									{plain
										? "Background runs keep going after you close this page, and they can use live AI. They need some extra hosting setup first."
										: "Enable durable runs to save progress or use live models."}
								</p>
								<div>
									<button onClick={connections}>
										{plain ? "Open setup" : "Open Connections"}
										<ArrowRight />
									</button>
								</div>
							</div>
						) : (
							(!durable || connection?.ready) && (
								<>
									{durable && (
										<label>
											Execution mode
											<select value={mode} onChange={(e) => choose(e.target.value)}>
												{!header.maxCalls && <option value="local">Local</option>}
												<option value="mock">Mock</option>
												{live && <option value="reviewed">Review each step</option>}
												{live && grant && <option value="unattended">Run unattended</option>}
											</select>
										</label>
									)}
									{durable && !live && !!header.maxCalls && (
										<p>
											Live needs an approved model.{" "}
											<button className="sp-link" onClick={connections}>
												Open Connections
											</button>
										</p>
									)}
									{auto && (
										<div className="sp-stack">
											<p>Allow work to continue after this tab closes. These limits apply to one run.</p>
											<div className="sp-row">
												{[
													["maxCalls", "Model calls"],
													["maxRequestedOutputTokens", "Output tokens"],
												].map(([key, label]) => (
													<label key={key}>
														{label}
														<input
															type="number"
															min={minimum[key]}
															max={grant.budget[key]}
															value={budget[key]}
															onChange={(e) => {
																clear();
																setBudget({
																	...budget,
																	[key]: e.target.value === "" ? "" : e.target.valueAsNumber,
																});
															}}
														/>
														<small>
															Required {minimum[key]} · Limit {grant.budget[key]}
														</small>
													</label>
												))}
											</div>
										</div>
									)}
									{missing && (
										<p role="alert">
											No named fixture for {manifest.missingFixtures.join(", ")}. Add one to enable Mock.
										</p>
									)}
									<small>
										{durable
											? "Review saves a receipt for five minutes. Starting stores run content in D1 for up to 24 hours."
											: plain
												? mode === "mock"
													? "The AI step shows a saved answer, so nothing is sent to AI."
													: "This runs on your own site. No AI is used."
												: mode === "mock"
													? "Local steps run here. Model steps use named fixtures. No inference or saved run."
													: "This runs locally without saving anything."}
									</small>
								</>
							)
						)}
					</fieldset>
					<Failure error={error} />
					{error?.code && <code>{error.code}</code>}
					{review ? null : uncertain ? (
						<div className="sp-stack">
							<p>Check My runs or recover the same start using its original receipt.</p>
							<button onClick={() => submit("recover")}>Recover start</button>
						</div>
					) : (
						(!durable || connection?.ready) && (
							<div className="sp-row">
								<button className="sp-primary" disabled={busy || missing} onClick={() => submit("run")}>
									<Play weight="fill" />
									{durable
										? "Review run"
										: mode === "mock"
											? plain
												? "Show sample run"
												: "Run mock"
											: plain
												? "Run"
												: "Run locally"}
								</button>
								{busy && <Waiting label="Preparing" />}
							</div>
						)
					)}
					{plain && (
						<details className="sp-folded">
							<summary>More options</summary>
							<fieldset className="wf-editor sp-stack" disabled={busy && authorize.current}>
								{place}
								{editor}
								{name}
								{facts}
								{schemas}
							</fieldset>
						</details>
					)}
				</section>
				<div className="sp-stack">
					{review && (
						<RunReview
							manifest={manifest}
							review={review}
							busy={busy}
							dismiss={clear}
							confirm={() => submit("authorize")}
						/>
					)}
					<Timeline manifest={manifest} trace={trace} />
				</div>
			</div>
		</div>
	);
}

export function WorkflowPlayground({ connections }) {
	const plain = React.useContext(Plain);
	const [catalog, setCatalog] = React.useState();
	const [error, fail] = React.useState();
	const [filter, setFilter] = React.useState("");
	const [selection, select] = React.useState();
	const [run, open] = React.useState();
	const [view, choose] = React.useState("draft");
	const [initial, prefill] = React.useState();
	React.useEffect(() => {
		const c = new AbortController();
		workflowRequest("catalog", undefined, c.signal)
			.then((data) => {
				if (!c.signal.aborted) setCatalog(data.items);
			})
			.catch((e) => {
				if (!c.signal.aborted) fail(e);
			});
		return () => c.abort();
	}, []);
	function enter(item, input) {
		choose("draft");
		open(null);
		select(item);
		prefill(input);
	}
	function inspect(item) {
		prefill(undefined);
		open(item);
		choose("run");
	}
	function list() {
		open(null);
		choose("list");
	}
	const current = selection ?? catalog?.[0];
	const visible = catalog?.filter((m) =>
		(m.name + " " + m.label).toLowerCase().includes(filter.trim().toLowerCase()),
	);
	const selected = run && catalog?.find((m) => m.name === run.name && m.version === run.version);
	return (
		<section className="sp-stack wf-page" aria-label="Workflow playground">
			<div className="sp-between">
				{plain ? (
					<p>A workflow runs several tools in order and passes each answer on to the next.</p>
				) : (
					<h2>Workflow playground</h2>
				)}
				<div className="sp-row">
					{view !== "draft" && <button onClick={() => enter(current)}>New run</button>}
					<button onClick={list}>
						<ClockCounterClockwise />
						My runs
					</button>
				</div>
			</div>
			<Failure error={error} />
			{!catalog && !error ? (
				<Waiting label="Loading workflows" />
			) : view === "list" ? (
				<MyRuns open={inspect} />
			) : view === "run" ? (
				<RunView
					key={run.runId}
					initial={run}
					manifest={selected}
					edit={(input) => enter(selected, input)}
					list={list}
					connections={connections}
				/>
			) : catalog?.length ? (
				<div className="sp-workspace">
					<aside className="sp-stack">
						{(!plain || catalog.length > 6) && (
							<label>
								Find a workflow
								<input
									type="search"
									placeholder="Name or namespace"
									value={filter}
									onChange={(e) => setFilter(e.target.value)}
								/>
							</label>
						)}
						<div className="sp-group">
							{visible.map((m) => (
								<button
									key={m.name}
									aria-current={current === m ? "true" : undefined}
									onClick={() => enter(m)}
								>
									<TreeStructure />
									<span className="sp-field">
										{m.label}
										{!plain && (
											<small>
												{m.namespace} · {m.version}
											</small>
										)}
									</span>
								</button>
							))}
							{!visible.length && <p>No matching workflows.</p>}
						</div>
					</aside>
					<Draft
						key={current.name}
						manifest={current}
						initial={initial}
						open={inspect}
						connections={connections}
					/>
				</div>
			) : (
				catalog && (
					<section className="sp-panel sp-stack">
						<h2>Register a workflow</h2>
						<p>Add the definitions and explicitly allow the abilities in your native Studio entrypoint.</p>
						<pre tabIndex={0}>
							{
								"createStudio({}, {\n  extensions: [writing],\n  workflows: { definitions: [brief], pure: [countWords], models: [faq] }\n})"
							}
						</pre>
						<WorkflowSetup />
					</section>
				)
			)}
		</section>
	);
}
