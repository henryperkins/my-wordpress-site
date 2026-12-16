import { getRequestContext, runWithContext } from "emdash";

/** Keep visual editing and draft previews tied to their actual CMS fields. */
export function isEditorialView() {
	const context = getRequestContext();
	return !!context && (context.editMode || context.preview !== undefined);
}

/** Public feeds and search must use the published revision even inside the editor or a preview. */
export function withPublishedContent<T>(read: () => T): T {
	const context = getRequestContext();
	if (!context || (!context.editMode && context.preview === undefined)) return read();
	// Use a fresh request cache so a previous lookup with a draft overlay cannot win.
	return runWithContext({ ...context, editMode: false, preview: undefined }, read);
}
