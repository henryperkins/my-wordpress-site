import { WorkflowEntrypoint } from "cloudflare:workers";
import { maintainStudioRuns, runStudioWorkflow } from "emdash-studio/cloudflare/workflows";
import { access, login } from "./gate.mjs";
import { deployment } from "./deployment.mjs";
import { operator } from "./operator.mjs";
import { pluginRequest } from "./server.mjs";

export class StudioWorkflow extends WorkflowEntrypoint {
	run(event, step) {
		return runStudioWorkflow({ ...deployment(this.env), event, step });
	}
}
const prefix = "/_emdash/api/plugins/model-studio/";
const denied = (status = 403, code = "PERMISSION_DENIED") =>
	Response.json(
		{ success: false, error: { code, message: "This action is unavailable on the private test site." } },
		{ status },
	);
const text = (content, status = 200) =>
	new Response(content, { status, headers: { "Content-Type": "text/html;charset=utf-8" } });
const head =
	'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Model Studio · Release 2 test</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/host.css"></head>';
const loginPage =
	head +
	'<body class="entry"><main class="gate"><small>EmDash · Release 2</small><h1>Model Studio</h1><p>This is a private workflow test. Use synthetic content only.</p><form method="post" action="/login"><label>Test access code<input required name="code" type="password" autocomplete="current-password" maxlength="64"></label><button>Open Playground</button></form></main></body></html>';
const app =
	head +
	'<body><header class="bar"><strong>Release 2 test</strong><nav><a href="/?studioView=workflows">Studio</a><a href="/briefs">FAQ briefs</a><form method="post" action="/logout"><button>Sign out</button></form></nav></header><p class="notice">Use synthetic content only. Stored runs expire in 24 hours. This test account can run local and mock examples. Only the operator can change connections.</p><link rel="stylesheet" href="/app.css"><main><noscript>Enable JavaScript to run workflows.</noscript></main><script src="/app.js"></script></body></html>';

async function boundedText(request, limit) {
	if (Number(request.headers.get("content-length")) > limit) return null;
	if (!request.body) return "";
	const reader = request.body.getReader();
	const data = new Uint8Array(limit);
	let offset = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		if (value.byteLength > limit - offset) {
			void reader.cancel().catch(() => {});
			return null;
		}
		data.set(value, offset);
		offset += value.byteLength;
	}
	return new TextDecoder().decode(data.subarray(0, offset));
}

async function handle(request, env) {
	const { pathname, origin } = new URL(request.url);
	const live = origin === env.QA_ORIGIN;
	const preview =
		env.QA_GENERATION !== "v1" && origin === env.QA_ORIGIN.replace("https://", "https://candidate-");
	if (!live && !preview) return denied();
	const post = request.method === "POST";
	if (live && pathname === "/host.css" && !post) return env.ASSETS.fetch(request);
	if (live && post && ["/login", "/logout"].includes(pathname)) {
		if (
			request.headers.get("Origin") !== origin ||
			!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded")
		)
			return denied();
		const input = await boundedText(request, 260);
		if (input === null) return denied(413);
		const out = pathname === "/logout";
		const cookie = out
			? "__Host-ms=; Secure; HttpOnly; Path=/; SameSite=Strict; Max-Age=0"
			: await login(env, new URLSearchParams(input).get("code"));
		if (!cookie)
			return text(
				loginPage.replace(
					"This is a private workflow test. Use synthetic content only.",
					"Check your test access code and try again.",
				),
				401,
			);
		return new Response(null, {
			status: 303,
			headers: { "Set-Cookie": cookie, Location: out ? "/" : "/?studioView=workflows" },
		});
	}
	const role = await access(
		request,
		preview ? { QA_ORIGIN: origin, QA_ACCESS: env.QA_ACCESS, QA_OPERATOR: env.QA_OPERATOR } : env,
	);
	if (!role) return live && pathname === "/" && request.method === "GET" ? text(loginPage) : denied(401);
	if (preview && role !== "operator") return denied();
	if (pathname === "/_qa" && post && role === "operator") return operator(request, deployment(env));
	if (preview && pathname === "/") return text(head + "<body>Inactive candidate</body></html>");
	if (!post && ["/", "/briefs"].includes(pathname))
		return text(role === "operator" ? app : app.replace("<body>", "<body data-trial-visitor>"));
	if (!post && ["/app.css", "/app.js"].includes(pathname)) return env.ASSETS.fetch(request);
	if (!pathname.startsWith(prefix)) return denied(404);
	const scope = deployment(env);
	if (!(await scope.store.control())) return denied(409, "INACTIVE_GENERATION");
	const key = pathname.slice(prefix.length);
	if (
		role !== "operator" &&
		post &&
		!/^(?:workflows\/(?:describe|preview|review-start|start|list|status|detail|cancel|sync|delete)|playground\/[a-z-]+\/[a-z-]+\/run)$/.test(
			key,
		)
	)
		return denied();
	if (
		role !== "operator" &&
		post &&
		(["workflows/review-start", "workflows/start"].includes(key) || key.startsWith("playground/"))
	) {
		const input = await boundedText(request.clone(), 98304);
		if (input === null) return denied(413);
		let value;
		try {
			value = JSON.parse(input);
		} catch {
			return denied(400, "INVALID_INPUT");
		}
		if (
			!["mock", "local"].includes(value?.mode) &&
			!(key.startsWith("playground/") && value?.mode === "example")
		)
			return denied();
	}
	const identity =
		role === "operator"
			? ["other", "editor"].includes(request.headers.get("X-QA-Actor"))
				? request.headers.get("X-QA-Actor")
				: "owner"
			: "other";
	return pluginRequest(request, key, scope, identity);
}
export default {
	async fetch(request, env) {
		let response;
		try {
			response = await handle(request, env);
		} catch (error) {
			if (import.meta.env.DEV && error?.code !== "PERMISSION_DENIED")
				console.error(error?.code ?? "TEST_UNAVAILABLE");
			response = error?.code === "PERMISSION_DENIED" ? denied() : denied(503, "TEST_UNAVAILABLE");
		}
		const r = new Response(response.body, response);
		r.headers.set("Cache-Control", "private, no-store");
		r.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
		r.headers.set("X-Content-Type-Options", "nosniff");
		r.headers.set("Referrer-Policy", "same-origin");
		r.headers.set(
			"Content-Security-Policy",
			"default-src 'none'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
		);
		return r;
	},
	scheduled(controller, env, ctx) {
		ctx.waitUntil(maintainStudioRuns({ ...deployment(env), scheduledTime: controller.scheduledTime }));
	},
};
