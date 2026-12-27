import * as React from "react";
import { titleCase } from "./answer-text.mjs";
import { inputLimit } from "./run-words.mjs";

// `off` means the group around a field is left out. Nothing in it is sent, so its defaults don't show.
function Field({ schema, value, path, label, update, issue, plain, off }) {
	const props = { "aria-label": label, "data-field": path, "aria-invalid": issue?.path === path };
	const shown = value ?? (off ? undefined : schema.default);
	if (schema.type === "object")
		return (
			<fieldset className="sp-stack">
				<legend>{label}</legend>
				<Fields schema={schema} value={value ?? {}} update={update} issue={issue} prefix={path} plain={plain} off={off} />
			</fieldset>
		);
	if (schema.enum)
		return (
			<select
				{...props}
				value={shown === undefined ? "" : schema.enum.indexOf(shown)}
				onChange={(e) => update(e.target.value === "" ? undefined : schema.enum[e.target.value])}
			>
				<option value="">Select…</option>
				{schema.enum.map((item, i) => (
					<option key={i} value={i}>
						{String(item)}
					</option>
				))}
			</select>
		);
	if (schema.type === "boolean")
		return (
			<input
				{...props}
				type="checkbox"
				checked={shown === true}
				onChange={(e) => update(e.target.checked)}
			/>
		);
	if (schema.type === "integer" || schema.type === "number")
		return (
			<input
				{...props}
				type="number"
				min={schema.minimum}
				max={schema.maximum}
				step={schema.type === "integer" ? 1 : "any"}
				value={value ?? ""}
				onChange={(e) => update(e.target.value === "" ? undefined : e.target.valueAsNumber)}
			/>
		);
	const edit = { ...props, value: value ?? "", onChange: (e) => update(e.target.value) };
	return schema.maxLength > 160 || /^(text|content|html|body|description)$/i.test(label) ? (
		<textarea rows={6} {...edit} />
	) : (
		<input type="text" {...edit} />
	);
}

const empty = (value) => value === "" || (value !== null && typeof value === "object" && Object.values(value).every(empty));
// What happens when someone leaves an optional box alone. A tick or a choice already shows it.
function whenLeft(type) {
	if (!["string", "number"].includes(typeof type.default) || type.enum) return "Optional";
	return "Optional. Left empty, this uses " + (type.default === "" ? "no text" : type.default) + ".";
}

// The plain version leaves out the choices only a contract test needs, such as sending empty text.
export function Fields({ schema, value, update, issue, prefix = "", plain = false, off = false }) {
	return Object.entries(schema.properties ?? {}).map(([key, type]) => {
		const path = prefix ? prefix + "." + key : key;
		const required = schema.required?.includes(key);
		const present = Object.hasOwn(value, key);
		const label = type.title || titleCase(key);
		const group = type.type === "object";
		const without = off || (group && !required && !present);
		function set(next) {
			const fields = { ...value };
			// Clearing an optional box, or everything in an optional group, means leaving it out.
			if (next === undefined || (plain && !required && empty(next))) delete fields[key];
			else fields[key] = next;
			update(fields);
		}
		const hint = Object.hasOwn(type, "default") ? "Default " + JSON.stringify(type.default) : "Optional";
		const control = (
			<Field
				schema={type}
				path={path}
				label={label}
				value={present ? value[key] : undefined}
				update={set}
				issue={issue}
				plain={plain}
				off={without}
			/>
		);
		return (
			<div key={path} className="sp-field">
				{group ? (
					control
				) : (
					<label className={type.type === "boolean" ? "sp-check" : ""}>
						{type.type === "boolean" && control} {label} {type.type !== "boolean" && control}
					</label>
				)}
				{(type.description || (plain && inputLimit(type))) && (
					<small>{[type.description, plain && inputLimit(type)].filter(Boolean).join(" ")}</small>
				)}
				{plain && issue?.path === path && (
					<p className="sp-field-error" role="alert">
						{issue.message}
					</p>
				)}
				{plain && !required && (
					<div className="sp-between">
						<small>{without ? "Optional" : whenLeft(type)}</small>
						{group && present && (
							<button type="button" className="sp-link" onClick={() => set(undefined)}>
								Leave out {label}
							</button>
						)}
					</div>
				)}
				{!plain && (!required || !present) && (
					<div className="sp-between">
						<small>{required ? "Required" : hint}</small>
						{!required && present && (
							<button type="button" className="sp-link" onClick={() => set(undefined)}>
								Omit {label}
							</button>
						)}
						{!present &&
							["boolean", "object", "string"].includes(type.type) &&
							!type.enum && (
								<button
									type="button"
									className="sp-link"
									onClick={() => set(type.type === "boolean" ? false : type.type === "object" ? {} : "")}
								>
									{type.type === "boolean"
										? "Set false"
										: type.type === "object"
											? "Include empty group"
											: "Use empty text"}
								</button>
							)}
					</div>
				)}
			</div>
		);
	});
}

export function focusField(root, path) {
	const nodes = Array.from(root?.querySelectorAll("[data-field]") ?? []);
	(
		nodes.find((node) => node.dataset.field === path) ??
		root?.querySelector("textarea, input, select, button")
	)?.focus();
}
