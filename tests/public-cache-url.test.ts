import assert from "node:assert/strict";
import test from "node:test";
import { publicCacheUrl } from "../src/lib/public-cache-url.ts";

const base = "https://lakefront.example";
const request = (path: string, init?: RequestInit) => new Request(new URL(path, base), init);

test("landing tags share a page key while service, search and repeated parameters keep their values", () => {
	assert.equal(publicCacheUrl(request("/contact?utm_source=one&gclid=two&fbclid=three"))?.href, base + "/contact");
	assert.equal(publicCacheUrl(request("/contact?service=seo&utm_content=one&keep=a&keep=b"))?.search, "?service=seo&keep=a&keep=b");
	assert.equal(publicCacheUrl(request("/search?q=SEO&msclkid=id", { method: "HEAD" }))?.search, "?q=SEO");
	assert.equal(publicCacheUrl(request("/images/shore.jpg?utm_source=signature"))?.search, "?utm_source=signature");
});

test("enquiry returns, previews, API routes and requests carrying credentials bypass the page cache", () => {
	for (const path of ["/contact?enquiry=sent&utm_source=x", "/consultation?enquiry=failed", "/contact?enquiry_token=retry", "/?_preview=draft", "/?lf_qa=1", "/_emdash/admin", "/api/enquiry", "/.well-known/oauth-protected-resource"]) {
		assert.equal(publicCacheUrl(request(path)), null);
	}
	for (const init of [{ method: "POST" }, { headers: { Cookie: "astro-session=example" } }, { headers: { Authorization: "test" } }]) {
		assert.equal(publicCacheUrl(request("/contact?utm_source=x", init)), null);
	}
});

test("alternate hosts cannot populate or reuse a production page with a different measurement marker", () => {
	const path = "/contact?service=hosting&context=app&utm_source=campaign";
	const key = "/contact?service=hosting&context=app";
	for (const method of ["GET", "HEAD"]) {
		assert.equal(publicCacheUrl(request(path, { method }), base + "/")?.href, base + key);
		for (const other of ["https://site.workers.dev", "https://alias.lakefront.example", base + ":8443", "http://lakefront.example"]) {
			assert.equal(publicCacheUrl(new Request(other + path, { method }), base), null);
		}
	}
	assert.equal(publicCacheUrl(request("/"), "invalid"), null);
});
