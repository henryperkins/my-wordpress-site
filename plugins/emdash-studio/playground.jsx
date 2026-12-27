import * as React from "react";
import {
	ArrowRight,
	BracketsCurly,
	CheckCircle,
	LockKey,
	Play,
	Plugs,
	TerminalWindow,
	TreeStructure,
} from "@phosphor-icons/react";
import { inputRoom, signature, useAbilityDetail, useAbilityRun } from "./ability-run.jsx";
import { Blocks } from "./answer.jsx";
import { describeAnswer } from "./answer-text.mjs";
import { BuildGuide } from "./build-guide.jsx";
import { CodePanel } from "./code-panel.jsx";
import {
	accessNote,
	filterCatalog,
	filtersFrom,
	groupCatalog,
	originOf,
	shortenFrom,
	shortLength,
	usesAI,
} from "./catalog-view.mjs";
import { Fields, focusField } from "./fields.jsx";
import { useExampleText } from "./example-text.jsx";
import { draftProblem, isFormSafe, parseDraft } from "./form.mjs";
import { abilityAddress, abilityCode } from "./plugin-code.mjs";
import { Review } from "./review.jsx";
import { RunTrace } from "./run-trace.jsx";
import { useDraft, useStatus, useStudio } from "./studio-state.jsx";
import { Choice, CopyText, Failure, json, PageHead, Properties, titleCase, To, Waiting } from "./studio-ui.jsx";
import { Catalog } from "./tools.jsx";
import { WorkflowRunner } from "./workflow-playground.jsx";

const back = { place: { view: "playground" }, label: "Playground" };

export function Schema({ item }) {
	return (
		<details>
			<summary>Inspect schema</summary>
			<p>
				{item.name}
				{item.contractVersion && (
					<>
						{" "}
						· Contract {item.contractVersion} · {item.extensionName} {item.extensionVersion}
					</>
				)}
			</p>
			<h4>Input</h4>
			<pre tabIndex={0}>{json(item.input_schema)}</pre>
			<h4>Output</h4>
			<pre tabIndex={0}>{json(item.output_schema)}</pre>
		</details>
	);
}

// What an AI assistant is told about this ability. Studio marks anything that uses AI as destructive,
// so an assistant asks before each use.
const hints = ({ annotations = {} }) =>
	(Object.keys(annotations)
		.filter((flag) => annotations[flag])
		.join(", ") || "None") + (annotations.destructive ? ", so an assistant should ask first" : "");

// What another plugin or an assistant needs to call this ability.
function Contract({ item, children }) {
	return (
		<section className="sp-panel sp-stack" aria-label="Contract">
			<h3>Contract</h3>
			{children}
			<Properties
				rows={[
					["Address", <code key="address">{item.method + " " + abilityAddress(item)}</code>],
					["MCP tool", item.tool ? <code key="tool">{"model-studio__" + item.tool}</code> : "None"],
					["MCP hints", hints(item)],
				]}
			/>
			<Schema item={item} />
		</section>
	);
}

function Result({ item, run, stale }) {
	const [format, setFormat] = React.useState("Preview");
	const done = run?.state === "succeeded";
	const failed = run?.state === "failed";
	return (
		<section aria-label="Result" className="sp-panel sp-stack">
			<div className="sp-between">
				<h3>Result</h3>
				{done && (
					<Choice options={["Preview", "Raw JSON"]} label="Result view" value={format} onChange={setFormat} />
				)}
			</div>
			{failed && (
				<>
					<Failure error={run.error}>
						{" "}
						<code>{run.error.code}</code>
					</Failure>
					<RunTrace meta={{ ...run.error, mode: run.mode }} />
				</>
			)}
			{done ? (
				<>
					<div role="status" className="sp-row">
						{stale ? (
							<strong>Earlier result · Input or mode changed</strong>
						) : (
							<>
								<CheckCircle aria-hidden="true" />
								{titleCase(run.mode) + " · Validated"}
							</>
						)}
					</div>
					{format === "Preview" ? (
						<div className="sp-answer">
							<Blocks blocks={describeAnswer(item.output_schema, run.result)} />
						</div>
					) : (
						<pre tabIndex={0}>{json(run.result)}</pre>
					)}
					<div>
						<CopyText value={json(run.result)}>Copy result</CopyText>
					</div>
					<RunTrace meta={run.meta} />
				</>
			) : (
				!failed && (
					<div className="sp-idle">
						<TerminalWindow size={28} aria-hidden="true" />
						<h4>No run yet</h4>
						<p>Run an ability to inspect the result and validation steps.</p>
					</div>
				)
			)}
		</section>
	);
}

