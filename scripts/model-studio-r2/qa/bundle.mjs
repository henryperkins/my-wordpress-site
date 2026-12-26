// Copy the QA host (never the SDK sources) next to the packed dependencies.
// This script has no deploy operation, remote resource or secret lookup.
import { createRequire } from "node:module";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, join, basename } from "node:path";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
const [pack, dest, mode] = process.argv.slice(2);
assert.match(basename(pack), /^model-studio-packs-/);
const cwd = resolve(pack, "worker");
const target = resolve(dest);
assert.ok(!existsSync(join(target, ".wrangler/deploy/config.json")));
assert.ok(target !== process.cwd());
const out = join(target, "public");
const dev = mode === "offline";
mkdirSync(out, { recursive: true, mode: 0o700 });
const src = join(cwd, "host");
mkdirSync(src, { recursive: true });
for (const f of [
	"worker.mjs",
	"server.mjs",
	"operator.mjs",
	"load.mjs",
	"gate.mjs",
	"deployment.mjs",
	"app.jsx",
])
	copyFileSync(new URL(f, import.meta.url), join(src, f));
copyFileSync(new URL("host.css", import.meta.url), join(out, "host.css"));
const { build } = createRequire(import.meta.resolve("wrangler"))("esbuild");
const common = {
	absWorkingDir: cwd,
	bundle: true,
	format: "esm",
	metafile: true,
	minify: !dev,
	legalComments: "none",
	define: {
		"process.env.NODE_ENV": '"production"',
		"import.meta.env.DEV": "false",
		"import.meta.env.PROD": "true",
	},
};
const ui = await build({
	...common,
	entryPoints: ["host/app.jsx"],
	outfile: join(out, "app.js"),
	platform: "browser",
});
for (const f of Object.keys(ui.metafile.inputs)) {
	assert.doesNotMatch(
		f,
		/worker-target|workflow-(?:store|dispatch|engine|generation)|cloudflare\.mjs|server\.mjs|gate\.mjs|deployment\.mjs|database|Kysely|connection[s]\.mjs/,
	);
}
const browser = readFileSync(join(out, "app.js"), "utf8");
assert.doesNotMatch(
	browser,
	/QA_OPERATOR|QA_ACCESS|trial@example\.invalid|STUDIO_RUNS\.prepare|cloudflare:workers|api\.cloudflare\.com|sdk-model-v1/,
);
const outfile = join(target, "worker.mjs");
const server = await build({
	...common,
	platform: "node",
	conditions: ["workerd"],
	target: "es2024",
	external: ["cloudflare:*"],
	entryPoints: ["host/worker.mjs"],
	outfile,
	define: { ...common.define, ...(dev ? { "import.meta.env.DEV": "true" } : {}), "import.meta.env": "{}" },
	plugins: [
		{
			name: "astro-context",
			setup(b) {
				b.onResolve({ filter: /^(?:virtual:emdash\/|astro:content|astro:config\/server)/ }, ({ path }) => ({
					path,
					namespace: "astro",
				}));
				b.onLoad({ filter: /.*/, namespace: "astro" }, ({ path }) => ({
					contents: path === "virtual:emdash/build" ? "export const devServer=false" : "export default {};",
				}));
			},
		},
	],
});
for (const graph of [ui, server]) {
	const loaded = Object.keys(graph.metafile.inputs);
	assert.ok(loaded.some((s) => s.includes("node_modules/emdash-studio/")));
	assert.ok(!loaded.some((s) => s.includes("plugins/emdash-studio/")));
}
const body = readFileSync(outfile);
const imports = Object.values(server.metafile.outputs).flatMap((x) => x.imports.map((i) => i.path));
console.log(
	"Built packed test host",
	basename(target),
	body.length,
	"bytes",
	gzipSync(body).length,
	"compressed bytes. External imports",
	Array.from(new Set(imports)).sort().join(", "),
);
writeFileSync(join(target, "input-files.json"), JSON.stringify(Object.keys(server.metafile.inputs)));
