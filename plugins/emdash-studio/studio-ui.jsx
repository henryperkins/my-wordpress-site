import * as React from "react";
import { ArrowLeft, CaretRight, Check, Copy, LockKey, WarningCircle } from "@phosphor-icons/react";
import { titleCase } from "./answer-text.mjs";
import { explainFailure } from "./run-words.mjs";
import { useStudio } from "./studio-state.jsx";

export { titleCase };
export const json = (value) => JSON.stringify(value, null, 2);

// A link to a place in Model Studio. It opens in a new tab like any other link.
export function To({ place, children, ...props }) {
	const { go, href } = useStudio();
	return (
		<a
			{...props}
			href={href(place)}
			onClick={(event) => {
				if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
				event.preventDefault();
				go(place);
			}}
		>
			{children}
		</a>
	);
}

// Every screen starts the same way. Opening one from a row moves focus to its heading.
export function PageHead({ title, note, back, children, action }) {
	const { arrived } = useStudio();
	const heading = React.useRef();
	React.useLayoutEffect(() => {
		const node = heading.current;
		if (arrived.current) node.focus();
		arrived.current = false;
		// A loading screen passes focus on to the one that replaces it.
		return () => {
			if (document.activeElement === node) arrived.current = true;
		};
	}, [arrived]);
	return (
		<header className="sp-page-head">
			{back && (
				<To className="sp-back" place={back.place}>
					<ArrowLeft aria-hidden="true" />
					{back.label}
				</To>
			)}
			<div className="sp-between">
				<h2 ref={heading} tabIndex={-1}>
					{title}
				</h2>
				{action ?? (note && <small>{note}</small>)}
			</div>
			{children && <div className="sp-intro">{children}</div>}
		</header>
	);
}

const areas = "section, article, .sp-page";

function focusArea(area) {
	const target = area.matches(".sp-page") ? (area.querySelector("h2[tabindex]") ?? area) : area;
	if (!target.hasAttribute("tabindex")) {
		target.tabIndex = -1;
		target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true });
	}
	target.focus({ preventScroll: true });
}

// Pressing a button often disables or removes it, and the browser then drops keyboard focus to the top
// of the page. This gives it back once the button returns, or moves it to the area the button was in.
// Closing an approval goes back to the button that opened it, never to one that sends something.
export function useKeptFocus() {
	const root = React.useRef();
	React.useEffect(() => {
		const node = root.current;
		let last = null,
			around = [],
			opener = "",
			frame;
		function remember({ target }) {
			const inside = (item) => !!item?.closest(".sp-review");
			if (!inside(target)) opener = "";
			else if (!inside(last)) opener = last?.textContent ?? "";
			last = target;
			around = [];
			for (let at = target; at && at !== node; at = at.parentElement) if (at.matches(areas)) around.push(at);
		}
		// Clicking an empty part of the page is a choice to leave.
		const forget = () => {
			last = null;
			around = [];
			opener = "";
		};
		function restore() {
			if (!last || document.activeElement !== document.body || !document.hasFocus()) return;
			if (last.isConnected) return last.focus({ preventScroll: true });
			const area = around.find((at) => at.isConnected);
			const back = opener && [...area.querySelectorAll("button:not(:disabled)")].find((item) => item.textContent === opener);
			if (back) back.focus();
			else focusArea(area);
		}
		// Screens that move focus themselves do it in a layout effect, so they've already done it by now.
		const observer = new MutationObserver(() => {
			// Once a whole screen has gone, hold on to nothing from it. A field still has its text in it.
			if (last && ![last, ...around].some((at) => at.isConnected)) return forget();
			if (!last || document.activeElement !== document.body) return;
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(restore);
		});
		observer.observe(node, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "hidden"] });
		node.addEventListener("pointerdown", forget);
		node.addEventListener("focusin", remember);
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
			node.removeEventListener("pointerdown", forget);
			node.removeEventListener("focusin", remember);
		};
	}, []);
	return root;
}

export function Rows({ label, children }) {
	return (
		<ul role="list" className="sp-rows" aria-label={label}>
			{children}
		</ul>
	);
}

// The title is the link, stretched over the whole row. The rest of the row describes it, so a screen
// reader's list of links stays short.
export function Row({ place, icon: Icon, title, text, tag, locked, onOpen }) {
	const id = React.useId();
	const open = {
		className: "sp-item-title",
		"aria-describedby": [text && id + "-text", (tag || locked) && id + "-tag"].filter(Boolean).join(" ") || undefined,
	};
	return (
		<li className="sp-item">
			{Icon && <Icon className="sp-item-icon" aria-hidden="true" />}
			<div className="sp-item-text">
				{place ? (
					<To {...open} place={place}>
						{title}
					</To>
				) : onOpen ? (
					<button {...open} type="button" onClick={onOpen}>
						{title}
					</button>
				) : (
					<span className="sp-item-title">{title}</span>
				)}
				{text && (
					<span id={id + "-text"} className="sp-item-note">
						{text}
					</span>
				)}
			</div>
			{(tag || locked) && (
				<span id={id + "-tag"} className="sp-item-tag">
					{locked && <LockKey aria-hidden="true" />}
					{locked ?? tag}
				</span>
			)}
			{(place || onOpen) && <CaretRight className="sp-item-open" aria-hidden="true" />}
		</li>
	);
}

