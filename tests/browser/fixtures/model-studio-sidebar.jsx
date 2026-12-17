// This fixture is imported only by local Playwright tests. It has no CMS save adapter.
import * as React from "react";
import { createRoot } from "react-dom/client";
import { LinguiContext } from "@lingui/react";
import { createEditorPanels } from "../../../plugins/emdash-studio/editor.jsx";

export function mount() {
	const host = document.createElement("aside");
	host.setAttribute("aria-label", "Mock saved post");
	document.body.prepend(host);
	const snapshot = {
		revision: 1,
		readOnly: false,
		fieldDefinitions: [
			{ slug: "title", label: "Review title", type: "string" },
			{ slug: "excerpt", label: "Review excerpt", type: "text" },
			{ slug: "content", label: "Review body", type: "portableText" },
		],
		content: [{ _type: "image", asset: "fixture" }],
	};
	const [panel] = createEditorPanels();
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
			for (const operation of operations) snapshot[operation.field] = operation.value;
			return { ok: true };
		},
	};
	const i18n = { _: ({ message }) => message };
	const Panel = panel.component;
	createRoot(host).render(
		<LinguiContext.Provider value={{ i18n }}>
			<Panel editorDraft={editorDraft} entry={{ id: "fictional" }} locale="en" />
		</LinguiContext.Provider>,
	);
	return { snapshot, calls };
}
