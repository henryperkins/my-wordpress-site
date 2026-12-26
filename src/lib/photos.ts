// Photos bundled with the theme (public/images). Blocks fall back to these when no photo is uploaded.
export interface BundledPhoto {
	src: string;
	alt: string;
	width: number;
	height: number;
	position?: string;
}

export const PHOTOS: Record<string, BundledPhoto> = {
	"shore": { src: "/images/shore.jpg", alt: "Aerial view of turquoise water breaking on a sandy shore", width: 1200, height: 1500, position: "50% 38%" },
	"window": { src: "/images/window.jpg", alt: "Person working on a laptop beside a window overlooking the water", width: 1600, height: 1067, position: "60% 50%" },
	"glass": { src: "/images/glass.jpg", alt: "Teal frosted glass texture", width: 1600, height: 1067 },
	"ripple": { src: "/images/ripple.jpg", alt: "Close-up of rippling turquoise water", width: 1600, height: 1067 },
	"dock": { src: "/images/dock.jpg", alt: "Laptop on a wooden dock beside the lake", width: 1600, height: 1067, position: "60% 50%" },
	"wave": { src: "/images/wave.jpg", alt: "A wave curling over clear water", width: 1600, height: 1067 },
	"aqua-tower": { src: "/images/aqua-tower.jpg", alt: "Aqua Tower's rippling balconies in Chicago", width: 444, height: 1023 },
	"loop-night": { src: "/images/loop-night.jpg", alt: "Chicago Loop towers lit at night above empty parking decks", width: 1800, height: 1125, position: "50% 40%" },
	"el-night": { src: "/images/el-night.jpg", alt: "Elevated train tracks curving between lit towers in the Chicago Loop at night", width: 1464, height: 1800, position: "50% 60%" },
	"willis-fog": { src: "/images/willis-fog.jpg", alt: "Willis Tower disappearing into low cloud at blue hour", width: 798, height: 1800, position: "50% 30%" },
	"brick-lane": { src: "/images/brick-lane.jpg", alt: "Red-brick townhouse lane in Chicago with a coral-red gate in the foreground", width: 1280, height: 1600, position: "50% 58%" },
	"alley-night": { src: "/images/alley-night.jpg", alt: "An empty Chicago alley under a dark teal sky", width: 1800, height: 1200, position: "60% 50%" },
	"alley-dusk": { src: "/images/alley-dusk.jpg", alt: "A Chicago service alley between brick buildings at dusk", width: 1800, height: 1800 },
	"on-page-example": { src: "/images/on-page-example.webp", alt: "Example for a bike repair page. The title tag says Bike repair in Chicago | Example Cycle Shop. The visible H1 says Bike repair in Chicago.", width: 1200, height: 630 },
};

export const photoFor = (key?: string | null, fallback = "shore"): BundledPhoto =>
	PHOTOS[key ?? ""] ?? PHOTOS[fallback] ?? PHOTOS.shore;

/** Use the worked example in place of the article's original bundled fallback. */
export const postPhotoKey = (slug: string | null, photo?: string | null): string =>
	slug === "on-page-optimization" && (!photo || photo === "window") ? "on-page-example" : photo || "window";

// The local Cloudflare simulator encodes AVIF on the CPU for every request. Keep local resizing
// responsive with WebP. At the edge, let Cloudflare negotiate the best format with the browser.
const format = import.meta.env.DEV ? "webp" : "auto";
const WIDTHS = [480, 640, 800, 1000, 1200, 1600, 2000];
// The water is part of the Chicago print. Use the original six WebP exports
// so edge format negotiation cannot change the colour or texture under the SVG.
export const lakePrintSrcset = WIDTHS.filter((width) => width <= PHOTOS.ripple.width)
	.map((width) => `/brand/lakefront-ripple-${width}.webp ${width}w`).join(", ");

const resized = (src: string, width: number) => `/cdn-cgi/image/width=${width},quality=75,format=${format},fit=scale-down,onerror=redirect${src}`;

/** Resized copies at the standard widths below the photo's own, plus one at its own width. */
export const srcsetFor = (photo: BundledPhoto, maxWidth = photo.width): string => {
	const largest = Math.min(photo.width, maxWidth);
	return [...WIDTHS.filter((width) => width < largest), largest].map((width) => `${resized(photo.src, width)} ${width}w`).join(", ");
};

// Match site.css: a 1200px container with clamp(20px, 4vw, 40px) padding.
const CONTAINER_WIDTH = "calc(min(100vw, 1200px) - clamp(40px, 8vw, 80px))";
const column = (fraction: number, gap: number) =>
	`calc((min(100vw, 1200px) - clamp(40px, 8vw, 80px) - ${gap}px) * ${fraction})`;

interface ImageSlot {
	media?: string;
	width: string;
	height?: string;
}

