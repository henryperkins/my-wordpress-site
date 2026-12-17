// Only approved palette slots, built-in font stacks, preset scales/radii/spacing,
// and validated CSS custom properties can reach the stylesheet.
const hexPattern = /^#[0-9a-f]{6}$/i;
const varPattern = /^--[a-zA-Z][\w-]*$/;
const selectorPattern =
	/^(?:\[[a-zA-Z][\w-]*(?:=(?:"[a-zA-Z0-9_-]+"|'[a-zA-Z0-9_-]+'|[a-zA-Z0-9_-]+))?\]|\.[a-zA-Z_-][\w-]*)$/;

export const fonts = {
	site: { label: "Site fonts" },
	editorial: { label: "Editorial serif", display: "Georgia, 'Iowan Old Style', 'Times New Roman', serif" },
	reader: { label: "Classic reader", body: "Georgia, 'Charter', 'Times New Roman', serif" },
	classic: {
		label: "All serif",
		display: "Georgia, 'Iowan Old Style', 'Times New Roman', serif",
		body: "Georgia, 'Charter', 'Times New Roman', serif",
	},
	modern: {
		label: "Humanist sans",
		display: "'Avenir Next', 'Segoe UI', 'Helvetica Neue', ui-sans-serif, system-ui, sans-serif",
		body: "'Avenir Next', 'Segoe UI', 'Helvetica Neue', ui-sans-serif, system-ui, sans-serif",
	},
	system: { label: "System sans", display: "system-ui, sans-serif", body: "system-ui, sans-serif" },
};

export const typeScales = {
	compact: {
		label: "Compact",
		fsBody: "1rem",
		lhBody: "1.55",
		fsHero: "clamp(2.125rem, calc(2.7vw + 1.5rem), 4rem)",
		fsPageTitle: "clamp(1.875rem, calc(2.2vw + 1.25rem), 3.25rem)",
		fsSectionTitle: "clamp(1.625rem, calc(1.9vw + 1.125rem), 2.75rem)",
	},
	regular: { label: "Site default" },
	large: {
		label: "Large",
		fsBody: "1.125rem",
		lhBody: "1.68",
		fsHero: "clamp(2.5rem, calc(3.6vw + 1.75rem), 5.25rem)",
		fsPageTitle: "clamp(2.25rem, calc(3vw + 1.5rem), 4.125rem)",
		fsSectionTitle: "clamp(2rem, calc(2.5vw + 1.375rem), 3.5rem)",
	},
};

export const headingWeights = {
	regular: { label: "Site default" },
	refined: { label: "Refined", fwBold: "600", fwExtrabold: "600", lsHeading: "-0.012em" },
	strong: { label: "Strong", fwBold: "700", fwExtrabold: "800", lsHeading: "-0.025em" },
};

export const radii = {
	sharp: { label: "Sharp", sm: "2px", md: "2px", lg: "4px", xl: "6px", "2xl": "8px" },
	subtle: { label: "Subtle", sm: "4px", md: "6px", lg: "8px", xl: "12px", "2xl": "16px" },
	rounded: { label: "Rounded", sm: "6px", md: "8px", lg: "14px", xl: "20px", "2xl": "28px" },
	soft: { label: "Soft", sm: "10px", md: "14px", lg: "22px", xl: "28px", "2xl": "36px" },
};

export const spacing = { compact: [72, 48], regular: [96, 64], generous: [120, 80] };

export const coreColors = {
	canvas: "Canvas",
	ink: "Text",
	link: "Links and labels",
};

export const surfaceColors = {
	surface: "Cards and fields",
	sunken: "Soft panels",
	border: "Borders",
	muted: "Secondary text",
};

export const colors = {
	...coreColors,
	...surfaceColors,
};

export const actionColors = {
	action: "Primary button",
	actionInk: "Button label",
};

export const nightColors = {
	nightCanvas: "Night canvas",
	nightSurface: "Night cards",
	nightInk: "Night text",
	nightLink: "Night links",
};

export const defaultThemePolicy = {
	allowActions: false,
	allowNight: false,
	nightSelector: '[data-theme="night"]',
};

export const defaultPreviewPages = [{ path: "/", label: "Homepage" }];

const policyKeys = new Set(["allowActions", "allowNight", "nightSelector"]);
const legacyKeys = ["canvas", "ink", "link", "type", "space"];
const previewPathPattern = /^\/(?:[a-zA-Z0-9._~:@!$&'()*+,;=-]+(?:\/[a-zA-Z0-9._~:@!$&'()*+,;=-]+)*)?$/;

