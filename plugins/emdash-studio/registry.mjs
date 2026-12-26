import { PluginRouteError } from "emdash";
import { z } from "zod";

const schema = (value) => z.toJSONSchema(value, { target: "draft-7" });
const slug = /^[a-z][a-z0-9-]*$/;
const discovery = { methods: ["GET"], permission: "plugins:read" };

export class AbilityError extends PluginRouteError {
	constructor(message, status = 400) {
		super("ABILITY_ERROR", message, status);
	}
}

/** One registry per plugin instance. Register trusted code before compiling host routes. */
export function createAbilityRegistry() {
	const categories = new Map();
	const abilities = new Map();

	function registerCategory({ slug: id, label, description }) {
		if (typeof id !== "string" || !slug.test(id) || !label || !description || categories.has(id)) {
			throw new Error("Invalid or duplicate category: " + id);
		}
		categories.set(id, { slug: id, label, description });
	}

	function registerAbility(definition, sdkInfo) {
		const { name, category, label, description, permission, input, output, execute, annotations } = definition;
		if (
			typeof name !== "string" ||
			name.split("/").length !== 2 ||
			!name.split("/").every((s) => slug.test(s)) ||
			abilities.has(name) ||
			!categories.has(category) ||
			!label ||
			!description ||
			!permission ||
			typeof execute !== "function"
		)
			throw new Error("Invalid or duplicate ability: " + name);
		const route = "abilities/" + name + "/run";
		const tool = definition.mcp ? name.replace("/", "__") : null;
		const info = sdkInfo ?? {
			name,
			category,
			label,
			description,
			permission,
			route,
			method: "POST",
			tool,
			annotations: { readonly: false, destructive: false, idempotent: false, ...annotations },
			input_schema: schema(input),
			output_schema: schema(output),
		};
		abilities.set(name, { ...definition, info });
	}

	function list(category) {
		return [...abilities.values()].filter((a) => !category || a.category === category).map((a) => a.info);
	}

	async function execute(name, ctx, value, authorize) {
		const ability = abilities.get(name);
		if (!ability) throw new AbilityError("Unknown ability.");
		if (!(await authorize(ability.permission, ctx))) throw new AbilityError("Permission denied.", 403);
		const parsed = ability.input.safeParse(value);
		if (!parsed.success) throw new AbilityError("Invalid ability input.");
		if (ability.canExecute && !(await ability.canExecute(ctx, parsed.data)))
			throw new AbilityError("Permission denied.", 403);
		const result = await ability.execute(ctx, parsed.data);
		const checked = ability.output.safeParse(result);
		if (!checked.success) throw new AbilityError("The ability returned invalid output.", 502);
		return checked.data;
	}

	function compile() {
		const routes = {
			abilities: { ...discovery, handler: async (ctx) => list(ctx.input?.category) },
			categories: { ...discovery, handler: async () => [...categories.values()] },
		};
		const tools = {};
		for (const [id, category] of categories) {
			routes["categories/" + id] = { ...discovery, handler: async () => category };
		}
		for (const { info, input, output } of abilities.values()) {
			const { name, route, tool, permission, description, annotations } = info;
			routes["abilities/" + name] = { ...discovery, handler: async () => info };
			// Each route is bound to a single name. EmDash enforces this permission
			// before dispatch, including for MCP. No client-supplied action switch.
			routes[route] = {
				permission,
				input,
				methods: ["POST"],
				request: { body: "json", maxBytes: 98304 },
				async handler(ctx) {
					const result = await execute(name, ctx, ctx.input, (required) => required === permission);
					return { ok: true, result };
				},
			};
			if (tool)
				tools[tool] = {
					route,
					description,
					input,
					destructive: annotations.destructive,
					output: z.strictObject({ ok: z.literal(true), result: output }),
				};
		}
		return { routes, mcp: { tools } };
	}

	return {
		registerCategory,
		registerAbility,
		list,
		execute,
		compile,
		get: (name) => abilities.get(name)?.info,
		unregister: (name) => abilities.delete(name),
	};
}
