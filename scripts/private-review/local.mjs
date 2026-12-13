// Exercise the packaged Worker in workerd. Fake keys live in this process only.
// The loopback browser proxy cannot be built into the Worker or provision remote bindings.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { generateKeyPairSync, sign } from "node:crypto";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { strict as assert } from "node:assert";
const require = createRequire(import.meta.url);
const { Miniflare, convertV4MiniflareOptions, Response } = createRequire(require.resolve("wrangler/package.json"))(
	"miniflare",
);
const env = {
	REVIEW_HOST: "review.test",
	ACCESS_AUD: "local-review",
	ACCESS_ISSUER: "https://local-review.cloudflareaccess.com",
};
const origin = "https://" + env.REVIEW_HOST;
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const keys = [{ ...publicKey.export({ format: "jwk" }), kid: "test", alg: "RS256", use: "sig" }];
const outbound = [];
const mf = new Miniflare(
	convertV4MiniflareOptions({
		workers: [
			{
				name: "local-private-review",
				compatibilityDate: "2026-02-24",
				modules: true,
				scriptPath: fileURLToPath(new URL("../../.wrangler/private-review/worker.mjs", import.meta.url)),
				bindings: env,
				outboundService: async (request) => {
					if (request.url !== env.ACCESS_ISSUER + "/cdn-cgi/access/certs" || request.method !== "GET") {
						outbound.push(new URL(request.url).hostname);
						return new Response("", { status: 403 });
					}
					return Response.json({ keys });
				},
			},
		],
	}),
);
const segment = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
const jwt = (extra = {}) => {
	const h =
		segment({ kid: "test", alg: "RS256" }) +
		"." +
		segment({
			email: "review@example.invalid",
			aud: [env.ACCESS_AUD],
			iss: env.ACCESS_ISSUER,
			exp: Math.floor(Date.now() / 1000) + 3600,
			...extra,
		});
	return h + "." + sign("RSA-SHA256", Buffer.from(h), privateKey).toString("base64url");
};
const token = jwt();
const auth = (value) => ({ "Cf-Access-Jwt-Assertion": value });
const get = (path, value = token, target = origin) =>
	mf.dispatchFetch(target + path, { headers: auth(value), redirect: "manual" });
const exercise = async () => {
	for (const invalid of [
		"",
		"not.signed",
		jwt({ aud: ["other"] }),
		jwt({ exp: 10 }),
		jwt({ email: "" }),
		jwt({ iss: "https://other.cloudflareaccess.com" }),
		token.slice(0, -5) + "abcde",
	]) {
		const res = await get("/", invalid);
		assert.equal(res.status, 403);
		assert.doesNotMatch(await res.text(), /Lakefront Digital/);
	}
	assert.equal((await get("/", token, "https://alternate.test")).status, 403);
	for (const path of [
		"/",
		"/review",
		"/contact",
		"/consultation",
		"/services",
		"/hosting",
		"/privacy",
		"/terms",
		"/search",
	]) {
		const res = await get(path);
		assert.equal(res.status, 200, path);
		assert.match(res.headers.get("x-robots-tag"), /noindex/);
		assert.match(res.headers.get("cache-control"), /no-store/);
		assert.match(res.headers.get("permissions-policy"), /microphone=\(\)/);
		assert.equal(res.headers.get("set-cookie"), null);
		const text = await res.text();
		assert.match(text, /Lakefront Digital/);
		assert.doesNotMatch(
			text,
			/googletagmanager|elevenlabs\.io|agent-id=|\/_emdash\/|(?:href|src)="(?:https?:|\/\/|tel:|mailto:)/i,
		);
	}
	for (const path of [
		"/blog",
		"/blog/on-page-optimization",
		"/_emdash/admin",
		"/api/alex/booking",
		"/api/alex/enquiry",
		"/.env",
		"/sitemap.xml",
	]) {
		assert.equal((await get(path)).status, 404);
	}
	assert.equal((await get("/images/paper-grain.svg", "")).status, 403);
	assert.equal((await get("/review/current-wide.webp", "")).status, 403);
	assert.match(await (await get("/robots.txt")).text(), /Disallow: \//);
	const send = (content, postOrigin = origin, accept = "application/json", endpoint = "/api/enquiry") =>
		mf.dispatchFetch(origin + endpoint, {
			method: "POST",
			redirect: "manual",
			headers: { ...auth(token), accept, origin: postOrigin, "content-type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams(content).toString(),
		});
	const data = {
		page: "/contact",
		name: "Sample Reviewer",
		email: "preview@example.invalid",
		platform: "No",
		needs: "Hosting",
		notes: "Try </textarea><script>invalid()</script> & $& $1",
	};
	assert.equal((await send(data, "https://outside.test")).status, 403);
	assert.equal((await send(data, origin, "application/json", "/api/alex/booking")).status, 404);
	assert.equal((await send({ ...data, email: "broken" })).status, 422);
	assert.equal((await send({ ...data, review_failure: "yes" })).status, 503);
	assert.deepEqual(await (await send(data)).json(), { ok: true, simulation: true });
	const failed = await send({ ...data, review_failure: "yes" }, origin, "text/html");
	assert.equal(failed.status, 503);
	const text = await failed.text();
	assert.match(text, /value="Sample Reviewer"/);
	assert.match(text, /&lt;\/textarea&gt;&lt;script&gt;invalid/);
	assert.match(text, /name="platform" value="No" checked/);
	assert.match(text, /data-enquiry-alert-text>Test failure/);
	assert.doesNotMatch(text, /<script>invalid\(\)<\/script>/);
	const sent = await send(data, origin, "text/html");
	assert.equal(sent.status, 303);
	assert.equal(new URL(sent.headers.get("location"), origin).href, origin + "/contact?enquiry=sent#enquiry");
	assert.equal(outbound.length, 0);
	console.log(
		"Access, no-index, private routes, enquiry validation, retention, retry, origin and outbound checks passed.",
	);
};
try {
	await exercise();
	if (!process.argv.includes("--serve")) await mf.dispose();
	else {
		const port = Number(process.env.REVIEW_TEST_PORT || 4340);
		const local = "http://127.0.0.1:" + port;
		const server = createServer(async (req, res) => {
			try {
				assert.equal(req.headers.host, "127.0.0.1:" + port);
				const headers = { ...auth(token) };
				for (const k of ["content-type", "accept", "content-length"]) if (req.headers[k]) headers[k] = req.headers[k];
				if (req.headers.origin) headers.origin = req.headers.origin === local ? origin : req.headers.origin;
				const body = [];
				for await (const data of req) body.push(data);
				const r = await mf.dispatchFetch(origin + req.url, {
					method: req.method,
					headers,
					body: body.length ? Buffer.concat(body) : undefined,
					redirect: "manual",
				});
				const output = Object.fromEntries(r.headers);
				if (output.location) output.location = output.location.replace(origin, local);
				delete output["transfer-encoding"];
				res.writeHead(r.status, output);
				if (r.body) Readable.fromWeb(r.body).pipe(res);
				else res.end();
			} catch (e) {
				console.error(e.message);
				res.writeHead(500);
				res.end();
			}
		});
		server.listen(port, "127.0.0.1", () => console.log("Listening on " + local));
		const close = async () => {
			server.close();
			await mf.dispose();
			assert.equal(outbound.length, 0);
			process.exit(0);
		};
		process.on("SIGINT", close);
		process.on("SIGTERM", close);
	}
} catch (e) {
	await mf.dispose();
	throw e;
}
