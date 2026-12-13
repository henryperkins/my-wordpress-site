import { createRequire } from "node:module";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

// Spacefast serves dist/client and then bundles runtime.entry itself. The
// Cloudflare adapter leaves Node built-ins as external imports for workerd.
// Spacefast's bundler cannot resolve those, so this step emits one file whose
// only remaining imports are the Cloudflare modules Spacefast already accepts.
const root = fileURLToPath(new URL("..", import.meta.url));
const serverEntry = path.join(root, "dist/server/entry.mjs");
const wrapperPath = path.join(root, "dist/server/spacefast-entry.mjs");
const outDir = path.join(root, "dist/client/_sfworker");
const outFile = path.join(outDir, "spacefast-entry.mjs");

if (!existsSync(serverEntry)) {
	throw new Error("dist/server/entry.mjs was not produced. Run astro build first.");
}

const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve("wrangler/package.json"))("esbuild");

const stub = `
export default {};
// Native async/await does not call a userland Promise.prototype.then, and this
// runtime does not provide node:async_hooks. A store kept only until the first
// await would leak across overlapping requests, so request context stays empty.
// Public pages use the singleton database. Preview and edit mode do not.
export const AsyncLocalStorage = class {
	run(_store, fn, ...args) { return fn(...args); }
	getStore() { return undefined; }
};
export const AsyncResource = class {
	runInAsyncScope(fn, thisArg, ...args) { return fn.apply(thisArg, args); }
};
export function createRequire() {
	return () => { throw new Error("createRequire is unavailable on Spacefast"); };
};
export const sep = "/";
export function dirname(value) {
	const parts = String(value).split("/");
	parts.pop();
	return parts.join("/") || ".";
}
export function basename(value) { return String(value).split("/").pop(); }
export function extname(value) {
	const name = basename(value);
	const index = name.lastIndexOf(".");
	return index <= 0 ? "" : name.slice(index);
}
export function join(...parts) { return parts.filter(Boolean).join("/"); }
export function resolve(...parts) { return join(...parts); }
export const posix = { sep, join, dirname, basename, extname, resolve };
export const win32 = posix;
export function fileURLToPath(value) { return String(value).replace(/^file:\\/\\//, ""); }
export function pathToFileURL(value) { return new URL(\`file://\${value}\`); }
export class Readable {
	static from() { return new Readable(); }
	pipe() { return this; }
	on() { return this; }
}
export class PassThrough extends Readable {}
export function readFileSync() { throw new Error("fs is unavailable on Spacefast"); }
export const promises = { readFile: async () => readFileSync() };
`;

await writeFile(
	wrapperPath,
	`import { bindExecution } from "../../src/spacefast/cloudflare-workers.mjs";
import LakefrontWorker, { PluginBridge } from "./entry.mjs";

const assets = {
	fetch() {
		return new Response(null, { status: 404 });
	},
};

export { PluginBridge };

function unavailable() {
	return new Response("The site is still starting. Retry in a moment.", {
		status: 503,
		headers: {
			"cache-control": "no-store",
			"cloudflare-cdn-cache-control": "no-store",
			"retry-after": "1",
		},
	});
}

export default {
	async fetch(request, env, ctx) {
		const context = ctx && typeof ctx.waitUntil === "function" ? ctx : { waitUntil() {} };
		const sourceEnv = env && typeof env === "object" ? env : {};
		try {
			await bindExecution(context, sourceEnv);
		} catch (error) {
			console.error("[spacefast] database open failed", error);
			return unavailable();
		}
		const bindings = new Proxy(sourceEnv, {
			get(target, prop) {
				if (prop === "ASSETS" && target.ASSETS == null) return assets;
				const value = target[prop];
				return typeof value === "function" ? value.bind(target) : value;
			},
		});
		return new LakefrontWorker(context, bindings).fetch(request);
	},
	scheduled(controller, env, ctx) {
		return new LakefrontWorker(ctx, env).scheduled(controller);
	},
};
`,
	"utf8",
);

const unresolved = /^(?:node:.*|fs|path|url|stream|crypto|os|util|buffer|events|assert|tty|constants|zlib|http|https|net|tls|child_process|worker_threads|module|better-sqlite3|astro:content|sandbox-plugin\.js|emdash|emdash\/.*|kysely|kysely\/.*|@emdash-cms\/.*)$/;

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

const result = await esbuild.build({
	absWorkingDir: root,
	entryPoints: [wrapperPath],
	bundle: true,
	minify: true,
	legalComments: "none",
	format: "esm",
	platform: "neutral",
	target: "es2022",
	outfile: outFile,
	metafile: true,
	alias: {
		"cloudflare:workers": path.join(root, "src/spacefast/cloudflare-workers.mjs"),
		"cloudflare:email": path.join(root, "src/spacefast/cloudflare-email.mjs"),
	},
	loader: { ".wasm": "binary" },
	// sql.js reads self.location.href while locating its wasm file. Workers have
	// no location object, and that read throws before wasmBinary is used.
	banner: {
		js: 'globalThis.location ??= { href: "https://space-2.space.fast/spacefast-entry.mjs" };',
	},
	plugins: [
		{
			name: "stub-node-builtins",
			setup(build) {
				build.onResolve({ filter: unresolved }, (args) => ({
					path: args.path,
					namespace: "spacefast-stub",
				}));
				build.onLoad({ filter: /.*/, namespace: "spacefast-stub" }, () => ({
					contents: stub,
					loader: "js",
				}));
			},
		},
	],
	logLevel: "warning",
});

const output = Object.values(result.metafile.outputs).find((entry) => entry.imports);
const imports = output?.imports?.map((item) => item.path) ?? [];
const unexpected = [...new Set(imports)].filter((specifier) => !specifier.startsWith("cloudflare:"));
if (unexpected.length > 0) {
	throw new Error(`Spacefast bundle still imports unresolved modules: ${unexpected.join(", ")}`);
}

const bytes = statSync(outFile).size;
const limit = 24 * 1024 * 1024;
if (bytes > limit) {
	throw new Error(`Spacefast bundle is ${bytes} bytes, over the ${limit} byte function limit.`);
}

console.log(`Wrote ${path.relative(root, outFile)} (${bytes} bytes)`);
