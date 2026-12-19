import { execFileSync, fork, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

// The suite needs public articles and writes to the local CMS. Give it a separate
// project root so it cannot pick up a developer's .wrangler database or .dev.vars.
const root = fileURLToPath(new URL("..", import.meta.url));
const workerFlag = "--seeded-site-worker";

async function runSite(dir, args) {
	const stop = new AbortController();
	const stopSite = () => stop.abort();
	process.once("SIGTERM", stopSite);
	process.once("SIGINT", stopSite);
	process.once("disconnect", stopSite);
	process.on("message", message => {
		if (message === "stop") stopSite();
	});

	const serve = args[0] === "--serve";
	if (serve) args.shift();
	const candidate = args[0] === "--journey";
	if (candidate) args.shift();
	const phase = candidate ? args.shift() ?? "problems" : undefined;
	if (candidate) {
		process.env.PUBLIC_LAKEFRONT_FUNNEL = phase;
		if (phase === "problems") process.env.PUBLIC_LAKEFRONT_MOBILE_PAGES ??= "extended";
	}
	// Only the browser tests select this synthetic ID. The fixture intercepts the
	// WebSocket before it leaves the browser. Interactive previews omit text by default.
	if (candidate && !serve) process.env.PUBLIC_LAKEFRONT_TEXT_AGENT_ID = "agent_localtexttest0000000000000001";
	const measurement = args[0] === "--measurement";
	if (measurement) {
		args.shift();
		process.env.PUBLIC_LAKEFRONT_METRICS = "verify";
	}

	let server;
	try {
		for (const name of [
			"package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "astro.config.mjs", "tsconfig.json",
			"wrangler.jsonc", "worker-configuration.d.ts", "plugins", "public", "src", "seed", "tests/browser/fixtures",
		]) {
			await cp(join(root, name), join(dir, name), { recursive: true });
		}
		// Only the disposable measurement runner exercises /api/alex/enquiry locally,
		// using a fresh ephemeral bearer token whose verifier never enters the repo.
		let alexToken;
		if (measurement) {
			alexToken = randomBytes(32).toString("hex");
			const alexVerifier = createHash("sha256").update(alexToken).digest("hex");
			await writeFile(join(dir, "src/lib/alex-verifier.ts"), `export const verifier = ${JSON.stringify(alexVerifier)};\n`);
		}
		const seedPath = join(dir, "seed/seed.json");
		const baseline = JSON.parse(await readFile(seedPath, "utf8"));
		const seed = candidate ? (await import("./journey/content.mjs")).prepareJourney(baseline, phase).data : baseline;
		for (const post of seed.content.posts) {
			if (["seo-content-strategy", "on-page-optimization"].includes(post.slug)) post.status = "published";
		}
		await writeFile(seedPath, JSON.stringify(seed));

		// Vite and the linked studio plugin both resolve dependencies from the project root.
		execFileSync(process.execPath, [process.env.npm_execpath, "install", "--offline", "--frozen-lockfile"], { cwd: dir, stdio: "inherit" });
		process.chdir(dir);
		const local = createRequire(join(dir, "package.json"));
		const { dev } = await import(pathToFileURL(local.resolve("astro")).href);
		server = await dev({ root: dir, server: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
		const origin = "http://127.0.0.1:" + server.address.port;
		const setup = await fetch(origin + "/_emdash/api/setup/dev-bypass", { redirect: "error" });
		if (!setup.ok || !(await setup.json()).success) throw new Error("Local EmDash setup failed");
		// Let Vite compile the first public page before browser timeouts start.
		const home = await fetch(origin + "/", { redirect: "error" });
		if (!home.ok || !(await home.text()).includes("data-header")) throw new Error("Local homepage failed to render");
		if (measurement) {
			const { checkLocalCounters } = await import("./measurement/check-local.mjs");
			await checkLocalCounters(dir, origin, alexToken);
		}
		if (stop.signal.aborted) return;
		if (serve) {
			console.log(`Local review (${phase ?? "baseline"}) at ${origin}/`);
			await once(stop.signal, "abort");
			return;
		}

		const child = spawn(process.execPath, [fileURLToPath(import.meta.resolve("@playwright/test/cli")), "test", ...args], {
			cwd: root, stdio: "inherit", env: { ...process.env, PLAYWRIGHT_BASE_URL: origin }, signal: stop.signal,
		});
		const [code] = await once(child, "close");
		process.exitCode = code ?? 1;
	} finally {
		// Bound shutdown if the Vite plugin leaves a watcher open.
		if (server) await Promise.race([server.stop(), delay(5000)]);
	}
}

async function runInTemporarySite(args) {
	const dir = await mkdtemp(join(tmpdir(), "lakefront-browser-"));
	try {
		// The site process owns Vite and workerd's working directory. Windows
		// can keep that directory locked until the process itself exits.
		const site = fork(fileURLToPath(import.meta.url), [workerFlag, dir, ...args], {
			cwd: root, stdio: ["inherit", "inherit", "inherit", "ipc"],
		});
		const stopSite = () => {
			if (site.connected) site.send("stop", () => {});
		};
		process.once("SIGINT", stopSite);
		process.once("SIGTERM", stopSite);
		try {
			const [code] = await once(site, "close");
			process.exitCode = code ?? 1;
		} finally {
			process.off("SIGINT", stopSite);
			process.off("SIGTERM", stopSite);
		}
	} finally {
		await rm(dir, { recursive: true, force: true, maxRetries: 12, retryDelay: 150 });
	}
}

const [flag, dir, ...args] = process.argv.slice(2);
const worker = flag === workerFlag && process.connected;
try {
	if (worker && dir) await runSite(dir, args);
	else await runInTemporarySite(process.argv.slice(2));
} catch (error) {
	console.error(error);
	process.exitCode = 1;
}
if (worker) process.exit(process.exitCode ?? 0);
