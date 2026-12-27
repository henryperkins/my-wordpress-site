import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { expect } from "@playwright/test";
import { createPlugin } from "emdash-studio";
import { createStudio } from "emdash-studio/platform";
import { defaultModel } from "../../plugins/emdash-studio/generate.mjs";
import { admin, fake, model, store } from "../../plugins/emdash-studio/tests/sdk-fixture.mjs";

// Mount the real admin page and the real server handlers in a network-isolated browser, for either
// kind of install. The populated-site suite separately exercises EmDash's own login and routing.
const { build } = createRequire(import.meta.resolve("wrangler"))("esbuild");
export const origin = "http://127.0.0.1:4332";
export const home = origin + "/_emdash/admin/plugins/model-studio/studio";
const root = "/_emdash/api/plugins/model-studio/";
export const editor = { id: "editor", role: 40 };
export { admin };

// The full install shares only the default model from its own Settings, through Workers AI. The platform
// install takes any provider, so its stand-in is deliberately not Cloudflare.
export const modelFor = (kind) => (kind === "full" ? defaultModel : "one");
export const providerFor = (kind, overrides) =>
	fake({
		...(kind === "full"
			? { id: "workers-ai", name: "Workers AI", processingNotice: "Cloudflare processes this text and may bill it." }
			: { id: "acme", name: "Acme AI", processingNotice: "Acme processes this text in its own data center." }),
		listModels: async () => ({ models: [model("two"), model(modelFor(kind), { label: "Default" })], completeness: "partial" }),
		...overrides,
	});

const pages = {
	platform: ["emdash-studio/platform/admin", "/studio"],
	full: ["emdash-studio/admin", "/studio"],
	consumer: ["./plugins/emdash-studio/examples/faq-plugin/admin.tsx", "/faq"],
};
const built = new Map();
export async function shell(kind, entry = pages[kind]) {
	if (!built.has(kind))
		built.set(
			kind,
			(async () => {
				const full = kind === "full";
				const { outputFiles, metafile } = await build({
					stdin: {
						contents: `import * as React from "react";
						import { createRoot } from "react-dom/client";
						import { pages } from "${entry[0]}";
						${full ? `import { I18nProvider } from "@lingui/react"; import { setupI18n } from "@lingui/core";` : ""}
						const Page = pages["${entry[1]}"];
						const node = ${full ? `<I18nProvider i18n={setupI18n({ locale: "en", messages: { en: {} } })}><Page /></I18nProvider>` : "<Page />"};
						createRoot(document.getElementById("app")).render(<React.StrictMode>{node}</React.StrictMode>);`,
						resolveDir: process.cwd(),
						loader: "jsx",
					},
					// EmDash's own admin supplies this provider. It isn't a direct dependency of the site.
					alias: full ? { "@lingui/core": createRequire(realpathSync("node_modules/@lingui/react")).resolve("@lingui/core") } : {},
					bundle: true,
					metafile: true,
					platform: "browser",
					outdir: "out",
					write: false,
					define: { "process.env.NODE_ENV": '"development"' },
				});
				// Provider and server code must never reach the browser.
				expect(Object.keys(metafile.inputs).join("\n")).not.toMatch(
					/emdash-studio\/(ai-catalog|ai-binding|cloudflare[\w-]*|workers-[\w-]*|connections|sdk-runtime)\.mjs/,
				);
				const source = (ext) => outputFiles.find((file) => file.path.endsWith(ext))?.text ?? "";
				return { css: source(".css"), js: source(".js") };
			})(),
		);
	return built.get(kind);
}

const frame = ({ css, js }, title) =>
	`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
	<style>body{font-family:system-ui,sans-serif;margin:0;padding:clamp(12px,3vw,32px);background:Canvas;color:CanvasText;color-scheme:light dark}${css}</style></head>
	<body><main id="app"></main><script>${js.replaceAll("</script", "<\\/script")}</script></body></html>`;

