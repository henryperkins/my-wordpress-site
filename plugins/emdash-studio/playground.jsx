import * as React from "react";
import {
	ArrowRight,
	BracketsCurly,
	CheckCircle,
	Play,
	LockKey,
	Plugs,
	TerminalWindow,
} from "@phosphor-icons/react";
import { bindAbility } from "./client.mjs";
import { studioRequest } from "./studio-request.mjs";
import { isFormSafe, parseDraft, sample, validateDraft } from "./form.mjs";
import { Choice, CopyText, Failure, json, Plain, Review, titleCase, Waiting } from "./studio-ui.jsx";

// The same run modes in plain words.
const plainMode = { local: "Run", mock: "Sample answer", live: "Live AI" };
const plainSubmit = {
	local: "Run",
	mock: "Show sample answer",
	example: "Show saved example",
	live: "Check before sending",
};
const plainNote = {
	local: "This runs on your own site. No AI is used.",
	mock: "This shows a saved answer, so you can see what the tool gives you. No AI is used.",
	example: "This shows the saved example without running the tool.",
	live: "You’ll see exactly what goes to Cloudflare AI before it’s sent.",
};
const plainResult = {
	local: "Done",
	mock: "Sample answer",
	example: "Saved example",
	live: "Answer from live AI",
};

function Field({ schema, value, path, label, update, issue }) {
	const props = { "aria-label": label, "data-field": path, "aria-invalid": issue?.path === path };
	if (schema.type === "object")
		return (
			<fieldset className="sp-stack">
				<legend>{label}</legend>
				<Fields schema={schema} value={value ?? {}} update={update} issue={issue} prefix={path} />
			</fieldset>
		);
	if (schema.enum)
		return (
			<select
				{...props}
				value={value === undefined ? "" : schema.enum.indexOf(value)}
				onChange={(e) => update(e.target.value === "" ? undefined : schema.enum[e.target.value])}
			>
				<option value="">Select…</option>
				{schema.enum.map((item, i) => (
					<option key={i} value={i}>
						{String(item)}
					</option>
				))}
			</select>
		);
	if (schema.type === "boolean")
		return (
			<input {...props} type="checkbox" checked={value === true} onChange={(e) => update(e.target.checked)} />
		);
	if (schema.type === "integer" || schema.type === "number")
		return (
			<input
				{...props}
				type="number"
				min={schema.minimum}
				max={schema.maximum}
				step={schema.type === "integer" ? 1 : "any"}
				value={value ?? ""}
				onChange={(e) => update(e.target.value === "" ? undefined : e.target.valueAsNumber)}
			/>
		);
	const edit = { ...props, value: value ?? "", onChange: (e) => update(e.target.value) };
	return schema.maxLength > 160 || /^(text|content|html|body|description)$/i.test(label) ? (
		<textarea rows={6} {...edit} />
	) : (
		<input type="text" {...edit} />
	);
}

export function Fields({ schema, value, update, issue, prefix = "" }) {
	const plain = React.useContext(Plain);
	return Object.entries(schema.properties ?? {}).map(([key, type]) => {
		const path = prefix ? prefix + "." + key : key;
		const required = schema.required?.includes(key);
		const present = Object.hasOwn(value, key);
		const label = type.title || titleCase(key);
		function set(next) {
			const fields = { ...value };
			if (next === undefined) delete fields[key];
			else fields[key] = next;
			update(fields);
		}
		const hint = Object.hasOwn(type, "default") ? "Default " + JSON.stringify(type.default) : "Optional";
		const control = (
			<Field
				schema={type}
				path={path}
				label={label}
				value={present ? value[key] : undefined}
				update={set}
				issue={issue}
			/>
		);
		return (
			<div key={path} className="sp-field">
				{type.type === "object" ? (
					control
				) : (
					<label className={type.type === "boolean" ? "sp-check" : ""}>
						{label} {control}
					</label>
				)}
				{type.description && <small>{type.description}</small>}
				{(!required || !present) && (
					<div className="sp-between">
						<small>{required ? "Required" : hint}</small>
						{!required && present && (
							<button type="button" className="sp-link" onClick={() => set(undefined)}>
								Omit {label}
							</button>
						)}
						{!present &&
							["boolean", "object", "string"].includes(type.type) &&
							!type.enum &&
							!(plain && type.minLength) && (
								<button
									type="button"
									className="sp-link"
									onClick={() => set(type.type === "boolean" ? false : type.type === "object" ? {} : "")}
								>
									{type.type === "boolean"
										? "Set false"
										: type.type === "object"
											? "Include empty group"
											: "Use empty text"}
								</button>
							)}
					</div>
				)}
			</div>
		);
	});
}

