import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../src", import.meta.url));

test("type sizes follow the visitor's browser font size", async () => {
	const files = (await readdir(src, { recursive: true })).filter((file) => /\.(css|astro)$/.test(file));
	assert.ok(files.length > 20);
	const fixed = [];
	for (const file of files) {
		// Blank comments, keeping their line breaks so the reported line is right.
		const css = (await readFile(join(src, file), "utf8")).replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
		// `font`, `font-size` and the --fs-* tokens. A px size stays put when someone raises their browser's font size.
		for (const match of css.matchAll(/(?<![-\w])(?:font(?:-size)?|--fs-[\w-]+)\s*:\s*[^;{}]*?(?<![\w.-])[\d.]+px/g)) {
			fixed.push(`${file}:${css.slice(0, match.index).split("\n").length} ${match[0].trim()}`);
		}
	}
	assert.deepEqual(fixed, [], "set type sizes in rem (px ÷ 16)");
});