export const baseTheme = {
	canvas: "#f7faf9",
	surface: "#ffffff",
	sunken: "#e6f1f4",
	border: "#c1dce4",
	ink: "#082a3a",
	muted: "#5b707a",
	link: "#075459",
	type: "site",
	typeScale: "regular",
	headingWeight: "regular",
	radius: "rounded",
	space: "regular",
};

export const actionBaseTheme = {
	action: "#f26b5b",
	actionInk: "#082a3a",
};

export const nightBaseTheme = {
	nightCanvas: "#082a3a",
	nightSurface: "#0e394c",
	nightInk: "#e3eef1",
	nightLink: "#73afbc",
};

export const defaultTokens = {
	canvas: ["--surface-canvas"],
	surface: ["--surface-card", "--surface-field"],
	sunken: ["--surface-sunken"],
	border: ["--border-default"],
	borderSubtle: ["--border-subtle"],
	ink: ["--text-body", "--text-strong", "--text-link-hover"],
	muted: ["--text-muted"],
	link: ["--text-link", "--text-eyebrow", "--action-outline-fg", "--control-on"],
	display: ["--font-display"],
	body: ["--font-body"],
	fsBody: ["--fs-body"],
	lhBody: ["--lh-body"],
	fsHero: ["--fs-hero"],
	fsPageTitle: ["--fs-page-title"],
	fsSectionTitle: ["--fs-section-title"],
	fwBold: ["--fw-bold"],
	fwExtrabold: ["--fw-extrabold"],
	lsHeading: ["--ls-heading"],
	radiusSm: ["--radius-sm"],
	radiusMd: ["--radius-md"],
	radiusLg: ["--radius-lg"],
	radiusXl: ["--radius-xl"],
	radius2xl: ["--radius-2xl"],
	desktop: ["--section-y"],
	mobile: ["--section-y-sm"],
	action: ["--action-primary-bg"],
	actionHover: ["--action-primary-bg-hover"],
	actionInk: ["--action-primary-fg"],
	nightCanvas: ["--surface-canvas"],
	nightSurface: ["--surface-card"],
	nightSunken: ["--surface-sunken", "--surface-field"],
	nightBorder: ["--border-default"],
	nightBorderSubtle: ["--border-subtle"],
	nightInk: ["--text-body", "--text-strong", "--text-link-hover", "--action-outline-fg"],
	nightMuted: ["--text-muted"],
	nightLink: ["--text-link", "--text-eyebrow", "--text-brand", "--control-on", "--focus-ring-color"],
};

const daylightKeys = [
	"canvas",
	"surface",
	"sunken",
	"border",
	"ink",
	"muted",
	"link",
	"type",
	"typeScale",
	"headingWeight",
	"radius",
	"space",
];
const actionKeys = ["action", "actionInk"];
const nightKeys = ["nightCanvas", "nightSurface", "nightInk", "nightLink"];

export function resolveThemePolicy(input) {
	if (input === undefined || input === null) return { ...defaultThemePolicy };
	if (typeof input !== "object" || Array.isArray(input)) {
		throw new Error("Invalid themePolicy configuration");
	}
	for (const key of Object.keys(input)) {
		if (!policyKeys.has(key)) throw new Error("Unsupported themePolicy field: " + key);
	}
	if (input.allowActions !== undefined && typeof input.allowActions !== "boolean") {
		throw new Error("Invalid themePolicy.allowActions: expected boolean");
	}
	if (input.allowNight !== undefined && typeof input.allowNight !== "boolean") {
		throw new Error("Invalid themePolicy.allowNight: expected boolean");
	}
	const allowActions = input.allowActions ?? false;
	const allowNight = input.allowNight ?? false;
	const nightSelector =
		input.nightSelector === undefined ? defaultThemePolicy.nightSelector : input.nightSelector;
	if (typeof nightSelector !== "string" || !selectorPattern.test(nightSelector)) {
		throw new Error("Invalid night theme selector");
	}
	return { allowActions, allowNight, nightSelector };
}

