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
		call("abilities/lakefront/draft-faqs/run", { page_text: "The first consultation is free and lasts 30 minutes." }),
		/Shared AI is off for this site\. An administrator can turn it on in Model Studio, under Settings\./,
	);
	assert.deepEqual(sent, []);
});

test("the Playground says when the site's own AI switch is what keeps live AI off", async () => {
	const binding = { run: async () => ({}), models: async () => [] };
	const { routes } = createPlugin({}, { sdk: playground({ binding: () => binding, destinationId: "test" }) });
	const settings = store();
	const read = () => routes.connections.handler({ user: admin, input: {}, settings } as never) as Promise<any>;
	assert.equal((await read()).switchedOff, false);
	const value = { enabled: false, model: null, overrides: {}, parameters: {} };
	await settings.compareAndSet("workers-ai", null, value);
	const off = await read();
	assert.equal(off.ready, false);
	assert.equal(off.switchedOff, true);
});
