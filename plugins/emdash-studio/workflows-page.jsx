import * as React from "react";
import { ArrowRight } from "@phosphor-icons/react";
import { fieldLabel, titleCase } from "./answer-text.mjs";
import { originOf } from "./catalog-view.mjs";
import { useExampleText } from "./example-text.jsx";
import { Fields, focusField } from "./fields.jsx";
import { completeDraft, draftProblem, isFormSafe, parseDraft, tooLong } from "./form.mjs";
import { canonical } from "./json.mjs";
import { inputNeeds, stepText } from "./run-words.mjs";
import { aiState, backgroundState, plural } from "./status-words.mjs";
import { useOpenRun, useStatus, useStudio } from "./studio-state.jsx";
import { AdminsOnly, Failure, json, PageHead, Properties, To, Waiting } from "./studio-ui.jsx";
import { Catalog, ToolFailure } from "./tools.jsx";
import { RunAnswer, RunFailure, WhatHappened } from "./workflow-result.jsx";
import { RunReview } from "./workflow-review.jsx";
import { offlineMode, useWorkflowRun } from "./workflow-run.jsx";
import { workflowLimits } from "./workflow-values.mjs";

const back = { place: { view: "workflows" }, label: "Workflows" };
const settings = (page) => ({ view: "settings", page });

// A workflow's name starts with a namespace, which is usually its extension's own ID.
export function workflowOrigin(flow, items) {
	const known = items.find((item) => item.extension === flow.namespace);
	return known ? originOf(known, items) : { key: flow.namespace, name: titleCase(flow.namespace) };
}

const capital = (text) => text.slice(0, 1).toUpperCase() + text.slice(1);
const facts = (flow) => plural(flow.steps.length, "step") + " · " + (flow.maxCalls ? "Uses shared AI" : "No AI");

function List({ flows }) {
	const { items } = useStudio();
	return (
		<Catalog
			noun="workflow"
			entries={flows.map((flow) => ({
				place: { view: "workflows", workflow: flow.name },
				tag: facts(flow),
				item: {
					name: flow.name,
					label: flow.label,
					description: flow.description,
					kind: flow.maxCalls ? "model" : "local",
					origin: workflowOrigin(flow, items),
				},
			}))}
		/>
	);
}

// What's possible right now, and the one thing to do about anything that isn't.
function useChoices(flow) {
	const { ai, background, errors } = useStatus("background", flow.maxCalls ? "ai" : "");
	const runner = backgroundState(background, errors.background);
	const shared = aiState(ai, errors.ai);
	const limits = background?.policy?.grants?.find(
		(grant) => grant.workflow === flow.name && grant.version === flow.version,
	);
	const blocked =
		runner !== "ready"
			? {
					page: "background",
					text:
						runner === "checking"
							? "Checking background runs…"
							: runner === "unreachable"
								? "Background runs couldn’t be checked."
								: ["missing", "unfinished"].includes(runner)
									? "Needs background runs, which aren’t set up."
									: "Needs background runs, which aren’t on.",
					action: "Open background runs",
				}
			: background.target
				? null
				: shared === "on"
					? { page: "background", text: "Background runs can’t use the shared model yet.", action: "See what’s needed" }
					: { page: "ai", text: "Needs shared AI, which isn’t on.", action: "Open shared AI" };
	return { runner, limits, blocked, known: !!background, unattended: !!background?.unattended };
}

function Option({ name, checked, disabled, onChange, title, children, blocked, extra }) {
	const id = React.useId();
	return (
		<div className="sp-option">
			<label>
				<input
					type="radio"
					name={name}
					checked={checked}
					disabled={disabled}
					onChange={onChange}
					aria-describedby={id}
				/>
				<span>{title}</span>
			</label>
			<div id={id} className="sp-field">
				<span>{children}</span>
				{blocked && (
					<span>
						<strong>{blocked.text}</strong> <To place={settings(blocked.page)}>{blocked.action}</To>
					</span>
				)}
			</div>
			{extra && <div>{extra}</div>}
		</div>
	);
}

export const leastLimits = (limits) => ({
	maxCalls: limits.steps.length,
	maxRequestedOutputTokens: limits.steps.reduce((sum, step) => sum + step.maxOutputTokens, 0),
});
export function limitsProblem(budget, limits) {
	const least = leastLimits(limits);
	return Object.keys(least).some(
		(key) => !Number.isSafeInteger(budget?.[key]) || budget[key] < least[key] || budget[key] > limits.budget[key],
	);
}

