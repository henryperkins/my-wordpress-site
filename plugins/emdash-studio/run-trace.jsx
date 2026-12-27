import * as React from "react";
import { titleCase } from "./studio-ui.jsx";

export function RunTrace({ meta }) {
	if (!meta?.stages) return null;
	return (
		<details open className="sp-trace">
			<summary>Run details</summary>
			{meta.stages.map(({ stage, status, elapsed }) => (
				<div className="sp-between" key={stage}>
					<span>{titleCase(stage)}</span>
					<span>
						{status}
						{elapsed === undefined ? "" : " · " + elapsed + " ms"}
					</span>
				</div>
			))}
			<p>
				{meta.transport ?? (meta.mode && meta.mode !== "live" ? "No external request" : "Delivery unknown")}
				{meta.elapsed !== undefined ? " · " + meta.elapsed + " ms" : ""}
			</p>
			{meta.usage && (
				<p>
					Tokens · {meta.usage.inputTokens ?? "?"} in / {meta.usage.outputTokens ?? "?"} out
				</p>
			)}
			{meta.runId && <code>{meta.runId}</code>}
		</details>
	);
}
