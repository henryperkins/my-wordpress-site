import * as React from "react";
import "./admin.css";

// Load the screens only when someone opens them. The editor panels below ship with every edit page.
const FullStudio = React.lazy(() => import("./studio-full.jsx"));
function Studio() {
	return (
		<React.Suspense fallback={<p role="status">Opening Model Studio…</p>}>
			<FullStudio />
		</React.Suspense>
	);
}

export const pages = { "/studio": Studio };
export { contentEditorPanels, createEditorPanels } from "./editor.jsx";