// Limits are allowed for one version of one workflow, and the site can change or withdraw them. A choice
// made before that can't start any more, so drop it and its numbers, and say so.
export function useLimits(run, { limits, known, durable }) {
	const { mode, budget } = run.plan;
	const offline = offlineMode(run.header);
	const chosen = mode === "unattended";
	const [lapsed, setLapsed] = React.useState(false);
	React.useEffect(() => {
		if (!chosen || !known) return;
		setLapsed(!limits);
		if (!limits) run.choose({ mode: offline, durable });
		else if (limitsProblem(budget, limits)) run.choose({ mode, durable, budget: { ...limits.budget } });
	}, [chosen, known, limits && canonical(limits)]);
	return lapsed && mode === offline;
}
export const LimitsWithdrawn = () => (
	<p role="status">This workflow can’t run within limits any more. Choose how to run it.</p>
);

export function Limits({ limits, budget, onChange, labels = ["AI requests", "Answer length, in tokens"] }) {
	const least = leastLimits(limits);
	return (
		<div className="sp-limits">
			{Object.keys(least).map((key, i) => {
				const [low, high] = [least[key], limits.budget[key]].map((value) => value.toLocaleString("en-US"));
				const size = key === "maxRequestedOutputTokens" ? " 1,000 tokens is about 750 words." : "";
				// With only one possible value there's nothing to type.
				if (low === high)
					return (
						<div key={key} className="sp-fixed">
							<strong>{labels[i]}</strong>
							<span>{high}</span>
							<small>Fixed for this workflow.{size}</small>
						</div>
					);
				return (
					<label key={key}>
						{labels[i]}
						<input
							type="number"
							min={least[key]}
							max={limits.budget[key]}
							value={budget[key]}
							onChange={(event) =>
								onChange({ ...budget, [key]: event.target.value === "" ? "" : event.target.valueAsNumber })
							}
						/>
						<small>
							From {low} to {high}.{size}
						</small>
					</label>
				);
			})}
		</div>
	);
}

