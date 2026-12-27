import * as React from "react";
import { Badge, Banner, Button, InputArea, Loader, Select, Tabs } from "@cloudflare/kumo";
import { ArrowsClockwise, Check, Copy, Desktop, DeviceMobile, MagicWand } from "@phosphor-icons/react";
import { themeExample } from "./examples.mjs";
import { BriefNote, runAbility, useFull } from "./full-state.jsx";
import { useStudio } from "./studio-state.jsx";
import { Confirm, PageHead } from "./studio-ui.jsx";
import {
	actionColors,
	auditTheme,
	coreColors,
	defaultPreviewPages,
	fonts,
	harmonizeTheme,
	headingWeights,
	nightColors,
	normalizePreviewPath,
	previewPageFromLink,
	previewPath,
	radii,
	sameTheme,
	spacing,
	surfaceColors,
	themeCSS,
	themeFromLink,
	typeScales,
} from "./theme.mjs";

const { useState, useRef, useEffect } = React;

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

const nonPageExtension = /\.(?:xml|json|txt|pdf|png|jpe?g|gif|webp|avif|svg|ico|css|js|mjs|zip|woff2?)$/i;
const genericLinkLabel =
	/^(?:learn more|read more|view all|see more|get started|details|more|click here|continue|home)$/i;

function labelFromPath(path) {
	if (path === "/") return "Homepage";
	const segment = path.split("/").filter(Boolean).pop() ?? "";
	let decoded = segment;
	try {
		decoded = decodeURIComponent(segment);
	} catch {
		decoded = segment;
	}
	const words = decoded.replace(/[-_]+/g, " ").trim();
	return words ? words[0].toUpperCase() + words.slice(1) : path;
}

function discoverPreviewPages(doc, existing, max = 16) {
	if (!doc || existing.length >= max) return existing;
	const seen = new Set(existing.map((item) => item.path));
	const added = [];
	const zones = [
		doc.querySelectorAll("header a[href], nav a[href]"),
		doc.querySelectorAll("footer a[href]"),
		doc.querySelectorAll("main a[href]"),
	];
	for (const links of zones) {
		for (const anchor of links) {
			if (existing.length + added.length >= max) break;
			if (anchor.hasAttribute("download")) continue;
			const rawHref = anchor.getAttribute("href")?.trim();
			if (!rawHref || rawHref.startsWith("#")) continue;
			let url;
			try {
				url = new URL(rawHref, window.location.origin);
			} catch {
				continue;
			}
			if (url.origin !== window.location.origin) continue;
			const path = normalizePreviewPath(url.pathname);
			if (!path || seen.has(path) || path.startsWith("/.") || nonPageExtension.test(path)) continue;
			const text = anchor.textContent
				?.replace(/\s+/g, " ")
				.replace(/[→↗›]+$/g, "")
				.trim();
			// A link to a section is named after the section, not the page.
			const names = text && !url.hash && text.length <= 32 && !genericLinkLabel.test(text);
			const label = names ? text : labelFromPath(path);
			seen.add(path);
			added.push({ path, label });
		}
		if (existing.length + added.length >= max) break;
	}
	return added.length ? [...existing, ...added] : existing;
}

