import * as React from "react";
import { Code, GearSix, ListBullets, Plugs, TreeStructure } from "@phosphor-icons/react";
import { studioRequest } from "./studio-request.mjs";
import { WorkflowConnection } from "./workflow-connection.jsx";
import { WorkflowPlayground } from "./workflow-playground.jsx";
import { ConnectionPanel } from "./connection-panel.jsx";
import { LiveAI } from "./live-ai.jsx";
import { Playground, Schema } from "./playground.jsx";
import { Failure, Folded, Plain, Waiting } from "./studio-ui.jsx";
import "./platform-admin.css";

const preference = "model-studio.setup.v1";
function firstOpen() {
	try {
		return localStorage.getItem(preference) !== "seen";
	} catch {
		return true;
	}
}
function dismiss() {
	try {
		localStorage.setItem(preference, "seen");
	} catch {
		/* Private storage is optional. */
	}
}
function readLocation() {
	const params = new URLSearchParams(window.location.search);
	return { selected: params.get("ability"), view: params.get("studioView") };
}
function linkTo(name, view) {
	const url = new URL(window.location.href);
	if (name) url.searchParams.set("ability", name);
	else url.searchParams.delete("ability");
	if (view !== "Get started") url.searchParams.set("studioView", view.toLowerCase());
	else url.searchParams.delete("studioView");
	window.history.replaceState(window.history.state, "", url);
}

function Dashboard({ access, items, embedded, first, refresh }) {
	const [{ selected, view: linked }] = React.useState(readLocation);
	const list = items.filter((item) => item.playground);
	const fallback =
		list.find((item) => (embedded || item.kind === "local") && access.allowed.includes(item.name)) ?? list[0];
	const [name, setName] = React.useState(list.find((item) => item.name === selected)?.name ?? fallback?.name);
	const current = list.find((item) => item.name === name) ?? fallback;
	// Model Studio already has Abilities and Settings tabs around this one.
	const plainTabs = [
		["Playground", Code, "Tools"],
		...(access.canManage && access.workflows ? [["Workflows", TreeStructure]] : []),
		...(access.canManage ? [["Connections", Plugs, "Live AI"]] : []),
	];
	const allTabs = [
		["Playground", Code],
		["Abilities", ListBullets],
		...(access.canManage
			? [
					["Workflows", TreeStructure],
					["Connections", Plugs],
					["Settings", GearSix],
				]
			: []),
	];
	const tabs = embedded ? plainTabs : allTabs;
	const [view, setView] = React.useState(
		() =>
			tabs.find(([label]) => label.toLowerCase() === linked)?.[0] ??
			(access.canManage && !selected && first && !embedded ? "Get started" : "Playground"),
	);
	const [status, setStatus] = React.useState(null);
	const [error, setError] = React.useState(null);
	const [checking, setChecking] = React.useState(false);
	const setup = view === "Get started" || view === "Connections";
	const [mode, setMode] = React.useState("Cloudflare");
	React.useEffect(() => {
		if (!access.canManage || (!setup && view !== "Settings")) return;
		const controller = new AbortController();
		const { signal } = controller;
		setChecking(true);
		setError(null);
		studioRequest("connections", undefined, signal)
			.then((next) => {
				if (!signal.aborted) setStatus(next);
			})
			.catch((err) => {
				if (!signal.aborted) {
					setStatus(null);
					setError(err);
				}
			})
			.finally(() => {
				if (!signal.aborted) setChecking(false);
			});
		return () => controller.abort();
	}, [setup, view, access.canManage]);
	function open(next, selection = current?.name, setupMode = "Cloudflare") {
		if (view === "Get started") dismiss();
		setView(next);
		setName(selection);
		setMode(setupMode);
		linkTo(selection, next);
	}
	const external = list.find((item) => item.kind === "model" && access.allowed.includes(item.name));
	const panel = (
		<ConnectionPanel
			key={view}
			status={status}
			setStatus={setStatus}
			initialError={error}
			first={view === "Get started"}
			initialMode={mode}
			hasModel={!!external}
			onOpen={(target) =>
				open(
					"Playground",
					target === "model" ? external.name : target === "local" ? fallback?.name : current?.name,
				)
			}
		/>
	);
	const background = <WorkflowConnection onOpen={() => open("Workflows")} />;
	return (
		<>
			{embedded ? (
				<div className="sp-lead">
					<p>Try out AI tools here: pick one, run it and see what comes back.</p>
					<p>Nothing here changes your pages or posts.</p>
				</div>
			) : (
				<div className="sp-between">
					<h1>Model Studio</h1>
					{access.canManage && (
						<button className="sp-link" onClick={() => open("Get started")}>
							Setup guide
						</button>
					)}
				</div>
			)}
			{tabs.length > 1 && (
				<nav aria-label={embedded ? "Playground" : "Model Studio"}>
					{tabs.map(([label, Icon, text = label]) => (
						<button key={label} aria-current={view === label ? "page" : undefined} onClick={() => open(label)}>
							<Icon />
							{text}
						</button>
					))}
				</nav>
			)}
			{view === "Connections" && !embedded && background}
			{view === "Workflows" ? (
				<WorkflowPlayground connections={() => open("Connections")} />
			) : setup ? (
				checking ? (
					<Waiting label="Checking local configuration" />
				) : embedded ? (
					<LiveAI
						status={status}
						setStatus={setStatus}
						initialError={error}
						onTry={() => open("Playground", external?.name)}
					>
						<Folded title="Advanced controls" open={!!status && !status.ready && !status.switchedOff}>
							{panel}
						</Folded>
						{access.workflows && <Folded title="Background workflows">{background}</Folded>}
					</LiveAI>
				) : (
					panel
				)
			) : view === "Abilities" ? (
				<section className="sp-stack">
					<h2>Abilities</h2>
					{!items.length && <p>No SDK abilities registered.</p>}
					{items.map((item) => (
						<article key={item.name} className="sp-panel sp-stack">
							<div className="sp-between">
								<h3>{item.label}</h3>
								<code>{item.name}</code>
							</div>
							<p>{item.description}</p>
							<p>
								{item.permission} · {item.kind} · {item.tool ? "MCP eligible · consent required" : "MCP off"}
							</p>
							<Schema item={item} />
							{item.playground && (
								<div>
									<button onClick={() => open("Playground", item.name)}>Open in Playground</button>
								</div>
							)}
						</article>
					))}
				</section>
			) : view === "Settings" ? (
				<section className="sp-panel sp-stack">
					<h2>Settings</h2>
					<p>
						All registered plugins use the same SDK approval. Manage the connection, model, quota policy and
						diagnostics from one place.
					</p>
					<p>Active model · {checking ? "Checking…" : (status?.activeModel ?? "None")}</p>
					<Failure error={error} />
					<div>
						<button onClick={() => open("Connections", current?.name, "Advanced")}>Manage connections</button>
					</div>
				</section>
			) : (
				<Playground
					items={list}
					selected={current}
					onSelect={(key) => open("Playground", key)}
					access={access}
					connections={() => open("Connections")}
					reload={refresh}
				/>
			)}
		</>
	);
}

