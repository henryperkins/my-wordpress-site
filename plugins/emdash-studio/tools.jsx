import * as React from "react";
import { ArrowRight } from "@phosphor-icons/react";
import { Answer, Outcome } from "./answer.jsx";
import { signature, useAbilityDetail, useAbilityRun } from "./ability-run.jsx";
import {
	accessNote,
	filterCatalog,
	filtersFrom,
	groupCatalog,
	originOf,
	owned,
	shortenFrom,
	shortLength,
	usesAI,
} from "./catalog-view.mjs";
import { Fields, focusField } from "./fields.jsx";
import { completeDraft, isFormSafe, parseDraft, validateDraft, wouldReplace } from "./form.mjs";
import { Review } from "./review.jsx";
import { explainFailure } from "./run-words.mjs";
import { SharedAI } from "./shared-ai.jsx";
import { plural } from "./status-words.mjs";
import { useDraft, useOpenRun, useStatus, useStudio } from "./studio-state.jsx";
import { AdminsOnly, Confirm, Failure, json, PageHead, Row, Rows, To, Waiting } from "./studio-ui.jsx";

// Built-in tools first, then whatever is registered for direct use.
export function useToolEntries() {
	const { items, extras, access } = useStudio();
	return React.useMemo(() => {
		const tools = extras.tools.map((tool) => ({
			place: { view: "tools", page: tool.id },
			icon: tool.icon,
			tag: tool.ai,
			item: {
				name: "studio/" + tool.id,
				label: tool.title,
				description: tool.text,
				kind: tool.ai ? "model" : "local",
			},
		}));
		const registered = items
			.filter((item) => item.extension && item.playground)
			.map((item) => ({
				place: { view: "tools", ability: item.name },
				tag: usesAI(item) ? "Uses shared AI" : undefined,
				locked: access.allowed.includes(item.name) ? undefined : accessNote(item.permission),
				item,
			}));
		return { tools, registered };
	}, [items, extras, access]);
}

