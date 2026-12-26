import test from "node:test";
import assert from "node:assert/strict";
import { catalogService, inspectModel, requestProfile } from "../ai-catalog.mjs";
import { nativeAI } from "../ai-binding.mjs";
import { generate } from "../generate.mjs";

const model = "@cf/example/same";
const other = "@cf/example/other";
const row = (name) => ({ name, task: { name: "Text Generation" }, tags: ["json-mode"] });
const schema = (max) => ({
	input: {
		properties: {
			messages: {},
			max_tokens: { type: "integer", minimum: 1, maximum: max },
			response_format: { properties: { type: { const: "json_schema" } } },
		},
	},
});

test("a replacement binding gets its own catalog, including on failure and when switching back", async () => {
	let calls = 0;
	const catalog = catalogService();
	const a = {
		models: async () => {
			calls++;
			return [row(model)];
		},
	};
	const b = { models: async () => [row(other)] };
	await catalog(nativeAI(a));
	await catalog(nativeAI(a));
	assert.equal(calls, 1);
	assert.deepEqual(
		(await catalog(nativeAI(b))).models.map((m) => m.name),
		[other],
	);
	assert.equal(
		(
			await catalog({
				models: async () => {
					throw new Error();
				},
			})
		).models.length,
		0,
	);
	await catalog(nativeAI(a));
	assert.equal(calls, 2);
});

test("a slow response for A cannot overwrite a newer catalog for B", async () => {
	const catalog = catalogService();
	const pending = Promise.withResolvers();
	const first = catalog({ models: () => pending.promise });
	let count = 0;
	const b = {
		models: async () => {
			count++;
			return [row(other)];
		},
	};
	await catalog(b);
	pending.resolve([row(model)]);
	await first;
	assert.equal((await catalog(b)).models[0].name, other);
	assert.equal(count, 1);
});

test("listed and unlisted capabilities never cross connections or refresh boundaries", async () => {
	const catalog = catalogService();
	const a = { models: async () => [row(model)], schema: async () => schema(40) };
	const b = { models: async () => [row(model)], schema: async () => schema(90) };
	const options = { catalog, model: other };
	const snapshot = await catalog(a);
	assert.deepEqual((await inspectModel(a, snapshot, model)).ranges.max_tokens, [1, 40]);
	assert.deepEqual((await requestProfile(a, options)).ranges.max_tokens, [1, 40]);
	assert.deepEqual((await requestProfile(b, options)).ranges.max_tokens, [1, 90]);
	assert.deepEqual((await inspectModel(b, await catalog(b), model)).ranges.max_tokens, [1, 90]);
	await assert.rejects(inspectModel(b, snapshot, model));
	b.schema = async () => schema(130);
	await catalog(b, true);
	assert.deepEqual((await requestProfile(b, options)).ranges.max_tokens, [1, 130]);
});

for (const [field, value] of Object.entries({
	destinationId: "other",
	transport: "rest",
	adapterVersion: "2",
	configRevision: "new",
	effectiveOptions: { gateway: "other" },
})) {
	test("changing " + field + " clears a warm catalog and cached schema on the same adapter", async () => {
		const catalog = catalogService();
		let max = 60;
		const ai = {
			destinationId: "original",
			transport: "binding",
			adapterVersion: "1",
			configRevision: "old",
			effectiveOptions: { gateway: "first" },
			models: async () => [row(model)],
			schema: async () => schema(max),
		};
		const options = { catalog, model };
		assert.deepEqual((await requestProfile(ai, options)).ranges.max_tokens, [1, 60]);
		ai[field] = value;
		max = 80;
		assert.deepEqual((await requestProfile(ai, options)).ranges.max_tokens, [1, 80]);
	});
}

const cutoff = Date.parse("2027-01-03T00:00:00Z");
const retiring = {
	...row(model),
	properties: [{ property_id: "deprecation_date", value: new Date(cutoff).toISOString() }],
};

test("cached models become retired at the scheduled instant without a metadata request", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: cutoff - 25000 });
	let calls = 0;
	const catalog = catalogService();
	const ai = {
		models: async () => {
			calls++;
			return [retiring];
		},
	};
	const listing = await catalog(ai);
	assert.equal(listing.models[0].support, "supported");
	t.mock.timers.tick(25000);
	assert.equal((await catalog(ai)).models[0].support, "retired");
	assert.equal(calls, 1);
	await assert.rejects(inspectModel(ai, listing, model));
	await assert.rejects(requestProfile(ai, { catalog, model }));
});

test("retirement during schema resolution stops inference even if the catalog was current", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: cutoff - 1 });
	let calls = 0;
	const ai = {
		models: async () => [retiring],
		schema: async () => {
			t.mock.timers.tick(2);
			return schema(100);
		},
		run: async () => {
			calls++;
			return { response: {} };
		},
	};
	await assert.rejects(generate(ai, { catalog: catalogService(), model }, "post", "Brief"), /retired/i);
	assert.equal(calls, 0);
});

test("a prechecked profile cannot bypass scheduled retirement at dispatch", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: cutoff - 1 });
	let calls = 0;
	const ai = {
		models: async () => [retiring],
		run: async () => {
			calls++;
			return { response: {} };
		},
	};
	const profile = await requestProfile(ai, { model, catalog: catalogService() });
	t.mock.timers.tick(1);
	await assert.rejects(generate(ai, { model, profile }, "post", "Brief"), /retired/i);
	assert.equal(calls, 0);
});

test("a prechecked execution profile remains bound to its original connection", async () => {
	const catalog = catalogService();
	const a = { models: async () => [row(model)], schema: async () => schema(40) };
	const b = { models: async () => [row(model)], schema: async () => schema(90) };
	const profile = await inspectModel(a, await catalog(a), model);
	assert.equal((await requestProfile(a, { catalog, model, profile })).ranges.max_tokens[1], 40);
	await assert.rejects(requestProfile(b, { catalog, model, profile }), /connection/i);
	a.configRevision = "r2";
	await assert.rejects(requestProfile(a, { catalog, model, profile }), /connection/i);
});

test("a late unlisted lookup cannot evict the replacement catalog or its capability cache", async () => {
	const catalog = catalogService();
	const pending = Promise.withResolvers();
	const a = { models: () => pending.promise, schema: async () => schema(40) };
	let reads = 0,
		inspections = 0;
	const b = {
		async models() {
			if (++reads > 1) throw new Error("B is now offline");
			return [row(model)];
		},
		async schema() {
			inspections++;
			return schema(90);
		},
	};
	const options = { catalog, model: other };
	const first = requestProfile(a, options);
	const listing = await catalog(b);
	const profile = await requestProfile(b, options);
	pending.resolve([row(model)]);
	assert.deepEqual((await first).ranges.max_tokens, [1, 40]);
	assert.equal(await catalog(b), listing);
	assert.equal(await requestProfile(b, options), profile);
	assert.equal(reads, 1);
	assert.equal(inspections, 1);
});
