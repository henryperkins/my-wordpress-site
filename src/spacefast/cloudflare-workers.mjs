import { memoryBucket } from "./memory-r2.mjs";
import { openDatabase, setPersistWaitUntil } from "./sqlite-open.mjs";

// Set only in the Spacefast bundle. The Cloudflare build uses the real
// `cloudflare:workers` module, so this flag stays unset there.
globalThis.__SPACEFAST__ = true;

// EmDash reads bindings from `import { env } from "cloudflare:workers"`, not
// from the fetch handler's env argument. Spacefast does not provide that module.
export const env = {};

let currentContext = { waitUntil() {} };

export function waitUntil(promise) {
	currentContext.waitUntil(promise);
}

export class WorkerEntrypoint {
	constructor(ctx, workerEnv) {
		this.ctx = ctx;
		this.env = workerEnv;
	}
}

export class RpcTarget {}

export const exports = {};

export async function bindExecution(ctx, sourceEnv) {
	currentContext = ctx && typeof ctx.waitUntil === "function" ? ctx : { waitUntil() {} };
	setPersistWaitUntil((promise) => currentContext.waitUntil(promise));
	const source = sourceEnv && typeof sourceEnv === "object" ? sourceEnv : {};
	// The platform DB is MySQL on a live Space and SQLite on a preview. EmDash's
	// schema is SQLite, so that binding stores the sql.js file and env.DB stays
	// the SQLite shim. Other platform bindings (sessions, email, cron) pass through.
	env.DB ??= await openDatabase(source.DB);
	env.MEDIA ??= source.MEDIA ?? memoryBucket();
	for (const key of Object.keys(source)) {
		if (key === "DB" || key === "MEDIA" || key === "ASSETS") continue;
		if (env[key] == null) env[key] = source[key];
	}
}