// The plugin's own handlers, called the way EmDash calls them. A full install adds the SDK in code,
// so without services it has no Playground, workflows or shared AI.
export function installed(kind, services, { settings = store(), kv = store(), options = {}, full = {} } = {}) {
	const given = services && { provider: providerFor(kind), ...services };
	const plugin =
		kind === "full" ? createPlugin(options, { ...full, ...(given && { sdk: given }) }) : createStudio({}, given ?? {});
	const values = {
		getVersioned: kv.getVersioned,
		compareAndSet: kv.compareAndSet,
		get: async (key) => (await kv.getVersioned(key))?.value ?? null,
		set: async (key, value) => void (await kv.compareAndSet(key, (await kv.getVersioned(key))?.revision ?? null, value)),
	};
	async function call(path, input = {}, user = admin, request) {
		const route = plugin.routes[path];
		if (!route) throw Object.assign(new Error("Missing route " + path), { status: 404, code: "NOT_FOUND" });
		return route.handler({
			user,
			input: route.input ? route.input.parse(input) : input,
			settings,
			kv: values,
			request: request ?? new Request(home),
		});
	}
	const status = () => call("connections");
	async function action(op, args = {}) {
		return call("connections/" + op, { revision: (await status()).revision, ...args });
	}
	// Go through the same three approvals a person does.
	async function activate(model = modelFor(kind)) {
		if (!(await status()).enabled) await action("enable");
		await action("select", { model });
		const { reviewedAt, reviewKey } = await action("review");
		await action("test", { reviewedAt, reviewKey, confirmed: true });
		return action("activate");
	}
	return { plugin, call, status, action, activate, settings, kv: values };
}

export async function mount(page, { kind = "platform", services, user = admin, start = "", site, answer, ...rest } = {}) {
	const f = site ?? installed(kind, services, rest);
	page.setDefaultTimeout(6000);
	const session = { user };
	const issues = [],
		paths = [],
		bodies = [];
	page.on("pageerror", (error) => issues.push(error.message));
	page.on("console", (message) => {
		if (["error", "warning"].includes(message.type())) issues.push(message.text());
	});
	const html = frame(await shell(kind), "Model Studio");
	await page.route("**/*", async (route) => {
		const req = route.request();
		const url = new URL(req.url());
		if (req.isNavigationRequest())
			// The theme preview opens the public site in a frame of its own.
			return route.fulfill({
				contentType: "text/html",
				body: req.frame().parentFrame() ? "<!doctype html><title>Home</title><h1>Public page</h1>" : html,
			});
		if (url.origin !== origin) {
			issues.push("Unexpected request " + req.url());
			return route.abort();
		}
		const raw = req.postData();
		const custom = await answer?.({ url, method: req.method(), raw, session });
		if (custom) return route.fulfill(custom);
		if (!url.pathname.startsWith(root)) {
			issues.push("Unexpected request " + req.url());
			return route.abort();
		}
		const path = url.pathname.slice(root.length);
		paths.push(path);
		bodies.push({ path, raw });
		expect(req.headers()["x-emdash-request"]).toBe("1");
		try {
			const text = f.plugin.routes[path]?.request?.body === "text";
			const data = await f.call(
				path,
				// EmDash hands a GET route its query as the input.
				raw ? (text ? raw : JSON.parse(raw)) : text ? "{}" : Object.fromEntries(url.searchParams),
				session.user,
				new Request(url, { method: req.method(), headers: req.headers() }),
			);
			return await route.fulfill({ json: { success: true, data } }).catch(() => {});
		} catch (error) {
			return await route
				.fulfill({
					status: error.status ?? 500,
					json: { success: false, error: { code: error.code, message: error.message, details: error.details } },
				})
				.catch(() => {});
		}
	});
	await page.goto(home + start);
	// A refused request shows up in the console. Tests that expect one drop it by name.
	const expected = (pattern) => {
		for (let i = issues.length - 1; i >= 0; i--) if (pattern.test(issues[i])) issues.splice(i, 1);
	};
	return { ...f, page, issues, paths, bodies, session, expected };
}

export const view = (page) => ({
	tab: (name) => page.getByRole("navigation", { name: "Model Studio" }).getByRole("link", { name, exact: true }),
	row: (name) => page.getByRole("listitem").getByRole("link", { name, exact: true }),
	button: (name) => page.getByRole("button", { name, exact: true }),
	heading: (name) => page.getByRole("heading", { name, exact: true }),
	text: (name) => page.getByRole("textbox", { name, exact: true }),
	region: (name) => page.getByRole("region", { name, exact: true }),
	async fits() {
		await expect
			.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
			.toBeLessThanOrEqual(1);
	},
	async shot(name) {
		await this.fits();
		if (process.env.STUDIO_SHOTS)
			await page.screenshot({ path: join(process.env.STUDIO_SHOTS, name + ".png"), fullPage: true });
	},
});