const stacked = (breakpoint: number, height: number): ImageSlot => ({
	media: `(max-width: ${breakpoint}px)`, width: CONTAINER_WIDTH, height: `${height}px`,
});
// Stacked, the About photo is a 4:5 portrait frame up to 400px wide.
const ABOUT_STACKED = `min(${CONTAINER_WIDTH}, 400px)`;
const FEATURED_COLUMN = column(0.5, 56);
const CARD_SINGLE = `calc(${CONTAINER_WIDTH} - 2px)`;
const CARD_DOUBLE = `calc(${column(0.5, 24)} - 2px)`;
const CARD_TRIPLE = `calc(${column(1 / 3, 48)} - 2px)`;

// Layout widths, stack breakpoints and photo heights come from site.css. Cards
// subtract their 1px borders; auto-fill changes columns at 624/948px of content.
const LAYOUTS = {
	hero: [stacked(900, 340), { width: column(0.54, 56), height: "clamp(420px, 44vw, 580px)" }],
	// The wave hero's photo spans the last two of its four tracks, to the page's right edge: half the view while the
	// copy and photo tracks share the space (to 1160px), then the 580px track plus the right-hand margin (50vw + 20px
	// from 1200px). It's as tall as the copy beside it, about 700px. Stacked, it's a full-width strip.
	lakePrint: [
		{ media: "(max-width: 600px)", width: "min(62vw, 25.63svh, 238px)" },
		{ media: "(max-width: 900px)", width: "298px" },
		{ width: "min(38vw, 480px)" },
	],
	heroWave: [
		{ media: "(max-width: 900px)", width: "100vw", height: "clamp(200px, 46vw, 340px)" },
		{ width: "max(50vw, min(100vw - 580px, 50vw + 20px))", height: "700px" },
	],
	about: [{ media: "(max-width: 960px)", width: ABOUT_STACKED, height: `calc(${ABOUT_STACKED} * 1.25)` }, { width: column(0.45, 64), height: "560px" }],
	split: [{ media: "(max-width: 600px)", width: CONTAINER_WIDTH, height: "200px" }, stacked(960, 260), { width: column(0.5, 64), height: "500px" }],
	service: [stacked(900, 280), { width: column(1 / 2.05, 56), height: "520px" }],
	product: [stacked(900, 240), { width: column(0.5, 56), height: "600px" }],
	aside: [{ width: `min(${CONTAINER_WIDTH}, 720px)`, height: "180px" }],
	featured: [
		{ media: "(max-width: 973.913043px)", width: CONTAINER_WIDTH, height: `calc(${CONTAINER_WIDTH} * 0.75)` },
		{ width: FEATURED_COLUMN, height: `calc(${FEATURED_COLUMN} * 0.75)` },
	],
	postPair: [
		{ media: "(max-width: 678.260869px)", width: CARD_SINGLE, height: `calc(${CARD_SINGLE} * ${9 / 16})` },
		{ width: CARD_DOUBLE, height: `calc(${CARD_DOUBLE} * ${9 / 16})` },
	],
	card: [
		{ media: "(max-width: 678.260869px)", width: CARD_SINGLE, height: `calc(${CARD_SINGLE} * ${2 / 3})` },
		{ media: "(max-width: 1027.999999px)", width: CARD_DOUBLE, height: `calc(${CARD_DOUBLE} * ${2 / 3})` },
		{ width: CARD_TRIPLE, height: `calc(${CARD_TRIPLE} * ${2 / 3})` },
	],
	article: [{ width: CONTAINER_WIDTH, height: `max(260px, calc(${CONTAINER_WIDTH} * ${9 / 21}))` }],
	// The band has a 380px minimum; longer CMS copy may make its crop taller. On phones its photo is a strip above the copy.
	band: [{ media: "(max-width: 700px)", width: CONTAINER_WIDTH, height: "clamp(170px, 50vw, 260px)" }, { width: CONTAINER_WIDTH, height: "380px" }],
	container: [{ width: CONTAINER_WIDTH }],
	viewport: [{ width: "100vw" }],
} satisfies Record<string, ImageSlot[]>;

export type PhotoLayout = keyof typeof LAYOUTS;

/**
 * Select enough source detail for object-fit: cover in both dimensions. A tall
 * panel with a landscape photo may need more pixels than its CSS width alone.
 * Missing CMS dimensions retain accurate slot widths without guessing a ratio.
 */
export const sizesFor = (layout: PhotoLayout, source?: { width?: number; height?: number }): string => {
	const ratio = source?.width && source?.height && Number.isFinite(source.width) && Number.isFinite(source.height)
		&& source.width > 0 && source.height > 0 ? source.width / source.height : undefined;
	const slots: ImageSlot[] = LAYOUTS[layout];
	return slots.map(({ media, width, height }) => {
		const size = ratio && height ? `max(${width}, calc(${height} * ${ratio}))` : width;
		return media ? `${media} ${size}` : size;
	}).join(", ");
};

/** Full-bleed sizing for native image callers. */
export const SIZES = {
	viewport: sizesFor("viewport"),
};