export function normalizePreviewPath(value) {
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	if (
		!trimmed ||
		trimmed.length > 200 ||
		!trimmed.startsWith("/") ||
		trimmed.startsWith("//") ||
		trimmed.includes("\\")
	) {
		return null;
	}
	let url;
	try {
		url = new URL(trimmed, "https://example.invalid");
	} catch {
		return null;
	}
	if (url.origin !== "https://example.invalid" || url.search || url.hash) return null;
	let pathname = url.pathname;
	if (pathname.length > 1 && pathname.endsWith("/")) pathname = pathname.slice(0, -1);
	const normalizedInput = trimmed.length > 1 && trimmed.endsWith("/") ? trimmed.slice(0, -1) : trimmed;
	// Reject dot-segments, percent-encoded slashes/traversal or rewritten pathnames.
	if (pathname !== normalizedInput || !previewPathPattern.test(pathname)) return null;
	const lower = pathname.toLowerCase();
	if (lower === "/_emdash" || lower.startsWith("/_emdash/")) return null;
	if (/%2f|%5c|%00/i.test(pathname)) return null;
	return pathname;
}

export function resolvePreviewPages(input) {
	if (input === undefined) return defaultPreviewPages.map((page) => ({ ...page }));
	if (!Array.isArray(input) || input.length > 20) {
		throw new Error("Invalid previewPages configuration");
	}
	const seen = new Set();
	const pages = [];
	for (const entry of input) {
		if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
			throw new Error("Invalid previewPages entry");
		}
		for (const key of Object.keys(entry)) {
			if (key !== "path" && key !== "label") throw new Error("Unsupported previewPages field: " + key);
		}
		const path = normalizePreviewPath(entry.path);
		const label = typeof entry.label === "string" ? entry.label.replace(/\s+/g, " ").trim() : "";
		if (!path || !label || label.length > 60) {
			throw new Error("Invalid previewPages entry");
		}
		if (seen.has(path)) continue;
		seen.add(path);
		pages.push({ path, label });
	}
	if (!seen.has("/")) pages.unshift({ path: "/", label: "Homepage" });
	return pages;
}

export function allowedThemeKeys(policy = defaultThemePolicy) {
	const resolved = resolveThemePolicy(policy);
	return [
		...daylightKeys,
		...(resolved.allowActions ? actionKeys : []),
		...(resolved.allowNight ? nightKeys : []),
	];
}

export function resolveBaseTheme(custom, policy = defaultThemePolicy) {
	const resolved = resolveThemePolicy(policy);
	const defaults = {
		...baseTheme,
		...(resolved.allowActions ? actionBaseTheme : {}),
		...(resolved.allowNight ? nightBaseTheme : {}),
	};
	if (custom === undefined) return defaults;
	if (!custom || typeof custom !== "object" || Array.isArray(custom)) {
		throw new Error("Invalid baseTheme configuration");
	}
	const allowed = new Set(allowedThemeKeys(resolved));
	for (const key of Object.keys(custom)) {
		if (!allowed.has(key)) throw new Error("Unsupported baseTheme field: " + key);
	}
	const merged = { ...defaults, ...custom };
	const valid = readTheme(merged, { base: defaults, policy: resolved });
	if (!valid) throw new Error("Invalid baseTheme configuration");
	return valid;
}

function isHex(value) {
	return typeof value === "string" && hexPattern.test(value);
}

function parseRgb(hex) {
	return [
		parseInt(hex.slice(1, 3), 16),
		parseInt(hex.slice(3, 5), 16),
		parseInt(hex.slice(5, 7), 16),
	];
}

function toHex(r, g, b) {
	return (
		"#" +
		[r, g, b]
			.map((channel) => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, "0"))
			.join("")
	);
}