export function PlatformAdmin({ embedded = false } = {}) {
	const [data, setData] = React.useState(null);
	const [error, setError] = React.useState(null);
	const [generation, reload] = React.useReducer((n) => n + 1, 0);
	const [first] = React.useState(firstOpen);
	React.useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		function fail(e) {
			if (!signal.aborted) {
				setError(e);
				setData(null);
			}
		}
		setError(null);
		Promise.all([
			studioRequest("playground", undefined, signal),
			studioRequest("abilities", undefined, signal),
		])
			.then(([access, all]) => {
				if (!signal.aborted) setData({ access, items: all.filter((item) => item.extension) });
			})
			.catch(fail);
		// Replacing the keyed subtree destroys every review and in-memory draft.
		let check = 0;
		function onFocus() {
			if (signal.aborted) return;
			const id = ++check;
			studioRequest("playground", undefined, signal)
				.then((next) => {
					if (!signal.aborted && id === check)
						setData((old) => (old && old.access.identity !== next.identity ? { ...old, access: next } : old));
				})
				.catch((e) => {
					if (id === check) fail(e);
				});
		}
		function onAccessLost() {
			fail(new Error("Access changed. Sign in again or ask an administrator to check access."));
			controller.abort();
		}
		// A page in the browser's back/forward cache can outlive its session.
		// Drop the keyed subtree on navigation. Only a fresh bootstrap may restore it.
		function onPageHide() {
			controller.abort();
			setData(null);
			setError(null);
		}
		function onPageShow(event) {
			if (event.persisted) reload();
		}
		window.addEventListener("pagehide", onPageHide);
		window.addEventListener("pageshow", onPageShow);
		window.addEventListener("model-studio:access-lost", onAccessLost);
		window.addEventListener("focus", onFocus);
		return () => {
			controller.abort();
			window.removeEventListener("model-studio:access-lost", onAccessLost);
			window.removeEventListener("focus", onFocus);
			window.removeEventListener("pagehide", onPageHide);
			window.removeEventListener("pageshow", onPageShow);
		};
	}, [generation]);
	return (
		<Plain.Provider value={embedded}>
			<div className="ms-platform sp-stack">
				{error ? (
					<>
						<Failure error={error} />
						<button onClick={reload}>Try again</button>
					</>
				) : data ? (
					<Dashboard key={data.access.identity} {...data} embedded={embedded} first={first} refresh={reload} />
				) : (
					<Waiting label="Opening Model Studio" />
				)}
			</div>
		</Plain.Provider>
	);
}
export const pages = { "/studio": PlatformAdmin };
