import assert from "node:assert/strict";
import test from "node:test";
import { AbilityError, createPlugin } from "../index.mjs";
import { examples, themeExample } from "../examples.mjs";
import {
	actionBaseTheme,
	auditTheme,
	baseTheme,
	contrastProblem,
	contrastRatio,
	defaultPreviewPages,
	defaultThemePolicy,
	defaultTokens,
	deriveActionHover,
	harmonizeTheme,
	nightBaseTheme,
	normalizePreviewPath,
	previewPageFromLink,
	previewPath,
	readTheme,
	resolveBaseTheme,
	resolvePreviewPages,
	resolveThemePolicy,
	sameTheme,
	themeCSS,
	themeFromLink,
} from "../theme.mjs";

function fixture({ options, run } = {}) {
	let stored = null;
	const kv = {
		get: async (key) => (stored?.key === key ? stored.value : null),
		getVersioned: async (key) => (stored?.key === key ? stored : null),
		compareAndSet: async (key, expected, value) => {
			if (expected !== (stored?.revision ?? null)) return { applied: false };
			const revision = crypto.randomUUID();
			stored = { key, value, revision };
			return { applied: true, revision };
		},
	};
	const plugin = createPlugin(options, { getAI: () => (run ? { run } : null), purge: async () => {} });
	return {
		plugin,
		setStored(value, revision = "rev-1") {
			stored = { key: "state:theme", value, revision };
		},
		call(name, input = {}) {
			const route = plugin.routes["abilities/studio/" + name + "/run"];
			const parsed = route.input.parse(input);
			return route.handler({ input: parsed, kv });
		},
		fragment: (path = "/") => plugin.hooks["page:fragments"].handler({ page: { path } }, { kv }),
	};
}

test("baseTheme and theme examples pass full WCAG audits across default and opted-in policies", () => {
	for (const policy of [
		defaultThemePolicy,
		{ allowActions: true },
		{ allowNight: true },
		{ allowActions: true, allowNight: true },
	]) {
		const resolved = resolveThemePolicy(policy);
		const base = resolveBaseTheme(undefined, resolved);
		const baseAudit = auditTheme(base, resolved);
		assert.equal(baseAudit.ok, true, `baseTheme failed under ${JSON.stringify(policy)}: ${baseAudit.problem}`);
		assert.equal(baseAudit.problem, null);
		assert.ok(baseAudit.checks.length >= 9);
		assert.ok(baseAudit.checks.every((check) => check.ok && check.ratio >= 4.5));

		const example = themeExample(resolved);
		const exAudit = auditTheme(example, resolved);
		assert.equal(exAudit.ok, true, `themeExample failed under ${JSON.stringify(policy)}: ${exAudit.problem}`);
		assert.equal(exAudit.problem, null);
	}
	assert.deepEqual(themeExample(), examples.theme);
});