function RunIt({ flow, run, choices }) {
	const [problem, setProblem] = React.useState(null);
	const form = React.useRef();
	const group = React.useId();
	const { plan } = run;
	const offline = offlineMode(flow);
	const schema = flow.input_schema;
	const ai = flow.maxCalls > 0;
	const testing = plan.mode === offline;
	const missing = flow.missingFixtures;
	const busy = !!run.busy || run.running;
	// An approval that's still being prepared doesn't lock the form. Editing drops it.
	const locked = run.busy === "start" || run.running;
	let draft = null;
	try {
		draft = parseDraft(run.raw);
	} catch {
		/* Unfinished JSON from the Playground stays there. */
	}
	const simple = draft !== null && isFormSafe(schema, draft);
	// A setting may have been turned off since this choice was made.
	const usable =
		plan.mode === "unattended"
			? !choices.blocked && choices.unattended && !!choices.limits
			: testing ? !plan.durable || choices.runner === "ready" : !choices.blocked;
	// Go back to an ordinary test run if background runs have gone since this one was set to be kept.
	const stranded = testing && plan.durable && !["ready", "checking"].includes(choices.runner);
	React.useEffect(() => {
		if (stranded) run.choose({ mode: offline });
	}, [stranded]);
	const lapsed = useLimits(run, choices);
	const stored = !testing || plan.durable;
	const keep = testing && choices.runner === "ready" && !missing.length && (
		<label className="sp-tick">
			<input
				type="checkbox"
				checked={plan.durable}
				onChange={(event) => run.choose({ mode: offline, durable: event.target.checked })}
			/>
			Keep it for 24 hours. This stores the text and result on your site’s hosting, which can add hosting costs.
		</label>
	);

	function edit(value) {
		setProblem(null);
		run.edit(json(value));
	}
	function submit() {
		const input = completeDraft(schema, draft);
		const issue = draftProblem(schema, input, workflowLimits.input);
		run.reset();
		setProblem(issue);
		if (issue) return focusField(form.current, issue.path);
		if (plan.mode === "unattended" && limitsProblem(plan.budget, choices.limits))
			return run.setError(new Error("Enter whole numbers inside the limits shown."));
		if (stored) run.prepare(input);
		else run.test(input);
	}
	const refused = run.latest?.state === "failed" && !run.latest.trace?.steps.length ? run.latest.error : null;
	const issue =
		problem ??
		((simple && tooLong(schema, completeDraft(schema, draft), workflowLimits.input)) ||
			(refused?.path?.length ? { path: refused.path.join("."), message: "Check this and run it again." } : null));
	const text = useExampleText({ raw: run.raw, schema, examples: run.examples, load: ({ input }) => edit(input) });
	return (
		<section className="sp-panel sp-stack" aria-label="Run it" ref={form}>
			<h3>Run it</h3>
			<fieldset className="sp-plain sp-stack" disabled={locked}>
				{simple ? (
					<Fields schema={schema} value={draft} update={edit} issue={issue} plain />
				) : (
					<p>
						This workflow takes structured input. You can give it that in the{" "}
						<To place={{ view: "playground", workflow: flow.name }}>Playground</To>.
					</p>
				)}
				{run.examples.length > 0 && simple && (
					<div className="sp-row">
						<span>Try it with an example</span>
						{run.examples.map((example) => (
							<button key={example.id} type="button" onClick={() => text.use(example)}>
								{example.label}
							</button>
						))}
					</div>
				)}
				{run.noExamples && (
					<p role="status">
						The examples couldn’t be loaded.{" "}
						<button type="button" className="sp-link" onClick={run.readExamples}>
							Try again
						</button>
					</p>
				)}
				{ai ? (
					<fieldset className="sp-options">
						<legend>How do you want to run it?</legend>
						<Option
							name={group}
							checked={testing}
							disabled={missing.length > 0}
							onChange={() => run.choose({ mode: offline })}
							title="Test run"
							extra={keep}
						>
							{missing.length
								? "Not available: " +
									missing.map((id) => "step " + (flow.steps.findIndex((step) => step.id === id) + 1)).join(" and ") +
									" has no saved example. Its developer can add one."
								: "No AI. Each AI step shows a saved example, so its answer won’t match your text. The run is listed until you leave Model Studio."}
						</Option>
						<Option
							name={group}
							checked={plan.mode === "reviewed"}
							disabled={!!choices.blocked}
							blocked={choices.blocked}
							onChange={() => run.choose({ mode: "reviewed" })}
							title="Real run, ask me each time"
						>
							Uses AI and may be billed. It pauses before each AI step until you approve what’s sent. You can close
							this page, and it’s kept for 24 hours.
						</Option>
						{choices.limits && (
							<Option
								name={group}
								checked={plan.mode === "unattended"}
								disabled={!!choices.blocked || !choices.unattended}
								blocked={
									!choices.blocked && !choices.unattended
										? { page: "background", text: "Turned off for this site.", action: "Open background runs" }
										: null
								}
								onChange={() => run.choose({ mode: "unattended", budget: { ...choices.limits.budget } })}
								title="Real run, within limits I set"
							>
								Uses AI without pausing, and may be billed. You approve the number of requests and the answer length
								once, before it starts. It’s kept for 24 hours.
							</Option>
						)}
					</fieldset>
				) : (
					<>
						<p>This runs on your site and uses no AI.</p>
						{keep}
					</>
				)}
				{lapsed && <LimitsWithdrawn />}
				{plan.mode === "unattended" && choices.limits && plan.budget && (
					<Limits
						limits={choices.limits}
						budget={plan.budget}
						onChange={(budget) => run.choose({ mode: "unattended", budget })}
					/>
				)}
			</fieldset>
			{!run.review && !run.uncertain && simple && (
				<div className="sp-row">
					<button
						type="button"
						className="sp-primary"
						disabled={busy || !usable || (ai && testing && missing.length > 0)}
						onClick={submit}
					>
						{stored ? "Review and start" : ai ? "Start test run" : "Run"}
					</button>
					{run.running && <Waiting label="Running" />}
					{run.busy === "review" && <Waiting label="Preparing your review" />}
				</div>
			)}
			{run.uncertain && (
				<div className="sp-stack">
					<p>
						The connection dropped while this was starting, so it may already be running. Look in{" "}
						<To place={{ view: "runs" }}>Runs</To>, or finish the same start. That can’t start it twice.
					</p>
					<div>
						<button type="button" disabled={busy} onClick={() => run.start(true)}>
							Finish starting
						</button>
					</div>
				</div>
			)}
			{run.error &&
				!run.uncertain &&
				(run.error.code ? <ToolFailure error={run.error} origin={flow.namespace} ai={false} /> : <Failure error={run.error} />)}
			{run.review && (
				<RunReview
					manifest={flow}
					review={run.review}
					busy={busy}
					dismiss={run.reset}
					confirm={() => run.start()}
					expire={run.expire}
				/>
			)}
			{text.question}
		</section>
	);
}