const submitText = { local: "Run locally", mock: "Run mock", example: "Show example", live: "Review live run" };
const modeText = {
	local: "Runs this ability’s own code on your site, with your input. No AI.",
	mock: "Checks the saved example’s input and answer against this ability’s rules. No AI, and not your own text.",
	example: "Shows the saved example’s answer as it is. No AI, and not your own text.",
	live: "Sends your input to AI once you’ve reviewed it.",
};

function Runner({ item, detail }) {
	const { access } = useStudio();
	const { ai } = useStatus(item.kind === "model" && access.canManage ? "ai" : "");
	const schema = item.input_schema;
	// Its developer may have changed these since they were last chosen.
	const [chosenMode, setMode] = useDraft("mode:" + item.name, detail.modes[0]);
	const mode = detail.modes.includes(chosenMode) ? chosenMode : detail.modes[0];
	const [chosenExample, setExample] = useDraft("example:" + item.name, detail.examples[0]?.id);
	const example = detail.examples.find((record) => record.id === chosenExample) ?? detail.examples[0];
	const exampleId = example?.id;
	const [raw, setRaw] = useDraft("ability:" + item.name, "{}");
	const [view, setView] = useDraft("view:" + item.name, () => (isFormSafe(schema, {}) ? "Form" : "JSON"));
	const run = useAbilityRun(item, "Playground");
	const editor = React.useRef();
	const fixed = mode === "example" || mode === "mock";
	const unavailable = mode === "live" && !detail.live;
	const busy = run.running || run.preparing;
	let value = null;
	try {
		value = parseDraft(raw);
	} catch {
		/* Keep unfinished JSON exactly as typed. */
	}
	const form = view === "Form" && value !== null && isFormSafe(schema, value);
	const against = signature(mode, fixed ? exampleId : (value ?? raw));

	function edit(text) {
		run.reset();
		setRaw(text);
	}
	function changeView(next) {
		run.reset();
		try {
			if (next === "Form" && !isFormSafe(schema, parseDraft(raw)))
				throw new Error("Keep editing JSON. This form cannot represent every field.");
			setView(next);
		} catch (error) {
			run.setError(error);
			editor.current?.querySelector("textarea")?.focus();
		}
	}
	function validate(show) {
		run.reset();
		try {
			const input = parseDraft(raw);
			const issue = draftProblem(schema, input, inputRoom(item, mode));
			if (issue) throw Object.assign(new Error(issue.path + " · " + issue.message), { path: issue.path });
			if (show)
				run.setNotice("Local checks passed. Server checks, including formats and permissions, are pending.");
			return input;
		} catch (error) {
			run.setError(error);
			focusField(editor.current, error.path);
			return null;
		}
	}
	function submit() {
		if (busy || unavailable) return;
		if (fixed) {
			run.reset();
			return run.runExample(mode, example);
		}
		const input = validate(false);
		if (!input) return;
		if (mode === "live") run.prepare(input);
		else run.runLocal(input);
	}
	const text = useExampleText({
		raw,
		schema,
		examples: detail.examples,
		load({ input }) {
			edit(json(input));
			if (!isFormSafe(schema, input)) setView("JSON");
		},
	});
	const { code, note, http } = abilityCode(item);
	return (
		<div className="sp-columns">
			{text.question}
			<section className="sp-panel sp-stack" aria-label="Input">
				<div className="sp-between">
					<h3>Input</h3>
					{!fixed && (
						<Choice options={["Form", "JSON"]} label="Input view" value={form ? "Form" : "JSON"} onChange={changeView} />
					)}
				</div>
				<div className="sp-row">
					<label>
						Run mode
						<select
							value={mode}
							disabled={run.running}
							onChange={(event) => {
								run.reset();
								setMode(event.target.value);
							}}
						>
							{detail.modes.map((key) => (
								<option key={key} value={key}>
									{titleCase(key)}
								</option>
							))}
						</select>
					</label>
					{example && (
						<label>
							Saved example
							<select
								value={exampleId}
								disabled={run.running}
								onChange={(event) => {
									run.reset();
									setExample(event.target.value);
								}}
							>
								{detail.examples.map(({ id, label }) => (
									<option key={id} value={id}>
										{label}
									</option>
								))}
							</select>
						</label>
					)}
				</div>
				<p>{modeText[mode]}</p>
				{fixed ? (
					<>
						<p>What you’ve typed stays separate. This is the saved input:</p>
						<pre tabIndex={0}>{json(example.input)}</pre>
					</>
				) : (
					<fieldset className="sp-plain sp-stack" disabled={run.running}>
						<div className="sp-stack" ref={editor}>
							{form ? (
								<Fields schema={schema} value={value} update={(next) => edit(json(next))} issue={run.error} />
							) : (
								<label>
									Input JSON
									<textarea
										spellCheck="false"
										rows={9}
										className="sp-code"
										value={raw}
										onChange={(event) => edit(event.target.value)}
									/>
								</label>
							)}
						</div>
						<div className="sp-row">
							{example && (
								<button type="button" onClick={() => text.use(example)}>
									Load example
								</button>
							)}
							<button type="button" onClick={() => validate(true)}>
								Validate input
							</button>
						</div>
					</fieldset>
				)}
				{!detail.examples.length && (
					<p>
						This ability has no saved example, so there’s no {item.kind === "model" ? "Mock or " : ""}Example mode.
						Its developer can add one.
					</p>
				)}
				{run.notice && <p role="status">{run.notice}</p>}
				{unavailable ? (
					<p>
						Live needs shared AI. <To place={{ view: "settings", page: "ai" }}>Set it up in Settings</To>
					</p>
				) : (
					mode === "live" && (
						<p>
							Each request may be billed.
							{ai?.activeModel && (
								<>
									{" "}
									Model · {ai.activeModel}. <To place={{ view: "settings", page: "ai" }}>Change it</To>
								</>
							)}
						</p>
					)
				)}
				{busy ? (
					<Waiting label={run.preparing ? "Preparing review" : "Running"} onCancel={run.cancel} />
				) : run.review ? (
					<Review
						value={run.review}
						schema={schema}
						title="Review external processing"
						label="Run live"
						cancel="Cancel review"
						onRun={() => run.send(value)}
						onCancel={run.reset}
						onExpire={run.expire}
						detailed
					/>
				) : (
					<div>
						<button type="button" className="sp-primary" disabled={unavailable} onClick={submit}>
							<Play weight="fill" aria-hidden="true" />
							{submitText[mode]}
						</button>
					</div>
				)}
				<Failure error={run.error} />
			</section>
			<div className="sp-stack">
				<Result item={item} run={run.latest} stale={run.latest && (run.latest.mode !== mode || run.latest.against !== against)} />
				<Contract item={item} />
				<CodePanel typescript={code} note={note} http={http} />
			</div>
		</div>
	);
}