export function Schema({ item }) {
	return (
		<details>
			<summary>Inspect schema</summary>
			<p>
				{item.name} · Contract {item.contractVersion} · {item.extensionName} {item.extensionVersion}
			</p>
			<h4>Input</h4>
			<pre tabIndex={0}>{json(item.input_schema)}</pre>
			<h4>Output</h4>
			<pre tabIndex={0}>{json(item.output_schema)}</pre>
		</details>
	);
}

function Details({ meta, raw }) {
	const plain = React.useContext(Plain);
	if (!meta?.stages) return null;
	return (
		<details open={!plain} className="sp-trace">
			<summary>Run details</summary>
			{meta.stages.map(({ stage, status, elapsed }) => (
				<div className="sp-between" key={stage}>
					<span>{titleCase(stage)}</span>
					<span>
						{status}
						{elapsed === undefined ? "" : " · " + elapsed + " ms"}
					</span>
				</div>
			))}
			<p>
				{meta.transport ?? (meta.mode && meta.mode !== "live" ? "No external request" : "Delivery unknown")}
				{meta.elapsed !== undefined ? " · " + meta.elapsed + " ms" : ""}
			</p>
			{meta.usage && (
				<p>
					Tokens · {meta.usage.inputTokens ?? "?"} in / {meta.usage.outputTokens ?? "?"} out
				</p>
			)}
			<code>{meta.runId}</code>
			{plain && raw !== undefined && <pre tabIndex={0}>{json(raw)}</pre>}
		</details>
	);
}

function Preview({ value, depth = 0 }) {
	if (depth > 5) return <pre tabIndex={0}>{json(value)}</pre>;
	if (Array.isArray(value))
		return value.length ? (
			<ol>
				{value.map((item, i) => (
					<li key={i}>
						<Preview value={item} depth={depth + 1} />
					</li>
				))}
			</ol>
		) : (
			<span>[]</span>
		);
	if (value && typeof value === "object")
		return Object.keys(value).length ? (
			<dl className="sp-preview">
				{Object.entries(value).map(([key, item]) => (
					<React.Fragment key={key}>
						<dt>{titleCase(key)}</dt>
						<dd>
							<Preview value={item} depth={depth + 1} />
						</dd>
					</React.Fragment>
				))}
			</dl>
		) : (
			<span>{"{}"}</span>
		);
	return <span>{value === "" ? '""' : String(value)}</span>;
}

function Result({ result, stale, error, mode }) {
	const plain = React.useContext(Plain);
	const [format, setFormat] = React.useState("Preview");
	return (
		<section aria-label="Result" className="sp-panel sp-stack">
			<div className="sp-between">
				<h3>Result</h3>
				{result && !plain && (
					<Choice options={["Preview", "Raw JSON"]} label="Result view" value={format} onChange={setFormat} />
				)}
			</div>
			{error?.details?.stages && <Details meta={{ ...error.details, mode }} />}
			{result ? (
				<>
					<div role="status" className="sp-row">
						{stale ? (
							<strong>
								{plain ? "From your last run. Run it again to update." : "Earlier result · Input or mode changed"}
							</strong>
						) : (
							<>
								<CheckCircle />
								{plain ? plainResult[result.meta.mode] : titleCase(result.meta.mode) + " · Validated"}
							</>
						)}
					</div>
					{format === "Preview" ? (
						<Preview value={result.result} />
					) : (
						<pre tabIndex={0}>{json(result.result)}</pre>
					)}
					<CopyText value={json(result.result)}>Copy result</CopyText>
					<Details meta={result.meta} raw={result.result} />
				</>
			) : (
				!error && (
					<div className="sp-idle">
						<TerminalWindow size={28} />
						<h4>{plain ? "Nothing yet" : "No run yet"}</h4>
						<p>
							{plain
								? "Run the tool to see its answer here."
								: "Run an ability to inspect the result and validation steps."}
						</p>
					</div>
				)
			)}
		</section>
	);
}

