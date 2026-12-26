// JSON.stringify alone can silently drop non-JSON defaults and profile fields.
export function canonical(value, depth = 0) {
	if (depth > 48) throw new TypeError("JSON nesting limit exceeded.");
	if (value === null || typeof value === "string" || typeof value === "boolean" || Number.isFinite(value))
		return JSON.stringify(value);
	if (Array.isArray(value)) return "[" + Array.from(value, (item) => canonical(item, depth + 1)).join(",") + "]";
	if (value && typeof value === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
		return (
			"{" +
			Object.keys(value)
				.sort()
				.map((key) => JSON.stringify(key) + ":" + canonical(value[key], depth + 1))
				.join(",") +
			"}"
		);
	}
	throw new TypeError("A finite JSON value is required.");
}

export const bytes = (value) => new TextEncoder().encode(canonical(value)).length;
