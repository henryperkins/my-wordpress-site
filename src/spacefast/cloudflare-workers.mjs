import { memoryBucket } from "./memory-r2.mjs";
import { openDatabase } from "./sqlite-open.mjs";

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

export async function bindExecution(ctx) {
	currentContext = ctx && typeof ctx.waitUntil === "function" ? ctx : { waitUntil() {} };
	env.DB ??= await openDatabase();
	env.MEDIA ??= memoryBucket();
}
