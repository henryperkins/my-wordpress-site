import assert from "node:assert/strict";
import test from "node:test";
import { createPlugin } from "emdash-studio";
import { playground } from "../src/lib/model-studio-playground.ts";
import { admin, store } from "../plugins/emdash-studio/tests/sdk-fixture.mjs";

test("the Playground's AI connection starts off and sends nothing until an administrator turns it on", async () => {
	const sent: string[] = [];
	const binding = {
		run: async () => sent.push("run"),
		models: async () => (sent.push("models"), []),
	};
	const { routes } = createPlugin({}, { sdk: playground({ binding: () => binding, destinationId: "test" }) });
	const settings = store();
	const call = (path: string, input = {}) => routes[path].handler({ user: admin, input, settings } as never) as Promise<any>;

	const connection = await call("connections");
	assert.equal(connection.state, "disabled");
	assert.equal(connection.activeModel, null);
	assert.match(connection.processingNotice, /may be billed/);
	await assert.rejects(
		call("abilities/writing/generate-faq/run", { content: "The museum opens at noon. Entry costs five dollars." }),
		/Enable the SDK connection first/,
	);
	assert.deepEqual(sent, []);
});
