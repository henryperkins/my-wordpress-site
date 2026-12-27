import * as React from "react";
import { Badge, Button, Dialog, Input, Loader, Select, Switch } from "@cloudflare/kumo";
import {
	ArrowsClockwise,
	CaretDown,
	CheckCircle,
	FloppyDisk,
	Play,
	Plugs,
	SlidersHorizontal,
} from "@phosphor-icons/react";
import { useLingui } from "@lingui/react";
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import {
	changedTasks,
	contractKey,
	controlBounds,
	defaults,
	numericControls,
	matchesCheck,
	resolveModels,
	sameSettings,
	tasks,
	tokenLimit,
	tuningProblem,
} from "./ai-options.mjs";
import { accessChecked } from "./studio-request.mjs";
import { Hidden } from "./studio-ui.jsx";

const endpoint = "/_emdash/api/plugins/model-studio/settings/ai";
const labels = {
	default: "Default model",
	post: "Writing",
	theme: "Design",
	assistant: "Post-field questions",
};
const uses = {
	post: "Used by Write a post, and by suggestions in the post and page editors.",
	theme: "Used by Customize theme.",
	assistant: "Used by Ask about your site, only when someone turns on AI help there.",
};
const states = { supported: "JSON mode", test: "Needs test", unsupported: "Other workflow", retired: "Retired" };
const issues = {
	offline: "Model discovery is unavailable. Connect Workers AI to browse and test models.",
	denied: "Cloudflare denied catalog access. Check Workers AI metadata read permissions.",
	unavailable: "Cloudflare could not load the catalog. Refresh to retry.",
	partial: "Only part of the catalog loaded. Refresh to get the remaining models.",
	empty: "Cloudflare returned no models. Check your account and refresh.",
};
const effortLabels = {
	none: "Off",
	enabled: "On",
	minimal: "Minimal",
	low: "Low",
	medium: "Medium",
	high: "High",
	xhigh: "Extra high",
	max: "Maximum",
};
const formats = { named: "Named JSON schema", schema: "JSON schema", object: "JSON object", prompt: "Prompted JSON" };

function ModelDetails({ model, t, params }) {
	const { format, reasoning } = model.capabilities ?? {};
	const summary = [];
	if (formats[format]) summary.push(t(formats[format]));
	if (model.contextWindow) summary.push(model.contextWindow.toLocaleString() + " " + t("context tokens"));
	if (model.vision) summary.push(t("Vision"));
	if (model.tools) summary.push(t("Tool calling"));
	if (reasoning) {
		const level = reasoning.choices.includes(params?.reasoning_effort) ? params.reasoning_effort : reasoning.automatic;
		const label = reasoning.mandatory ? t("Reasoning required") : t("Reasoning");
		summary.push(label + " · " + (level ? t(effortLabels[level]) : t("Provider default")));
	}
	if (model.inspected && model.inspected !== "failed" && !model.schemaFound && !model.ranges)
		summary.push(t("Catalog information only"));
	return summary.length ? <p className="text-xs text-kumo-subtle">{summary.join(" · ")}</p> : null;
}

async function request(path, body) {
	if (body) await accessChecked();
	const response = await apiFetch(
		endpoint + path,
		body
			? {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				}
			: undefined,
	);
	return parseApiResponse(response);
}

async function inspectSelection(listing, record, choices, retry = false) {
	if (!record.canInspect || listing.stale) return listing;
	const selected = new Set([
		choices.model ?? record.siteModel,
		...Object.values(resolveModels(record.siteModel, choices)),
	]);
	const pending = listing.models.filter(
		(m) =>
			selected.has(m.name) &&
			["supported", "test"].includes(m.support) &&
			(m.inspected === undefined || (retry && m.inspected === "failed")),
	);
	if (!pending.length) return listing;
	const details = await Promise.all(
		pending.map(async (m) => {
			const info = await request("/model?name=" + encodeURIComponent(m.name)).catch(() => null);
			if (!info) return { ...m, inspected: "failed" };
			if (info.capabilities && info.schemaFound !== true)
				return { ...m, ...info, capabilities: info.capabilities, inspected: "catalog-only" };
			return {
				...m,
				...info,
				capabilities: info.capabilities,
				inspected: true,
				support: info.capabilities?.format === "unsupported" ? "unsupported" : m.support,
			};
		}),
	);
	return { ...listing, models: listing.models.map((m) => details.find((row) => row.name === m.name) ?? m) };
}