function Tags({ item }) {
	const ai = usesAI(item);
	const tags = [
		ai === null ? "Doesn’t say if it uses AI" : ai ? (item.kind ? "Uses AI in Live" : "Uses AI") : "Local",
		item.permission,
		item.tool ? "MCP eligible · consent required" : "MCP off",
	];
	return (
		<div className="sp-row">
			{tags.map((tag) => (
				<span key={tag} className="sp-tag">
					{tag}
				</span>
			))}
		</div>
	);
}

// Listed for its contract. Say why it can't run on this page, and where it does.
function why(item, extras) {
	if (item.extension) return "Its developer hasn’t turned on the Playground for this ability, so it can’t be tried here.";
	if (originOf(item).key === "studio")
		return (extras.uses?.[item.name] ?? "Model Studio uses this itself") + ", so there’s nothing to run here.";
	return "This site registered it without the SDK, so there’s no example or run mode to try here.";
}

function ContractOnly({ item }) {
	const { extras } = useStudio();
	const { code, note, http } = abilityCode(item);
	return (
		<div className="sp-columns">
			<Contract item={item}>
				<p>{why(item, extras)}</p>
			</Contract>
			<CodePanel typescript={code} note={note} http={http} />
		</div>
	);
}

function Ability({ item }) {
	const { access, items } = useStudio();
	const runs = !!item.extension && item.playground;
	const allowed = access.allowed.includes(item.name);
	const { detail, error, refresh } = useAbilityDetail(item, runs && allowed);
	const from = originOf(item, items);
	return (
		<article className="sp-stack">
			<PageHead title={item.label} action={<code>{item.name}</code>}>
				<p>{item.description}</p>
				<p>
					{from.name} · {from.note}
					{item.contractVersion ? " · Contract " + item.contractVersion : ""} · {accessNote(item.permission)}
				</p>
				<Tags item={item} />
			</PageHead>
			{!runs ? (
				<ContractOnly item={item} />
			) : !allowed ? (
				<Contract item={item}>
					<p>Ask an administrator for access. This ability requires {item.permission}.</p>
				</Contract>
			) : error ? (
				<>
					<Failure error={error} />
					<div>
						<button type="button" onClick={refresh}>
							Try again
						</button>
					</div>
				</>
			) : detail ? (
				<Runner item={item} detail={detail} />
			) : (
				<Waiting label="Loading ability" />
			)}
		</article>
	);
}

