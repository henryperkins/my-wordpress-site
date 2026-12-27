import * as React from "react";
import { Check, CircleDashed, HourglassMedium, Minus, WarningCircle } from "@phosphor-icons/react";
import { answerSummary } from "./answer-text.mjs";
import { Answer, Outcome } from "./answer.jsx";
import { aiUse, explainFailure, skipText, stepStates, stepText, stepWord } from "./run-words.mjs";
import { useStudio } from "./studio-state.jsx";
import { To } from "./studio-ui.jsx";

const icons = {
	passed: Check,
	fixture: Check,
	skipped: Minus,
	failed: WarningCircle,
	outcome_unknown: WarningCircle,
	waiting_review: HourglassMedium,
};

// Each step in the words people read before the run.
export function WhatHappened({ manifest, trace }) {
	const { items } = useStudio();
	return (
		<section className="sp-section" aria-label="What happened">
			<h3>What happened</h3>
			<ol className="sp-happened">
				{stepStates(manifest, trace).map(({ step, entry, status }) => {
					const Icon = icons[status] ?? CircleDashed;
					return (
						<li key={step.id} data-state={status}>
							<Icon aria-hidden="true" />
							<div className="sp-field">
								<span>{stepText(step, items)}</span>
								<small>
									{stepWord(status)}
									{status === "skipped" && ". " + skipText(step)}
								</small>
							</div>
							{entry?.output && <span>{answerSummary(step.output_schema, entry.output)}</span>}
						</li>
					);
				})}
			</ol>
		</section>
	);
}

const settingsFor = {
	BUDGET_EXCEEDED: "background",
	LIMIT_UNSUPPORTED: "background",
	DURABLE_UNAVAILABLE: "background",
	POLICY_DENIED: "ai",
	MODEL_RETIRED: "ai",
	PROVIDER_UNAVAILABLE: "ai",
	INVALID_OUTPUT: "ai",
	INCOMPLETE: "ai",
};

// Why it stopped, where, whether anything was sent, and what to do about it.
export function RunFailure({ manifest, trace, code, origin, diagnostics, children }) {
	const failed = manifest && stepStates(manifest, trace).find(({ status }) => ["failed", "outcome_unknown"].includes(status));
	// Until the steps have loaded, nothing here says whether AI was used.
	const known = !!manifest && !!trace?.steps;
	const ai = failed ? failed.step.kind === "model" && !failed.entry?.fixture : !known;
	const { text, next, code: shown } = explainFailure(code, { origin, ai, step: !!failed, diagnostics });
	const unsent = known && manifest.maxCalls > 0 && aiUse(manifest, trace) !== "real";
	const page = (ai || code !== "INVALID_OUTPUT") && settingsFor[code];
	return (
		<Outcome tone="bad" title={failed ? "Stopped at step " + (failed.index + 1) : "This didn’t finish"}>
			<span>
				{text} {next}
			</span>
			{unsent && <span>Nothing was sent to AI.</span>}
			{page && (
				<span>
					<To place={{ view: "settings", page }}>Open Settings</To>
				</span>
			)}
			{shown && <code>{shown}</code>}
			{children}
		</Outcome>
	);
}

// The answer comes first, with where it came from. Skipping one AI step doesn't mean no AI ran.
export function RunAnswer({ manifest, trace, mode, stale }) {
	const use = aiUse(manifest, trace);
	const skipped = stepStates(manifest, trace).filter(({ step, status }) => step.kind === "model" && status === "skipped");
	const without = manifest.maxCalls > 0 && use === "none";
	return (
		<>
			<Outcome
				title={stale ? "From before your changes" : mode === "mock" ? "Test run finished" : "Finished"}
				tone={stale ? "info" : "good"}
				source={without ? undefined : use === "saved" ? "test" : use}
			>
				{without && (
					<span>
						No AI was used. {skipped.map(({ step }) => skipText(step)).join(" ")}
					</span>
				)}
				{stale && <span>Run it again to update.</span>}
			</Outcome>
			<Answer schema={manifest.output_schema} value={trace.result} />
		</>
	);
}
