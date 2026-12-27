import * as React from "react";
import { Play } from "@phosphor-icons/react";
import { CodePanel } from "./code-panel.jsx";
import { Fields, focusField } from "./fields.jsx";
import { useExampleText } from "./example-text.jsx";
import { draftProblem, isFormSafe, parseDraft } from "./form.mjs";
import { canonical } from "./json.mjs";
import { workflowCode } from "./plugin-code.mjs";
import { plural } from "./status-words.mjs";
import { useDraft, useStatus } from "./studio-state.jsx";
import { Choice, Failure, json, PageHead, To, Waiting } from "./studio-ui.jsx";
import { RunReview } from "./workflow-review.jsx";
import { offlineMode, useWorkflowRun } from "./workflow-run.jsx";
import { CodeValue, Timeline } from "./workflow-timeline.jsx";
import { workflowLimits } from "./workflow-values.mjs";
import { Limits, limitsProblem, LimitsWithdrawn, useLimits } from "./workflows-page.jsx";

const here = "In this request";
const stored = "Cloudflare Workflows";
const connections = { view: "settings", page: "background" };
const submitText = { mock: "Run mock", local: "Run locally" };
const modeNames = { local: "Local", mock: "Mock", reviewed: "Review each step", unattended: "Run unattended" };

// Every execution control, with the SDK's own words. The Workflows tab has the everyday version.
export function WorkflowRunner({ manifest }) {
	const run = useWorkflowRun(manifest, "Playground");
	const { plan, raw } = run;
	const offline = offlineMode(manifest);
	const schema = manifest.input_schema;
	const { ai, background, errors, refresh } = useStatus(...(plan.durable ? ["background", "ai"] : []));
	const [view, setView] = useDraft("view:" + manifest.name, () => (isFormSafe(schema, {}) ? "Form" : "JSON"));
	const [issue, setIssue] = React.useState(null);
	const form = React.useRef();
	let value = null;
	try {
		value = parseDraft(raw);
	} catch {
		/* Keep unfinished JSON exactly as typed. */
	}
	const asForm = view === "Form" && value !== null && isFormSafe(schema, value);
	const limits = background?.policy?.grants?.find(
		(grant) => grant.workflow === manifest.name && grant.version === manifest.version,
	);
	const live = plan.durable && !!background?.target && manifest.maxCalls > 0;
	const auto = plan.mode === "unattended";
	const modes = [offline];
	if (live) modes.push("reviewed");
	if (live && background.unattended && limits) modes.push("unattended");
	// Something may have been turned off since this mode was chosen. Never request one that isn't listed.
	const withdrawn = plan.durable && !!background && !modes.includes(plan.mode);
	const lapsed = useLimits(run, { limits, known: !!background, durable: true });
	React.useEffect(() => {
		if (withdrawn) run.choose({ mode: offline, durable: true });
	}, [withdrawn]);
	const missing = plan.mode === "mock" && manifest.missingFixtures.length > 0;
	const busy = !!run.busy || run.running;
	const ready = !plan.durable || background?.ready;

	function edit(next) {
		setIssue(null);
		run.edit(next);
	}
	function changeView(next) {
		run.reset();
		setIssue(null);
		try {
			if (next === "Form" && !isFormSafe(schema, parseDraft(raw)))
				throw new Error("Use JSON for this schema or remove unknown fields.");
			setView(next);
		} catch (error) {
			run.setError(error);
		}
	}
	function submit() {
		run.reset();
		setIssue(null);
		try {
			const input = parseDraft(raw);
			const problem = draftProblem(schema, input, workflowLimits.input);
			if (problem) {
				setIssue(problem);
				focusField(form.current, problem.path);
				return;
			}
			if (auto && limitsProblem(plan.budget, limits))
				throw new Error("Enter whole numbers within the allowed call and token limits.");
			if (plan.durable) run.prepare(input);
			else run.test(input);
		} catch (error) {
			run.setError(error);
		}
	}
	const { trace } = run.latest ?? {};
	let against = null;
	try {
		against = plan.mode + canonical(parseDraft(raw));
	} catch {
		/* An unfinished draft is a changed draft. */
	}
	const stale = trace && run.latest.against !== against;
	const text = useExampleText({
		raw,
		schema,
		examples: run.examples,
		load({ input }) {
			edit(json(input));
			if (!isFormSafe(schema, input)) setView("JSON");
		},
	});
	const { code, note } = workflowCode(manifest);
	return (
		<article className="sp-stack">
			{text.question}
			<PageHead
				title={manifest.label}
				action={
					<code>
						{manifest.name} · {manifest.version}
					</code>
				}
			>
				<p>{manifest.description}</p>
				<p>
					{plural(manifest.steps.length, "step")} · Up to {plural(manifest.maxCalls, "model call")} in Live ·{" "}
					{manifest.namespace}
				</p>
			</PageHead>
			<div className="sp-columns">
				<section className="sp-panel sp-stack" aria-label="Workflow input" ref={form}>
					<div className="sp-between">
						<h3>Input</h3>
						<Choice
							label="Input editor"
							options={["Form", "JSON"]}
							value={asForm ? "Form" : "JSON"}
							onChange={changeView}
						/>
					</div>
					<fieldset className="sp-plain sp-stack" disabled={run.busy === "start" || run.running}>
						{run.examples.length > 0 && (
							<div className="sp-row">
								<small>Examples</small>
								{run.examples.map((example) => (
									<button type="button" key={example.id} onClick={() => text.use(example)}>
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
						{asForm ? (
							<Fields schema={schema} value={value} update={(next) => edit(json(next))} issue={issue} />
						) : (
							<label>
								Workflow JSON
								<textarea
									className="sp-code"
									rows={7}
									spellCheck={false}
									value={raw}
									onChange={(event) => edit(event.target.value)}
								/>
							</label>
						)}
						{issue && (
							<p role="alert" className="sp-error">
								{issue.path} · {issue.message}
							</p>
						)}
						<details>
							<summary>Workflow schemas</summary>
							<CodeValue label="Input schema" value={schema} />
							<CodeValue label="Output schema" value={manifest.output_schema} />
						</details>
						<Choice
							label="Runner"
							options={[here, stored]}
							value={plan.durable ? stored : here}
							onChange={(next) => run.choose({ mode: offline, durable: next === stored })}
						/>
						{plan.durable && !background && !errors.background && <Waiting label="Checking workflow connection" />}
						{plan.durable && errors.background && (
							<>
								<Failure error={errors.background} />
								<div>
									<button type="button" onClick={() => refresh("background")}>
										Try again
									</button>
								</div>
							</>
						)}
						{plan.durable && background && !background.ready && (
							<p>
								Turn on background runs to save progress or use live models.{" "}
								<To place={connections}>Open background runs</To>
							</p>
						)}
						{ready && plan.durable && (
							<label>
								Execution mode
								<select
									value={plan.mode}
									onChange={(event) =>
										run.choose({
											mode: event.target.value,
											durable: true,
											...(event.target.value === "unattended" && { budget: { ...limits.budget } }),
										})
									}
								>
									{modes.map((mode) => (
										<option key={mode} value={mode}>
											{modeNames[mode]}
										</option>
									))}
								</select>
							</label>
						)}
						{ready && plan.durable && !live && manifest.maxCalls > 0 && (
							<p>
								{ai?.activeModel ? (
									<>
										Background runs can’t use the approved model yet. <To place={connections}>See what’s needed</To>
									</>
								) : (
									<>
										Live needs an approved model. <To place={{ view: "settings", page: "ai" }}>Open shared AI</To>
									</>
								)}
							</p>
						)}
						{lapsed && <LimitsWithdrawn />}
						{ready && auto && limits && plan.budget && (
							<>
								<p>Work continues after this tab closes. These limits apply to one run.</p>
								<Limits
									labels={["Model calls", "Output tokens"]}
									limits={limits}
									budget={plan.budget}
									onChange={(budget) => run.choose({ mode: "unattended", durable: true, budget })}
								/>
							</>
						)}
						{missing && (
							<p role="alert">
								No named fixture for {manifest.missingFixtures.join(", ")}. Add one to enable Mock.
							</p>
						)}
						{ready && (
							<small>
								{plan.durable
									? "Review saves a receipt for five minutes. Starting stores run content for up to 24 hours."
									: plan.mode === "mock"
										? "Local steps run here. Model steps use named fixtures. No inference."
										: "This runs here, on your site. No inference."}
							</small>
						)}
					</fieldset>
					<Failure error={run.error}>{run.error?.code && <> · {run.error.code}</>}</Failure>
					{run.uncertain && (
						<div className="sp-stack">
							<p>
								Check <To place={{ view: "runs" }}>Runs</To> or recover the same start using its original receipt.
							</p>
							<div>
								<button type="button" disabled={busy} onClick={() => run.start(true)}>
									Recover start
								</button>
							</div>
						</div>
					)}
					{!run.review && !run.uncertain && ready && (
						<div className="sp-row">
							<button
								type="button"
								className="sp-primary"
								disabled={busy || missing || withdrawn}
								onClick={submit}
							>
								<Play weight="fill" aria-hidden="true" />
								{plan.durable ? "Review run" : submitText[plan.mode]}
							</button>
							{busy && <Waiting label={run.running ? "Running" : "Preparing"} />}
						</div>
					)}
				</section>
				<div className="sp-stack">
					{run.review && (
						<RunReview
							detailed
							manifest={manifest}
							review={run.review}
							busy={busy}
							dismiss={run.reset}
							confirm={() => run.start()}
							expire={run.expire}
						/>
					)}
					{stale && <p role="status">Earlier result · Input or mode changed</p>}
					{run.latest?.state === "failed" && !trace && (
						<Failure error={run.latest.error}> · {run.latest.error.code}</Failure>
					)}
					<Timeline manifest={manifest} trace={trace} />
					<CodePanel typescript={code} note={note} />
				</div>
			</div>
		</article>
	);
}
