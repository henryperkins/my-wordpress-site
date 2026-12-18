import { hasPermission, hashPrefixedToken } from "@emdash-cms/auth";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

// A live Site intelligence read uses one dedicated EmDash personal access token
// with only content:read. The token stays in server configuration; Studio never
// receives it or forwards the admin session cookie.
const SITE_READ_SCOPE = "content:read";
const TOKEN_PREFIX = "ec_pat_";
const MAX_TOKEN_LENGTH = 512;

export interface SiteReadTokenDatabase {
	prepare(query: string): {
		bind(...values: unknown[]): {
			first<T = unknown>(): Promise<T | null>;
		};
	};
}

export interface LoopbackBinding {
	fetch(request: Request): Promise<Response>;
}

interface SiteReadTokenRow {
	user_id: string;
	scopes: string;
	expires_at: string | null;
	account_id: string | null;
	role: number | null;
	disabled: number | boolean | null;
}

export type SiteReadTokenCheck =
	| { ok: true; token: string }
	| { ok: false; status: 401 | 403 | 502 };

const TOKEN_LOOKUP = `SELECT t.user_id, t.scopes, t.expires_at, u.id AS account_id, u.role, u.disabled
FROM _emdash_api_tokens t
LEFT JOIN users u ON u.id = t.user_id
WHERE t.token_hash = ?
LIMIT 1`;

export function normalizeSiteOrigin(value: unknown) {
	if (typeof value !== "string" || !value.trim()) return null;
	try {
		const url = new URL(value);
		if (url.protocol !== "https:" && url.protocol !== "http:") return null;
		return url.origin;
	} catch {
		return null;
	}
}

export async function verifySiteReadToken(
	db: SiteReadTokenDatabase | undefined,
	token: string | undefined,
	userId: string,
	now = Date.now(),
): Promise<SiteReadTokenCheck> {
	if (!db) return { ok: false, status: 502 };
	const raw = typeof token === "string" ? token.trim() : "";
	if (!raw || !raw.startsWith(TOKEN_PREFIX) || raw.length > MAX_TOKEN_LENGTH)
		return { ok: false, status: 401 };
	if (!userId) return { ok: false, status: 401 };

	let row: SiteReadTokenRow | null;
	try {
		row = await db
			.prepare(TOKEN_LOOKUP)
			.bind(hashPrefixedToken(raw))
			.first<SiteReadTokenRow>();
	} catch {
		return { ok: false, status: 502 };
	}
	if (!row || typeof row.user_id !== "string") return { ok: false, status: 401 };
	if (row.user_id !== userId) return { ok: false, status: 403 };
	if (row.account_id !== userId) return { ok: false, status: 403 };
	if (Number(row.disabled ?? 0) !== 0) return { ok: false, status: 403 };

	let scopes: unknown;
	try {
		scopes = JSON.parse(row.scopes);
	} catch {
		return { ok: false, status: 403 };
	}
	if (!Array.isArray(scopes) || scopes.length !== 1 || scopes[0] !== SITE_READ_SCOPE)
		return { ok: false, status: 403 };

	if (row.expires_at !== null && row.expires_at !== undefined) {
		const expiresAt = Date.parse(row.expires_at);
		if (!Number.isFinite(expiresAt) || expiresAt <= now) return { ok: false, status: 401 };
	}

	const role = Number(row.role);
	if (!Number.isFinite(role) || !hasPermission({ role: role as 10 | 20 | 30 | 40 | 50 }, SITE_READ_SCOPE))
		return { ok: false, status: 403 };

	return { ok: true, token: raw };
}

export async function openSiteMcpClient({
	origin,
	token,
	loopback,
}: {
	origin: string;
	token: string;
	loopback: LoopbackBinding;
}) {
	const endpoint = new URL("/_emdash/api/mcp", origin);
	if (endpoint.origin !== origin || endpoint.pathname !== "/_emdash/api/mcp")
		throw new Error("Invalid site origin.");

	const client = new Client({ name: "model-studio-site-intelligence", version: "1" });
	const transport = new StreamableHTTPClientTransport(endpoint, {
		fetch: async (target, init = {}) => {
			const requested = new URL(typeof target === "string" ? target : target.href);
			// The bearer token is only ever sent to this Worker's own MCP route.
			if (requested.origin !== endpoint.origin || requested.pathname !== endpoint.pathname)
				throw new Error("Unexpected MCP request target.");
			const headers = new Headers(init.headers);
			headers.set("Authorization", "Bearer " + token);
			const request = new Request(endpoint, { ...init, headers });
			return loopback.fetch(request);
		},
	});
	try {
		await client.connect(transport);
		return client;
	} catch (error) {
		try {
			await client.close();
		} catch {
			/* Closing cannot change the connection failure. */
		}
		throw error;
	}
}

export async function connectSiteIntelligenceLive({
	userId,
	site,
	token,
	db,
	loopback,
	now = Date.now,
}: {
	userId: string;
	site: string;
	token: string;
	db: SiteReadTokenDatabase;
	loopback: LoopbackBinding;
	now?: () => number;
}) {
	const check = await verifySiteReadToken(db, token, userId, now());
	if (!check.ok) {
		if (check.status === 502) throw new Error("Couldn’t verify published content access. Try again.");
		throw Object.assign(new Error("Site intelligence access changed."), { status: check.status });
	}
	const origin = normalizeSiteOrigin(site);
	if (!origin) throw new Error("Site origin unavailable.");
	const client = await openSiteMcpClient({ origin, token: check.token, loopback });
	return { userId, client };
}