function Catalog({ listing, slot, selected, canTest, onChoose, t }) {
	const [query, setQuery] = React.useState("");
	const [filter, setFilter] = React.useState("all");
	const [category, setCategory] = React.useState("all");
	const [author, setAuthor] = React.useState("all");
	const authors = [...new Set(listing.models.map((m) => m.author).filter(Boolean))].sort();
	const categories = [...new Set(listing.models.map((m) => m.task))].sort();
	const matches = listing.models.filter(
		(m) =>
			(category === "all" || category === m.task) &&
			(author === "all" || author === m.author) &&
			(filter === "all" || filter === m.support) &&
			[m.name, m.author, m.task, ...m.tags].join(" ").toLowerCase().includes(query.toLowerCase().trim()),
	);
	return (
		<>
			<Dialog.Title>
				{t("Choose a model")} · {t(labels[slot])}
			</Dialog.Title>
			<Dialog.Description>
				{t("Browse all Workers AI models. Studio uses structured text for this workflow.")}
			</Dialog.Description>
			<Input
				label={t("Search models")}
				placeholder={t("Model name, author or tag")}
				value={query}
				onChange={(e) => setQuery(e.target.value)}
			/>
			<div className="ms-filters">
				<Select
					className="w-full"
					label={t("Task")}
					value={category}
					onValueChange={(v) => v && setCategory(v)}
					items={["all", ...categories].map((value) => ({ value, label: value === "all" ? t("All tasks") : value }))}
				/>
				<Select
					className="w-full"
					label={t("Author")}
					value={author}
					onValueChange={(v) => v && setAuthor(v)}
					items={["all", ...authors].map((value) => ({ value, label: value === "all" ? t("All authors") : value }))}
				/>
				<Select
					className="w-full"
					label={t("Compatibility")}
					value={filter}
					onValueChange={(v) => v && setFilter(v)}
					items={["all", ...Object.keys(states)].map((value) => ({
						value,
						label: value === "all" ? t("All models") : t(states[value]),
					}))}
				/>
			</div>
			<div role="status" className="text-xs text-kumo-subtle">
				{t("Matching models")} · {matches.length}
			</div>
			<ul className="ms-models" key={query + filter + category + author}>
				{matches.map((m) => {
					const reason =
						m.support === "test"
							? canTest
								? "Test this model for each assigned task before saving."
								: "Enable Workers AI and save before choosing this model."
							: m.support === "unsupported"
								? "This model has no compatible Studio workflow."
								: m.support === "retired"
									? "This model is retired."
									: null;
					return (
						<li key={m.name} className="border-t">
							<div>
								<strong>{m.name}</strong>
								<p className="text-xs text-kumo-subtle">
									{m.task} · {m.author} {m.tags.length > 0 && "· " + m.tags.join(", ")} {m.price && "· " + m.price}
								</p>
								<ModelDetails model={m} t={t} />
								{m.requiresPaidAccess && <p className="text-xs font-medium">{t("Paid access required")}</p>}
								{m.description && <p>{m.description}</p>}
								{m.sunset && (
									<p className="text-xs text-kumo-subtle">
										{t("Retirement date")} · {m.sunset}
									</p>
								)}
								{reason && <p className="text-xs text-kumo-subtle">{t(reason)}</p>}
							</div>
							<div className="ms-pick">
								<Badge variant="secondary">{t(states[m.support])}</Badge>
								<Button
									size="sm"
									variant="secondary"
									aria-label={t("Choose") + " " + m.name}
									disabled={
										listing.stale ||
										(m.support === "test" && !canTest) ||
										!["supported", "test"].includes(m.support) ||
										m.name === selected
									}
									onClick={() => onChoose(m.name)}
								>
									{m.name === selected ? t("Selected") : t("Choose")}
								</Button>
							</div>
						</li>
					);
				})}
				{!matches.length && <li>{t("No matches. Try another search or filter.")}</li>}
			</ul>
		</>
	);
}

