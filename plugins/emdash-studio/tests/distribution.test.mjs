import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const root = fileURLToPath(new URL("../", import.meta.url));
const { build } = createRequire(import.meta.resolve("wrangler"))("esbuild");

test("every published entry point, local browser module and type ships in one artifact", async () => {
	for (const subpath of [
		".",
		"./admin",
		"./client",
		"./sdk",
		"./platform",
		"./platform/admin",
		"./cloudflare",
		"./testing",
		"./workflows",
		"./workflows/testing",
		"./workflows/client",
		"./cloudflare/workflows",
	]) {
		const entry = manifest.exports[subpath];
		for (const field of ["types", "default"]) {
			const filename = entry[field].slice(2);
			assert.ok(
				existsSync(root + filename) &&
					(manifest.files.includes(filename) ||
						(filename.endsWith(".mjs") && manifest.files.includes("*.mjs"))),
				filename,
			);
		}
	}
	for (const path of ["./admin", "./platform/admin"]) {
		const result = await build({
			entryPoints: [root + manifest.exports[path].default],
			absWorkingDir: root,
			write: false,
			bundle: true,
			packages: "external",
			platform: "browser",
			outdir: "out",
			metafile: true,
		});
		for (const file of Object.keys(result.metafile.inputs)) {
			assert.ok(manifest.files.includes(file) || file.endsWith(".mjs"), file);
			assert.doesNotMatch(file, /^(?:cloudflare|workers-|connections|sdk-runtime|ai-binding|ai-catalog)/);
		}
	}
	assert.ok(!manifest.files.includes("tests"));
	for (const path of ["WORKFLOWS.md", "migrations/0001_studio_runs.sql"]) {
		assert.ok(manifest.files.includes(path) && existsSync(root + path), path);
	}
});

test("portable and platform imports have no site, React or Cloudflare dependency", async () => {
	for (const path of ["./sdk", "./platform", "./testing"]) {
		const result = await build({
			entryPoints: [root + manifest.exports[path].default],
			absWorkingDir: root,
			write: false,
			bundle: true,
			packages: "external",
			platform: "neutral",
			metafile: true,
		});
		for (const [file, info] of Object.entries(result.metafile.inputs)) {
			assert.doesNotMatch(file, /^\.\.|^cloudflare|^workers-|^admin/);
			for (const { path: source, external } of info.imports)
				if (external) assert.ok(["zod", "emdash", "@emdash-cms/auth"].includes(source), source);
		}
	}
});
