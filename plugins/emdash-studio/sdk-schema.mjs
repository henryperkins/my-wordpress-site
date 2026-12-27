import { z } from "zod";
import { canonical } from "./json.mjs";
export { bytes, canonical } from "./json.mjs";

// Build the executable validator and the omission-preserving wire validator
// together. Neither can consult the extension's default getter after startup.
function views(schema, path, cache) {
	const def = schema?.def;
	const reject = (reason) => {
		throw new TypeError("Unsupported Studio schema at " + path + ". " + reason);
	};
	if (!def) reject("Use a Zod schema");
	if (def.coerce) reject("Studio can’t convert values, so leave out z.coerce");
	if (def.checks?.some((item) => ["custom", "overwrite"].includes(item._zod.def.check)))
		reject("Checks such as .refine() and .trim() aren’t supported");
	if (cache.has(schema)) return cache.get(schema) ?? reject("It can’t contain itself");
	cache.set(schema, null);
	const pair = compile();
	cache.set(schema, pair);
	return pair;

	function compile() {
		// Link metadata to the detached schema. A parent pointer to the source
		// would make Zod's JSON exporter evaluate the original defaults again.
		const meta = schema.meta();
		const annotate = (type) => (meta ? type.meta(meta) : type);
		const clone = (overrides) => annotate(schema.clone({ ...def, ...overrides }));
		const both = (build) => ({ execution: build("execution"), wire: build("wire") });
		switch (def.type) {
			case "object": {
				if (def.catchall?.type !== "never") reject("Use z.strictObject()");
				const entries = Object.entries(schema.shape).map(([key, type]) => {
					if (["__proto__", "constructor", "prototype"].includes(key)) reject("Rename the field “" + key + "”");
					return [key, views(type, path + "." + key, cache)];
				});
				return both((view) =>
					clone({ shape: Object.fromEntries(entries.map(([key, item]) => [key, item[view]])) }),
				);
			}
			case "array": {
				if (schema.element.type === "optional") reject("Items in a list can’t be optional");
				const item = views(schema.element, path + "[]", cache);
				return both((view) => clone({ element: item[view] }));
			}
			case "optional":
			case "nullable": {
				const inner = views(def.innerType, path, cache);
				return both((view) => clone({ innerType: inner[view] }));
			}
			case "default": {
				const inner = views(def.innerType, path, cache);
				// Zod exposes literal and factory defaults through the same getter.
				// Refuse visibly unstable values, then capture a detached JSON literal.
				const snapshot = canonical(def.defaultValue);
				const value = JSON.parse(snapshot);
				const parsed = inner.execution.safeParse(value);
				if (!parsed.success || canonical(parsed.data) !== snapshot || canonical(def.defaultValue) !== snapshot)
					reject("Its default must be a fixed value that fits it");
				const execution = annotate(inner.execution.default(() => JSON.parse(snapshot)));
				return { execution, wire: inner.wire.optional().meta({ ...meta, default: value }) };
			}
			case "string":
			case "number":
			case "boolean":
			case "null":
			case "literal":
			case "enum":
				return { execution: schema, wire: schema };
			default:
				return reject("Studio doesn’t support the type “" + def.type + "”");
		}
	}
}

export function compileSchema(schema, io, cache = new WeakMap()) {
	if (schema?.type !== "object") throw new TypeError("Unsupported Studio schema at " + io + ". Use z.strictObject()");
	const { execution, wire } = views(schema, io, cache);
	const json = z.toJSONSchema(execution, { target: "draft-7", io });
	if (io === "input" && canonical(json) !== canonical(z.toJSONSchema(wire, { target: "draft-7", io: "output" })))
		throw new TypeError("Unsupported Studio schema at input. Its fields can’t be described exactly");
	return { json, execution, wire: io === "input" ? wire : execution };
}
