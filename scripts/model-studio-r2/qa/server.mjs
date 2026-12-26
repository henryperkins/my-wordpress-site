import { createDialect } from "@emdash-cms/cloudflare/db/d1";
import { EmDashRuntime, dispatchPluginApiRequest } from "emdash/internal/plugin-test-runtime";
import { createStudio } from "emdash-studio/platform";
import { createPlugin as briefs } from "@example/briefs";

// The synthetic gate replaces the outer site login only. All Studio calls
// use EmDash's native plugin runtime and private request dispatcher.
export async function pluginRequest(request, path, scope, identity) {
	const { env, catalog, host } = scope;
	const actors = await env.DB.prepare("SELECT owner,other,editor FROM qa_actors WHERE id=1").first();
	const { user } = await host.resolveOwner(actors[identity]);
	const runtime = await EmDashRuntime.create({
		config: { database: { entrypoint: "@emdash-cms/cloudflare/db/d1", config: { binding: "DB" } } },
		plugins: [createStudio({}, catalog), briefs()],
		createDialect,
		migrationMode: "check",
		createStorage: null,
		sandboxEnabled: false,
		sandboxedPluginEntries: [],
		createSandboxRunner: null,
		siteInfo: { url: host.origin, name: "Model Studio trial" },
	});
	return dispatchPluginApiRequest({ runtime, pluginId: "model-studio", path, user, request });
}