export function mixHex(a, b, weight) {
	const [r1, g1, b1] = parseRgb(a);
	const [r2, g2, b2] = parseRgb(b);
	const t = Math.max(0, Math.min(1, weight));
	return toHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

function hexToRgba(hex, alpha) {
	const [r, g, b] = parseRgb(hex);
	return `rgba(${r},${g},${b},${alpha})`;
}

function luminance(hex) {
	const rgb = parseRgb(hex)
		.map((v) => v / 255)
		.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
	return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

export function contrastRatio(a, b) {
	if (!isHex(a) || !isHex(b)) return 0;
	const l1 = luminance(a);
	const l2 = luminance(b);
	return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function pickContrastShade(fg, towardBg, backgrounds, targetRatio) {
	const minContrast = (candidate) => Math.min(...backgrounds.map((bg) => contrastRatio(candidate, bg)));
	if (minContrast(fg) <= targetRatio) return fg;
	let lo = 0;
	let hi = 0.85;
	let best = fg;
	for (let step = 0; step < 14; step++) {
		const mid = (lo + hi) / 2;
		const candidate = mixHex(fg, towardBg, mid);
		if (minContrast(candidate) >= targetRatio) {
			best = candidate;
			lo = mid;
		} else {
			hi = mid;
		}
	}
	return best;
}

// Choose a button hover background that shifts noticeably while preserving >= 4.5:1 label contrast.
export function deriveActionHover(action, actionInk) {
	if (!isHex(action) || !isHex(actionInk)) return action;
	const lightLabel = luminance(actionInk) > luminance(action);
	const candidates = lightLabel
		? [
				...(luminance(action) >= 0.02 ? [mixHex(action, "#000000", 0.14)] : []),
				mixHex(action, "#ffffff", 0.14),
				mixHex(action, "#ffffff", 0.08),
				mixHex(action, "#000000", 0.14),
			]
		: [
				mixHex(action, "#000000", 0.1),
				mixHex(action, "#000000", 0.05),
				mixHex(action, "#ffffff", 0.12),
				mixHex(action, "#ffffff", 0.18),
			];
	for (const candidate of candidates) {
		if (candidate.toLowerCase() !== action.toLowerCase() && contrastRatio(actionInk, candidate) >= 4.5) {
			return candidate;
		}
	}
	return action;
}

function pickAccessibleActionInk(action, preferredInk) {
	const whiteContrast = contrastRatio("#ffffff", action);
	const blackContrast = contrastRatio("#000000", action);
	if (whiteContrast >= blackContrast) return "#ffffff";
	for (const candidate of [preferredInk, "#082a3a", "#000000"]) {
		if (isHex(candidate) && contrastRatio(candidate, action) >= 4.5) return candidate;
	}
	return "#000000";
}

function deriveNightMuted(nightInk, nightCanvas, nightSurface) {
	return pickContrastShade(nightInk, nightCanvas, [nightCanvas, nightSurface], 5.0);
}

// Compute harmonious companion surface, border and muted tokens from the user's primary palette.
export function harmonizeTheme(input, policy = defaultThemePolicy) {
	const resolved = resolveThemePolicy(policy);
	const theme = readTheme(input, { policy: resolved });
	if (!theme) return null;

	const surface = mixHex(theme.canvas, "#ffffff", 0.78);
	let sunken = mixHex(theme.canvas, theme.link, 0.09);
	if (luminance(sunken) < 0.8) {
		// Keep sunken panels bright enough for daylight ink and links.
		let lo = 0;
		let hi = 1;
		for (let step = 0; step < 12; step++) {
			const mid = (lo + hi) / 2;
			const candidate = mixHex(sunken, "#ffffff", mid);
			if (luminance(candidate) >= 0.82) {
				sunken = candidate;
				hi = mid;
			} else {
				lo = mid;
			}
		}
	}
	const border = mixHex(mixHex(theme.canvas, theme.link, 0.2), theme.ink, 0.08);
	const muted = pickContrastShade(theme.ink, theme.canvas, [theme.canvas, surface, sunken], 5.3);

	const next = {
		...theme,
		surface,
		sunken,
		border,
		muted,
	};

	if (resolved.allowActions && theme.action) {
		next.actionInk = pickAccessibleActionInk(theme.action, theme.ink);
	}

	if (resolved.allowNight && theme.nightCanvas && theme.nightLink) {
		let nightSurface = mixHex(theme.nightCanvas, theme.nightLink, 0.08);
		if (luminance(nightSurface) > 0.16) nightSurface = mixHex(theme.nightCanvas, "#ffffff", 0.04);
		let nightInk = mixHex("#ffffff", theme.nightLink, 0.09);
		if (Math.min(contrastRatio(nightInk, theme.nightCanvas), contrastRatio(nightInk, nightSurface)) < 4.5) {
			nightInk = "#ffffff";
		}
		let nightLink = theme.nightLink;
		if (Math.min(contrastRatio(nightLink, theme.nightCanvas), contrastRatio(nightLink, nightSurface)) < 4.5) {
			let lo = 0;
			let hi = 1;
			let lifted = "#ffffff";
			for (let step = 0; step < 14; step++) {
				const mid = (lo + hi) / 2;
				const candidate = mixHex(theme.nightLink, "#ffffff", mid);
				if (Math.min(contrastRatio(candidate, theme.nightCanvas), contrastRatio(candidate, nightSurface)) >= 5.2) {
					lifted = candidate;
					hi = mid;
				} else {
					lo = mid;
				}
			}
			nightLink = lifted;
		}
		next.nightSurface = nightSurface;
		next.nightInk = nightInk;
		next.nightLink = nightLink;
	}

	return next;
}

export function isLegacyTheme(value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const keys = Object.keys(value);
	if (keys.length !== legacyKeys.length || !legacyKeys.every((key) => Object.hasOwn(value, key))) return false;
	return (
		[value.canvas, value.ink, value.link].every(isHex) &&
		typeof value.type === "string" &&
		Object.hasOwn(fonts, value.type) &&
		typeof value.space === "string" &&
		Object.hasOwn(spacing, value.space)
	);
}

export function legacyContrastProblem(value) {
	if (!isLegacyTheme(value)) return "Choose a valid palette, type style and spacing.";
	const background = luminance(value.canvas);
	if (background < 0.8) return "Choose a lighter canvas to keep the site’s dark labels readable.";
	for (const key of ["ink", "link"]) {
		if ((background + 0.05) / (luminance(value[key]) + 0.05) < 4.5) {
			return `Darken “${colors[key]}” to reach 4.5:1 contrast on the canvas.`;
		}
	}
	return null;
}

export function readTheme(value, { base, policy = defaultThemePolicy } = {}) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const resolved = resolveThemePolicy(policy);
	const allowed = new Set(allowedThemeKeys(resolved));
	for (const key of Object.keys(value)) {
		if (!allowed.has(key)) return null;
	}
	const fallback = {
		...baseTheme,
		...(resolved.allowActions ? actionBaseTheme : {}),
		...(resolved.allowNight ? nightBaseTheme : {}),
		...(base && typeof base === "object" ? base : {}),
	};

	const canvas = value.canvas;
	const ink = value.ink;
	const link = value.link;
	const type = value.type;
	const space = value.space;
	if (
		![canvas, ink, link].every(isHex) ||
		typeof type !== "string" ||
		!Object.hasOwn(fonts, type) ||
		typeof space !== "string" ||
		!Object.hasOwn(spacing, space)
	) {
		return null;
	}

	const surface = value.surface === undefined ? fallback.surface : value.surface;
	const sunken = value.sunken === undefined ? fallback.sunken : value.sunken;
	const border = value.border === undefined ? fallback.border : value.border;
	const muted = value.muted === undefined ? fallback.muted : value.muted;
	const typeScale = value.typeScale === undefined ? fallback.typeScale : value.typeScale;
	const headingWeight = value.headingWeight === undefined ? fallback.headingWeight : value.headingWeight;
	const radius = value.radius === undefined ? fallback.radius : value.radius;

	if (
		![surface, sunken, border, muted].every(isHex) ||
		typeof typeScale !== "string" ||
		!Object.hasOwn(typeScales, typeScale) ||
		typeof headingWeight !== "string" ||
		!Object.hasOwn(headingWeights, headingWeight) ||
		typeof radius !== "string" ||
		!Object.hasOwn(radii, radius)
	) {
		return null;
	}

	const result = {
		canvas,
		surface,
		sunken,
		border,
		ink,
		muted,
		link,
		type,
		typeScale,
		headingWeight,
		radius,
		space,
	};

	if (resolved.allowActions) {
		const action = value.action === undefined ? fallback.action : value.action;
		const actionInk = value.actionInk === undefined ? fallback.actionInk : value.actionInk;
		if (!isHex(action) || !isHex(actionInk)) return null;
		result.action = action;
		result.actionInk = actionInk;
	}

	if (resolved.allowNight) {
		const nightCanvas = value.nightCanvas === undefined ? fallback.nightCanvas : value.nightCanvas;
		const nightSurface = value.nightSurface === undefined ? fallback.nightSurface : value.nightSurface;
		const nightInk = value.nightInk === undefined ? fallback.nightInk : value.nightInk;
		const nightLink = value.nightLink === undefined ? fallback.nightLink : value.nightLink;
		if (![nightCanvas, nightSurface, nightInk, nightLink].every(isHex)) return null;
		result.nightCanvas = nightCanvas;
		result.nightSurface = nightSurface;
		result.nightInk = nightInk;
		result.nightLink = nightLink;
	}

	return result;
}

export function normalizeTheme(value, base = baseTheme, policy = defaultThemePolicy) {
	return readTheme(value, { base, policy });
}

export function sameTheme(a, b, policy = defaultThemePolicy) {
	if (!a || !b) return a === b;
	const resolved = resolveThemePolicy(policy);
	const left = readTheme(a, { policy: resolved });
	const right = readTheme(b, { policy: resolved });
	if (!left || !right) return false;
	const hexKeys = [
		"canvas",
		"surface",
		"sunken",
		"border",
		"ink",
		"muted",
		"link",
		...(resolved.allowActions ? actionKeys : []),
		...(resolved.allowNight ? nightKeys : []),
	];
	const enumKeys = ["type", "typeScale", "headingWeight", "radius", "space"];
	return (
		enumKeys.every((key) => left[key] === right[key]) &&
		hexKeys.every((key) => left[key].toLowerCase() === right[key].toLowerCase())
	);
}

function makeCheck(id, label, fg, bg, required = 4.5) {
	const raw = contrastRatio(fg, bg);
	const ratio = Math.round(raw * 100) / 100;
	const ok = raw >= required;
	const grade = raw >= 7 ? "AAA" : raw >= required ? "AA" : "Fail";
	return { id, label, fg, bg, ratio, required, ok, grade };
}

// Structured WCAG contrast audit across daylight surfaces and opted-in action/night palettes.
export function auditTheme(input, policy = defaultThemePolicy) {
	const resolved = resolveThemePolicy(policy);
	const theme = readTheme(input, { policy: resolved });
	if (!theme) {
		return {
			ok: false,
			problem: "Choose a valid palette, typography, corners and spacing.",
			checks: [],
		};
	}

	const checks = [];
	let problem = null;
	const fail = (message) => {
		if (!problem) problem = message;
	};

	const canvasLum = luminance(theme.canvas);
	const surfaceLum = luminance(theme.surface);
	const sunkenLum = luminance(theme.sunken);
	if (canvasLum < 0.8) fail("Choose a lighter canvas to keep the site’s dark labels readable.");
	if (surfaceLum < 0.8) fail("Choose a lighter card surface so cards and form fields stay readable.");
	if (sunkenLum < 0.7) fail("Choose a lighter soft panel surface to preserve daylight contrast.");

	const daylightPairs = [
		["ink-canvas", "Text on canvas", "ink", "canvas"],
		["ink-surface", "Text on cards", "ink", "surface"],
		["ink-sunken", "Text on soft panels", "ink", "sunken"],
		["muted-canvas", "Secondary text on canvas", "muted", "canvas"],
		["muted-surface", "Secondary text on cards", "muted", "surface"],
		["muted-sunken", "Secondary text on soft panels", "muted", "sunken"],
		["link-canvas", "Links on canvas", "link", "canvas"],
		["link-surface", "Links on cards", "link", "surface"],
		["link-sunken", "Links on soft panels", "link", "sunken"],
	];
	const surfaceNames = {
		canvas: "the canvas",
		surface: "cards",
		sunken: "soft panels",
	};

	for (const [id, label, fgKey, bgKey] of daylightPairs) {
		const check = makeCheck(id, label, theme[fgKey], theme[bgKey], 4.5);
		checks.push(check);
		if (!check.ok) {
			fail(`Darken “${colors[fgKey]}” to reach 4.5:1 contrast on ${surfaceNames[bgKey]}.`);
		}
	}

	if (resolved.allowActions) {
		const buttonCheck = makeCheck("action-ink", "Button label on primary button", theme.actionInk, theme.action, 4.5);
		checks.push(buttonCheck);
		if (!buttonCheck.ok) {
			fail("Adjust “Primary button” or “Button label” to reach 4.5:1 contrast.");
		}
		const actionHover = deriveActionHover(theme.action, theme.actionInk);
		const hoverCheck = makeCheck("action-hover", "Button label on button hover", theme.actionInk, actionHover, 4.5);
		checks.push(hoverCheck);
		if (!hoverCheck.ok) {
			fail("Adjust “Primary button” or “Button label” to keep 4.5:1 contrast on hover.");
		}
		if (contrastRatio(theme.action, theme.canvas) < 1.5) {
			fail("Make “Primary button” more distinct from the page canvas.");
		}
	}

	if (resolved.allowNight) {
		if (luminance(theme.nightCanvas) > 0.12) {
			fail("Choose a darker “Night canvas” for night sections.");
		}
		if (luminance(theme.nightSurface) > 0.18) {
			fail("Choose a darker “Night cards” surface for night sections.");
		}
		const nightPairs = [
			["night-ink-canvas", "Night text on night canvas", "nightInk", "nightCanvas", "the night canvas"],
			["night-ink-surface", "Night text on night cards", "nightInk", "nightSurface", "night cards"],
			["night-link-canvas", "Night links on night canvas", "nightLink", "nightCanvas", "the night canvas"],
			["night-link-surface", "Night links on night cards", "nightLink", "nightSurface", "night cards"],
		];
		for (const [id, label, fgKey, bgKey, bgLabel] of nightPairs) {
			const check = makeCheck(id, label, theme[fgKey], theme[bgKey], 4.5);
			checks.push(check);
			if (!check.ok) {
				fail(`Lighten “${nightColors[fgKey]}” to reach 4.5:1 contrast on ${bgLabel}.`);
			}
		}
	}

	return { ok: problem === null, problem, checks };
}

// Existing pages have cards, sunken panels and dark text alongside the canvas.
export function contrastProblem(theme, policy = defaultThemePolicy) {
	return auditTheme(theme, policy).problem;
}

function appendRules(rules, values, tokens) {
	for (const [slot, value] of Object.entries(values)) {
		if (!value) continue;
		for (const key of tokens[slot] ?? []) {
			if (!varPattern.test(key)) throw new Error("Invalid CSS variable name");
			rules.push(key + ":" + value + ";");
		}
	}
}

export function legacyThemeCSS(input, tokens = defaultTokens) {
	if (!isLegacyTheme(input)) return "";
	const [desktop, mobile] = spacing[input.space];
	const rootValues = {
		canvas: input.canvas,
		ink: input.ink,
		link: input.link,
		display: fonts[input.type].display,
		body: fonts[input.type].body,
		desktop: desktop + "px",
		mobile: mobile + "px",
	};
	const rootRules = [];
	appendRules(rootRules, rootValues, tokens);
	return "@media screen{:root:root{" + rootRules.join("") + "}}";
}

export function resolveStoredTheme(raw, { base, policy = defaultThemePolicy } = {}) {
	const resolved = resolveThemePolicy(policy);
	if (isLegacyTheme(raw)) {
		if (legacyContrastProblem(raw)) return null;
		const normalized = readTheme(raw, { base, policy: resolved });
		if (!normalized) return null;
		return { theme: normalized, legacy: true, raw };
	}
	const theme = readTheme(raw, { base, policy: resolved });
	if (!theme || contrastProblem(theme, resolved)) return null;
	return { theme, legacy: false, raw: theme };
}

export function themeCSS(input, tokens = defaultTokens, policy = defaultThemePolicy) {
	const resolved = resolveThemePolicy(policy);
	const theme = readTheme(input, { policy: resolved });
	if (!theme) return "";
	const [desktop, mobile] = spacing[theme.space];
	const scale = typeScales[theme.typeScale];
	const weight = headingWeights[theme.headingWeight];
	const radius = radii[theme.radius];
	const rootValues = {
		canvas: theme.canvas,
		surface: theme.surface,
		sunken: theme.sunken,
		border: theme.border,
		borderSubtle: mixHex(theme.border, theme.canvas, 0.52),
		ink: theme.ink,
		muted: theme.muted,
		link: theme.link,
		display: fonts[theme.type].display,
		body: fonts[theme.type].body,
		fsBody: scale.fsBody,
		lhBody: scale.lhBody,
		fsHero: scale.fsHero,
		fsPageTitle: scale.fsPageTitle,
		fsSectionTitle: scale.fsSectionTitle,
		fwBold: weight.fwBold,
		fwExtrabold: weight.fwExtrabold,
		lsHeading: weight.lsHeading,
		radiusSm: radius.sm,
		radiusMd: radius.md,
		radiusLg: radius.lg,
		radiusXl: radius.xl,
		radius2xl: radius["2xl"],
		desktop: desktop + "px",
		mobile: mobile + "px",
	};
	if (resolved.allowActions && theme.action && theme.actionInk) {
		rootValues.action = theme.action;
		rootValues.actionHover = deriveActionHover(theme.action, theme.actionInk);
		rootValues.actionInk = theme.actionInk;
	}

	const rootRules = [];
	appendRules(rootRules, rootValues, tokens);

	const nightRules = [];
	if (resolved.allowNight && theme.nightCanvas && theme.nightSurface && theme.nightInk && theme.nightLink) {
		const nightValues = {
			nightCanvas: theme.nightCanvas,
			nightSurface: theme.nightSurface,
			nightSunken: mixHex(theme.nightCanvas, "#000000", 0.25),
			nightBorder: hexToRgba(theme.nightInk, 0.18),
			nightBorderSubtle: hexToRgba(theme.nightInk, 0.1),
			nightInk: theme.nightInk,
			nightMuted: deriveNightMuted(theme.nightInk, theme.nightCanvas, theme.nightSurface),
			nightLink: theme.nightLink,
		};
		appendRules(nightRules, nightValues, tokens);
	}

	const nightBlock = nightRules.length ? resolved.nightSelector + "{" + nightRules.join("") + "}" : "";
	return "@media screen{:root:root{" + rootRules.join("") + "}" + nightBlock + "}";
}

// A same-site review link carries only approved token values and an optional public preview path.
export function previewPath(input, policy = defaultThemePolicy, page = "/") {
	const resolved = resolveThemePolicy(policy);
	const theme = readTheme(input, { policy: resolved });
	if (!theme) throw new Error("Invalid preview theme");
	const targetPage = normalizePreviewPath(page);
	if (!targetPage) throw new Error("Invalid preview page");
	const parts = [
		"v2",
		theme.canvas.slice(1),
		theme.surface.slice(1),
		theme.sunken.slice(1),
		theme.border.slice(1),
		theme.ink.slice(1),
		theme.muted.slice(1),
		theme.link.slice(1),
		theme.type,
		theme.typeScale,
		theme.headingWeight,
		theme.radius,
		theme.space,
	];
	if (resolved.allowActions && theme.action && theme.actionInk) {
		parts.push("a", theme.action.slice(1), theme.actionInk.slice(1));
	}
	if (resolved.allowNight && theme.nightCanvas && theme.nightSurface && theme.nightInk && theme.nightLink) {
		parts.push(
			"n",
			theme.nightCanvas.slice(1),
			theme.nightSurface.slice(1),
			theme.nightInk.slice(1),
			theme.nightLink.slice(1),
		);
	}
	const pageQuery = targetPage === "/" ? "" : "&previewPage=" + encodeURIComponent(targetPage);
	return "/_emdash/admin/plugins/model-studio/studio?studioPreview=" + parts.join("-") + pageQuery;
}

export function previewPageFromLink(value) {
	if (value === undefined || value === null || value === "") return "/";
	return normalizePreviewPath(value);
}

export function themeFromLink(value, { base, policy = defaultThemePolicy } = {}) {
	if (typeof value !== "string" || !value || value.length > 200 || !/^[a-z0-9-]+$/i.test(value)) return null;
	const resolved = resolveThemePolicy(policy);
	const parts = value.split("-");
	// Support legacy 5-part review links alongside v2 full-token links.
	if (parts.length === 5 && parts[0] !== "v2") {
		const [canvas, ink, link, type, space] = parts;
		return readTheme({ canvas: "#" + canvas, ink: "#" + ink, link: "#" + link, type, space }, { base, policy: resolved });
	}
	if (parts[0] !== "v2" || parts.length < 13) return null;
	const [
		,
		canvas,
		surface,
		sunken,
		border,
		ink,
		muted,
		link,
		type,
		typeScale,
		headingWeight,
		radius,
		space,
		...rest
	] = parts;
	const raw = {
		canvas: "#" + canvas,
		surface: "#" + surface,
		sunken: "#" + sunken,
		border: "#" + border,
		ink: "#" + ink,
		muted: "#" + muted,
		link: "#" + link,
		type,
		typeScale,
		headingWeight,
		radius,
		space,
	};
	let cursor = 0;
	let sawAction = false;
	let sawNight = false;
	while (cursor < rest.length) {
		const tag = rest[cursor];
		if (tag === "a" && !sawAction && cursor + 2 < rest.length) {
			if (!resolved.allowActions) return null;
			sawAction = true;
			raw.action = "#" + rest[cursor + 1];
			raw.actionInk = "#" + rest[cursor + 2];
			cursor += 3;
			continue;
		}
		if (tag === "n" && !sawNight && cursor + 4 < rest.length) {
			if (!resolved.allowNight) return null;
			sawNight = true;
			raw.nightCanvas = "#" + rest[cursor + 1];
			raw.nightSurface = "#" + rest[cursor + 2];
			raw.nightInk = "#" + rest[cursor + 3];
			raw.nightLink = "#" + rest[cursor + 4];
			cursor += 5;
			continue;
		}
		return null;
	}
	return readTheme(raw, { base, policy: resolved });
}
