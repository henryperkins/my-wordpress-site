import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../src", import.meta.url));

test("transitions and animations use the site's curve instead of a generic ease", async () => {
	const files = (await readdir(src, { recursive: true })).filter((file) => /\.(css|astro)$/.test(file));
	assert.ok(files.length > 20);
	const generic = [];
	for (const file of files) {
		// Blank comments, keeping their line breaks so the reported line is right.
		const css = (await readFile(join(src, file), "utf8")).replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
		for (const match of css.matchAll(/(?<![-\w])(?:transition|animation)(?:-timing-function)?\s*:\s*[^;{}]*?(?<![-\w])ease(?:-in|-out|-in-out)?(?![-\w])/g)) {
			generic.push(`${file}:${css.slice(0, match.index).split("\n").length} ${match[0].trim()}`);
		}
	}
	assert.deepEqual(generic, [], "use var(--ease-current)");
});
