// Only these slots and built-in font stacks can reach the stylesheet.
export const fonts = {
	site: { label: "Site fonts" },
	editorial: { label: "Serif headings", display: "Georgia, 'Times New Roman', serif" },
	reader: { label: "Serif body", body: "Georgia, 'Times New Roman', serif" },
	system: { label: "System sans", display: "system-ui, sans-serif", body: "system-ui, sans-serif" },
};
export const spacing = { compact: [72, 48], regular: [96, 64], generous: [120, 80] };
export const colors = { canvas: "Canvas", ink: "Text", link: "Links and labels" };
export const baseTheme = {
	canvas: "#f7faf9",
	ink: "#082a3a",
	link: "#075459",
	type: "site",
	space: "regular",
};
export const defaultTokens = {
	canvas: ["--surface-canvas"],
	ink: ["--text-body", "--text-strong"],
	link: ["--text-link", "--text-eyebrow"],
	display: ["--font-display"],
	body: ["--font-body"],
	desktop: ["--section-y"],
	mobile: ["--section-y-sm"],
};

export function readTheme(value) {
	const { canvas, ink, link, type, space } = value ?? {};
	if (
		![canvas, ink, link].every((v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) ||
		typeof type !== "string" ||
		!Object.hasOwn(fonts, type) ||
		typeof space !== "string" ||
		!Object.hasOwn(spacing, space)
	)
		return null;
	return { canvas, ink, link, type, space };
}

export function sameTheme(a, b) {
	if (!a || !b) return a === b;
	return (
		a.type === b.type &&
		a.space === b.space &&
		["canvas", "ink", "link"].every(
			(key) =>
				typeof a[key] === "string" &&
				typeof b[key] === "string" &&
				a[key].toLowerCase() === b[key].toLowerCase(),
		)
	);
}

function luminance(hex) {
	const rgb = hex
		.slice(1)
		.match(/../g)
		.map((pair) => parseInt(pair, 16) / 255)
		.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
	return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

// The existing page has white cards and dark text in addition to the new palette.
export function contrastProblem(theme) {
	if (!readTheme(theme)) return "Choose a valid palette, type style and spacing.";
	const background = luminance(theme.canvas);
	if (background < 0.8) return "Choose a lighter canvas to keep the site's dark labels readable.";
	for (const key of ["ink", "link"]) {
		if ((background + 0.05) / (luminance(theme[key]) + 0.05) < 4.5) {
			return "Darken “" + colors[key] + "” to reach 4.5:1 contrast on the canvas.";
		}
	}
	return null;
}

export function themeCSS(input, tokens = defaultTokens) {
	const theme = readTheme(input);
	if (!theme) return "";
	const [desktop, mobile] = spacing[theme.space];
	const values = {
		canvas: theme.canvas,
		ink: theme.ink,
		link: theme.link,
		display: fonts[theme.type].display,
		body: fonts[theme.type].body,
		desktop: desktop + "px",
		mobile: mobile + "px",
	};
	const rules = [];
	for (const [slot, value] of Object.entries(values)) {
		if (!value) continue;
		for (const key of tokens[slot] ?? []) {
			if (!/^--[a-zA-Z][\w-]*$/.test(key)) throw new Error("Invalid CSS variable name");
			rules.push(key + ":" + value + ";");
		}
	}
	return "@media screen{:root:root{" + rules.join("") + "}}";
}

// A same-site review link carries only the five approved token values.
export function previewPath(input) {
	const theme = readTheme(input);
	if (!theme) throw new Error("Invalid preview theme");
	const { canvas, ink, link, type, space } = theme;
	const value = [canvas.slice(1), ink.slice(1), link.slice(1), type, space].join("-");
	return "/_emdash/admin/plugins/model-studio/studio?studioPreview=" + value;
}

export function themeFromLink(value) {
	if (!value || value.length > 64) return null;
	const parts = value.split("-");
	if (parts.length !== 5) return null;
	const [canvas, ink, link, type, space] = parts;
	return readTheme({ canvas: "#" + canvas, ink: "#" + ink, link: "#" + link, type, space });
}
