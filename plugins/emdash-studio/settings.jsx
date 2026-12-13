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
import { changedTasks, defaults, limits, matchesCheck, resolveModels, sameSettings, tasks } from "./ai-options.mjs";

const endpoint = "/_emdash/api/plugins/model-studio/settings/ai";
const labels = {
	default: "Default model",
	assistant: "Assistant",
	post: "Post suggestions",
	theme: "Theme suggestions",
};
const states = { supported: "JSON mode", test: "Needs test", unsupported: "Other workflow", retired: "Retired" };
const issues = {
	offline: "Model discovery is unavailable. Connect Workers AI to browse and test models.",
	denied: "Cloudflare denied catalog access. Check Workers AI metadata read permissions.",
	unavailable: "Cloudflare could not load the catalog. Refresh to retry.",
	partial: "Only part of the catalog loaded. Refresh to get the remaining models.",
	empty: "Cloudflare returned no models. Check your account and refresh.",
};
const controls = {
	temperature: ["Temperature", 0, 1, 0.01],
	top_p: ["Top-p", 0.01, 1, 0.01],
	max_tokens: ["Maximum tokens", 32, null, 1],
};

async function request(path, body) {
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

async function inspectSelection(listing, record, choices) {
	if (!record.canInspect || listing.stale) return listing;
	const selected = new Set(Object.values(resolveModels(record.siteModel, choices)));
	const pending = listing.models.filter(
		(m) => selected.has(m.name) && !m.controls.length && !m.inspected && ["supported", "test"].includes(m.support),
	);
	if (!pending.length) return listing;
	const details = await Promise.all(
		pending.map(async (m) => {
			const info = await request("/model?name=" + encodeURIComponent(m.name)).catch(() => null);
			return { ...m, ...info, inspected: true };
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

function Parameters({ task, model, value, onChange, t }) {
	const supported = model.controls
		.map((key) => {
			const [label, low, high, step] = controls[key];
			const [providerMin, providerMax] = model.ranges?.[key] ?? [low, high ?? limits[task]];
			const min = Math.max(low, providerMin);
			const max = Math.min(high ?? limits[task], providerMax);
			return { key, label, min, max, step };
		})
		.filter(({ min, max }) => min <= max);
	if (!supported.length)
		return <p className="text-xs text-kumo-subtle">{t("No controls are available for this task.")}</p>;
	return (
		<details className="ms-tuning">
			<summary className="text-xs text-kumo-subtle">{t("Advanced controls")}</summary>
			<div className="ms-parameters">
				{supported.map(({ key, label, min, max, step }) => {
					return (
						<Input
							key={key}
							type="number"
							label={t(label)}
							min={min}
							max={max}
							step={step}
							placeholder={t("Default")}
							description={min + " – " + max}
							value={value[key] ?? ""}
							onChange={(e) => {
								const next = { ...value };
								if (e.target.value === "") delete next[key];
								else next[key] = Number(e.target.value);
								onChange(next);
							}}
						/>
					);
				})}
			</div>
			<p className="text-xs text-kumo-subtle">
				{t("Leave blank for defaults. Changing the model clears these values.")}
			</p>
		</details>
	);
}

export function AISettings({ onSaved, onDirty, onBusy }) {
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
	const dirty = !!draft && !sameSettings(saved.value, draft);
	React.useEffect(() => {
		onDirty(dirty);
	}, [dirty]);
	async function perform(key, action) {
		setBusy(key);
		onBusy(true);
		setError("");
		setNotice("");
		try {
			await action();
		} catch (e) {
			setError(e.message || t("Request failed."));
		} finally {
			setBusy("");
			onBusy(false);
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
	const canPick = !!listing?.models.length;
	const changed = changedTasks(saved.siteModel, saved.value, draft);
	const find = (name) => listing?.models.find((m) => m.name === name);
	const hasCheck = (task) => matchesCheck(saved.checks[task], saved.source, models[task], draft.parameters[task]);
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
	function edit(next) {
		setError("");
		setNotice("");
		setDraft(next);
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
			setNotice(t(labels[task]) + " · " + t("Validated sample output") + " · " + result.elapsed + " ms");
		});
	}
	function save(event) {
		event.preventDefault();
		if (!dirty || busy || pending.length || blocked) return;
		perform("save", async () => {
			const result = await request("/save", { revision: saved.revision, value: draft });
			setSaved({ ...saved, ...result });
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
				<h2 className="text-lg font-semibold">{t("Workers AI settings")}</h2>
				<Switch
					label={t("Enable Workers AI")}
					checked={draft.enabled}
					disabled={!!busy}
					onCheckedChange={(enabled) => edit({ ...draft, enabled })}
				/>
			</div>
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
							? "Save to enable Workers AI before selecting models that need a test."
							: "When disabled, inference and model tests are off. Manual editing and examples remain available.",
					)}
				</p>
			)}
			<fieldset disabled={!!busy} className="ms-assignments rounded-lg border bg-kumo-base">
				<div className="ms-icon font-semibold">
					<SlidersHorizontal />
					{t("Model assignments")}
				</div>
				{["default", ...tasks].map((slot) => {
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
											<span className="text-xs text-kumo-subtle">{t(base ? "Site default" : "Inherited")}</span>
										)}
									</h3>
									<code className="text-xs">{name}</code>
									{base && (
										<p className="text-xs text-kumo-subtle">
											{t("Tasks inherit this model unless you choose an override.")}
										</p>
									)}
									{slot === "post" && (
										<p className="text-xs text-kumo-subtle">{t("Also used in the saved-post editor.")}</p>
									)}
								</div>
								<div className="ms-actions">
									{explicit && (
										<Button type="button" variant="ghost" size="sm" onClick={() => select(slot, null)}>
											{t(base ? "Use site default" : "Use default")}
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
											disabled={!available || !draft.enabled || !saved.value.enabled}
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
							{!base && available && !model.controls.length && (
								<p className="text-xs text-kumo-subtle">{t("Tuning controls are unavailable for this model.")}</p>
							)}
							{!base && model?.controls.length > 0 && !listing.stale && (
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
				})}
			</fieldset>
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
						? t("All Studio tasks")
						: changed.map((key) => t(labels[key])).join(", ") || t("Model assignments")}
				</p>
			)}
			<div className="ms-row">
				<div className="ms-actions">
					<Button
						type="submit"
						variant="primary"
						icon={<FloppyDisk />}
						loading={busy === "save"}
						disabled={!!busy || !dirty || !!pending.length || blocked}
					>
						{t("Save settings")}
					</Button>
					<Button type="button" variant="secondary" disabled={!!busy || !dirty} onClick={() => edit(saved.value)}>
						{t("Discard")}
					</Button>
				</div>
				<Button
					type="button"
					variant="ghost"
					disabled={!!busy || sameSettings(draft, defaults)}
					onClick={() => edit(defaults)}
				>
					{t("Restore defaults")}
				</Button>
			</div>
			<Dialog.Root open={!!picker} onOpenChange={(open) => !open && setPicker(null)}>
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
			<Dialog.Root open={!!test} onOpenChange={(open) => !open && setTest(null)}>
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
