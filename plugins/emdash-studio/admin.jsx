import { Badge, Banner, Button, ClipboardText, Dialog, Input, InputArea, Loader, Select, Tabs } from "@cloudflare/kumo";
import { useLingui } from "@lingui/react";
import {
	ArrowsClockwise,
	ChatCircleText,
	GearSix,
	Desktop,
	DeviceMobile,
	FloppyDisk,
	MagicWand,
	Palette,
	Article,
	Plugs,
} from "@phosphor-icons/react";
import { AISettings } from "./settings.jsx";
import { Assistant } from "./assistant.jsx";
import { examples } from "./examples.mjs";
import { draftRequest, limits } from "./content.mjs";
import * as React from "react";
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import { colors, contrastProblem, fonts, sameTheme, spacing, themeFromLink, themeCSS } from "./theme.mjs";
import "./admin.css";

const { useState, useRef, useEffect } = React;
const baseURL = "/_emdash/api/plugins/model-studio/";
const tabs = {
	theme: ["Theme", Palette],
	post: ["Post draft", Article],
	assistant: ["Assistant", ChatCircleText],
	abilities: ["Abilities", Plugs],
};
const blank = { title: "", excerpt: "", body: "" };

async function run(name, input = {}) {
	const response = await apiFetch(baseURL + "abilities/studio/" + name + "/run", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	const data = await parseApiResponse(response);
	return data.result;
}

function ViewTabs({ choices, value, onChange, label }) {
	return (
		<div role="group" aria-label={label}>
			<Tabs
				size="sm"
				tabs={Object.entries(choices).map(([value, label]) => ({ value, label }))}
				value={value}
				onValueChange={onChange}
			/>
		</div>
	);
}

function Preview({ theme, site }) {
	const frame = useRef(null);
	const area = useRef(null);
	const [width, setWidth] = useState(0);
	const [screen, setScreen] = useState("desktop");
	const [view, setView] = useState("preview");
	const [loaded, setLoaded] = useState(false);
	useEffect(() => setView("preview"), [theme]);
	const device = screen === "desktop" ? 1280 : 390;
	const scale = Math.min(1, width / device) || 1;

	useEffect(() => {
		const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
		observer.observe(area.current);
		return () => observer.disconnect();
	}, []);
	useEffect(() => {
		if (!loaded) return;
		const doc = frame.current.contentDocument;
		// The frame cannot run scripts or submit forms. Keep it scrollable for review.
		doc.body.inert = true;
		doc.getElementById("emdash-toolbar")?.remove();
		doc.getElementById("model-studio-theme")?.remove();
		const style = doc.createElement("style");
		style.id = "model-studio-theme";
		const shown = view === "preview" ? theme : site.active;
		style.textContent = shown ? themeCSS(shown, site.tokens) : "";
		doc.head.append(style);
	}, [loaded, theme, site, view]);

	return (
		<section className="ms-window rounded-lg border bg-kumo-base">
			<div className="ms-row">
				<ViewTabs label="Design" choices={{ current: "Current", preview: "Preview" }} value={view} onChange={setView} />
				<ViewTabs
					label="Screen size"
					choices={{
						desktop: (
							<span className="ms-icon">
								<Desktop /> Desktop
							</span>
						),
						mobile: (
							<span className="ms-icon">
								<DeviceMobile /> Mobile
							</span>
						),
					}}
					value={screen}
					onChange={setScreen}
				/>
			</div>
			<div ref={area} className="ms-viewport rounded-md border bg-kumo-fill">
				<iframe
					ref={frame}
					title="Homepage preview"
					src="/"
					sandbox="allow-same-origin"
					onLoad={() => setLoaded(Boolean(frame.current.contentDocument?.body))}
					style={{ width: device, height: 100 / scale + "%", transform: "scale(" + scale + ")" }}
				/>
			</div>
			<p className="text-xs text-kumo-subtle">Homepage at {device}px · Links and forms are disabled in the preview.</p>
		</section>
	);
}

function ThemeFields({ theme, change }) {
	const edit = (key, value) => change({ ...theme, [key]: value });
	return (
		<>
			<h2 className="text-base font-semibold">Colors</h2>
			<div className="space-y-2">
				{Object.entries(colors).map(([key, title]) => (
					<label className="ms-color text-sm" key={key}>
						<input type="color" value={theme[key]} onChange={(e) => edit(key, e.target.value)} />
						{title}
						<code className="text-xs text-kumo-subtle">{theme[key].toUpperCase()}</code>
					</label>
				))}
			</div>
			<Select
				className="w-full"
				label="Typography"
				value={theme.type}
				onValueChange={(v) => v && edit("type", v)}
				items={Object.entries(fonts).map(([value, font]) => ({ value, label: font.label }))}
			/>
			<Select
				className="w-full"
				label="Section spacing"
				value={theme.space}
				onValueChange={(v) => v && edit("space", v)}
				items={Object.entries(spacing).map(([value, [wide, narrow]]) => ({
					value,
					label: value[0].toUpperCase() + value.slice(1) + " · " + wide + "px / " + narrow + "px",
				}))}
			/>
		</>
	);
}

function Abilities({ items }) {
	return (
		<section className="ms-catalog">
			<h2 className="text-lg font-semibold">Connect an AI assistant</h2>
			<p className="text-sm text-kumo-subtle">
				Use this site’s MCP endpoint with OAuth or a personal access token. Review the tools in Plugins and grant the{" "}
				<code>mcp:tools:model-studio</code> scope. Your EmDash role still limits what each tool can do.
			</p>
			<ClipboardText text={window.location.origin + "/_emdash/api/mcp"} />
			<p className="text-sm text-kumo-subtle">
				Studio suggests text and previews themes. Use EmDash’s built-in tools for content, media and revisions. To save
				a reviewed post, use <code>content_create</code> with draft status and separate <code>content:write</code>{" "}
				access.
			</p>
			<p className="text-sm">
				<a
					className="text-kumo-link underline"
					href="https://docs.emdashcms.com/guides/ai-tools/"
					target="_blank"
					rel="noreferrer"
				>
					Connection guide
				</a>
			</p>
			{items.map((item) => (
				<details className="border-t text-sm" key={item.name}>
					<summary>
						{item.label} <code className="text-xs text-kumo-subtle">{item.name}</code>{" "}
						{item.tool && <Badge variant="secondary">MCP</Badge>}
					</summary>
					<p>{item.description}</p>
					<code>
						{item.method} {baseURL}
						{item.route}
					</code>
					<p>
						Requires <code>{item.permission}</code>
						{item.tool && (
							<>
								{" "}
								· Tool <code>model-studio__{item.tool}</code>
							</>
						)}
					</p>
					<pre className="rounded-lg bg-kumo-fill">
						{JSON.stringify(
							{ annotations: item.annotations, input: item.input_schema, output: item.output_schema },
							null,
							2,
						)}
					</pre>
				</details>
			))}
		</section>
	);
}

function Studio() {
	const { i18n } = useLingui();
	const [confirm, setConfirm] = useState(null);
	const [aiStatus, setAIStatus] = useState(null);
	const [settingsDirty, setSettingsDirty] = useState(false);
	const [settingsBusy, setSettingsBusy] = useState(false);
	const [tab, setTab] = useState("theme");
	const [site, setSite] = useState(null);
	const [items, setItems] = useState([]);
	const [theme, setTheme] = useState(null);
	const [post, setPost] = useState(blank);
	const [target, setTarget] = useState(null);
	const [prompts, setPrompts] = useState({ theme: "", post: "" });
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	const [message, setMessage] = useState("");
	const [saved, setSaved] = useState(null);
	const isPost = tab === "post";
	const postFields = { title: "Title", ...(target?.excerptField && { excerpt: "Excerpt" }), body: "Body" };
	const current = site?.active ?? site?.base;
	const changed = !sameTheme(current, theme);
	const problem = theme && contrastProblem(theme);

	useEffect(() => {
		apiFetch(baseURL + "ai/status")
			.then((r) => parseApiResponse(r))
			.then(setAIStatus)
			.catch(() => setAIStatus(null));
		Promise.all([
			run("get-theme"),
			apiFetch(baseURL + "abilities").then((r) => parseApiResponse(r)),
			apiFetch(baseURL + "post-target").then((r) => parseApiResponse(r)),
		])
			.then(([info, list, mapping]) => {
				setTarget(mapping);
				const value = new URLSearchParams(window.location.search).get("studioPreview");
				const proposal = themeFromLink(value);
				setTheme(proposal ?? info.active ?? info.base);
				if (proposal) setMessage("Shared preview loaded. The public theme is unchanged.");
				else if (value) setError("Invalid preview link. Showing the current theme.");
				setSite(info);
				setItems(list);
			})
			.catch((e) => setError(e.message));
	}, []);

	function clear() {
		setError("");
		setMessage("");
	}
	async function perform(label, task) {
		clear();
		setBusy(label);
		try {
			await task();
		} catch (e) {
			setError(e.message);
		} finally {
			setBusy("");
		}
	}
	function suggest(value, source) {
		if (isPost) {
			setPost(value);
			setSaved(null);
		} else setTheme(value);
		setMessage(source + " loaded. Review it before " + (isPost ? "saving." : "applying."));
	}
	function replace(action) {
		if (isPost && !saved && Object.values(post).some(Boolean)) {
			setConfirm({
				title: "Replace unsaved text?",
				detail: "This replaces the post text in Model Studio.",
				label: "Replace",
				action,
			});
			return;
		}
		clear();
		action();
	}
	function saveDraft() {
		perform("Saving…", async () => {
			const { collection } = target;
			const response = await apiFetch("/_emdash/api/content/" + encodeURIComponent(collection), {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(draftRequest(target, post)),
			});
			const { item } = await parseApiResponse(response);
			setSaved({ collection, id: item.id });
			setMessage("Draft saved.");
		});
	}
	function requestTheme(reset) {
		setConfirm({
			title: reset ? "Restore the original theme?" : "Apply theme to the site?",
			detail: reset
				? "Remove the current overrides from all public pages."
				: "Visitors will see the new colors, typography and spacing across all public pages.",
			label: reset ? "Restore theme" : "Apply theme",
			action: () => saveTheme(reset),
		});
	}
	function saveTheme(reset) {
		perform("Saving…", async () => {
			const input = { confirmed: true, revision: site.revision };
			if (!reset) input.theme = theme;
			const result = await run(reset ? "reset-theme" : "apply-theme", input);
			setSite({ ...site, ...result });
			setTheme(result.active ?? site.base);
			setMessage(result.warning || (reset ? "Original theme restored." : "Theme applied to the site."));
		});
	}

	const generate = () =>
		replace(() =>
			perform("Generating…", async () => suggest(await run("generate-" + tab, { prompt: prompts[tab] }), "Suggestion")),
		);
	const brief = (isPost || tab === "theme") && (
		<>
			<InputArea
				rows={3}
				label={isPost ? "Article brief" : "Design brief"}
				maxLength={3000}
				value={prompts[tab]}
				placeholder={
					isPost
						? "Describe the reader, topic and facts to include…"
						: "Try warm paper, serif headlines and more space between sections…"
				}
				onChange={(e) => setPrompts({ ...prompts, [tab]: e.target.value })}
			/>
			<div className="ms-actions">
				<Button
					icon={<MagicWand />}
					loading={busy === "Generating…"}
					disabled={!site?.ready || !aiStatus?.canManage || !prompts[tab].trim()}
					onClick={generate}
				>
					Generate {isPost ? "post" : "theme"}
				</Button>
				<Button variant="secondary" onClick={() => replace(() => suggest(examples[tab], "Example"))}>
					Try example
				</Button>
			</div>
			<p className="text-sm text-kumo-subtle">
				{aiStatus?.canManage === false
					? i18n._("Generation requires plugin management access. You can still edit and use examples.")
					: site?.ready
						? "Your brief goes to Cloudflare Workers AI. Avoid sensitive information."
						: aiStatus?.enabled === false
							? i18n._("Workers AI is disabled. Try an example or edit the fields directly.")
							: "Workers AI is offline. Try an example or edit the fields directly."}
			</p>
		</>
	);

	return (
		<div className="ms-studio space-y-4">
			<div className="ms-row">
				<h1 className="text-lg font-semibold leading-tight min-[360px]:text-xl sm:text-2xl">{i18n._("Model Studio")}</h1>
				{site && (
					<Badge variant={site.ready ? "success" : "secondary"}>
						Workers AI ·{" "}
						{aiStatus?.enabled === false
							? "Disabled"
							: site.ready
								? (aiStatus?.models[tab] ?? site.model).split("/").pop()
								: "Offline"}
					</Badge>
				)}
			</div>
			<Tabs
				variant="underline"
				listClassName="ms-tabs"
				value={tab}
				onValueChange={(key) => {
					if (busy || settingsBusy || key === tab) return;
					const changeTab = () => {
						clear();
						setSettingsDirty(false);
						setTab(key);
					};
					if (settingsDirty)
						setConfirm({
							title: i18n._("Discard unsaved settings?"),
							detail: i18n._("Leave settings without saving your changes."),
							label: i18n._("Discard"),
							action: changeTab,
						});
					else changeTab();
				}}
				tabs={Object.entries(aiStatus?.canManage ? { ...tabs, settings: ["Settings", GearSix] } : tabs).map(
					([value, [title, Icon]]) => ({
						value,
						label: (
							<span className="ms-icon">
								<Icon />
								{i18n._(title)}
							</span>
						),
					}),
				)}
			/>
			{error && (
				<div role="alert">
					<Banner variant="error" title={error} />
				</div>
			)}
			{(busy || message || (!site && !error)) && (
				<div role="status" className="ms-actions text-sm text-kumo-subtle">
					{busy || !site ? (
						<>
							<Loader size="sm" />
							{busy || "Loading…"}
						</>
					) : (
						message
					)}
				</div>
			)}
			{site &&
				(tab === "settings" ? (
					<AISettings
						onBusy={setSettingsBusy}
						onDirty={setSettingsDirty}
						onSaved={(result) => {
							setAIStatus({ ...aiStatus, ...result });
							setSite({ ...site, model: result.model, ready: result.ready });
						}}
					/>
				) : tab === "assistant" ? (
					<Assistant ready={site.ready} />
				) : tab === "abilities" ? (
					<Abilities items={items} />
				) : (
					<div className="ms-grid">
						<fieldset disabled={!!busy} className="ms-panel rounded-lg border bg-kumo-base">
							{brief}
							{!isPost && (
								<>
									<hr />
									<ThemeFields
										theme={theme}
										change={(next) => {
											clear();
											setTheme(next);
										}}
									/>
									{problem && (
										<div role="alert">
											<Banner variant="alert" title={problem} />
										</div>
									)}
									<div className="ms-actions">
										<Button
											variant="primary"
											disabled={!!problem || !changed || !aiStatus?.canManage}
											onClick={() => requestTheme(false)}
										>
											Apply theme
										</Button>
										<Button
											variant="secondary"
											disabled={!changed}
											onClick={() => {
												clear();
												setTheme(current);
											}}
										>
											Discard
										</Button>
									</div>
									{site.active && (
										<Button
											variant="ghost"
											icon={<ArrowsClockwise />}
											disabled={!aiStatus?.canManage}
											onClick={() => requestTheme(true)}
										>
											Restore original theme
										</Button>
									)}
								</>
							)}
						</fieldset>
						{isPost ? (
							<fieldset className="ms-panel rounded-lg border bg-kumo-base" disabled={!!busy}>
								<h2 className="text-lg font-semibold">Review your post</h2>
								{Object.entries(postFields).map(([key, label]) => {
									const Field = key === "title" ? Input : InputArea;
									return (
										<Field
											key={key}
											label={i18n._(label)}
											value={post[key]}
											rows={{ excerpt: 3, body: 12 }[key]}
											maxLength={limits[key]}
											disabled={!!saved}
											onChange={(e) => {
												clear();
												setPost({ ...post, [key]: e.target.value });
											}}
										/>
									);
								})}
								<p className="text-sm text-kumo-subtle">
									Use a new line for each paragraph. Start a line with ## or ### for headings, - for bullets or 1. for a numbered list. Check all claims before publishing in EmDash.
								</p>
								<div className="ms-actions">
									{saved ? (
										<>
											<a
												className="text-kumo-link underline"
												href={
													"/_emdash/admin/content/" +
													encodeURIComponent(saved.collection) +
													"/" +
													encodeURIComponent(saved.id)
												}
											>
												Open saved draft →
											</a>
											<Button
												variant="secondary"
												onClick={() => {
													clear();
													setSaved(null);
													setPost(blank);
												}}
											>
												New post
											</Button>
										</>
									) : (
										<Button
											variant="primary"
											icon={<FloppyDisk />}
											disabled={!!busy || !Object.keys(postFields).every((key) => post[key].trim())}
											onClick={saveDraft}
										>
											Save as draft
										</Button>
									)}
								</div>
							</fieldset>
						) : (
							<Preview theme={theme} site={site} />
						)}
					</div>
				))}
			<Dialog.Root
				open={!!confirm}
				onOpenChange={(open) => {
					if (!open) setConfirm(null);
				}}
			>
				<Dialog className="space-y-4 p-6">
					<Dialog.Title>{confirm?.title}</Dialog.Title>
					<Dialog.Description>{confirm?.detail}</Dialog.Description>
					<div className="flex justify-end gap-2">
						<Button variant="secondary" onClick={() => setConfirm(null)}>
							Cancel
						</Button>
						<Button
							variant="primary"
							onClick={() => {
								setConfirm(null);
								clear();
								confirm.action();
							}}
						>
							{confirm?.label}
						</Button>
					</div>
				</Dialog>
			</Dialog.Root>
		</div>
	);
}

export const pages = { "/studio": Studio };
export { contentEditorPanels, createEditorPanels } from "./editor.jsx";