export function Fold({ title, open, children }) {
	return (
		<details className="sp-fold" open={open}>
			<summary>{title}</summary>
			<div className="sp-stack">{children}</div>
		</details>
	);
}

// True while the work is hidden because access couldn't be checked.
export const Hidden = React.createContext(false);

// A native dialog keeps focus inside, closes on Escape and hands focus back.
export function Confirm({ title, children, label, cancel = "Cancel", danger, onConfirm, onCancel }) {
	const dialog = React.useRef();
	const id = React.useId();
	const hidden = React.useContext(Hidden);
	// Close it while it's still on the page. The browser can't hand focus back once the dialog is gone.
	// An open question blocks everything around it, so it can't stay open where nobody can see it.
	React.useLayoutEffect(() => {
		const node = dialog.current;
		if (hidden) return;
		if (!node.open) node.showModal();
		return () => node.close();
	}, [hidden]);
	return (
		<dialog
			ref={dialog}
			className="sp-dialog sp-stack"
			aria-labelledby={id}
			aria-describedby={id + "-text"}
			onCancel={(event) => {
				event.preventDefault();
				onCancel();
			}}
		>
			<h2 id={id}>{title}</h2>
			<p id={id + "-text"}>{children}</p>
			<div className="sp-row sp-end">
				<button type="button" onClick={onCancel}>
					{cancel}
				</button>
				<button type="button" className={danger ? "sp-danger" : "sp-primary"} onClick={onConfirm}>
					{label}
				</button>
			</div>
		</dialog>
	);
}

async function copy({ value, html }) {
	if (html && typeof ClipboardItem === "function" && navigator.clipboard?.write) {
		try {
			const as = (type, text) => ({ [type]: new Blob([text], { type }) });
			return await navigator.clipboard.write([
				new ClipboardItem({ ...as("text/html", html), ...as("text/plain", value) }),
			]);
		} catch {
			/* Some browsers allow only plain text. */
		}
	}
	return navigator.clipboard.writeText(value);
}

export function CopyText({ value, html, children = "Copy", label }) {
	const [status, setStatus] = React.useState("");
	React.useEffect(() => {
		if (!status) return;
		const timer = setTimeout(() => setStatus(""), 2500);
		return () => clearTimeout(timer);
	}, [status]);
	return (
		<button
			type="button"
			aria-label={status ? undefined : label}
			onClick={async () => {
				try {
					await copy({ value, html });
					setStatus("Copied");
				} catch {
					setStatus("Select and copy manually");
				}
			}}
		>
			{status === "Copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
			<span aria-live="polite">{status || children}</span>
		</button>
	);
}

export function Choice({ options, value, onChange, label }) {
	return (
		<div role="group" aria-label={label} className="sp-choice">
			{options.map((item) => (
				<button type="button" key={item} aria-pressed={item === value} onClick={() => onChange(item)}>
					{item}
				</button>
			))}
		</div>
	);
}

export function Failure({ error, children }) {
	if (!error) return null;
	const path = error.details?.path?.join?.(".") ?? error.path?.join?.(".");
	return (
		<div className="sp-error" role="alert">
			<WarningCircle aria-hidden="true" />
			<span>
				{path && <strong>{path} · </strong>}
				{error.message}
				{children}
			</span>
		</div>
	);
}

// The same, in everyday words when there are some. The code stays for whoever is asked to help.
export function Problem({ error, ...about }) {
	const { known, text, next } = explainFailure(error?.code, about);
	return (
		<Failure error={error && known ? { message: text + " " + next } : error}>
			{error?.code && <> · {error.code}</>}
		</Failure>
	);
}

export function Waiting({ label, onCancel }) {
	const [start] = React.useState(Date.now);
	const [seconds, setSeconds] = React.useState(0);
	React.useEffect(() => {
		const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
		return () => clearInterval(timer);
	}, [start]);
	return (
		<div className="sp-row">
			<span role="status">{label}…</span> {seconds > 0 && <small>{seconds}s</small>}
			{onCancel && (
				<button type="button" onClick={onCancel}>
					Cancel
				</button>
			)}
		</div>
	);
}

// Someone may be reading this while sharing their screen. Say who can help, not what was refused.
export function AdminsOnly({ children }) {
	return (
		<div className="sp-notice">
			<LockKey aria-hidden="true" />
			<p>{children}</p>
		</div>
	);
}

export function Properties({ rows }) {
	return (
		<dl className="sp-properties">
			{rows
				.filter(([, value]) => value !== undefined && value !== null)
				.map(([name, value]) => (
					<React.Fragment key={name}>
						<dt>{name}</dt>
						<dd>{value}</dd>
					</React.Fragment>
				))}
		</dl>
	);
}