function NumericControl({ label, min, max, step, placeholder, description, value, onChange, t }) {
	const [text, setText] = React.useState(() => (value == null ? "" : String(value)));
	const lastValue = React.useRef(value);
	React.useEffect(() => {
		if (Object.is(value, lastValue.current)) return;
		lastValue.current = value;
		setText((current) => {
			const parsed = current === "" ? undefined : Number(current);
			return Object.is(parsed, value) ? current : value == null ? "" : String(value);
		});
	}, [value]);
	return (
		<Input
			type="number"
			label={t(label)}
			min={min}
			max={max}
			step={step}
			placeholder={placeholder}
			description={description}
			value={text}
			onChange={(event) => {
				if (event.target.validity?.badInput) return;
				const next = event.target.value;
				setText(next);
				if (next === "") return onChange(undefined);
				const parsed = Number(next);
				if (Number.isFinite(parsed)) onChange(parsed);
			}}
		/>
	);
}

function Parameters({ task, model, value, onChange, t }) {
	const reasoning = model.capabilities?.reasoning;
	const canReason = model.controls.includes("reasoning_effort") && reasoning?.choices.length;
	const supported = model.controls
		.filter((key) => Object.hasOwn(numericControls, key))
		.map((key) => {
			const [label, , , integer] = numericControls[key];
			const [min, max] = controlBounds(model, key);
			return { key, label, min, max, step: integer ? 1 : "any" };
		})
		.filter(({ min, max }) => min <= max);
	const problem = tuningProblem(model, value);
	function change(key, v) {
		const next = { ...value };
		if (v === undefined) delete next[key];
		else next[key] = v;
		onChange(next);
	}
	if (!supported.length && !canReason && !problem)
		return <p className="text-xs text-kumo-subtle">{t("No verified controls are available for this task.")}</p>;
	return (
		<>
			{problem && (
				<div className="ms-actions text-kumo-danger" role="alert">
					{t(problem)}
					{Object.keys(value).length > 0 && (
						<Button type="button" variant="secondary" size="sm" onClick={() => onChange({})}>
							{t("Reset controls")}
						</Button>
					)}
				</div>
			)}
			<details className="ms-tuning">
				<summary className="text-xs text-kumo-subtle">{t("Advanced controls")}</summary>
				<div className="ms-parameters">
					{!!canReason && (
						<Select
							label={t("Reasoning effort")}
							className="w-full"
							value={reasoning.choices.includes(value.reasoning_effort) ? value.reasoning_effort : "auto"}
							items={[
								{ value: "auto", label: t("Automatic") + " · " + t(effortLabels[reasoning.automatic]) },
								...reasoning.choices.map((level) => ({ value: level, label: t(effortLabels[level]) })),
							]}
							onValueChange={(level) => level && change("reasoning_effort", level === "auto" ? undefined : level)}
						/>
					)}
					{supported.map(({ key, label, min, max, step }) => {
						const fallback =
							task === "assistant" && key === "temperature" && min === 0 && value.top_p == null
								? 0
								: key === "max_tokens"
									? tokenLimit(model)
									: model.capabilities?.defaults?.[key];
						const description =
							max === Number.MAX_SAFE_INTEGER
								? "≥ " + min.toLocaleString()
								: min === max
									? min.toLocaleString()
									: min.toLocaleString() + " – " + max.toLocaleString();
						return (
							<NumericControl
								key={key}
								label={label}
								min={min}
								max={max}
								step={step}
								placeholder={fallback == null ? t("Default") : String(fallback)}
								description={description}
								value={value[key]}
								onChange={(v) => change(key, v)}
								t={t}
							/>
						);
					})}
				</div>
				<p className="text-xs text-kumo-subtle">
					{reasoning?.default && t("Provider reasoning default") + " · " + t(effortLabels[reasoning.default]) + ". "}
					{t("Leave blank for defaults. Changing the model clears these values.")}
				</p>
			</details>
		</>
	);
}

