import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/deploy-checked.mjs", import.meta.url));
const page = "<html><body><header data-header>Lakefront</header><main><h1>Lake <span>Michigan</span></h1><p>Welcome</p></main><footer>Contact</footer></body></html>";
const feed = '<rss version="2.0"><channel><title>Lakefront</title><link>https://example.org/blog</link></channel></rss>';

// Run only the read-only check against an ephemeral loopback fixture.
async function check(responses) {
	const visited = [];
	const server = createServer((request, response) => {
		const url = new URL(request.url, "http://localhost");
		visited.push(url);
		const rss = url.pathname === "/rss.xml";
		response.writeHead(url.pathname === "/deploy-check-missing-page" ? 404 : 200, {
			"Content-Type": rss ? "application/rss+xml" : "text/html",
		});
		response.end(responses[url.pathname] ?? (rss ? feed : page));
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	try {
		const origin = "http://127.0.0.1:" + server.address().port;
		const child = spawn(process.execPath, [script, "--check", origin]);
		let errors = "";
		child.stderr.on("data", chunk => { errors += chunk; });
		const [code] = await once(child, "close");
		return { code, errors, visited };
	} finally {
		server.close();
	}
}

test("checked deployment reads all six bodies and preserves the search query", async () => {
	const { code, errors, visited } = await check({});
	assert.equal(code, 0, errors);
	assert.equal(visited.length, 6);
	assert.ok(visited.every(url => url.searchParams.get("deploy-check")));
	assert.equal(visited.find(url => url.pathname === "/search").searchParams.get("q"), "hosting");
});

test("matching status and tag fragments do not qualify a blank, partial or simulated site", async () => {
	const { code, errors } = await check({
		"/": page.replace("Lake <span>Michigan</span>", "  "),
		"/blog": page.replace("<footer>Contact</footer>", ""),
		"/search": page.replace("<main>", '<main><label><input name="review_failure">Test a failed submission</label>'),
		"/privacy": page.replace("<h1>Lake <span>Michigan</span></h1>", "<!-- <h1>Placeholder</h1> -->"),
		"/deploy-check-missing-page": page.replace(/<main>.*<\/main>/, "<main></main>"),
		"/rss.xml": "<rss></rss>",
	});
	assert.equal(code, 1);
	assert.equal(errors.match(/FAIL /g)?.length, 6, errors);
});
