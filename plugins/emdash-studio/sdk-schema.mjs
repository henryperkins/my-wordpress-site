import { z } from "zod";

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

function wireType(schema, path) {
	const def = schema?.def;
	const reject = () => {
		throw new TypeError("Unsupported Studio schema at " + path);
	};
	if (!def || def.coerce || def.checks?.some((item) => ["custom", "overwrite"].includes(item._zod.def.check)))
		reject();
	const inner = () => wireType(def.innerType, path);
	switch (def.type) {
		case "object": {
			if (def.catchall?.type !== "never") reject();
			const entries = Object.entries(schema.shape).map(([key, type]) => {
				if (["__proto__", "constructor", "prototype"].includes(key)) reject();
				return [key, wireType(type, path + "." + key)];
			});
			return schema.clone({ ...def, shape: Object.fromEntries(entries) });
		}
		case "array":
			if (schema.element.type === "optional") reject();
			return schema.clone({ ...def, element: wireType(schema.element, path + "[]") });
		case "optional":
		case "nullable":
			return schema.clone({ ...def, innerType: inner() });
		case "default": {
			const wire = inner();
			const value = def.defaultValue;
			const parsed = def.innerType.safeParse(value);
			if (
				!parsed.success ||
				canonical(value) !== canonical(parsed.data) ||
				canonical(value) !== canonical(def.defaultValue)
			)
				reject();
			// MCP and EmDash consent both describe the wire input. Only the executor
			// applies the defaults, after the caller has supplied a document.
			return wire.optional().meta({ ...schema.meta(), default: value });
		}
		case "string":
		case "number":
		case "boolean":
		case "null":
		case "literal":
		case "enum":
			return schema;
		default:
			return reject();
	}
}

export function compileSchema(schema, io) {
	if (schema?.type !== "object") throw new TypeError("Studio requires a strict " + io + " object.");
	const wire = wireType(schema, io);
	const json = z.toJSONSchema(schema, { target: "draft-7", io });
	if (io === "input" && canonical(json) !== canonical(z.toJSONSchema(wire, { target: "draft-7", io: "output" })))
		throw new TypeError("The wire schema cannot represent this input.");
	return { json, wire: io === "input" ? wire : schema };
}
