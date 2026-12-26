import test from "node:test";
import assert from "node:assert/strict";
import { connectionManager } from "../../plugins/emdash-studio/connections.mjs";
import { dispatchModel, buildReview } from "../../plugins/emdash-studio/execution.mjs";
import { describe } from "../../plugins/emdash-studio/model-policy.mjs";
import { compileExtensions } from "../../plugins/emdash-studio/sdk-runtime.mjs";
import {
	admin,
	fake,
	fixture,
	input,
	modelName,
	writing,
} from "../../plugins/emdash-studio/tests/sdk-fixture.mjs";
import { resolveAuthority, inspectInfrastructure } from "./authority.mjs";
import { disposableSite } from "./local-site.mjs";

test("fresh host reads refuse missing, disabled and demoted principals and inactive plugins", async (t) => {
	const { db, auth, owner, services } = await disposableSite(t);
	const read = () => resolveAuthority(db, owner.id, services);
	const deny = () => assert.rejects(read, { code: "PERMISSION_DENIED" });
	assert.equal((await read()).actor.id, owner.id);
	await assert.rejects(() => resolveAuthority(db, "unknown", services), { code: "PERMISSION_DENIED" });
	await auth.updateUser(owner.id, { disabled: true });
	await deny();
	await auth.updateUser(owner.id, { disabled: false, role: 40 });
	await deny();
	await auth.updateUser(owner.id, { role: 50 });
	await db
		.updateTable("_plugin_state")
		.set({ status: "inactive" })
		.where("plugin_id", "=", "model-studio")
		.execute();
	await deny();
	await db.deleteFrom("_plugin_state").execute();
	await deny();
});

test("provider identity, active grant and candidate changes stay separate", async (t) => {
	const { db, owner, services, site } = await disposableSite(t);
	const read = () => resolveAuthority(db, owner.id, services);
	const before = await read();
	const old = await connectionManager(services).resolve({ user: owner, settings: site.settings });
	await site.action("select", { model: "two" });
	await assert.rejects(old.recheck(), { code: "REVIEW_CHANGED" });
	assert.deepEqual(await read(), before);
	await site.check("two");
	assert.deepEqual(await read(), before);
	await site.action("activate");
	const promoted = await read();
	assert.equal(promoted.source, before.source);
	assert.notEqual(promoted.grantKey, before.grantKey);
	await site.activate("one");
	assert.notEqual((await read()).grantKey, before.grantKey);
	services.provider.configRevision = "replaced";
	await assert.rejects(read, { code: "REVIEW_CHANGED" });
});

test("a failed workflow check stays isolated from provider inspection", async () => {
	const provider = fake();
	const info = () => ({ transport: provider.transport, services: [{ id: provider.id, status: "detected" }] });
	const services = {
		provider,
		inspectConnection: info,
		inspectWorkflows() {
			throw Error("secret");
		},
	};
	assert((await describe(services)).ready);
	assert.deepEqual(inspectInfrastructure(services), { status: "unknown" });
	assert((await describe(services)).ready);
	assert.equal(
		(
			await describe({
				...services,
				inspectConnection: () => ({
					...info(),
					services: [...info().services, { id: "workflows", status: "detected" }],
				}),
			})
		).ready,
		false,
	);
});

test("R1 review is required, and a replayable digest alone cannot guard a workflow", async () => {
	let dispatched = 0;
	const stub = fake();
	const services = {
		provider: fake({
			async generateObject(r) {
				if (r.ability === modelName) dispatched++;
				return stub.generateObject(r);
			},
		}),
	};
	const site = fixture(services);
	await site.activate();
	const ctx = { user: admin, settings: site.settings };
	const state = await connectionManager(services).resolve(ctx);
	const ability = compileExtensions([writing]).get(modelName);
	const args = { surface: "playground", ability, input };
	await assert.rejects(() => dispatchModel(ctx, services, state, args), { code: "REVIEW_CHANGED" });
	assert.equal(dispatched, 0);
	const review = { ...(await buildReview(ctx, ability, input, state)), confirmed: true };
	for (let i = 0; i < 2; i++) await dispatchModel(ctx, services, state, { ...args, review });
	assert.equal(dispatched, 2);
});
test("a rejected asynchronous inspector is contained without logging its error", async () => {
	const result = inspectInfrastructure({
		async inspectWorkflows() {
			throw Error("private diagnostic fixture");
		},
	});
	assert.deepEqual(result, { status: "unknown" });
	await new Promise((resolve) => setImmediate(resolve));
});
