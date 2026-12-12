// Deploys the built Worker only after its pages render on the new version's
// preview URL. `wrangler deploy` sends traffic to a version as soon as it
// uploads, and a build whose pages return 200 with an empty body passed every
// status check on 2026-12-12. This uploads the version without traffic, loads
// one page per template from its preview URL, and moves traffic only when
// every page arrives whole. A failed check leaves production on its current
// version.
//
//   node scripts/deploy-checked.mjs                 upload, check, deploy
//   node scripts/deploy-checked.mjs --check <url>   check a running site only
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wranglerBin = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");

const page = ["<main", "</main>", "<h1", "</html>"];

// One route per template: home blocks, the blog index, full-text search,
// the legal layout, the 404 page and the RSS feed.
const checks = [
	{ path: "/", status: 200, contains: page },
	{ path: "/blog", status: 200, contains: page },
	{ path: "/search?q=hosting", status: 200, contains: page },
	{ path: "/privacy", status: 200, contains: page },
	{ path: "/deploy-check-missing-page", status: 404, contains: ["<main", "</main>", "</html>"] },
	{ path: "/rss.xml", status: 200, contains: ["<rss", "</rss>"] },
];

const attempts = 8;
const retryDelayMs = 5_000;

class CheckFailed extends Error {}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function checkRoute(base, check, token) {
	const url = new URL(check.path, base);
	// A fresh query keeps the check from reading a cached response.
	url.searchParams.set("deploy-check", token);
	let last = "no response";
	for (let attempt = 1; attempt <= attempts; attempt++) {
		try {
			const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(30_000) });
			const body = await response.text();
			if (response.status === check.status) {
				const missing = check.contains.filter((marker) => !body.includes(marker));
				if (missing.length === 0) return `${check.path} ${response.status}, ${body.length} bytes`;
				throw new CheckFailed(`${check.path}: ${response.status} with ${body.length} bytes, missing ${missing.join(" ")}`);
			}
			last = `status ${response.status}`;
		} catch (error) {
			if (error instanceof CheckFailed) throw error;
			last = error instanceof Error ? error.message : String(error);
		}
		// A new version's preview URL can take a few seconds to answer.
		if (attempt < attempts) await sleep(retryDelayMs);
	}
	throw new CheckFailed(`${check.path}: expected ${check.status}, last saw ${last}`);
}

async function checkSite(base, token) {
	const failures = [];
	for (const check of checks) {
		try {
			console.log(`  ok  ${await checkRoute(base, check, token)}`);
		} catch (error) {
			failures.push(error instanceof Error ? error.message : String(error));
			console.error(`  FAIL ${failures.at(-1)}`);
		}
	}
	return failures;
}

function wrangler(args, { capture = false } = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(process.execPath, [wranglerBin, ...args], {
			cwd: root,
			stdio: ["inherit", capture ? "pipe" : "inherit", "inherit"],
		});
		let output = "";
		child.stdout?.on("data", (chunk) => {
			output += chunk;
			process.stdout.write(chunk);
		});
		child.on("error", reject);
		child.on("close", (code) => {
			if (code === 0) resolve(output);
			else reject(new Error(`wrangler ${args.join(" ")} exited with code ${code}`));
		});
	});
}

async function main() {
	const args = process.argv.slice(2);
	if (args[0] === "--check") {
		const base = args[1];
		if (!base) throw new Error("Usage: node scripts/deploy-checked.mjs --check <url>");
		console.log(`Checking ${base}`);
		const failures = await checkSite(base, Date.now().toString(36));
		if (failures.length > 0) process.exit(1);
		return;
	}

	const output = (await wrangler(["versions", "upload"], { capture: true })).replace(/\x1b\[[0-9;]*m/g, "");
	const versionId = output.match(/Worker Version ID:\s*([0-9a-f-]{36})/i)?.[1];
	const previewUrl = output.match(/Version Preview URL:\s*(https:\/\/\S+)/i)?.[1];
	if (!versionId) throw new Error("wrangler versions upload did not report a version ID");
	if (!previewUrl) {
		throw new Error(`Version ${versionId} has no preview URL to check, so it was not deployed. Turn on preview URLs for the Worker.`);
	}

	console.log(`\nChecking version ${versionId} at ${previewUrl}`);
	const failures = await checkSite(previewUrl, versionId.slice(0, 8));
	if (failures.length > 0) {
		console.error(`\nVersion ${versionId} was uploaded but not deployed: ${failures.length} page check(s) failed. Production is unchanged.`);
		process.exit(1);
	}

	await wrangler(["versions", "deploy", `${versionId}@100%`, "--yes"]);
	// `wrangler deploy` also applies cron triggers and routes; keep doing that.
	await wrangler(["triggers", "deploy"]);
}

main().catch((error) => {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
});