// An earlier answer steps aside while someone decides what to approve.
function LatestRun({ flow, run, choices, hidden }) {
	const openRun = useOpenRun();
	const area = React.useRef();
	const entry = run.latest;
	const shown = entry && ["succeeded", "failed"].includes(entry.state);
	React.useEffect(() => {
		if (shown) area.current?.scrollIntoView({ block: "nearest" });
	}, [entry?.id, shown]);
	if (!shown || hidden) return null;
	let input = null;
	try {
		input = completeDraft(flow.input_schema, parseDraft(run.raw));
	} catch {
		/* An unfinished draft is a changed draft. */
	}
	const stale = input === null || entry.against !== entry.mode + canonical(input);
	const { trace } = entry;
	return (
		<section className="sp-panel sp-stack" aria-label="Result" ref={area}>
			{entry.state === "failed" ? (
				<RunFailure
					manifest={trace ? flow : null}
					trace={trace}
					code={entry.error?.code}
					origin={flow.namespace}
					diagnostics="run"
				/>
			) : (
				<RunAnswer manifest={flow} trace={trace} mode={entry.mode} stale={stale} />
			)}
			{trace && <WhatHappened manifest={flow} trace={trace} />}
			<div className="sp-row">
				{flow.maxCalls > 0 && entry.state === "succeeded" && !stale && (
					<>
						{choices.blocked ? (
							<To className="sp-button" place={settings(choices.blocked.page)}>
								Set up real runs
							</To>
						) : (
							<button type="button" onClick={() => run.choose({ mode: "reviewed" })}>
								Choose a real run
							</button>
						)}
					</>
				)}
				<button type="button" className="sp-link" onClick={() => openRun({ visit: entry.id })}>
					See this run
					<ArrowRight aria-hidden="true" />
				</button>
			</div>
		</section>
	);
}

function Workflow({ flow }) {
	const { items } = useStudio();
	const run = useWorkflowRun(flow, "Workflows");
	const choices = useChoices(flow);
	const from = workflowOrigin(flow, items);
	const gives = Object.entries(flow.output_schema.properties ?? {}).map(([key, type]) => fieldLabel(key, type));
	return (
		<div className="ms-platform sp-page">
			<PageHead back={back} title={flow.label} note={from.name + " · version " + flow.version}>
				<p>{flow.description}</p>
			</PageHead>
			<Properties
				rows={[
					["When to use it", flow.whenToUse],
					["You’ll need", inputNeeds(flow.input_schema).join(". ")],
					["You’ll get", flow.outcome ?? capital(gives.join(", "))],
				]}
			/>
			<section className="sp-section">
				<h3>How it works</h3>
				<ol className="sp-flow">
					{flow.steps.map((step) => (
						<li key={step.id}>
							<div className="sp-between">
								<span>{stepText(step, items)}</span>
								<small>
									{step.kind === "model" ? "Uses shared AI" : "On your site"}
									{step.conditional && " · Only runs if needed"}
								</small>
							</div>
						</li>
					))}
				</ol>
			</section>
			<RunIt flow={flow} run={run} choices={choices} />
			<LatestRun flow={flow} run={run} choices={choices} hidden={!!run.review} />
			<p>
				Building something with this?{" "}
				<To place={{ view: "playground", workflow: flow.name }}>
					Open in the Playground
					<ArrowRight aria-hidden="true" />
				</To>
			</p>
		</div>
	);
}

export function Workflows() {
	const { place, access } = useStudio();
	const { workflows, errors, refresh } = useStatus(access.workflows ? "workflows" : "");
	const flow = workflows?.find((item) => item.name === place.workflow);
	if (flow) return <Workflow key={flow.name + flow.version} flow={flow} />;
	const lost = place.workflow && (workflows || !access.workflows) && access.canManage;
	return (
		<div className="ms-platform sp-page">
			<PageHead back={lost ? back : undefined} title={lost ? "This workflow isn’t here" : "Workflows"}>
				<p>
					{lost
						? "It may have been renamed, or it isn’t registered on this site any more."
						: "Run several tools in order. Each step passes its answer to the next."}
				</p>
			</PageHead>
			{lost ? null : !access.workflows ? (
				<div className="sp-notice sp-between">
					<p>
						{access.sdk
							? "Workflows appear here once a developer registers them."
							: "Workflows need the SDK, which a developer adds to this site’s setup."}
					</p>
					<To place={{ view: "playground", page: "build" }}>How to build one</To>
				</div>
			) : !access.canManage ? (
				<AdminsOnly>Only administrators can see and run this site’s workflows.</AdminsOnly>
			) : errors.workflows ? (
				<>
					<Failure error={errors.workflows} />
					<div>
						<button type="button" onClick={() => refresh("workflows")}>
							Try again
						</button>
					</div>
				</>
			) : workflows ? (
				<List flows={workflows} />
			) : (
				<Waiting label="Loading workflows" />
			)}
		</div>
	);
}
