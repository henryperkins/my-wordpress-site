import * as React from "react";
import { Article, FileText, MagnifyingGlass, Palette, PencilSimpleLine } from "@phosphor-icons/react";
import { FullProvider, useFull } from "./full-state.jsx";
import { AISettings } from "./settings.jsx";
import { checks, SiteChecks } from "./site-checks.jsx";
import { readAccess, StudioApp } from "./studio-app.jsx";
import { studioRequest } from "./studio-request.mjs";
import { useStatus, useStudio } from "./studio-state.jsx";
import { ThemeTool } from "./theme-tool.jsx";
import { WriteTool } from "./write-tool.jsx";

// Everything the full install adds to the shared screens. The platform install has none of it, and
// no shared screen may depend on it.
let withSDK = false;

// Without the SDK there's no route that names the account, so a built-in one answers instead.
async function readBasic(signal) {
	const [{ accessKey }, status] = await Promise.all([
		studioRequest("site-intelligence", undefined, signal),
		studioRequest("ai/status", undefined, signal),
	]);
	return { identity: accessKey, canManage: status.canManage, workflows: false, allowed: [], sdk: false };
}
const check = (signal) => (withSDK ? readAccess(signal) : readBasic(signal));

async function load(signal) {
	const [target, items, ai] = await Promise.all([
		studioRequest("post-target", undefined, signal),
		studioRequest("abilities", undefined, signal),
		studioRequest("ai/status", undefined, signal).catch(() => null),
	]);
	withSDK = !!target.sdk;
	return { target, items, ai, access: await check(signal) };
}

const leaving = {
	save: {
		title: "Leave before this is saved?",
		text: "Your changes may still be saved. If something goes wrong, you won’t see it here.",
		label: "Leave",
		cancel: "Stay",
	},
	test: {
		title: "Leave while a model is being tested?",
		text: "The test still finishes and may be billed. Its result will be here when you come back, but unsaved changes won’t.",
		label: "Leave",
		cancel: "Stay",
	},
	dirty: {
		title: "Discard unsaved settings?",
		text: "Leave settings without saving your changes.",
		label: "Discard",
	},
};

function AI({ shared }) {
	const { guard, access } = useStudio();
	const { ai: basics, setAI, checkAI, setDesign } = useFull();
	const [state, setState] = React.useState({ dirty: false, busy: "" });
	const { ai, refresh, put } = useStatus();
	const { dirty } = state;
	const [fields, setFields] = React.useState(true);
	// Saving can turn shared AI off or back on. Look again before this page says which.
	React.useEffect(() => {
		if (dirty) refresh("ai");
	}, [dirty, refresh]);
	React.useEffect(() => {
		const controller = new AbortController();
		studioRequest("assistant", undefined, controller.signal)
			.then((data) => setFields(!!data.source))
			.catch(() => {});
		return () => controller.abort();
	}, []);
	React.useEffect(() => {
		// Ask before leaving while a save or a paid test is on its way, or with choices nobody has saved.
		guard.current = state.busy ? leaving[state.busy] : state.dirty ? leaving.dirty : null;
		return () => {
			guard.current = null;
		};
	}, [guard, state]);
	const recheck = React.useCallback(() => refresh("ai"), [refresh]);
	const onDirty = React.useCallback((dirty) => setState((old) => ({ ...old, dirty })), []);
	const onBusy = React.useCallback((busy) => setState((old) => ({ ...old, busy })), []);
	return (
		<div className="ms-studio">
			<AISettings
				shared={shared}
				sharing={access.sdk}
				status={ai}
				recheck={recheck}
				notes={fields ? {} : { assistant: "Not in use, because this site isn’t connected to post fields." }}
				onBusy={onBusy}
				onDirty={onDirty}
				onSaved={(result) => {
					if (basics) setAI((old) => ({ ...old, ...result }));
					else checkAI();
					setDesign((old) => (old.site ? { ...old, site: { ...old.site, ready: result.ready } } : old));
					// The shared model follows the default one, so what was true before this save may not be now.
					put("ai", undefined);
					recheck();
				}}
			/>
		</div>
	);
}

const tools = [
	{
		id: "write",
		title: "Write a post",
		icon: Article,
		text: "Turn a short brief into a draft you can edit.",
		ai: "Can use AI",
		Page: WriteTool,
	},
	{
		id: "theme",
		title: "Customize theme",
		icon: Palette,
		text: "Try a new look, then apply it to your site.",
		ai: "Can use AI",
		Page: ThemeTool,
	},
	...checks,
];
const shortcut = (id, text) => {
	const { title, icon, ai } = tools.find((tool) => tool.id === id);
	return { title, icon, text, tag: ai, place: { view: "tools", page: id } };
};

const full = {
	kind: "full",
	load,
	check,
	Provider: FullProvider,
	tools,
	shortcuts: [
		shortcut("write", "Turn a short brief into a draft you can edit."),
		shortcut("theme", "Try colors, fonts and spacing before visitors see them."),
		{
			title: "Check your site",
			icon: MagnifyingGlass,
			text: "Find a phrase, missing links or wording that isn’t approved.",
			place: { view: "tools", page: "site" },
		},
	],
	pages: { site: { Page: SiteChecks } },
	settings: { AI },
	provider: "Cloudflare Workers AI",
	sending:
		"Your brief or question goes as soon as you press Generate, or Send with AI help on. The line beside the button says so.",
	// The editor panels need the same access as generating does.
	editing: ({ canManage }) => [
		{
			title: "Posts",
			icon: PencilSimpleLine,
			text: "Excerpts, title ideas and drafts, in the editor’s sidebar.",
			tag: canManage ? "Open any post" : undefined,
			locked: canManage ? undefined : "Administrators",
		},
		{
			title: "Pages",
			icon: FileText,
			text: "A checklist and better search text before you publish.",
			tag: canManage ? "Open any page" : undefined,
			locked: canManage ? undefined : "Administrators",
		},
	],
	editors: "They can also write and save posts, preview a theme and check the site.",
	uses: {
		"studio/generate-post": "Write a post uses this",
		"studio/suggest-excerpt": "The post editor’s sidebar uses this",
		"studio/suggest-titles": "The post editor’s sidebar uses this",
		"studio/suggest-page-metadata": "The page editor’s sidebar uses this",
		"studio/generate-theme": "Customize theme uses this",
		"studio/get-theme": "Customize theme uses this",
		"studio/preview-theme": "Connected AI assistants use this",
		"studio/apply-theme": "Customize theme uses this",
		"studio/reset-theme": "Customize theme uses this",
	},
};

export default function FullStudio() {
	return <StudioApp extras={full} />;
}
