// Build only from an isolated local Astro production preview and reviewed public captures.
// Run this separately from pnpm build. It must never change dist/, preview bindings or main.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve, join, extname } from "node:path";
import { gzipSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const out = join(repo, ".wrangler/private-review");
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve("wrangler/package.json"))("esbuild");
const sharp = createRequire(require.resolve("astro/package.json"))("sharp");
const captures = process.argv[2] || join(repo, ".wrangler/private-review-captures");
const port = Number(process.env.REVIEW_PORT || 4337);
assert(Number.isInteger(port) && port > 0 && port < 65536);
const origin = "http://127.0.0.1:" + port;
const seed = JSON.parse(await readFile(join(repo, "seed/seed.json"), "utf8"));
const pages = ["home", "services", "hosting", "contact", "consultation", "privacy", "terms", "search"];
const files = new Map();
const search = [];
const presets = {};
const contentTypes = {
	".woff2": "font/woff2",
	".webp": "image/webp",
	".png": "image/png",
	".svg": "image/svg+xml",
	".css": "text/css; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
};
const encode = (path, body, type = contentTypes[extname(path)]) => {
	assert(type && path.startsWith("/") && !path.includes(".."));
	const data = Buffer.from(body);
	const zipped = gzipSync(data, { level: 9 });
	const compressed = zipped.length + 80 < data.length;
	files.set(path, [type, compressed, (compressed ? zipped : data).toString("base64")]);
};
const get = async (path) => {
	const res = await fetch(origin + path, { redirect: "error" });
	assert(res.ok, path + " " + res.status);
	const raw = await res.text();
	assert(raw.includes("data-header") && raw.includes('id="main"') && raw.includes("lfw-footer"));
	return raw;
};
const main = (html) => html.match(/<main\b[^>]*>[\s\S]*?<\/main>/)[0];
const stripScripts = (html) => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
const presetsOnSite = new Set();
const staticNames = new Set(["/images/paper-grain.svg"]);
const photos = new Map();
const vendor = /<script\b[^>]*src="[^"]*AlexWidget[^"]*"[^>]*><\/script>/;
const notice =
	'<p class="review-quiet"><strong>Private preview.</strong> Use sample details. Nothing is sent, saved or booked.</p>';
const check =
	'<label class="review-choice"><input type="checkbox" name="review_failure" value="yes">Test a failed submission</label>';
const comparison = await readFile(join(here, "compare.html"), "utf8");
const htmlType = "text/html; charset=utf-8";
for (const name of pages) {
	const path = name === "home" ? "/" : "/" + name;
	const local = await get(path);
	const live = await readFile(join(captures, "live", name + ".html"), "utf8");
	assert(live.includes('class="lfw-footer"') && live.includes("Lakefront Digital"));
	const entry = seed.content.pages.find((x) => x.status === "published" && x.slug === name);
	if (name !== "search") {
		assert(entry, "Only published pages may be exported");
		const { title, summary, keywords } = entry.data;
		search.push({ path, title, summary, keywords });
	}
	let html = local;
	// The public legal prose can be newer than the seed. Keep the built script and strip
	// all active elements from the approved legal text. Never include live analytics.
	if (["terms", "privacy"].includes(name)) {
		const legal = stripScripts(main(live));
		assert(!/<(?:iframe|object|embed|form|style|link|base)\b|\son\w+=|javascript:/i.test(legal));
		const inline = main(local).match(/<script type="module">[\s\S]*?<\/script>/)?.[0] || "";
		html = html.replace(main(local), () => legal.replace("</main>", () => inline + "</main>"));
	}
	if (name === "home") {
		assert(html.includes("lfw-cover") && html.includes("lake-print") && html.includes("harbor-light"));
		assert.equal(html.match(/class="route-print\b/g)?.length, 4);
		html = html.replace(/<title>[^<]+<\/title>/, live.match(/<title>[^<]+<\/title>/)[0]);
	}
	const footerMail = live.match(/class="lfw-footer__link" href="mailto:([^"]+)"/)?.[1];
	assert(footerMail && /^[\w.]+@lakefrontdigital\.io$/.test(footerMail));
	assert(
		html.includes('class="lfw-footer__link" href="mailto:' + footerMail + '"'),
		"Confirm the public footer email before packaging",
	);
	// Metadata for production discovery, vendor integrations and RSS do not belong in staging.
	assert(vendor.test(html));
	html = html
		.replace(vendor, '<script type="module" src="/review.js"></script>')
		.replace(/<elevenlabs-convai\b[^>]*>[\s\S]*?<\/elevenlabs-convai>/g, "")
		.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "")
		.replace(/<script type="module">[^<]*?navigator\.modelContext[\s\S]*?<\/script>/g, "")
		.replace(/<script type="module">[\s\S]*?<\/script>/g, (s) =>
			/webmcp|modelContext|search_site|\/_emdash\//i.test(s) ? "" : s,
		)
		.replace(
			/<link rel="(?:canonical|alternate)"[^>]*>|<meta (?:name="(?:robots|twitter:[^"]*)"|property="og:[^"]*")[^>]*>/g,
			"",
		)
		.replace(
			"</head>",
			'<meta name="robots" content="noindex,nofollow,noarchive"><link rel="stylesheet" href="/review.css"></head>',
		)
		.replaceAll(/href="https:\/\/lakefrontdigital\.io\/?"/g, 'href="/"')
		.replaceAll(/href="(?:mailto|tel):[^"]+"/g, 'href="/review#contact-demo"')
		.replace(
			"ElevenLabs records and transcribes this call.",
			"On the live site, ElevenLabs records and transcribes calls.",
		)
		.replace(
			/<p([^>]+)data-alex-status/,
			'<p class="review-quiet"><strong>Alex preview.</strong> Try a sample conversation. Your microphone stays off and no call is placed.</p><p$1data-alex-status',
		)
		.replace(
			"</footer>",
			'</footer><div class="review-foot">Private preview · <a href="/review">Compare homepages</a></div>',
		);
	if (name === "contact" || name === "consultation") {
		html = html.replace('action="/api/enquiry"', 'action="/api/enquiry#enquiry"');
		html = html
			.replace(/(<form class="lfw-form"[^>]*>)/, "$1" + notice)
			.replace('<div class="lfw-form__foot">', check + '<div class="lfw-form__foot">')
			.replace(
				/<h2 class="lfw-h3" data-template="[^"]*">[^<]*<\/h2>/,
				'<h2 class="lfw-h3" data-template="Thanks, {name}. Test complete.">Test complete.</h2>',
			)
			.replace(
				/<p class="lfw-p" data-template="[^"]*">[^<]*<\/p>/,
				'<p class="lfw-p" data-template="Your test worked. Nothing was sent, saved or booked.">Your test worked. Nothing was sent, saved or booked.</p>',
			);
		assert(html.includes("review_failure") && html.includes("Test complete."));
	}
	for (const m of html.matchAll(/href="\/contact\?service=([\w-]+)#enquiry"/g)) presetsOnSite.add(m[1]);
	for (const m of html.matchAll(/\/images\/([\w-]+\.jpg)/g)) if (!photos.has(m[1])) photos.set(m[1], new Set());
	for (const m of html.matchAll(/\/cdn-cgi\/image\/width=(\d+),[^/" ]*\/images\/([\w-]+\.jpg)/g))
		photos.get(m[2]).add(Number(m[1]));
	// Supply local image variants instead of Cloudflare URL transformations or external images.
	html = html
		.replace(/\/cdn-cgi\/image\/width=(\d+),[^/" ]*\/images\/([\w-]+)\.jpg/g, "/review-media/$2-$1.webp")
		.replace(/src="\/images\/([\w-]+)\.jpg"/g, 'src="/review-media/$1.webp"');
	for (const m of html.matchAll(
		/\/(?:_astro|brand)\/[\w./-]+\.(?:css|js|woff2|svg|webp)|\/(?:apple-touch-icon|favicon)\.png/g,
	))
		staticNames.add(m[0]);
	assert.doesNotMatch(
		html,
		/127\.0\.0\.1|https?:\/\/(?:www\.)?lakefrontdigital\.io|elevenlabs-convai|elevenlabs\.io|agent-id=|\/_emdash\/|googletagmanager|cf-beacon|modelContext|\/cdn-cgi\/image|(?:href|src)="(?:https?:|\/\/|tel:|mailto:)/i,
	);
	encode(path, html, htmlType);
	if (name === "search") {
		const guide = html
			.replace(main(html), () => comparison)
			.replace(/<title>[^<]+<\/title>/, "<title>Homepage comparison — Lakefront Digital</title>");
		encode("/review", guide, htmlType);
	}
}
for (const key of presetsOnSite) {
	const preset = await get("/contact?service=" + key);
	const match = preset.match(/name="needs" value="([^"]+)" checked data-enquiry-preset="true"/);
	assert(match, "Missing preselection for " + key);
	presets[key] = match[1];
}
assert(presets.wordpress === "WordPress Design" && presets.hosting === "Hosting");
for (const path of staticNames) {
	assert(
		/^\/(?:_astro\/[\w.-]+\.js|_astro\/[\w.-]+\.css|_astro\/fonts\/[\w.-]+\.woff2|brand\/lakefront-[\w.-]+|images\/paper-grain.svg|[\w-]+\.png)$/.test(
			path,
		),
	);
	const data = await readFile(join(repo, "dist/client", path));
	if (path.endsWith(".js")) {
		for (const m of data.toString().matchAll(/["'`]\.\/([\w.-]+\.js)["'`]/g)) staticNames.add("/_astro/" + m[1]);
		assert(!/elevenlabs\.io|googletagmanager\.com/.test(data.toString()));
	}
	encode(path, data);
}
for (const [name, requests] of photos) {
	assert(["ripple.jpg", "dock.jpg", "shore.jpg", "window.jpg"].includes(name));
	const photo = sharp(join(repo, "public/images", name));
	const { width } = await photo.metadata();
	const prefix = "/review-media/" + name.split(".")[0];
	for (const n of requests) {
		assert(n >= 120 && n <= width);
		const body = await photo.clone().resize({ width: n, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
		encode(prefix + "-" + n + ".webp", body);
	}
	if (requests.has(width)) files.set(prefix + ".webp", prefix + "-" + width + ".webp");
	else encode(prefix + ".webp", await photo.webp({ quality: 82 }).toBuffer());
}
for (const [folder, slug] of [
	["live", "current"],
	["candidate", "preview"],
]) {
	for (const [size, width] of [
		["wide", 1440],
		["phone", 390],
	]) {
		const shot = await sharp(join(captures, folder, "home-" + width + ".png"))
			.webp({ quality: 90 })
			.toBuffer();
		encode("/review/" + slug + "-" + size + ".webp", shot);
	}
}
for (const [name, path] of [
	["navigation-1440.png", "/review/header-wide.webp"],
	["navigation-390.png", "/review/menu-phone.webp"],
	["chicago-night.png", "/review/chicago-night.webp"],
]) {
	encode(path, await sharp(join(captures, "candidate", name)).webp({ lossless: true }).toBuffer());
}
for (const [name, path] of [
	["client.js", "/review.js"],
	["review.css", "/review.css"],
])
	encode(path, await readFile(join(here, name)));
await mkdir(out, { recursive: true });
const virtual = JSON.stringify({ files: Object.fromEntries(files), search, presets });
const built = await build({
	entryPoints: [join(here, "worker.mjs")],
	format: "esm",
	bundle: true,
	platform: "browser",
	target: "es2022",
	write: false,
	legalComments: "none",
	plugins: [
		{
			name: "isolated-snapshot",
			setup(b) {
				b.onResolve({ filter: /^review:published$/ }, () => ({ path: "only", namespace: "review" }));
				b.onLoad({ filter: /.*/, namespace: "review" }, () => ({
					contents: "export default JSON.parse(" + JSON.stringify(virtual) + ");",
				}));
			},
		},
	],
});
const bundle = built.outputFiles[0].contents;
assert(gzipSync(bundle).length < 3 * 1024 * 1024, "The Worker exceeds the review size budget");
await writeFile(join(out, "worker.mjs"), bundle);
console.log(
	JSON.stringify({
		files: files.size,
		photos: [...photos.keys()],
		pages: search.length,
		presets,
		bytes: bundle.length,
		gzip: gzipSync(bundle).length,
	}),
);
