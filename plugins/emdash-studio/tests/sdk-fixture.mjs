import { z } from "zod";
import { defineModelAbility, defineAbility, defineExtension } from "emdash-studio/sdk";
import { createStudio } from "emdash-studio/platform";

export const admin = { id: "admin", role: 50 };
export const input = { text: "Hello from Model Studio" };
export const modelName = "writing/answer";
export const post = "abilities/" + modelName + "/run";
export const model = (id = "one", properties = {}) => ({
	id,
	label: id,
	status: "available",
	structuredOutput: "json-schema",
	tuning: { max_tokens: 100 },
	executionProfile: { version: 1, limits: [1, 256], named: true },
	...properties,
});
export function fake(overrides = {}) {
	return {
		id: "local-test",
		name: "Test provider",
		configRevision: "1",
		processingNotice: "Test only",
		transport: "fake",
		destinationId: "test",
		adapterVersion: "1",
		effectiveOptions: {},
		async listModels() {
			return { models: [model(), model("two")], completeness: "complete" };
		},
		async generateObject(req) {
			return { value: req.ability === "studio/model-test" ? { ok: true } : { text: "OK" } };
		},
		...overrides,
	};
}
export function store() {
	// Settings in a cold process have no shared object references or methods.
	const entries = new Map();
	return {
		entries,
		async getVersioned(key) {
			return JSON.parse(entries.get(key) ?? "null");
		},
		async compareAndSet(key, expected, value) {
			if ((JSON.parse(entries.get(key) ?? "null")?.revision ?? null) !== expected) return { applied: false };
			const revision = crypto.randomUUID();
			entries.set(key, JSON.stringify({ revision, value }));
			return { applied: true, revision };
		},
	};
}
const common = {
	contractVersion: 1,
	description: "Synthetic",
	label: "Example",
	input: z.strictObject({ text: z.string().min(1) }),
	output: z.strictObject({ text: z.string() }),
	playground: { enabled: true, examples: [{ id: "short", label: "Short", input, output: { text: "fixture" } }] },
};
export const writing = defineExtension({
	id: "writing",
	name: "Writing",
	version: "1.0.0",
	abilities: [
		defineModelAbility({
			...common,
			name: modelName,
			permission: "plugins:manage",
			model: "default",
			instructions: "Return the text.",
			mcp: true,
		}),
		defineAbility({ ...common, name: "writing/local", permission: "plugins:read", execute: ({ input }) => input }),
	],
});
export function fixture(services = {}, settings = store(), create = createStudio) {
	const plugin = create({}, { provider: fake(), extensions: [writing], ...services });
	async function call(path, input = {}, user = admin, request) {
		const route = plugin.routes[path];
		if (!route) throw new Error("Missing route " + path);
		const data = route.input ? route.input.parse(input) : input;
		return route.handler({ user, input: data, settings, request });
	}
	const status = (user) => call("connections", {}, user);
	const action = async (op, args = {}, user = admin) =>
		call(
			"connections/" + op,
			{
				revision: (await status(user)).revision,
				...args,
			},
			user,
		);
	async function check(id = "one") {
		if (!(await status()).enabled) await action("enable");
		await action("select", { model: id });
		const { reviewedAt, reviewKey } = await action("review");
		return action("test", { reviewedAt, reviewKey, confirmed: true });
	}
	async function activate(id) {
		await check(id);
		return action("activate");
	}
	return { plugin, call, status, action, settings, check, activate };
}