// One form with one Save. The shared model sits between the two groups because it follows the default,
// but testing it and turning it on are separate decisions with their own buttons.
export function AISettings({ onSaved, onDirty, onBusy, sharing, status, recheck, shared, notes = {} }) {
	const { i18n } = useLingui();
	const t = (message) => i18n._(message);
	const [saved, setSaved] = React.useState(null);
	const [draft, setDraft] = React.useState(null);
	const [listing, setListing] = React.useState(null);
	const [busy, setBusy] = React.useState("");
	const [error, setError] = React.useState("");
	const [notice, setNotice] = React.useState("");
	const [picker, setPicker] = React.useState(null);
	const [test, setTest] = React.useState(null);
	const form = React.useRef(null);
	const hidden = React.useContext(Hidden);
	// These dialogs sit outside the page, so hiding it doesn't hide them. One of them starts a paid test, and
	// that decision has to be made again once access has been checked.
	React.useEffect(() => {
		if (!hidden) return;
		if (test) setNotice(t("Your access had to be checked again, so the test wasn’t sent."));
		setTest(null);
		setPicker(null);
	}, [hidden]);
	// Shared AI follows these settings, so a status worked out from other ones says nothing about them. Ask
	// once more when that happens. If someone else has saved since, saving here is refused anyway.
	const basis = status?.settingsRevision;
	React.useEffect(() => {
		if (saved && status && basis !== saved.revision) recheck();
	}, [saved?.revision, basis]);
	const dirty = !!saved && !!draft && (saved.invalid === true || !sameSettings(saved.value, draft));
	React.useEffect(() => {
		onDirty(dirty);
	}, [dirty]);
	async function perform(key, action) {
		setBusy(key);
		onBusy(key === "save" ? "save" : tasks.includes(key) ? "test" : "");
		setError("");
		setNotice("");
		try {
			await action();
		} catch (e) {
			setError(e.message || t("Request failed."));
		} finally {
			setBusy("");
			onBusy("");
		}
	}
	function load() {
		return perform("load", async () => {
			const result = await request("");
			setSaved(result);
			setDraft(result.value);
			setListing(await inspectSelection(await request("/models"), result, result.value));
		});
	}
	React.useEffect(() => {
		load();
	}, []);
	if (!saved)
		return error ? (
			<div role="alert">
				{error}{" "}
				<Button variant="secondary" onClick={load}>
					{t("Retry")}
				</Button>
			</div>
		) : (
			<p role="status">
				<Loader size="sm" /> {t("Loading settings…")}
			</p>
		);
	const models = resolveModels(saved.siteModel, draft);
	const connected = saved.source !== "offline";
	const defaultName = draft.model ?? saved.siteModel;
	const replaced = defaultName !== (saved.value.model ?? saved.siteModel);
	// What saving does to shared AI. Its approval belongs to one model, so it's paused while another model is
	// the default or AI is off, and comes back as soon as neither is true.
	const now = status && basis === saved.revision ? status : null;
	const approved = now?.activeModel ?? now?.pausedModel;
	const waits = dirty && (replaced || draft.enabled !== saved.value.enabled);
	const stopsSharing = !!now?.activeModel && (replaced || !draft.enabled);
	const resumesSharing = !now?.activeModel && !!approved && dirty && draft.enabled && defaultName === approved;
	// Until that's known, say what each possibility would mean.
	const unknown = sharing && !now && waits;
	const canPick = !!listing?.models.length;
	const changed = changedTasks(saved.siteModel, saved.value, draft);
	const find = (name) => listing?.models.find((m) => m.name === name);
	const hasCheck = (task) => {
		const check = saved.checks[task];
		const model = find(models[task]);
		const computed = contractKey(model);
		const contract =
			model?.inspected === "failed" || model?.inspected === "catalog-only" || computed === undefined
				? (check?.contract ?? computed)
				: computed;
		return matchesCheck(
			check,
			saved.source,
			models[task],
			draft.parameters[task],
			contract,
			task === "theme" ? saved.themePolicy : undefined,
		);
	};
	const requireListing = changed.filter(
		(task) => models[task] !== saved.siteModel || Object.keys(draft.parameters[task] ?? {}).length,
	);
	const needsTest = (task) =>
		requireListing.includes(task) &&
		(hasCheck(task) ? !saved.checks[task].passed : find(models[task])?.support === "test");
	const pending = tasks.filter(needsTest);
	const selections = requireListing.map((task) => models[task]);
	if (draft.model && draft.model !== saved.value.model) selections.push(draft.model);
	const blocked = selections.some((name) => listing?.stale || !["supported", "test"].includes(find(name)?.support));
	const invalid = (task) => {
		const model = find(models[task]);
		return !!model && !!tuningProblem(model, draft.parameters[task]);
	};
	const invalidSettings = tasks.some((task) => {
		if (!invalid(task)) return false;
		if (draft.enabled && !saved.value.enabled) return changed.includes(task);
		return draft.enabled || changed.includes(task);
	});
	function edit(next) {
		setError("");
		setNotice("");
		setDraft(next);
	}
	function restore(next) {
		edit(next);
		if (saved.canInspect && listing)
			perform("inspect", async () => setListing(await inspectSelection(listing, saved, next)));
	}
	function select(slot, name) {
		const next = { ...draft, overrides: { ...draft.overrides }, parameters: { ...draft.parameters } };
		if (slot === "default") next.model = name;
		else if (name) next.overrides[slot] = name;
		else delete next.overrides[slot];
		const updated = resolveModels(saved.siteModel, next);
		for (const task of tasks) if (models[task] !== updated[task]) delete next.parameters[task];
		edit(next);
		setPicker(null);
		if (saved.canInspect && listing)
			perform("inspect", async () => setListing(await inspectSelection(listing, saved, next)));
	}
	function verify(task) {
		setTest(null);
		perform(task, async () => {
			let result;
			try {
				result = await request("/test", {
					model: models[task],
					task,
					parameters: draft.parameters[task] ?? {},
					confirmed: true,
				});
			} catch (error) {
				// Refresh the test record without replacing any of the unsaved choices.
				const latest = await request("").catch(() => null);
				if (latest) setSaved({ ...saved, checks: latest.checks });
				throw error;
			}
			setSaved({ ...saved, checks: { ...saved.checks, [task]: result } });
			const model = find(models[task]);
			if (saved.canInspect && listing && (model?.inspected === undefined || model?.inspected === "failed"))
				setListing(await inspectSelection(listing, saved, draft, true));
			setNotice(t(labels[task]) + " · " + t("Validated sample output") + " · " + result.elapsed + " ms");
		});
	}
	function save(event) {
		event.preventDefault();
		if (!dirty || busy || pending.length || blocked || invalidSettings) return;
		perform("save", async () => {
			const result = await request("/save", { revision: saved.revision, value: draft });
			setSaved({ ...saved, ...result, invalid: false });
			setDraft(result.value);
			onSaved({
				enabled: result.value.enabled,
				ready: result.value.enabled && connected,
				models: resolveModels(saved.siteModel, result.value),
				model: result.value.model ?? saved.siteModel,
			});
			setNotice(t("Settings saved. New requests will use these choices."));
		});
	}
	const locked = !!busy || !draft.enabled || !saved.value.enabled;
	function assignment(slot) {
		const base = slot === "default";
		const name = base ? (draft.model ?? saved.siteModel) : models[slot];
		const explicit = base ? draft.model : draft.overrides[slot];
		const model = find(name);
		const checked = saved.checks[slot];
		const tested = !base && hasCheck(slot);
		const available = connected && model && ["supported", "test"].includes(model.support) && !listing?.stale;
		return (
			<section key={slot} aria-label={t(labels[slot])} className="border-t">
				<div className="ms-row">
					<div className="ms-choice">
						<h3 className="font-semibold">
							{t(labels[slot])}{" "}
							{!explicit && (
								<span className="text-xs text-kumo-subtle">
									{t(base ? "Set in the site’s code" : "Uses the default model")}
								</span>
							)}
						</h3>
						<code className="text-xs">{name}</code>
						<p className="text-xs text-kumo-subtle">
							{t(base ? "Every tool below uses this model unless you choose another for it." : uses[slot])}
							{notes[slot] && " " + t(notes[slot])}
						</p>
					</div>
					<div className="ms-actions">
						{explicit && (
							<Button type="button" variant="ghost" size="sm" onClick={() => select(slot, null)}>
								{t(base ? "Use the site’s own default" : "Use the default model")}
							</Button>
						)}
						<Button
							type="button"
							variant="secondary"
							size="sm"
							disabled={!canPick}
							onClick={() => setPicker(slot)}
						>
							{t(base ? "Browse models" : "Change")} <CaretDown />
						</Button>
						{!base && (
							<Button
								type="button"
								variant="secondary"
								size="sm"
								icon={<Play />}
								loading={busy === slot}
								disabled={!available || invalid(slot) || !draft.enabled || !saved.value.enabled}
								onClick={() => form.current.reportValidity() && setTest(slot)}
							>
								{t("Test model")}
							</Button>
						)}
					</div>
				</div>
				{!listing?.issue && listing && !available && (
					<p className="text-kumo-danger">{t("Unavailable in the current catalog. Choose a replacement.")}</p>
				)}
				{tested && (
					<p className={"ms-icon text-xs " + (checked.passed ? "text-kumo-subtle" : "text-kumo-danger")}>
						{checked.passed && <CheckCircle />}
						{t(checked.passed ? "Sample passed" : "Sample failed")} · {new Date(checked.at).toLocaleString()} ·{" "}
						{checked.elapsed} ms
					</p>
				)}
				{!base && needsTest(slot) && (
					<p className="text-xs text-kumo-subtle">{t("Test this assignment before saving.")}</p>
				)}
				{!base && available && <ModelDetails model={model} t={t} params={draft.parameters[slot]} />}
				{!base && available && (
					<Parameters
						key={name}
						task={slot}
						model={model}
						t={t}
						value={draft.parameters[slot] ?? {}}
						onChange={(values) => {
							const parameters = { ...draft.parameters };
							if (Object.keys(values).length) parameters[slot] = values;
							else delete parameters[slot];
							edit({ ...draft, parameters });
						}}
					/>
				)}
			</section>
		);
	}
	return (
		<form
			ref={form}
			className="ms-settings text-sm"
			onSubmit={save}
			onInvalid={(event) => {
				const group = event.target.closest("details");
				if (group) group.open = true;
			}}
		>
			<div className="ms-row">
				<h3 className="text-base font-semibold">{t("AI for this site")}</h3>
				<Switch
					label={t("Enable Workers AI")}
					checked={draft.enabled}
					disabled={!!busy}
					onCheckedChange={(enabled) => edit({ ...draft, enabled })}
				/>
			</div>
			{saved.invalid && (
				<p role="alert" className="text-kumo-danger">
					{t("Stored Workers AI settings were invalid. Save to replace them or restore defaults.")}
				</p>
			)}
			<div className="ms-connection rounded-lg border bg-kumo-base">
				<div className="ms-row">
					<span className="ms-icon font-semibold">
						<Plugs />
						{t("Connection")}{" "}
						<Badge variant={connected ? "success" : "secondary"}>
							{t(
								saved.source === "binding"
									? "Worker binding"
									: saved.source === "rest"
										? "Local REST adapter"
										: "Not connected",
							)}
						</Badge>
					</span>
					<Button
						type="button"
						size="sm"
						variant="secondary"
						icon={<ArrowsClockwise />}
						loading={busy === "refresh"}
						disabled={!!busy}
						onClick={() =>
							perform("refresh", async () =>
								setListing(await inspectSelection(await request("/models?refresh=1"), saved, draft)),
							)
						}
					>
						{t("Refresh catalog")}
					</Button>
				</div>
				{!connected && (
					<p>
						{t(
							"Connect the AI binding on your Worker. For local development, set STUDIO_ACCOUNT_ID and STUDIO_AI_TOKEN in .dev.vars and restart the server.",
						)}
					</p>
				)}
				{busy === "load" && <p role="status">{t("Loading model catalog…")}</p>}
				{busy === "inspect" && <p role="status">{t("Checking supported controls…")}</p>}
				{listing?.issue && connected && <p role="status">{t(issues[listing.issue])}</p>}
				<p className="text-xs text-kumo-subtle">
					{listing?.updated && (
						<>
							{listing.stale && t("Cached") + " · "}
							{listing.models.length} {t("models")} · {new Date(listing.updated).toLocaleString()} ·{" "}
						</>
					)}
					<a
						className="underline"
						href="https://developers.cloudflare.com/workers-ai/models/"
						target="_blank"
						rel="noreferrer"
					>
						{t("Cloudflare models and pricing")}
					</a>
				</p>
			</div>
			{(!draft.enabled || !saved.value.enabled) && (
				<p role="status">
					{t(
						!saved.value.enabled && draft.enabled
							? "Save to enable Workers AI before changing models or controls."
							: "When disabled, inference and model tests are off. Manual editing and examples remain available.",
					)}
				</p>
			)}
			<fieldset disabled={locked} className="ms-assignments ms-default rounded-lg border bg-kumo-base">
				{assignment("default")}
			</fieldset>
			{shared?.({
				waiting: resumesSharing ? "resumes" : waits && (draft.enabled && now ? "test" : "off"),
			})}
			<fieldset
				disabled={locked}
				className="ms-assignments rounded-lg border bg-kumo-base"
				aria-label={t("Models for Model Studio’s own tools")}
			>
				<div className="ms-icon font-semibold">
					<SlidersHorizontal />
					{t("Models for Model Studio’s own tools")}
				</div>
				{["post", "theme", "assistant"].map(assignment)}
			</fieldset>
			{stopsSharing && (
				<p role="status" className="ms-si-stale rounded-md border p-3">
					{t(
						replaced
							? "Saving this turns off shared AI. Your plugins were approved to use a different model, so test the new one and turn it on again above."
							: "Saving this also stops shared AI for every plugin, until you turn AI back on.",
					)}
				</p>
			)}
			{resumesSharing && (
				<p role="status" className="ms-si-stale rounded-md border p-3">
					{t("Saving this turns shared AI back on with")} {approved}.{" "}
					{t(
						"It was tested and turned on before, so your plugins can use it without a new test, and each use may be billed.",
					)}
				</p>
			)}
			{unknown && (
				<p role="status" className="ms-si-stale rounded-md border p-3">
					{t("Shared AI hasn’t been checked since these settings were saved.")}{" "}
					{draft.enabled ? (
						<>
							{t("If it was on before with")} {defaultName},{" "}
							{t("saving this turns shared AI back on without a new test, and each use may be billed.")}
							{replaced && " " + t("If it’s on with another model now, saving this stops it.")}
						</>
					) : (
						t("If it’s on, saving this stops it for every plugin, until you turn AI back on.")
					)}
				</p>
			)}
			{error && (
				<div role="alert" className="ms-actions text-kumo-danger">
					{error}
					<Button type="button" variant="secondary" onClick={load}>
						{t("Reload settings")}
					</Button>
				</div>
			)}
			{notice && <p role="status">{notice}</p>}
			{blocked && <p role="status">{t("Refresh the catalog or discard unavailable assignments before saving.")}</p>}
			{dirty && (
				<p className="text-kumo-subtle">
					{t("Unsaved changes")} ·{" "}
					{draft.enabled !== saved.value.enabled
						? t("AI for this site")
						: changed.map((key) => t(labels[key])).join(", ") || t("Default model")}
				</p>
			)}
			<div className="ms-row">
				<div className="ms-actions">
					<Button
						type="submit"
						variant="primary"
						icon={<FloppyDisk />}
						loading={busy === "save"}
						disabled={!!busy || !dirty || !!pending.length || blocked || invalidSettings}
					>
						{t("Save settings")}
					</Button>
					<Button
						type="button"
						variant="secondary"
						disabled={!!busy || sameSettings(saved.value, draft)}
						onClick={() => restore(saved.value)}
					>
						{t("Discard")}
					</Button>
				</div>
				<Button
					type="button"
					variant="ghost"
					disabled={!!busy || sameSettings(draft, defaults)}
					onClick={() => restore(defaults)}
				>
					{t("Restore defaults")}
				</Button>
			</div>
			<Dialog.Root open={!!picker && !hidden} onOpenChange={(open) => !open && setPicker(null)}>
				<Dialog className="ms-catalog-dialog space-y-3 p-5">
					{picker && (
						<Catalog
							listing={listing}
							slot={picker}
							canTest={draft.enabled && saved.value.enabled}
							selected={picker === "default" ? (draft.model ?? saved.siteModel) : models[picker]}
							t={t}
							onChoose={(name) => select(picker, name)}
						/>
					)}
					<Button type="button" variant="secondary" onClick={() => setPicker(null)}>
						{t("Cancel")}
					</Button>
				</Dialog>
			</Dialog.Root>
			<Dialog.Root open={!!test && !hidden} onOpenChange={(open) => !open && setTest(null)}>
				<Dialog className="ms-test-dialog space-y-4 p-6">
					<Dialog.Title>{t("Run a model test?")}</Dialog.Title>
					<Dialog.Description>
						{t(
							"This sends one sample to Cloudflare and uses inference quota. Your content and settings stay unchanged.",
						)}
					</Dialog.Description>
					{test && (
						<p className="text-sm">
							{t(labels[test])} · <code>{models[test]}</code>
						</p>
					)}
					{test && (
						<p className="text-sm">
							{t("Sample limit")} ·{" "}
							{(() => {
								const limit = tokenLimit(find(models[test]), draft.parameters[test]);
								return limit == null
									? t("Model default, including any reasoning")
									: `${limit.toLocaleString()} ${t("tokens, including any reasoning")}`;
							})()}
						</p>
					)}
					{test && find(models[test])?.requiresPaidAccess && (
						<p className="text-sm">{t("This model requires Workers Paid or prepaid AI Gateway credits.")}</p>
					)}
					<div className="flex gap-2">
						<Button type="button" variant="secondary" onClick={() => setTest(null)}>
							{t("Cancel")}
						</Button>
						<Button type="button" variant="primary" onClick={() => verify(test)}>
							{t("Run test")}
						</Button>
					</div>
				</Dialog>
			</Dialog.Root>
		</form>
	);
}