test("expanded daylight tokens emit surface, border, typography scale, heading weight, radius and spacing CSS", () => {
	const rich = {
		...examples.theme,
		type: "classic",
		typeScale: "large",
		headingWeight: "strong",
		radius: "sharp",
		space: "compact",
	};
	const css = themeCSS(rich);
	assert.match(css, /--surface-canvas:#fff9ee;/);
	assert.match(css, /--surface-card:#ffffff;/);
	assert.match(css, /--surface-field:#ffffff;/);
	assert.match(css, /--surface-sunken:#f5ebd8;/);
	assert.match(css, /--border-default:#dbc9ad;/);
	assert.match(css, /--border-subtle:#[0-9a-f]{6};/i);
	assert.match(css, /--text-body:#34251f;/);
	assert.match(css, /--text-strong:#34251f;/);
	assert.match(css, /--text-muted:#655249;/);
	assert.match(css, /--text-link:#884016;/);
	assert.match(css, /--text-eyebrow:#884016;/);
	assert.match(css, /--font-display:Georgia/);
	assert.match(css, /--font-body:Georgia/);
	assert.match(css, /--fs-body:1\.125rem;/);
	assert.match(css, /--lh-body:1\.68;/);
	assert.match(css, /--fw-extrabold:800;/);
	assert.match(css, /--ls-heading:-0\.025em;/);
	assert.match(css, /--radius-sm:2px;/);
	assert.match(css, /--radius-lg:4px;/);
	assert.match(css, /--radius-2xl:8px;/);
	assert.match(css, /--section-y:72px;/);
	assert.match(css, /--section-y-sm:48px;/);
	// Default policy never emits primary action or night-section CSS rules.
	assert.doesNotMatch(css, /action-primary|data-theme|@import|url\(/);

	// Regular typeScale and headingWeight omit size/weight overrides so native site typography stays intact.
	const defaultTypeCSS = themeCSS(baseTheme);
	assert.doesNotMatch(defaultTypeCSS, /--fs-body|--fw-extrabold|--font-display|--font-body/);
});

test("auditTheme flags dark cards, dark sunken panels, and low-contrast secondary text or links", () => {
	const cases = [
		[{ surface: "#555555" }, /lighter card surface/i],
		[{ sunken: "#808080" }, /lighter soft panel/i],
		[{ muted: "#a0a0a0" }, /Secondary text/i],
		[{ link: "#8ab8bc" }, /Links and labels/i],
		[{ ink: "#888888" }, /Text/i],
	];
	for (const [override, pattern] of cases) {
		const audit = auditTheme({ ...baseTheme, ...override });
		assert.equal(audit.ok, false);
		assert.match(audit.problem, pattern);
	}
	assert.ok(contrastRatio("#082a3a", "#f7faf9") > 14);
	assert.equal(contrastRatio("not-a-hex", "#ffffff"), 0);
});

test("harmonizeTheme derives accessible, harmonious companion surfaces from core palette picks", () => {
	const forest = harmonizeTheme({
		...baseTheme,
		canvas: "#f5f8f4",
		ink: "#16261c",
		link: "#1d5b36",
		surface: "#333333",
		sunken: "#444444",
		muted: "#b0b0b0",
	});
	assert.ok(forest);
	assert.equal(forest.canvas, "#f5f8f4");
	assert.equal(forest.ink, "#16261c");
	assert.equal(forest.link, "#1d5b36");
	assert.equal(contrastProblem(forest), null);
	assert.ok(contrastRatio(forest.muted, forest.sunken) >= 4.5);
	assert.ok(contrastRatio(forest.ink, forest.surface) >= 7);

	const fullPolicy = { allowActions: true, allowNight: true };
	const harmonizedFull = harmonizeTheme(
		{
			...baseTheme,
			...actionBaseTheme,
			...nightBaseTheme,
			action: "#1f5a38",
			actionInk: "#111111",
			nightCanvas: "#121f18",
			nightSurface: "#eeeeee",
			nightLink: "#1f4d32",
		},
		fullPolicy,
	);
	assert.ok(harmonizedFull);
	assert.equal(harmonizedFull.actionInk, "#ffffff");
	assert.equal(contrastProblem(harmonizedFull, fullPolicy), null);
});

test("default theme policy blocks action and night overrides across abilities, links, AI and page fragments", async () => {
	const { call, fragment, setStored } = fixture();
	const current = (await call("get-theme")).result;
	assert.deepEqual(current.policy, defaultThemePolicy);
	assert.equal("action" in current.base, false);
	assert.equal("nightCanvas" in current.base, false);

	// Strict input schema rejects action and night fields when not opted in.
	for (const disallowed of [
		{ ...baseTheme, action: "#c0392b", actionInk: "#ffffff" },
		{ ...baseTheme, nightCanvas: "#111111", nightSurface: "#1c1c1c", nightInk: "#f0f0f0", nightLink: "#88ccee" },
	]) {
		assert.throws(() => call("preview-theme", disallowed));
		assert.throws(() => call("apply-theme", { revision: null, confirmed: true, theme: disallowed }));
		assert.equal(readTheme(disallowed), null);
		setStored(disallowed);
		assert.equal(await fragment("/"), null);
	}

	// Preview links carrying -a- or -n- segments are rejected when policy forbids them.
	const fullLink = new URL(
		previewPath(themeExample({ allowActions: true, allowNight: true }), { allowActions: true, allowNight: true }),
		"https://example.org",
	).searchParams.get("studioPreview");
	assert.equal(themeFromLink(fullLink), null);
	assert.equal(themeFromLink(fullLink, { policy: { allowActions: true } }), null);
	assert.equal(themeFromLink(fullLink, { policy: { allowNight: true } }), null);
	assert.deepEqual(
		themeFromLink(fullLink, { policy: { allowActions: true, allowNight: true } }),
		themeExample({ allowActions: true, allowNight: true }),
	);
});

test("legacy five-field payloads, review links and stored KV rows remain backward compatible", async () => {
	const legacy = { canvas: "#fff9ee", ink: "#102434", link: "#184c20", type: "editorial", space: "compact" };
	const { call, fragment, setStored } = fixture();

	const preview = (await call("preview-theme", legacy)).result;
	assert.equal(preview.problem, null);
	assert.ok(preview.checks.length >= 9);
	assert.match(preview.css, /--surface-canvas:#fff9ee;/);
	assert.match(preview.css, /--surface-card:#ffffff;/);
	assert.match(preview.css, /--section-y:72px;/);

	const fromLegacyLink = themeFromLink("fff9ee-102434-184c20-editorial-compact");
	assert.deepEqual(fromLegacyLink, { ...baseTheme, ...legacy });

	// Existing KV record saved before the expansion still renders cleanly.
	setStored(legacy);
	const output = await fragment("/");
	assert.ok(output);
	assert.match(output.html, /--surface-canvas:#fff9ee;/);
	assert.equal((await call("get-theme")).result.active.radius, baseTheme.radius);
});

test("opt-in themePolicy unlocks action and night overrides with contrast checks and scoped selectors", async () => {
	const requests = [];
	const policy = { allowActions: true, allowNight: true, nightSelector: ".theme-night" };
	const example = themeExample(policy);
	const { call, fragment } = fixture({
		options: { themePolicy: policy },
		run(_model, input) {
			requests.push(input);
			return { response: example };
		},
	});

	const info = (await call("get-theme")).result;
	assert.deepEqual(info.policy, policy);
	assert.equal(info.base.action, actionBaseTheme.action);
	assert.equal(info.base.nightCanvas, nightBaseTheme.nightCanvas);

	// AI generation receives expanded schema and policy instructions.
	const generated = (await call("generate-theme", { prompt: "Warm editorial palette" })).result;
	assert.deepEqual(generated, example);
	const schemaProps = requests[0].response_format.json_schema.properties;
	for (const key of ["surface", "sunken", "border", "muted", "typeScale", "headingWeight", "radius", "action", "actionInk", "nightCanvas", "nightSurface", "nightInk", "nightLink"]) {
		assert.ok(key in schemaProps, `missing schema property ${key}`);
	}
	assert.match(requests[0].messages[0].content, /actionInk/);
	assert.match(requests[0].messages[0].content, /nightCanvas/);

	// Low-contrast action label or bright night canvas is rejected.
	await assert.rejects(
		call("apply-theme", { revision: null, confirmed: true, theme: { ...example, action: "#f26b5b", actionInk: "#ffffff" } }),
		AbilityError,
	);
	await assert.rejects(
		call("apply-theme", { revision: null, confirmed: true, theme: { ...example, nightCanvas: "#dddddd" } }),
		AbilityError,
	);
	await assert.rejects(
		call("apply-theme", { revision: null, confirmed: true, theme: { ...example, nightLink: "#222222" } }),
		AbilityError,
	);

	// Valid full theme applies and emits scoped night selector and action variables.
	const applied = (await call("apply-theme", { revision: null, confirmed: true, theme: example })).result;
	assert.deepEqual(applied.active, example);
	const head = await fragment("/services");
	assert.ok(head);
	assert.match(head.html, /--action-primary-bg:#e59a3c;/);
	assert.match(head.html, /--action-primary-fg:#2a1d15;/);
	assert.match(head.html, /\.theme-night\{/);
	assert.match(head.html, /--surface-canvas:#1e1612;/);
	assert.match(head.html, /--text-link:#e6a76c;/);
});

test("invalid nightSelector or baseTheme configuration fails closed at plugin initialization", () => {
	assert.throws(() => createPlugin({ themePolicy: { allowNight: true, nightSelector: 'body}</style><script>' } }));
	assert.throws(() => createPlugin({ themePolicy: { allowNight: true, nightSelector: "[data-theme='a'] [x]" } }));
	assert.throws(() => createPlugin({ baseTheme: { action: "#ff0000" } }));
	assert.throws(() => createPlugin({ baseTheme: { radius: "extreme" } }));

	// Valid partial baseTheme merges cleanly over defaults.
	const partial = resolveBaseTheme({ radius: "subtle", canvas: "#fffdf9" });
	assert.equal(partial.radius, "subtle");
	assert.equal(partial.canvas, "#fffdf9");
	assert.equal(partial.surface, baseTheme.surface);
	assert.equal(sameTheme(partial, { ...baseTheme, radius: "subtle", canvas: "#FFFDF9" }), true);
	assert.equal(sameTheme(partial, baseTheme), false);
});

test("themeCSS rejects malicious CSS variable names in custom token maps across new slots", () => {
	assert.throws(() => themeCSS(baseTheme, { ...defaultTokens, surface: ["--bad;color:red"] }));
	assert.throws(() =>
		themeCSS(themeExample({ allowNight: true }), { ...defaultTokens, nightCanvas: ["--x}</style>"] }, { allowNight: true }),
	);
});

test("previously valid five-field themes stay live on public pages and match get-theme", async () => {
	// Valid under the prior five-field rules even when baseTheme.muted fails on canvas
	// or link contrast drops below 4.5:1 on baseTheme.sunken.
	const cases = [
		{ canvas: "#ededed", ink: "#082a3a", link: "#184c20", type: "editorial", space: "compact" },
		{ canvas: "#ffffff", ink: "#082a3a", link: "#277e84", type: "site", space: "regular" },
		{ canvas: "#ffffff", ink: "#737373", link: "#082a3a", type: "site", space: "regular" },
	];
	for (const legacy of cases) {
		// Confirm these genuinely fail the expanded 12-field audit with baseTheme defaults.
		assert.ok(contrastProblem(readTheme(legacy)), "expected legacy fixture to exercise expanded-audit edge");
		const { call, fragment, setStored } = fixture();
		setStored(legacy);
		const head = await fragment("/");
		assert.ok(head, `legacy theme vanished from public page: ${JSON.stringify(legacy)}`);
		assert.match(head.html, new RegExp("--surface-canvas:" + legacy.canvas + ";"));
		assert.match(head.html, new RegExp("--text-link:" + legacy.link + ";"));
		// Legacy rendering preserves original five-slot CSS without injecting unconfigured surface overrides.
		assert.doesNotMatch(head.html, /--surface-sunken:|--text-muted:|--radius-lg:/);
		const info = (await call("get-theme")).result;
		assert.ok(info.active);
		assert.equal(info.active.canvas, legacy.canvas);
		assert.equal(info.active.link, legacy.link);
	}

	// Unsafe five-field or corrupted expanded records are rejected consistently by both public pages and get-theme.
	for (const invalid of [
		{ canvas: "#111111", ink: "#082a3a", link: "#184c20", type: "site", space: "regular" },
		{ canvas: "#ffffff", ink: "#ffffff", link: "#184c20", type: "site", space: "regular" },
		{ ...baseTheme, muted: "#b0b0b0" },
	]) {
		const { call, fragment, setStored } = fixture();
		setStored(invalid);
		assert.equal(await fragment("/"), null);
		assert.equal((await call("get-theme")).result.active, null);
	}
});

test("deriveActionHover and harmonizeTheme keep button rest and hover labels at or above 4.5:1 across the gamut", () => {
	const policy = { allowActions: true };
	// Lakefront's own coral action and dark/light edge buttons must never fall below 4.5:1 on hover.
	for (const [action, actionInk] of [
		["#f26b5b", "#082a3a"],
		["#3a7a54", "#ffffff"],
		["#000000", "#ffffff"],
		["#ffffff", "#082a3a"],
		["#e59a3c", "#2a1d15"],
	]) {
		const hover = deriveActionHover(action, actionInk);
		assert.notEqual(hover.toLowerCase(), action.toLowerCase());
		assert.ok(
			contrastRatio(actionInk, hover) >= 4.5,
			`hover ${hover} for ${action}/${actionInk} fell below 4.5:1 (${contrastRatio(actionInk, hover).toFixed(2)})`,
		);
		const audit = auditTheme({ ...baseTheme, action, actionInk }, policy);
		const hoverCheck = audit.checks.find((c) => c.id === "action-hover");
		assert.ok(hoverCheck && hoverCheck.ok, `action-hover check failed for ${action}/${actionInk}`);
	}

	// Mid-luminance dead-zone colors plus a full luminance sweep must always harmonize to >= 4.5:1 rest & hover.
	const midTones = ["#e65540", "#808080", "#d9534f", "#2e8b57", "#c96a2b", "#3b82f6", "#767676", "#757575"];
	for (let step = 0; step <= 255; step += 15) {
		const hex = step.toString(16).padStart(2, "0");
		midTones.push(`#${hex}${hex}${hex}`);
	}
	for (const action of midTones) {
		const harmonized = harmonizeTheme({ ...baseTheme, action, actionInk: "#777777" }, policy);
		assert.ok(harmonized);
		const restRatio = contrastRatio(harmonized.actionInk, action);
		assert.ok(restRatio >= 4.5, `harmonizeTheme produced low-contrast actionInk ${harmonized.actionInk} on ${action} (${restRatio.toFixed(2)})`);
		const hover = deriveActionHover(action, harmonized.actionInk);
		const hoverRatio = contrastRatio(harmonized.actionInk, hover);
		assert.ok(hoverRatio >= 4.5, `hover ${hover} for harmonized ${action}/${harmonized.actionInk} fell below 4.5:1 (${hoverRatio.toFixed(2)})`);
		const css = themeCSS(harmonized, defaultTokens, policy);
		assert.match(css, new RegExp("--action-primary-bg-hover:" + hover + ";"));
	}
});

test("non-boolean or malformed themePolicy values fail closed instead of enabling protected colors", () => {
	for (const bad of [
		{ allowActions: "false" },
		{ allowActions: "true" },
		{ allowActions: 1 },
		{ allowActions: null },
		{ allowNight: "false" },
		{ allowNight: "0" },
		{ allowNight: {} },
		{ allowAction: true },
		"false",
		123,
		[],
	]) {
		assert.throws(() => resolveThemePolicy(bad), `expected resolveThemePolicy to reject ${JSON.stringify(bad)}`);
		assert.throws(() => createPlugin({ themePolicy: bad }), `expected createPlugin to reject ${JSON.stringify(bad)}`);
		assert.throws(() => themeExample(bad), `expected themeExample to reject ${JSON.stringify(bad)}`);
	}
	assert.deepEqual(resolveThemePolicy(undefined), defaultThemePolicy);
	assert.deepEqual(resolveThemePolicy({ allowActions: false, allowNight: false }), defaultThemePolicy);
});

test("multi-page preview paths and review links validate public routes and reject admin or external targets", async () => {
	assert.equal(normalizePreviewPath("/"), "/");
	assert.equal(normalizePreviewPath("/services/"), "/services");
	assert.equal(normalizePreviewPath("/blog/my-post"), "/blog/my-post");
	for (const unsafe of [
		"",
		"services",
		"//evil.com",
		"https://evil.com/services",
		"/_emdash",
		"/_emdash/admin",
		"/_EMDASH/admin",
		"/foo/../_emdash/admin",
		"/%2f_emdash/admin",
		"/services?q=1",
		"/services#section",
		"/\\evil.com",
		"javascript:alert(1)",
	]) {
		assert.equal(normalizePreviewPath(unsafe), null, `expected unsafe path to be rejected: ${unsafe}`);
		assert.equal(previewPageFromLink(unsafe || "bad"), null);
		assert.throws(() => previewPath(baseTheme, defaultThemePolicy, unsafe));
	}

	assert.equal(previewPageFromLink(null), "/");
	assert.equal(previewPageFromLink(""), "/");
	assert.equal(previewPageFromLink("/services"), "/services");

	const rootLink = new URL(previewPath(examples.theme), "https://example.org");
	assert.equal(rootLink.searchParams.get("previewPage"), null);

	const servicesLink = new URL(previewPath(examples.theme, defaultThemePolicy, "/services"), "https://example.org");
	assert.equal(servicesLink.searchParams.get("previewPage"), "/services");
	assert.deepEqual(themeFromLink(servicesLink.searchParams.get("studioPreview")), examples.theme);

	assert.deepEqual(resolvePreviewPages(undefined), defaultPreviewPages);
	assert.deepEqual(resolvePreviewPages([{ path: "/services/", label: "Services" }]), [
		{ path: "/", label: "Homepage" },
		{ path: "/services", label: "Services" },
	]);
	for (const badPages of ["/", [{ path: "/_emdash/admin", label: "Admin" }], [{ path: "/services", label: "" }]]) {
		assert.throws(() => createPlugin({ previewPages: badPages }));
	}

	const { call } = fixture({
		options: {
			previewPages: [
				{ path: "/", label: "Home" },
				{ path: "/services", label: "Services" },
			],
		},
	});
	const info = (await call("get-theme")).result;
	assert.deepEqual(info.previewPages, [
		{ path: "/", label: "Home" },
		{ path: "/services", label: "Services" },
	]);
	const preview = (await call("preview-theme", { ...examples.theme, page: "/services" })).result;
	assert.equal(new URL(preview.reviewPath, "https://example.org").searchParams.get("previewPage"), "/services");
	await assert.rejects(call("preview-theme", { ...examples.theme, page: "/_emdash/admin" }), AbilityError);
	await assert.rejects(call("preview-theme", { ...examples.theme, page: "//evil.com" }), AbilityError);
});