// Search, filters and short groups, shared by the Tools list and the ability catalog.
export function Catalog({ entries, noun, ownFirst, children }) {
	const [query, setQuery] = useDraft("search:" + noun, "");
	const [origin, setOrigin] = useDraft("origin:" + noun, "");
	const [ai, setAI] = useDraft("ai:" + noun, "");
	const [open, setOpen] = useDraft("open:" + noun, []);
	const byName = new Map(entries.map((entry) => [entry.item.name, entry]));
	const items = entries.map((entry) => entry.item);
	const all = groupCatalog(items);
	const found = filterCatalog(items, { query, origin, ai });
	const groups = groupCatalog(found, items);
	if (ownFirst) groups.sort((a, b) => (b.key === "studio") - (a.key === "studio"));
	const long = found.length > shortenFrom;
	return (
		<>
			{entries.length >= filtersFrom && (
				<div className="sp-filters" role="search">
					<label>
						Find {/^[aeiou]/.test(noun) ? "an" : "a"} {noun}
						<input
							type="search"
							placeholder="Name, purpose or extension"
							value={query}
							onChange={(event) => setQuery(event.target.value)}
						/>
					</label>
					{all.length > 1 && (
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
					<label>
						AI
						<select value={ai} onChange={(event) => setAI(event.target.value)}>
							<option value="">With or without</option>
							<option value="yes">Uses AI</option>
							<option value="no">No AI</option>
						</select>
					</label>
				</div>
			)}
			{(query || origin || ai) && (
				<p role="status">
					{found.length} of {items.length}
				</p>
			)}
			{groups.map((group) => {
				const short = long && group.items.length > shortLength && !open.includes(group.key);
				const shown = short ? group.items.slice(0, shortLength) : group.items;
				return (
					<section key={group.key} className="sp-section" aria-label={group.name}>
						<h3>
							{group.name} <small>{group.note}</small>
						</h3>
						<Rows label={group.name}>
							{shown.map((item) => {
								const entry = byName.get(item.name);
								return (
									<Row
										key={item.name}
										icon={entry.icon}
										place={entry.place}
										title={item.label}
										text={item.description}
										tag={entry.tag}
										locked={entry.locked}
									/>
								);
							})}
						</Rows>
						{short && (
							<div>
								<button type="button" className="sp-link" onClick={() => setOpen([...open, group.key])}>
									Show all {group.items.length} from {group.name}
								</button>
							</div>
						)}
					</section>
				);
			})}
			{!groups.length && !!items.length && <p>Nothing matches. Try another word or filter.</p>}
			{children}
		</>
	);
}

// Registered, but without the option that gives an ability a page here.
export const withoutPage = (items) => items.filter((item) => item.extension && !item.playground).length;

function ToolList() {
	const { extras, access, items } = useStudio();
	const { tools, registered } = useToolEntries();
	const hidden = withoutPage(items);
	return (
		<div className="ms-platform sp-page">
			<PageHead title="Tools">
				<p>Get something done. Each tool does one job.</p>
			</PageHead>
			<Catalog noun="tool" ownFirst entries={[...tools, ...registered]}>
				{!registered.length && (
					<div className="sp-notice sp-between">
						<p>
							{hidden
								? plural(hidden, "ability is", "abilities are") +
									" registered without a page here. A developer can turn that on for each one."
								: (tools.length ? "Tools from other extensions" : "Tools") +
									" appear here once a developer registers them."}
						</p>
						{hidden ? (
							<To place={{ view: "playground", page: "abilities" }}>See which</To>
						) : (
							<To place={{ view: "playground", page: "build" }}>How to build one</To>
						)}
					</div>
				)}
			</Catalog>
			{extras.editing && (
				<section className="sp-section">
					<h3>While you’re editing</h3>
					<Rows label="While you’re editing">
						{extras.editing(access).map((row) => (
							<Row key={row.title} {...row} />
						))}
					</Rows>
				</section>
			)}
		</div>
	);
}

const back = { place: { view: "tools" }, label: "Tools" };

function Tool({ item }) {
	const { access, items } = useStudio();
	const from = originOf(item, items);
	const allowed = access.allowed.includes(item.name);
	const { detail, error, refresh } = useAbilityDetail(item, allowed);
	return (
		<div className="ms-platform sp-page">
			<PageHead back={back} title={item.label} note={from.name + " · " + from.note}>
				<p>{item.description}</p>
			</PageHead>
			{!allowed ? (
				<AdminsOnly>
					{item.permission === "plugins:manage"
						? "Only administrators can use this tool. Ask one if you need it."
						: "This tool needs the " + item.permission + " permission. Ask an administrator if you need it."}
				</AdminsOnly>
			) : error ? (
				<div className="sp-stack">
					<Failure error={error} />
					<div>
						<button type="button" onClick={refresh}>
							Try again
						</button>
					</div>
				</div>
			) : detail ? (
				<ToolForm item={item} detail={detail} refresh={refresh} />
			) : (
				<Waiting label="Loading tool" />
			)}
		</div>
	);
}

function ToolForm({ item, detail, refresh }) {
	const { ai } = useStatus(item.kind === "model" ? "ai" : "");
	const schema = item.input_schema;
	const [raw, setRaw] = useDraft("ability:" + item.name, "{}");
	const [exampleId, setExample] = useDraft("example:" + item.name, detail.examples[0]?.id);
	const [replacing, setReplacing] = React.useState(false);
	const [setup, setSetup] = React.useState(false);
	const run = useAbilityRun(item, "Tools");
	const form = React.useRef();
	const example = detail.examples.find((record) => record.id === exampleId) ?? detail.examples[0];
	let draft = null;
	try {
		draft = parseDraft(raw);
	} catch {
		/* Unfinished JSON from the Playground. It stays there until it can be read. */
	}
	const simple = draft !== null && isFormSafe(schema, draft);
	const live = item.kind === "model";
	const ready = !live || detail.live;
	const busy = run.running || run.preparing;

	function edit(next) {
		run.reset();
		setRaw(json(next));
	}
	function check() {
		const input = completeDraft(schema, draft);
		const issue = validateDraft(schema, input);
		if (!issue) return input;
		run.reset();
		run.setError(Object.assign(new Error(issue.message), { path: issue.path }));
		focusField(form.current, issue.path);
		return null;
	}
	function submit() {
		const input = check();
		if (!input) return;
		if (live) run.prepare(input);
		else run.runLocal(input);
	}
	const refused = run.error?.details ?? (run.latest?.state === "failed" ? run.latest.error : null);
	const issue = run.error?.path
		? run.error
		: refused?.path?.length
			? { path: refused.path.join("."), message: "Check this and run it again." }
			: null;
	const facts = !live
		? "Runs " + owned(item.extensionName) + " code on your site. No AI."
		: ai?.activeModel && ready
			? "Sends this text to " + ai.activeModel + " through " + ai.provider + ", after you review it. This may be billed. Nothing on your site changes."
			: "Uses the AI model your plugins share. You review what’s sent each time. This may be billed.";
	return (
		<>
			<section className="sp-panel sp-stack" aria-label={item.label} ref={form}>
				{simple ? (
					<fieldset className="sp-plain sp-stack" disabled={run.running}>
						<Fields schema={schema} value={draft} update={edit} issue={issue} plain />
					</fieldset>
				) : (
					<p>
						This tool takes structured input. You can give it that in the{" "}
						<To place={{ view: "playground", ability: item.name }}>Playground</To>.
					</p>
				)}
				{!run.review && !setup && (
					<div className="sp-row">
						{simple &&
							(ready ? (
								<button type="button" className="sp-primary" disabled={busy} onClick={submit}>
									{live ? "Review and send" : "Run"}
								</button>
							) : (
								<button type="button" className="sp-primary" onClick={() => setSetup(true)}>
									Set up shared AI
								</button>
							))}
						{example && (
							<>
								<button type="button" disabled={busy} onClick={() => { run.reset(); run.runExample("example", example); }}>
									See an example answer
								</button>
								{simple && (
									<button
										type="button"
										disabled={busy}
										onClick={() => (wouldReplace(raw, example.input) ? setReplacing(true) : edit(example.input))}
									>
										Use example text
									</button>
								)}
							</>
						)}
					</div>
				)}
				{detail.examples.length > 1 && (
					<label>
						Example
						<select value={example.id} onChange={(event) => setExample(event.target.value)}>
							{detail.examples.map(({ id, label }) => (
								<option key={id} value={id}>
									{label}
								</option>
							))}
						</select>
					</label>
				)}
				{setup && (
					<SharedAI
						onClose={() => setSetup(false)}
						onReady={() => {
							setSetup(false);
							refresh();
						}}
					/>
				)}
				{!setup && !run.review && <p>{facts}</p>}
				{busy && <Waiting label={run.preparing ? "Preparing your review" : live && run.latest?.mode === "live" ? "Waiting for the answer" : "Running"} onCancel={run.cancel} />}
				{run.notice && <p role="status">{run.notice}</p>}
				{run.error &&
					!run.error.path &&
					(run.error.code ? (
						<ToolFailure error={run.error} origin={item.extensionName} ai={false} />
					) : (
						<Failure error={run.error} />
					))}
				{run.review && (
					<Review
						value={run.review}
						schema={schema}
						title="Ready to send?"
						label="Send"
						onRun={() => run.send(completeDraft(schema, draft))}
						onCancel={run.reset}
						onExpire={run.expire}
					/>
				)}
			</section>
			<ToolResult item={item} run={run.latest} draft={draft} example={example} hidden={!!run.review} />
			<p>
				Building something with this?{" "}
				<To place={{ view: "playground", ability: item.name }}>
					Open in the Playground
					<ArrowRight aria-hidden="true" />
				</To>
			</p>
			{replacing && (
				<Confirm
					title="Replace your text?"
					label="Replace"
					onCancel={() => setReplacing(false)}
					onConfirm={() => {
						setReplacing(false);
						edit(example.input);
					}}
				>
					The example takes the place of what you’ve typed here.
				</Confirm>
			)}
		</>
	);
}

export function ToolFailure({ error, origin, ai, diagnostics }) {
	const { known, text, next, clears, code } = explainFailure(error.code, { origin, ai, diagnostics });
	return (
		<Outcome tone="bad" title={known ? text : error.message}>
			<span>
				{next}
				{!clears && " Your text is still here."}
			</span>
			{code && <code>{code}</code>}
		</Outcome>
	);
}

// An earlier answer steps aside while someone decides what to send, so the two can't be mixed up.
function ToolResult({ item, run, draft, example, hidden }) {
	const openRun = useOpenRun();
	const area = React.useRef();
	const done = !!run && ["succeeded", "failed"].includes(run.state);
	React.useEffect(() => {
		if (done) area.current?.scrollIntoView({ block: "nearest" });
	}, [run?.id, done]);
	if (!done || hidden) return null;
	const shown = run.mode === "example" || run.mode === "mock";
	const against = signature(run.mode, shown ? example?.id : completeDraft(item.input_schema, draft ?? {}));
	const stale = run.against !== against;
	return (
		<section className="sp-panel sp-stack" aria-label="Result" ref={area}>
			{run.state === "failed" ? (
				<ToolFailure error={run.error} origin={item.extensionName} ai={run.mode === "live"} diagnostics="run" />
			) : (
				<>
					<Outcome title={shown ? "Example answer" : stale ? "From before your changes" : "Done"} tone={stale && !shown ? "info" : "good"} source={run.ai}>
						{stale && !shown && <span>Run it again to update.</span>}
					</Outcome>
					{shown && (
						<details>
							<summary>The text this example used</summary>
							<Answer schema={item.input_schema} value={run.input} />
						</details>
					)}
					<Answer schema={item.output_schema} value={run.result} />
				</>
			)}
			<div className="sp-row">
				<button type="button" className="sp-link" onClick={() => openRun({ visit: run.id })}>
					See this run
					<ArrowRight aria-hidden="true" />
				</button>
			</div>
		</section>
	);
}

export function Tools() {
	const { place, items, extras } = useStudio();
	const own = extras.tools.find((tool) => tool.id === place.page) ?? extras.pages?.[place.page];
	if (own) return <own.Page tool={own} back={back} />;
	const item = items.find((entry) => entry.name === place.ability && entry.extension && entry.playground);
	if (item) return <Tool key={item.name} item={item} />;
	if (place.page || place.ability)
		return (
			<div className="ms-platform sp-page">
				<PageHead back={back} title="This tool isn’t here">
					<p>It may have been renamed, or its extension isn’t registered on this site any more.</p>
				</PageHead>
			</div>
		);
	return <ToolList />;
}
