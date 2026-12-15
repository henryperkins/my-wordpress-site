import { getRequestContext } from "emdash";

// Never vary a cached page by query string or replace the editable block
// tree under a CMS selection. An explicit opt-out keeps the original grid.
export function homeMotion(pathname: string) {
	const mode = import.meta.env.PUBLIC_LAKEFRONT_MOTION ?? "covers";
	if (pathname !== "/" || (mode !== "flow" && mode !== "covers") || getRequestContext()?.editMode) return;
	return mode;
}

// Stable fragments follow the original drawing, even after a CMS reorder.
export const covers = new Map([
	["layout-template", "cover-websites"],
	["settings", "cover-wordpress"],
	["code-xml", "cover-apps"],
	["chart-column", "cover-growth"],
]);
