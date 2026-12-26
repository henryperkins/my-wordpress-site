// Assemble both sites outside the checkout. No .env files, production
// Wrangler config, build redirects, database or other state is copied.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const root = fileURLToPath(new URL("../../../", import.meta.url));
const packageManager = JSON.parse(readFileSync(join(root, "package.json"))).packageManager;
const base = mkdtempSync(join(tmpdir(), "model-studio-packs-"));
const packs = join(base, "packs");
mkdirSync(packs);
const tarballs = {};
for (const dir of [".", "writing-tools", "faq-plugin", "briefs"]) {
	const cwd = join(root, "plugins/emdash-studio", dir === "." ? "" : "examples", dir);
	const [{ filename, name, files }] = JSON.parse(
		execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", packs], {
			cwd,
			encoding: "utf8",
		}),
	);
	assert.ok(!files.some((f) => /\.env|dev\.vars|wrangler\.json|\.sqlite/.test(f.path)));
	tarballs[name] = "file:../packs/" + filename;
	console.error(
		name,
		createHash("sha256")
			.update(readFileSync(join(packs, filename)))
			.digest("hex"),
	);
}
const common = {
	astro: "7.4.14",
	"@astrojs/react": "6.0.6",
	emdash: "1.8.0",
	"@emdash-cms/auth": "1.8.0",
	"@lingui/react": "5.9.5",
	"@phosphor-icons/react": "2.1.10",
	"@cloudflare/kumo": "2.19.0",
	zod: "4.6.7",
	react: "19.2.4",
	"react-dom": "19.2.4",
	kysely: "0.29.6",
};
const devDependencies = {
	"@types/node": "26.6.12",
	"@types/react": "19.3.0",
	"@types/react-dom": "19.3.0",
	typescript: "6.0.3",
};
for (const mode of ["worker", "node"]) {
	const cwd = join(base, mode);
	mkdirSync(join(cwd, "src", "pages"), { recursive: true });
	const save = (path, x) =>
		writeFileSync(join(cwd, path), typeof x === "string" ? x : JSON.stringify(x, null, 2) + "\n");
	const worker = mode === "worker";
	const host = worker
		? {
				"@astrojs/cloudflare": "14.4.10",
				"@emdash-cms/cloudflare": "1.8.0",
				wrangler: "4.173.1",
				"@cloudflare/workers-types": "5.20261209.1",
			}
		: { "@astrojs/node": "11.1.1" };
	save("package.json", {
		name: "independent-r2-" + mode,
		private: true,
		type: "module",
		packageManager,
		dependencies: { ...common, ...host, ...tarballs },
		devDependencies,
	});
	copyFileSync(join(root, "pnpm-workspace.yaml"), join(cwd, "pnpm-workspace.yaml"));
	save(
		"src/pages/index.astro",
		'<html lang="en"><head><title>Independent host</title></head><body><main><h1>Model Studio test site</h1></main></body></html>',
	);
	save(
		"src/live.config.ts",
		`import {defineLiveCollection} from "astro:content";import {emdashLoader} from "emdash/runtime";export const collections={_emdash:defineLiveCollection({loader:emdashLoader()})}`,
	);
	save(
		"src/runtime.mjs",
		`import {createStudio} from "emdash-studio/platform";
 import writing,{countWords,faq} from "@example/writing-tools/studio";
 import {brief} from "@example/briefs/studio";
 export const catalog={extensions:[writing],workflows:{definitions:[brief],pure:[countWords],models:[faq]}};
 export function createPlugin(options){return createStudio(options,catalog)}
 export default createPlugin;`,
	);
	save(
		"astro.config.mjs",
		`import {fileURLToPath} from "node:url";
 import {defineConfig} from "astro/config";import react from "@astrojs/react";
 import {studioPlatform} from "emdash-studio/platform";
 import {faqPlugin} from "@example/faq-plugin";
 import {briefsPlugin} from "@example/briefs";
 ${
		worker
			? `import emdash from "emdash/astro";import cloudflare from "@astrojs/cloudflare";
 import {d1,r2} from "@emdash-cms/cloudflare";const adapter=cloudflare({remoteBindings:false}),database=d1({binding:"DB"}),storage=r2({binding:"MEDIA"});`
			: `import emdash,{local} from "emdash/astro";import {sqlite} from "emdash/db";import node from "@astrojs/node";
 const adapter=node({mode:"standalone"}),database=sqlite({url:"file:./data.db"}),storage=local({directory:"./uploads",baseUrl:"/_emdash/api/media/file"});`
 }
 const entrypoint=fileURLToPath(new URL("./src/runtime.mjs",import.meta.url));
 const plugins=process.env.QA_BLANK?[studioPlatform()]:[studioPlatform({entrypoint}),faqPlugin(),briefsPlugin()];
 export default defineConfig({output:"server",adapter,devToolbar:{enabled:false},integrations:[react(),emdash({database,storage,plugins})]});`,
	);
	if (worker)
		save("wrangler.json", {
			name: "model-studio-local-only",
			main: "@astrojs/cloudflare/entrypoints/server",
			compatibility_date: "2026-12-01",
			compatibility_flags: ["nodejs_compat"],
			workers_dev: false,
			preview_urls: false,
			d1_databases: [
				{ binding: "DB", database_name: "local", database_id: "00000000-0000-0000-0000-000000000001" },
			],
			r2_buckets: [{ binding: "MEDIA", bucket_name: "local-media" }],
		});
	save("css.d.ts", 'declare module "*.css";');
	save(
		"smoke.mts",
		`import {brief} from "@example/briefs/studio";
 import {bindWorkflow} from "emdash-studio/workflows/client";
 import type {WorkflowOutput} from "emdash-studio/workflows";
 import {compileWorkflows,runWorkflow} from "emdash-studio/workflows";
 import tools,{countWords,faq} from "@example/writing-tools/studio";
 import {createStudio} from "emdash-studio/platform";
 import "@example/briefs/admin";
 import "@example/faq-plugin/admin";
 const catalog={extensions:[tools],workflows:{definitions:[brief],pure:[countWords],models:[faq]}};
 createStudio({},catalog);
 compileWorkflows(catalog);
 const flow=bindWorkflow<typeof brief>("briefs/faq-brief",{workflowProtocol:1,version:"1.0.0"});
 async function preview(text:string){const trace=await flow.preview({text},{mode:"mock"});if(trace.ok){const final:WorkflowOutput<typeof brief>=trace.result;return final.faqs?.items[0]?.answer}}
 `,
	);
	copyFileSync(fileURLToPath(new URL("check-install.mjs", import.meta.url)), join(cwd, "check-install.mjs"));
	const run = (cmd, args) => execFileSync(cmd, args, { cwd, stdio: ["ignore", 2, 2] });
	run("corepack", ["pnpm", "install", "--prefer-offline"]);
	for (const name of Object.keys(tarballs)) {
		const installed = realpathSync(join(cwd, "node_modules", name));
		assert.ok(installed.startsWith(resolve(cwd) + "/"));
		const src =
			name === "emdash-studio"
				? join(root, "plugins/emdash-studio")
				: join(root, "plugins/emdash-studio/examples", name.split("/")[1]);
		for (const file of JSON.parse(readFileSync(join(src, "package.json"))).files.filter(
			(f) => !f.includes("*"),
		))
			assert.deepEqual(readFileSync(join(installed, file)), readFileSync(join(src, file)), file);
	}
	run("node", ["check-install.mjs"]);
	// Check the actual public examples, including the optional grant and Worker types.
	const guide = readFileSync(join(cwd, "node_modules/emdash-studio/WORKFLOWS.md"), "utf8");
	const samples = Array.from(guide.matchAll(/\x60{3}ts\n([\s\S]*?)\n\x60{3}/g), (m) => m[1]);
	assert.equal(samples.length, 5);
	const scripts = ["guide-local.mts", "guide-definition.mts", "guide-client.mts"];
	scripts.forEach((f, i) => save(f, samples[i]));
	if (worker) {
		// Worker and DOM globals have different Event and Response types.
		const grant = samples[4];
		save(
			"guide-worker.mts",
			samples[3].replace(
				"const host: WorkflowHost = {",
				grant + "\nconst host: WorkflowHost = {\n ...grant,",
			),
		);
	}
	const options = [
		"--ignoreConfig",
		"--strict",
		"--skipLibCheck",
		"--jsx",
		"react-jsx",
		"--target",
		"esnext",
		"--module",
		"nodenext",
		"--noEmit",
	];
	run("node_modules/.bin/tsc", [...options, "smoke.mts", "css.d.ts", ...scripts]);
	if (worker)
		run("node_modules/.bin/tsc", [...options, "--types", "@cloudflare/workers-types", "guide-worker.mts"]);
}
console.log(base);
