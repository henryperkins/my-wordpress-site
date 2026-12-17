// This fixture is imported only by local Playwright tests. It has no CMS save adapter.
import * as React from "react";
import { createRoot } from "react-dom/client";
import { LinguiContext } from "@lingui/react";
import { createEditorPanels } from "../../../plugins/emdash-studio/editor.jsx";
import { readLakefrontPage } from "../../../src/lib/model-studio-pages.ts";

export function mount({
	fields,
	fieldDefinitions,
	panelOptions,
	pageOptions,
	entryId = "fictional",
	locale = "en",
} = {}) {
	const host = document.createElement("aside");
	host.setAttribute("aria-label", pageOptions ? "Mock saved page" : "Mock saved post");
	document.body.prepend(host);
	const initialContent = fields?.content ?? [{ _type: "image", asset: "fixture" }];
	const snapshot = {
		revision: 1,
		readOnly: false,
		fieldDefinitions: fieldDefinitions ?? [
			{ slug: "title", label: "Review title", type: "string" },
			{ slug: "excerpt", label: "Review excerpt", type: "text" },
			{ slug: "content", label: "Review body", type: "portableText" },
		],
		fields: {
			title: "",
			excerpt: "",
			...fields,
			content: initialContent,
		},
		content: initialContent,
	};
	const panels = createEditorPanels(pageOptions ? { page: { ...pageOptions, readContent: readLakefrontPage } } : panelOptions);
	const panel = panels.find(({ id }) => id === (pageOptions ? "page-search" : "post-suggestion"));
	const calls = [];
	const editorDraft = {
		get: () => snapshot,
		patch(operations, options) {
			calls.push({ operations, options });
			if (snapshot.staleOnPatch) {
				snapshot.staleOnPatch = false;
				snapshot.revision++;
				return { ok: false, code: "EDITOR_DRAFT_STALE" };
			}
			for (const operation of operations) {
				snapshot.fields[operation.field] = operation.value;
				if (operation.field === "content") snapshot.content = operation.value;
			}
			return { ok: true };
		},
	};
	const i18n = { _: ({ message }) => message };
	const Panel = panel.component;
	const root = createRoot(host);
	function render(nextEntryId = entryId, nextLocale = locale) {
		entryId = nextEntryId;
		locale = nextLocale;
		root.render(
			<LinguiContext.Provider value={{ i18n }}>
				<Panel editorDraft={editorDraft} entry={{ id: entryId }} locale={locale} />
			</LinguiContext.Provider>,
		);
	}
	render();
	return {
		snapshot,
		calls,
		render,
		unmount() {
			root.unmount();
			host.remove();
		},
	};
}