function apiExample(item) {
	return [
		"POST /_emdash/api/plugins/model-studio/" + item.route,
		"Authorization: Bearer <admin-token>",
		"Content-Type: application/json",
		"",
		json(sample(item.input_schema)),
	].join("\n");
}

function Runner({ item, detail, connections }) {
	const schema = item.input_schema;
	const path = "playground/" + item.name;
	const [client] = React.useState(() => (item.kind === "model" ? bindAbility(item.name, item) : null));
	const plain = React.useContext(Plain);
	const simple = detail.modes.filter((key) => key !== "example");
	const [mode, setMode] = React.useState(plain && detail.live ? "live" : detail.modes[0]);
	const [example, setExample] = React.useState(detail.examples[0]?.id);
	const [raw, setRaw] = React.useState("{}");
	const [view, setView] = React.useState(() => (isFormSafe(schema, {}) ? "Form" : "JSON"));
	const [review, setReview] = React.useState(null);
	const [result, setResult] = React.useState(null);
	const [stale, setStale] = React.useState(false);
	const [busy, setBusy] = React.useState("");
	const [error, setError] = React.useState(null);
	const [notice, setNotice] = React.useState("");
	const pending = React.useRef();
	const editor = React.useRef();
	const selected = detail.examples.find((record) => record.id === example);
	const fixed = mode === "example" || mode === "mock";
	const unavailable = mode === "live" && !detail.live;
	const submitText = plain
		? plainSubmit
		: { local: "Run locally", mock: "Run mock", example: "Show example", live: "Review live run" };
	function switchMode(next) {
		reset();
		setStale(true);
		setMode(next);
	}
	React.useEffect(
		() => () => {
			client?.invalidate();
			pending.current?.abort();
		},
		[client],
	);
	function reset() {
		client?.invalidate();
		pending.current?.abort();
		pending.current = null;
		setReview(null);
		setBusy("");
		setNotice("");
		setError(null);
	}
	function edit(text) {
		reset();
		setStale(true);
		setRaw(text);
	}
	function changeView(next) {
		reset();
		try {
			if (next === "Form" && !isFormSafe(schema, parseDraft(raw)))
				throw new Error("Keep editing JSON. This form cannot represent every field.");
			setView(next);
		} catch (error) {
			setError(error);
			editor.current?.querySelector("textarea")?.focus();
		}
	}
	function validate(show) {
		setNotice("");
		setError(null);
		try {
			const value = parseDraft(raw);
			const issue = validateDraft(schema, value);
			if (issue) throw Object.assign(new Error(issue.path + " · " + issue.message), { path: issue.path });
			if (show) setNotice("Local checks passed. Server checks, including formats and permissions, are pending.");
			return value;
		} catch (error) {
			setError(error);
			const fields = Array.from(editor.current?.querySelectorAll("[data-field]") ?? []);
			(
				fields.find((node) => node.dataset.field === error.path) ??
				editor.current?.querySelector("textarea, input, select, button")
			)?.focus();
			return null;
		}
	}
	async function run(approval) {
		if (pending.current || unavailable) return;
		const input = fixed ? selected.input : validate(false);
		if (!input) return;
		const request = new AbortController();
		pending.current = request;
		setBusy(mode === "live" && !approval ? "Preparing review" : "Running");
		setReview(null);
		setNotice("");
		setError(null);
		try {
			if (mode === "live" && !approval) {
				const value = await client.review(input);
				if (!request.signal.aborted) setReview(value);
				return;
			}
			const response = approval
				? await client.runReviewed(approval, input)
				: await studioRequest(
						path + "/run",
						fixed ? { mode, exampleId: example } : { mode, input },
						request.signal,
					);
			if (!request.signal.aborted) {
				setResult(response);
				setStale(false);
			}
		} catch (error) {
			if (!request.signal.aborted) {
				setError(error);
				setStale(true);
			}
		} finally {
			if (!request.signal.aborted) {
				setBusy("");
				pending.current = null;
			}
		}
	}
	const runMode = (
		<label>
			Run mode
			<select value={mode} onChange={(e) => switchMode(e.target.value)}>
				{detail.modes.map((key) => (
					<option key={key} value={key}>
						{titleCase(key)}
					</option>
				))}
			</select>
		</label>
	);
	const inputView = !fixed && (
		<Choice options={["Form", "JSON"]} label="Input view" value={view} onChange={changeView} />
	);
	const validateInput = <button onClick={() => validate(true)}>Validate input</button>;
	return (
		<div className="sp-columns">
			<section className="sp-panel sp-stack" aria-label="Input">
				<div className="sp-between">
					<h3>Input</h3>
					{!plain && inputView}
				</div>
				{plain && simple.length > 1 && (
					<Choice
						label="How to run it"
						options={simple.map((key) => plainMode[key])}
						value={plainMode[mode]}
						onChange={(name) => switchMode(simple.find((key) => plainMode[key] === name))}
					/>
				)}
				<div className="sp-row">
					{!plain && runMode}
					{selected && (!plain || detail.examples.length > 1) && (
						<label>
							Example
							<select
								value={example}
								onChange={(e) => {
									reset();
									setStale(true);
									setExample(e.target.value);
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
				{fixed && plain ? (
					<Preview value={selected.input} />
				) : fixed ? (
					<>
						<p>Fixed example · {selected.label}. Your edits stay separate.</p>
						<pre tabIndex={0}>{json(selected.input)}</pre>
					</>
				) : (
					<>
						<div className="sp-stack" ref={editor}>
							{view === "Form" ? (
								<Fields
									schema={schema}
									value={JSON.parse(raw)}
									update={(next) => edit(json(next))}
									issue={error}
								/>
							) : (
								<label>
									Input JSON
									<textarea
										spellCheck="false"
										rows={9}
										className="sp-code"
										value={raw}
										onChange={(e) => edit(e.target.value)}
									/>
								</label>
							)}
						</div>
						<div className="sp-row">
							{selected && (
								<button
									onClick={() => {
										edit(json(selected.input));
										if (!isFormSafe(schema, selected.input)) setView("JSON");
									}}
								>
									{plain ? "Use sample text" : "Load example"}
								</button>
							)}
							{!plain && validateInput}
						</div>
					</>
				)}
				{notice && <p role="status">{notice}</p>}
				{unavailable ? (
					<p>
						{plain ? "Live AI is off." : "Live generation needs an active model."}{" "}
						<button className="sp-link" onClick={connections}>
							{plain ? "Set it up" : "Check Connections"}
						</button>
					</p>
				) : (
					<p>
						{plain
							? plainNote[mode]
							: mode === "live"
								? "Review the data and provider before sending a paid request."
								: "No data sent to an AI service."}
					</p>
				)}
				{busy ? (
					<Waiting
						label={busy}
						onCancel={() => {
							reset();
							setNotice(mode === "live" ? "Canceled. Usage may still be billed." : "Canceled.");
						}}
					/>
				) : review ? (
					<Review value={review} label={plain ? "Send" : "Run live"} onRun={() => run(review)} onCancel={reset} />
				) : (
					<div>
						<button className="sp-primary" disabled={unavailable} onClick={() => run()}>
							<Play weight="fill" />
							{submitText[mode]}
						</button>
					</div>
				)}
				<Failure error={error} />
				{plain && (
					<details className="sp-folded">
						<summary>More options</summary>
						<div className="sp-row">
							{runMode}
							{inputView}
							{!fixed && validateInput}
						</div>
					</details>
				)}
			</section>
			<div className="sp-stack">
				<Result result={result} stale={stale} error={error} mode={mode} />
				<section className="sp-panel sp-stack">
					{plain ? (
						<details>
							<summary>For developers</summary>
							<div className="sp-stack">
								<code>{item.name}</code>
								<Tags item={item} />
								<Reference item={item} />
							</div>
						</details>
					) : (
						<Reference item={item} />
					)}
				</section>
			</div>
		</div>
	);
}

function Reference({ item }) {
	return (
		<>
			<Schema item={item} />
			<details>
				<summary>API example</summary>
				<p>
					Synthetic input. A real POST runs immediately{item.kind === "model" ? " and may incur charges" : ""}.
				</p>
				<pre tabIndex={0}>{apiExample(item)}</pre>
				<CopyText value={apiExample(item)}>Copy API example</CopyText>
			</details>
		</>
	);
}

function Tags({ item }) {
	return (
		<div className="sp-row">
			<span className="sp-tag">{item.kind === "model" ? "External in Live" : "Local"}</span>
			<span className="sp-tag">{item.permission}</span>
			<span className="sp-tag">{item.tool ? "MCP eligible · consent required" : "MCP off"}</span>
		</div>
	);
}

function Ability({ item, allowed, connections }) {
	const plain = React.useContext(Plain);
	const [detail, setDetail] = React.useState(null);
	const [error, setError] = React.useState(null);
	const [retry, setRetry] = React.useState(0);
	React.useEffect(() => {
		if (!allowed) return;
		const controller = new AbortController();
		const { signal } = controller;
		setError(null);
		studioRequest("playground/" + item.name, undefined, signal)
			.then((next) => {
				if (signal.aborted) return;
				if (
					["name", "protocolVersion", "contractVersion", "extensionVersion"].some(
						(field) => next[field] !== item[field],
					)
				)
					throw new Error("The extension changed. Reload Studio.");
				setDetail(next);
			})
			.catch((e) => {
				if (!signal.aborted) setError(e);
			});
		return () => controller.abort();
	}, [item, allowed, retry]);
	return (
		<article className="sp-stack">
			<header className="sp-stack">
				<div className="sp-between">
					<h2>{item.label}</h2>
					{!plain && <code>{item.name}</code>}
				</div>
				<p>{item.description}</p>
				{!plain && <Tags item={item} />}
			</header>
			{!allowed ? (
				<section className="sp-panel sp-stack">
					<p>Ask an administrator for access. This ability requires {item.permission}.</p>
					<Schema item={item} />
				</section>
			) : error ? (
				<>
					<Failure error={error} />
					<button onClick={() => setRetry((n) => n + 1)}>Try again</button>
				</>
			) : detail ? (
				<Runner item={item} detail={detail} connections={connections} />
			) : (
				<Waiting label={plain ? "Loading tool" : "Loading ability"} />
			)}
		</article>
	);
}

const starter =
	'import { createStudio } from "emdash-studio/platform"\nimport writing from "./writing"\n\nexport function createPlugin(options) {\n  return createStudio(options, { extensions: [writing] })\n}';

export function Playground({ items, selected, onSelect, access, connections, reload }) {
	const plain = React.useContext(Plain);
	const [query, setQuery] = React.useState("");
	const groups = new Map();
	for (const item of items) {
		if (
			![item.name, item.label, item.description, item.extensionName]
				.join(" ")
				.toLowerCase()
				.includes(query.toLowerCase().trim())
		)
			continue;
		if (!groups.has(item.extension)) groups.set(item.extension, []);
		groups.get(item.extension).push(item);
	}
	if (!selected)
		return (
			<section className="sp-panel sp-stack">
				<h2>Register your first ability</h2>
				<p>
					Define a writing extension with Playground enabled. Import it in your server entrypoint and restart
					EmDash.
				</p>
				<pre tabIndex={0}>{starter}</pre>
				<div className="sp-row">
					<CopyText value={starter}>Copy registration</CopyText>
					<button onClick={reload}>Recheck abilities</button>
				</div>
			</section>
		);
	return (
		<div className="sp-workspace">
			<aside className="sp-stack" aria-label={plain ? "Tools" : "Registered abilities"}>
				{(!plain || items.length > 6) && (
					<label>
						{plain ? "Find a tool" : "Find an ability"}
						<input
							type="search"
							placeholder={plain ? "Search tools" : "Search abilities"}
							value={query}
							onChange={(e) => setQuery(e.target.value)}
						/>
					</label>
				)}
				{!groups.size && <p>{plain ? "No matching tools." : "No matching abilities."}</p>}
				{Array.from(groups, ([key, entries]) => (
					<div key={key} className="sp-group">
						<h3>{entries[0].extensionName}</h3>
						{entries.map((item) => (
							<button
								key={item.name}
								aria-current={item.name === selected.name ? "true" : undefined}
								onClick={() => onSelect(item.name)}
							>
								{!access.allowed.includes(item.name) ? (
									<LockKey />
								) : item.kind === "model" ? (
									<Plugs />
								) : (
									<BracketsCurly />
								)}
								{item.label}
								{item.name === selected.name && <ArrowRight />}
							</button>
						))}
					</div>
				))}
			</aside>
			<Ability
				key={selected.name}
				item={selected}
				allowed={access.allowed.includes(selected.name)}
				connections={connections}
			/>
		</div>
	);
}
