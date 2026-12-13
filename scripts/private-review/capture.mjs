// Capture only the anonymous, published HTML and its first screen. Block beacons and all writes.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { strict as assert } from "node:assert";

const port = Number(process.env.REVIEW_PORT || 4337);
assert(Number.isInteger(port) && port > 0 && port < 65536);
const target = resolve(process.argv[2] || ".wrangler/private-review-captures");
const pages = ["home", "services", "hosting", "contact", "consultation", "privacy", "terms", "search"];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const references = new Map();
try {
	for (const [name, origin] of [
		["live", "https://lakefrontdigital.io"],
		["candidate", "http://127.0.0.1:" + port],
	]) {
		const dir = join(target, name);
		await mkdir(dir, { recursive: true });
		const page = await browser.newPage({
			viewport: { width: 1440, height: 948 },
			serviceWorkers: "block",
			reducedMotion: "reduce",
		});
		await page.route("**/*", (route) => {
			const request = route.request();
			const url = new URL(request.url());
			const allowed =
				url.origin === origin &&
				request.method() === "GET" &&
				((request.isNavigationRequest() && request.frame() === page.mainFrame()) ||
					/^\/(?:_astro\/|images\/|brand\/|cdn-cgi\/image\/|favicon\.png$|apple-touch-icon\.png$)/.test(url.pathname));
			return allowed ? route.continue() : route.abort();
		});
		for (const slug of pages) {
			const path = slug === "home" ? "/" : "/" + slug;
			const res = await page.goto(origin + path, { waitUntil: "domcontentloaded", timeout: 45000 });
			assert.equal(res.status(), 200, name + " " + slug);
			assert.equal(page.url(), origin + path);
			await page.locator("main h1").first().waitFor({ state: "attached" });
			await page.evaluate(() => document.fonts.ready);
			// The illustration's view switch adds a UI label, not CMS text. Compare
			// the page copy with just this control omitted, then capture it in place.
			const copy = await page.evaluate(() => {
				const control = document.querySelector("button.lake-switch");
				const wasHidden = control?.hidden;
				if (control) control.hidden = true;
				const text = document.querySelector("main").innerText.replace(/\s+/g, " ").trim();
				if (control) control.hidden = wasHidden;
				return text;
			});
			const fields = await page.evaluate((text) => ({
				text,
				links: Array.from(document.querySelectorAll("header a,main a,footer a"), (a) => [
					// The new mobile assistant link has a separate description. Compare its label and URL.
					(a.querySelector("#lfw-menu-alex") ?? a).textContent.trim(),
					a.getAttribute("href"),
				]),
				images: Array.from(document.images, (i) => [i.getAttribute("src"), i.alt]),
				contact: document.querySelector("footer a[href^='mailto:']").textContent.trim(),
			}), copy);
			assert(fields.contact.endsWith("@lakefrontdigital.io"));
			const summary = name + " " + path + " " + fields.contact;
			if (name === "live") references.set(slug, fields);
			else if (["home", "contact", "consultation", "hosting", "services"].includes(slug)) {
				const ref = references.get(slug);
				assert.equal(fields.text, ref.text, slug + " page copy differs");
				assert.deepEqual(fields.links, ref.links, slug + " menu or paths differ");
				assert.deepEqual(fields.images, ref.images, slug + " brand or media differ");
				assert.equal(fields.contact, ref.contact, slug + " footer email differs");
			}
			console.log(summary);
			await writeFile(join(dir, slug + ".html"), await res.body());
			if (name === "candidate" && slug === "services") {
				// Record the built navigation itself so a desktop reviewer can see the small-screen state.
				for (const [width, height] of [[1440, 351], [390, 559]]) {
					await page.setViewportSize({ width, height: 844 });
					await page.goto("about:blank");
					await page.goto(origin + "/services#growth");
					await page.evaluate(() => document.fonts.ready);
					if (width === 390) await page.getByRole("button", { name: "Open menu" }).click();
					const selected = page.locator('header nav a[aria-current="location"]:visible');
					await selected.waitFor();
					assert.equal(await selected.innerText(), "Growth");
					await page.screenshot({
						path: join(dir, "navigation-" + width + ".png"),
						clip: { x: 0, y: 0, width, height },
						animations: "disabled",
					});
				}
				await page.setViewportSize({ width: 1440, height: 948 });
			}
			if (slug !== "home") continue;
			for (const [width, height] of [
				[1440, 948],
				[390, 844],
			]) {
				await page.setViewportSize({ width, height });
				await page.evaluate(async () => {
					await document.fonts.ready;
					await Promise.all([...document.images].filter((i) => i.loading !== "lazy").map((i) => i.decode()));
					await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
				});
				await page.screenshot({ path: join(dir, "home-" + width + ".png"), animations: "disabled" });
			}
			await page.setViewportSize({ width: 1440, height: 948 });
			if (name === "candidate") {
				await page.getByRole("button", { name: "Show night view of Chicago" }).click();
				await page.mouse.move(10, 90);
				await page.locator(".lake-scene[data-night]").screenshot({
					path: join(dir, "chicago-night.png"),
					animations: "disabled",
				});
			}
		}
		await page.close();
	}
} finally {
	await browser.close();
}