function Preview({ theme, site, previewPage, onPreviewPageChange, onCopyLink, children }) {
	const frame = useRef(null);
	const area = useRef(null);
	const linkInput = useRef(null);
	const copyTimer = useRef(null);
	const [width, setWidth] = useState(0);
	const [screen, setScreen] = useState("desktop");
	const [view, setView] = useState("preview");
	const [loadCount, setLoadCount] = useState(0);
	const [loadingPage, setLoadingPage] = useState(false);
	const [copied, setCopied] = useState(false);
	const [pages, setPages] = useState(() =>
		site.previewPages?.length ? site.previewPages : defaultPreviewPages,
	);
	useEffect(() => setView("preview"), [theme]);
	useEffect(() => () => clearTimeout(copyTimer.current), []);
	const device = screen === "desktop" ? 1280 : 390;
	const scale = Math.min(1, width / device) || 1;
	const pageOptions = pages.some((item) => item.path === previewPage)
		? pages
		: [...pages, { path: previewPage, label: labelFromPath(previewPage) }];
	const activePage = pageOptions.find((item) => item.path === previewPage) ?? {
		path: previewPage,
		label: labelFromPath(previewPage),
	};
	let shareUrl = "";
	try {
		if (theme && site) shareUrl = window.location.origin + previewPath(theme, site.policy, previewPage);
	} catch {
		shareUrl = "";
	}

	useEffect(() => {
		const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
		observer.observe(area.current);
		return () => observer.disconnect();
	}, []);
	useEffect(() => {
		if (!loadCount || loadingPage) return;
		const doc = frame.current?.contentDocument;
		if (!doc?.body) return;
		// The frame cannot run scripts or submit forms. Keep it scrollable for review.
		doc.body.inert = true;
		doc.getElementById("emdash-toolbar")?.remove();
		doc.getElementById("model-studio-theme")?.remove();
		const style = doc.createElement("style");
		style.id = "model-studio-theme";
		const shown = view === "preview" ? theme : site.active;
		style.textContent = shown ? themeCSS(shown, site.tokens, site.policy) : "";
		doc.head.append(style);
	}, [loadCount, loadingPage, theme, site, view]);

	function selectPage(nextPath) {
		const safe = normalizePreviewPath(nextPath);
		if (!safe || safe === previewPage) return;
		setLoadingPage(true);
		onPreviewPageChange(safe);
	}

	async function copyLink() {
		if (!shareUrl) return;
		let ok = false;
		if (navigator.clipboard?.writeText) {
			try {
				await navigator.clipboard.writeText(shareUrl);
				ok = true;
			} catch {
				ok = false;
			}
		}
		if (!ok && linkInput.current) {
			try {
				linkInput.current.focus();
				linkInput.current.select();
				ok = document.execCommand("copy");
			} catch {
				ok = false;
			}
		}
		if (ok) {
			setCopied(true);
			clearTimeout(copyTimer.current);
			copyTimer.current = setTimeout(() => setCopied(false), 1800);
			onCopyLink(true);
		} else {
			linkInput.current?.focus();
			linkInput.current?.select();
			onCopyLink(false);
		}
	}

	return (
		<section className="ms-window rounded-lg border bg-kumo-base" aria-label="Preview">
			{children}
			<div className="ms-row">
				<ViewTabs label="Design" choices={{ current: "Current", preview: "Preview" }} value={view} onChange={setView} />
				<div className="ms-preview-page">
					<Select
						size="sm"
						className="w-full"
						aria-label="Preview page"
						value={previewPage}
						onValueChange={(next) => next && selectPage(next)}
						items={pageOptions.map((item) => ({
							value: item.path,
							label: item.path === "/" ? item.label : `${item.label} · ${item.path}`,
						}))}
					/>
				</div>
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
					title={activePage.label + " preview"}
					src={previewPage}
					sandbox="allow-same-origin"
					onLoad={() => {
						const doc = frame.current?.contentDocument;
						setLoadingPage(false);
						if (!doc?.body) return;
						setLoadCount((n) => n + 1);
						setPages((current) => discoverPreviewPages(doc, current));
					}}
					style={{ width: device, height: 100 / scale + "%", transform: "scale(" + scale + ")" }}
				/>
			</div>
			<div className="ms-preview-footer">
				<p className="text-xs text-kumo-subtle">
					{activePage.label}
					{previewPage !== "/" ? ` (${previewPage})` : ""} at {device}px · Links and forms are disabled in the preview.
				</p>
				{shareUrl && (
					<div className="ms-share-bar">
						<label className="text-xs font-medium text-kumo-subtle" htmlFor="ms-review-link">
							Review link
						</label>
						<div className="ms-share-control">
							<input
								ref={linkInput}
								id="ms-review-link"
								type="text"
								readOnly
								value={shareUrl}
								className="ms-share-input rounded-md border bg-kumo-base font-mono text-xs"
								onFocus={(e) => e.target.select()}
							/>
							<Button size="sm" variant="secondary" icon={copied ? <Check /> : <Copy />} onClick={copyLink}>
								{copied ? "Copied" : "Copy link"}
							</Button>
						</div>
					</div>
				)}
			</div>
		</section>
	);
}