function Side({ items, workflows, selected }) {
	const { access } = useStudio();
	const [query, setQuery] = useDraft("search:playground", "");
	const [origin, setOrigin] = useDraft("origin:playground", "");
	const [open, setOpen] = useDraft("open:playground", []);
	const all = groupCatalog(items);
	const found = filterCatalog(items, { query, origin });
	const long = found.length > shortenFrom;
	const everything = items.length + (workflows.items?.length ?? 0);
	const flows = (workflows.items ?? []).filter((flow) =>
		[flow.name, flow.label, flow.description].join(" ").toLowerCase().includes(query.toLowerCase().trim()),
	);
	const link = (key, place, Icon, label, note) => (
		<li key={key}>
			<To place={place} className="sp-side-link" aria-current={selected === key ? "true" : undefined}>
				<Icon aria-hidden="true" />
				<span>
					{label}
					{note && <small>{note}</small>}
				</span>
			</To>
		</li>
	);
	return (
		<aside className="sp-stack sp-side" aria-label="Registered abilities and workflows">
			{everything >= filtersFrom && (
				<>
					<label>
						Find an ability
						<input
							type="search"
							placeholder="Name, purpose or extension"
							value={query}
							onChange={(event) => setQuery(event.target.value)}
						/>
					</label>
					{all.length > 2 && (
						<label>
							Provided by
							<select value={origin} onChange={(event) => setOrigin(event.target.value)}>
								<option value="">Everyone</option>
								{all.map((group) => (
									<option key={group.key} value={group.key}>
										{group.name}
									</option>
								))}
							</select>
						</label>
					)}
				</>
			)}
			{!found.length && !flows.length && <p>No matching abilities.</p>}
			{groupCatalog(found, items).map((group) => {
				const short = long && group.items.length > shortLength && !open.includes(group.key);
				const shown = short
					? group.items.filter((item, i) => i < shortLength || item.name === selected)
					: group.items;
				return (
					<div key={group.key} className="sp-side-group">
						<h3>
							{group.name} <small>{group.note}</small>
						</h3>
						<ul>
							{shown.map((item) =>
								link(
									item.name,
									{ view: "playground", ability: item.name },
									item.extension && item.playground && !access.allowed.includes(item.name)
										? LockKey
										: usesAI(item)
											? Plugs
											: BracketsCurly,
									item.label,
								),
							)}
						</ul>
						{short && (
							<button type="button" className="sp-link" onClick={() => setOpen([...open, group.key])}>
								Show all {group.items.length}
							</button>
						)}
					</div>
				);
			})}
			{!origin && (access.workflows || workflows.items) && (
				<div className="sp-side-group">
					<h3>Workflows</h3>
					{!access.canManage ? (
						<p>Only administrators can list workflows.</p>
					) : workflows.error ? (
						<Failure error={workflows.error} />
					) : !workflows.items ? (
						<Waiting label="Loading workflows" />
					) : (
						<ul>
							{flows.map((flow) =>
								link(
									flow.name,
									{ view: "playground", workflow: flow.name },
									TreeStructure,
									flow.label,
									flow.namespace + " · " + flow.version,
								),
							)}
						</ul>
					)}
				</div>
			)}
		</aside>
	);
}

