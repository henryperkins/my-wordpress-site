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
	// The platform DB is MySQL on a live Space. EmDash's schema is SQLite, so
	// env.DB stays the sql.js shim. The sql.js file is saved through object
	// storage, with its id in a small platform-database row. A direct blob
	// insert of that file was refused.
	env.DB ??= await openDatabase({ database: source.DB, storage: source.STORAGE });
	env.MEDIA ??= source.MEDIA ?? memoryBucket();
	for (const key of Object.keys(source)) {
		if (key === "DB" || key === "MEDIA" || key === "ASSETS") continue;
		if (env[key] == null) env[key] = source[key];
	}
}