function ColorGroup({ title, entries, theme, onEdit }) {
	return (
		<div className="space-y-2">
			{title && <p className="text-xs font-medium text-kumo-subtle">{title}</p>}
			{Object.entries(entries).map(([key, label]) => (
				<label className="ms-color text-sm" key={key}>
					<input
						type="color"
						aria-label={label}
						value={theme[key]}
						onChange={(e) => onEdit(key, e.target.value)}
					/>
					<span>{label}</span>
					<code className="text-xs text-kumo-subtle">{theme[key].toUpperCase()}</code>
				</label>
			))}
		</div>
	);
}

function Fold({ title, open, badge, children }) {
	return (
		<details className="ms-fold border-t text-sm" open={open}>
			<summary className="ms-contrast__summary">
				<span>{title}</span>
				{badge}
			</summary>
			<div className="ms-fold__body">{children}</div>
		</details>
	);
}

function ThemeFields({ theme, policy, audit, change }) {
	const edit = (key, value) => change({ ...theme, [key]: value });
	const failingCount = audit.checks.filter((check) => !check.ok).length;
	const allowActions = policy?.allowActions === true;
	const allowNight = policy?.allowNight === true;
	const policyNote =
		!allowActions && !allowNight
			? "Primary action and night-section colors follow this site’s theme policy."
			: !allowActions
				? "Primary action colors follow this site’s theme policy."
				: !allowNight
					? "Night-section colors follow this site’s theme policy."
					: null;
	return (
		<div>
			<Fold title="Colors" open>
				<ColorGroup entries={coreColors} theme={theme} onEdit={edit} />
				<div>
					<Button
						size="sm"
						variant="secondary"
						onClick={() => {
							const harmonized = harmonizeTheme(theme, policy);
							if (harmonized) change(harmonized);
						}}
					>
						Match surfaces
					</Button>
				</div>
			</Fold>
			<Fold title="More colors">
				<ColorGroup title="Surfaces and borders" entries={surfaceColors} theme={theme} onEdit={edit} />
				{allowActions && <ColorGroup title="Primary actions" entries={actionColors} theme={theme} onEdit={edit} />}
				{allowNight && <ColorGroup title="Night sections" entries={nightColors} theme={theme} onEdit={edit} />}
				{policyNote && <p className="text-xs text-kumo-subtle">{policyNote}</p>}
			</Fold>
			<Fold title="Fonts">
				<Select
					className="w-full"
					label="Font pairing"
					value={theme.type}
					onValueChange={(v) => v && edit("type", v)}
					items={Object.entries(fonts).map(([value, font]) => ({ value, label: font.label }))}
				/>
				<div className="ms-theme-pair">
					<Select
						className="w-full"
						label="Type scale"
						value={theme.typeScale}
						onValueChange={(v) => v && edit("typeScale", v)}
						items={Object.entries(typeScales).map(([value, item]) => ({ value, label: item.label }))}
					/>
					<Select
						className="w-full"
						label="Heading weight"
						value={theme.headingWeight}
						onValueChange={(v) => v && edit("headingWeight", v)}
						items={Object.entries(headingWeights).map(([value, item]) => ({ value, label: item.label }))}
					/>
				</div>
			</Fold>
			<Fold title="Shape and spacing">
				<Select
					className="w-full"
					label="Corners"
					value={theme.radius}
					onValueChange={(v) => v && edit("radius", v)}
					items={Object.entries(radii).map(([value, item]) => ({ value, label: item.label }))}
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
			</Fold>
			{audit.checks.length > 0 && (
				<Fold
					title="Contrast check"
					badge={
						<Badge variant={audit.ok ? "success" : "error"}>
							{audit.ok ? "Passes AA" : failingCount > 0 ? `${failingCount} low contrast` : "Needs attention"}
						</Badge>
					}
				>
					<ul className="ms-contrast__list">
						{audit.checks.map((check) => (
							<li key={check.id} className="ms-contrast__item">
								<span
									className="ms-swatch"
									style={{ backgroundColor: check.bg, color: check.fg }}
									aria-hidden="true"
								>
									Aa
								</span>
								<span className="ms-contrast__label text-xs">{check.label}</span>
								<span className="ms-contrast__meta">
									<code className="text-xs text-kumo-subtle">{check.ratio.toFixed(2)}:1</code>
									<Badge variant={check.ok ? (check.grade === "AAA" ? "success" : "secondary") : "error"}>
										{check.grade}
									</Badge>
								</span>
							</li>
						))}
					</ul>
				</Fold>
			)}
		</div>
	);
}

