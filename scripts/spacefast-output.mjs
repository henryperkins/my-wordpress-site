import { cp, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

// Spacefast serves dist/client at the site root and looks up the Worker
// entry inside that directory. The Cloudflare adapter writes the Worker
// beside it, in dist/server, so copy it in after the build.
const source = "dist/server";
const target = "dist/client/_sfworker";

if (!existsSync(`${source}/entry.mjs`)) {
	throw new Error("dist/server/entry.mjs was not produced. Run astro build first.");
}

await mkdir(target, { recursive: true });
await cp(source, target, { recursive: true });

// The Astro handler reads static files through env.ASSETS. Spacefast serves
// those files itself and does not provide that binding.
await writeFile(
	`${target}/spacefast-entry.mjs`,
	`import worker from "./entry.mjs";

const assets = {
	fetch() {
		return new Response(null, { status: 404 });
	},
};

export default {
	fetch(request, env, ctx) {
		const source = env && typeof env === "object" ? env : {};
		const bindings = new Proxy(source, {
			get(target, prop, receiver) {
				if (prop === "ASSETS" && target.ASSETS == null) return assets;
				return Reflect.get(target, prop, receiver);
			},
		});
		const context = ctx && typeof ctx.waitUntil === "function" ? ctx : { waitUntil() {} };
		return worker.fetch(request, bindings, context);
	},
};
`,
	"utf8",
);

console.log(`Wrote ${target}/spacefast-entry.mjs`);
