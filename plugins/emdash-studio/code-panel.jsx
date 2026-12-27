import * as React from "react";
import { Choice, CopyText } from "./studio-ui.jsx";

// `http` is the same call without the client, and what happens when it arrives.
export function CodePanel({ typescript, http, note }) {
	const [view, setView] = React.useState("TypeScript");
	const code = view === "HTTP" ? http.code : typescript;
	return (
		<section className="sp-panel sp-stack" aria-label="Use it in your plugin">
			<div className="sp-between">
				<h3>Use it in your plugin</h3>
				{http && <Choice options={["TypeScript", "HTTP"]} label="Language" value={view} onChange={setView} />}
			</div>
			{view === "HTTP" ? (
				<p>
					{http.note} An administrator can make a token in EmDash, under Settings → API tokens.
				</p>
			) : (
				<p>{note}</p>
			)}
			<pre tabIndex={0}>{code}</pre>
			<div>
				<CopyText key={view} value={code}>
					{view === "HTTP" ? "Copy API example" : "Copy code"}
				</CopyText>
			</div>
		</section>
	);
}