// Read the theme once a visit, when this tool first opens. A shared preview arrives in the address,
// which may already belong to another screen by the time the theme does.
export async function loadTheme() {
	const params = new URLSearchParams(window.location.search);
	const link = params.get("studioPreview");
	const pageLink = params.get("previewPage");
	const info = await runAbility("get-theme");
	const proposal = themeFromLink(link, { base: info.base, policy: info.policy });
	const linkedPage = previewPageFromLink(pageLink);
	return {
		site: info,
		theme: proposal ?? info.active ?? info.base,
		page: linkedPage ?? info.previewPages?.[0]?.path ?? "/",
		error:
			link && !proposal
				? "Invalid preview link. Showing the current theme."
				: pageLink && !linkedPage
					? "Invalid preview page link. Showing the homepage."
					: "",
		message: link && proposal && !(pageLink && !linkedPage) ? "Shared preview loaded. The public theme is unchanged." : "",
	};
}

export function ThemeTool({ back }) {
	const { access } = useStudio();
	const { ai, design, setDesign, jobs, perform, note } = useFull();
	const [confirm, setConfirm] = useState(null);
	const { busy, error, message } = jobs.theme;
	const { site, theme, page, prompt } = design;
	useEffect(() => {
		if (site || busy) return;
		perform("theme", "Loading…", async () => {
			const { error, message, ...next } = await loadTheme();
			setDesign((old) => ({ ...old, ...next }));
			note("theme", { error, message });
		});
	}, []);
	const head = (
		<div className="ms-platform">
			<PageHead back={back} title="Customize theme" note="Model Studio · built in">
				<p>
					Try colors, fonts and spacing. Visitors see nothing until you apply them, and you can go back to the
					site’s original theme.
				</p>
			</PageHead>
		</div>
	);
	const notices = (
		<>
			{error && (
				<div role="alert">
					<Banner variant="error" title={error} />
				</div>
			)}
			{(busy || message) && (
				<div role="status" className="ms-actions text-sm text-kumo-subtle">
					{busy && <Loader size="sm" />}
					{busy || message}
				</div>
			)}
		</>
	);
	if (!site)
		return (
			<div className="sp-page sp-wide">
				{head}
				<div className="ms-studio">
					{notices}
					{error && (
						<Button
							variant="secondary"
							onClick={() =>
								perform("theme", "Loading…", async () => {
									const { error, message, ...next } = await loadTheme();
									setDesign((old) => ({ ...old, ...next }));
									note("theme", { error, message });
								})
							}
						>
							Try again
						</Button>
					)}
				</div>
			</div>
		);
	const current = site.active ?? site.base;
	const changed = !sameTheme(current, theme, site.policy);
	const audit = auditTheme(theme, site.policy);
	const { problem } = audit;
	const setTheme = (next) => {
		note("theme", {});
		setDesign((old) => ({ ...old, theme: next }));
	};
	const suggest = (next, source) => {
		setDesign((old) => ({ ...old, theme: next }));
		note("theme", { message: source + " loaded. Review it before applying." });
	};
	function save(reset) {
		perform("theme", "Saving…", async () => {
			const input = { confirmed: true, revision: site.revision, ...(!reset && { theme }) };
			const result = await runAbility(reset ? "reset-theme" : "apply-theme", input);
			setDesign((old) => ({ ...old, site: { ...site, ...result }, theme: result.active ?? site.base }));
			note("theme", {
				message: result.warning || (reset ? "Original theme restored." : "Theme applied to the site."),
			});
		});
	}
	return (
		<div className="sp-page sp-wide">
			{head}
			<div className="ms-studio space-y-4">
				{notices}
				<div className="ms-grid">
					<fieldset disabled={!!busy} className="ms-panel rounded-lg border bg-kumo-base" aria-label="Theme controls">
						<InputArea
							rows={3}
							label="Design brief"
							maxLength={3000}
							value={prompt}
							placeholder="Try warm paper, serif headlines and more space between sections…"
							onChange={(event) => setDesign((old) => ({ ...old, prompt: event.target.value }))}
						/>
						<div className="ms-actions">
							<Button
								icon={<MagicWand />}
								loading={busy === "Generating…"}
								disabled={!ai?.ready || !ai.canManage || !prompt.trim()}
								onClick={() =>
									perform("theme", "Generating…", async () =>
										suggest(await runAbility("generate-theme", { prompt }), "Suggestion"),
									)
								}
							>
								Generate theme
							</Button>
							<Button variant="secondary" onClick={() => suggest(themeExample(site.policy), "Example")}>
								Try example
							</Button>
						</div>
						<BriefNote task="theme" />
						<ThemeFields theme={theme} policy={site.policy} audit={audit} change={setTheme} />
					</fieldset>
					<Preview
						theme={theme}
						site={site}
						previewPage={page}
						onPreviewPageChange={(next) => {
							note("theme", {});
							setDesign((old) => ({ ...old, page: next }));
						}}
						onCopyLink={(copied) =>
							note("theme", {
								message: copied
									? "Preview link copied. Opening it loads this preview without changing the live site."
									: "Select and copy the review link. Opening it loads this preview without changing the live site.",
							})
						}
					>
						<div className="ms-row">
							<p className="text-sm">
								{changed
									? "Not applied. Visitors still see the current theme."
									: site.active
										? "This is the theme visitors see now."
										: "This is the site’s original theme."}
							</p>
							<div className="ms-actions">
								{site.active && (
									<Button
										variant="ghost"
										icon={<ArrowsClockwise />}
										disabled={!!busy || !access.canManage}
										onClick={() => setConfirm("reset")}
									>
										Restore original theme
									</Button>
								)}
								<Button variant="secondary" disabled={!!busy || !changed} onClick={() => setTheme(current)}>
									Discard
								</Button>
								<Button
									variant="primary"
									disabled={!!busy || !!problem || !changed || !access.canManage}
									onClick={() => setConfirm("apply")}
								>
									Apply theme
								</Button>
							</div>
						</div>
						{!access.canManage && (
							<p className="text-xs text-kumo-subtle">Only administrators can apply a theme. You can share the review link.</p>
						)}
						{problem && (
							<div role="alert">
								<Banner variant="alert" title={problem} />
							</div>
						)}
					</Preview>
				</div>
			</div>
			{confirm && (
				<div className="ms-platform">
					<Confirm
						title={confirm === "reset" ? "Restore the original theme?" : "Apply theme to the site?"}
						label={confirm === "reset" ? "Restore theme" : "Apply theme"}
						onCancel={() => setConfirm(null)}
						onConfirm={() => {
							setConfirm(null);
							save(confirm === "reset");
						}}
					>
						{confirm === "reset"
							? "This removes the current overrides from all public pages."
							: "Visitors will see the updated colors, typography, corners and spacing across all public pages."}
					</Confirm>
				</div>
			)}
		</div>
	);
}