function AbilityList() {
	const { items } = useStudio();
	return (
		<div className="ms-platform sp-page">
			<PageHead back={back} title="Abilities">
				<p>Every ability registered on this site, who provides it and who can use it. Open one for its contract.</p>
			</PageHead>
			<Catalog
				noun="ability"
				entries={items.map((item) => ({
					item,
					place: { view: "playground", ability: item.name },
					tag: [usesAI(item) && "Uses AI", accessNote(item.permission), item.tool && "MCP"].filter(Boolean).join(" · "),
				}))}
			>
				{!items.length && (
					<div className="sp-notice sp-between">
						<p>Nothing is registered yet.</p>
						<To place={{ view: "playground", page: "build" }}>How to build one</To>
					</div>
				)}
			</Catalog>
		</div>
	);
}

export function Playground() {
	const { place, items, access } = useStudio();
	const { workflows: flows, errors, refresh } = useStatus(access.canManage && access.workflows ? "workflows" : "");
	const workflows = { items: flows, error: errors.workflows };
	const runnable = items.filter((item) => item.extension && item.playground);
	const first =
		runnable.find((item) => item.kind === "local" && access.allowed.includes(item.name)) ??
		runnable.find((item) => access.allowed.includes(item.name)) ??
		runnable[0];
	const registered = items.some((item) => item.extension);
	if (place.page === "abilities") return <AbilityList />;
	if (place.page === "build" || (!registered && !place.ability && !place.workflow))
		return <BuildGuide back={place.page ? back : undefined} />;
	const flow = workflows.items?.find((entry) => entry.name === place.workflow);
	const item = place.workflow ? null : (items.find((entry) => entry.name === place.ability) ?? (place.ability ? null : (first ?? items[0])));
	return (
		<div className="ms-platform sp-page sp-wide">
			<div className="sp-between">
				<div className="sp-field">
					<h2 className="sp-quiet">Playground</h2>
					<p>For developers. Try an ability, see how it behaves, and copy the code to use it.</p>
				</div>
				<div className="sp-row">
					<To className="sp-button" place={{ view: "playground", page: "abilities" }}>
						All abilities
					</To>
					<To className="sp-button" place={{ view: "playground", page: "build" }}>
						Build your own <ArrowRight aria-hidden="true" />
					</To>
				</div>
			</div>
			<div className="sp-workspace">
				<Side items={items} workflows={workflows} selected={item?.name ?? place.workflow} />
				{item ? (
					<Ability key={item.name} item={item} />
				) : flow ? (
					<WorkflowRunner key={flow.name + flow.version} manifest={flow} />
				) : place.workflow && access.workflows && !access.canManage ? (
					<PageHead title="Workflows are for administrators">
						<p>Only administrators can see and run this site’s workflows. Ask one if you need this.</p>
					</PageHead>
				) : place.workflow && access.workflows && !workflows.items ? (
					workflows.error ? (
						<div className="sp-stack">
							<Failure error={workflows.error} />
							<div>
								<button type="button" onClick={() => refresh("workflows")}>
									Try again
								</button>
							</div>
						</div>
					) : (
						<Waiting label="Loading workflow" />
					)
				) : (
					<PageHead title="This isn’t registered here">
						<p>It may have been renamed, or its extension isn’t registered on this site any more.</p>
					</PageHead>
				)}
			</div>
		</div>
	);
}
