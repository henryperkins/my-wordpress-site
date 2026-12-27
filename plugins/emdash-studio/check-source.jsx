import * as React from "react";
import { Badge } from "@cloudflare/kumo";
import { useVisit } from "./studio-state.jsx";

export const accessError = "Couldn’t check access to the site checks. Try again.";
export const accessChanged = "Access changed. Reconnect to check again.";

// Which account the kept results belong to. If it differs when the tool opens again, they're dropped.
export function useKeptSession(key) {
	const { drafts } = useVisit();
	return React.useMemo(
		() => ({
			get current() {
				return drafts.get(key) ?? null;
			},
			set current(value) {
				drafts.set(key, value);
			},
		}),
		[drafts, key],
	);
}

// Published pages when they're connected, example pages when they aren't. Choosing one reads nothing.
export function useDefaultSource(source, setSource, feature) {
	const { live, example } = feature ?? {};
	React.useEffect(() => {
		if (!source && (live || example)) setSource(live ? "live" : "example");
	}, [source, live, example, setSource]);
}

export function CheckSource({ name, source, onSelect, disabled, feature, labels, live, example, details, changing }) {
	const choice = (value, title, text, available) => (
		<label className={"ms-si-source rounded-md border p-3" + (source === value ? " is-selected" : "")}>
			<input
				type="radio"
				name={name}
				value={value}
				checked={source === value}
				disabled={!available || disabled}
				onChange={() => onSelect(value)}
			/>
			<span className="ms-si-source-body">
				<span className="ms-actions">
					<span className="font-medium">{title}</span>
					{!available && <Badge variant="secondary">Not connected</Badge>}
				</span>
				<span className="text-xs text-kumo-subtle">{text}</span>
			</span>
		</label>
	);
	return (
		<div className="ms-si-scope">
			<p>
				{source === "live"
					? "Checks your published pages. Drafts stay out of the results."
					: feature.live
						? "Checks example pages, not your site."
						: feature.example
							? "Checks example pages, because this site’s published pages aren’t connected."
							: "This site’s published pages aren’t connected, so there’s nothing to check yet."}{" "}
				<span className="text-kumo-subtle">No AI, and nothing on your site changes.</span>
			</p>
			<details className="ms-fold text-sm" open={changing}>
				<summary>{feature.live ? "What gets checked" : "What gets checked, and how to connect your pages"}</summary>
				<div className="ms-fold__body">
					<fieldset className="ms-si-sources" disabled={disabled}>
						<legend className="text-sm font-medium">Source</legend>
						<div className="ms-si-source-grid">
							{choice("live", labels.live, live, feature.live)}
							{choice("example", labels.example, example, feature.example)}
						</div>
					</fieldset>
					<dl className="ms-si-access-list">
						{details
							.filter(([, value]) => value)
							.map(([term, value]) => (
								<React.Fragment key={term}>
									<dt>{term}</dt>
									<dd>{value}</dd>
								</React.Fragment>
							))}
					</dl>
					{!feature.live && (
						<p className="text-xs text-kumo-subtle">
							To check published pages, whoever hosts the site enables access and you grant your account read-only
							access to content.
						</p>
					)}
				</div>
			</details>
		</div>
	);
}

export const accountName = (status) => status.account?.email || status.account?.name || "Your account";
