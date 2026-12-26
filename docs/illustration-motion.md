# Illustrated homepage

The public homepage follows native scrolling. Visitors can open a simplified service cover from its compact drawing or follow the text link directly. EmDash edit mode keeps the original editable blocks. No CMS migration, stored preference or request parameter is required.

| `PUBLIC_LAKEFRONT_MOTION` at build time | Home page |
| --- | --- |
| Unset or `covers` | Scroll effects and optional controls on the four service drawings |
| `flow` | Scroll effects with the original service grid |
| `current` or an unrecognized value | The original timed lighthouse sweep and ordinary service links |

## Compact homepage spacing

The illustrated Chicago header removes up to 24 CSS pixels of vertical space on compact screens, with the original gaps restored as space allows. At 360 × 741 the skyline keeps its 169 px width. At 390 × 844 the original spacing already fits. Short screens with the copy above the drawing, desktop layouts and alternative CMS photos keep their earlier spacing. This works without JavaScript or motion.

## What to try

Scroll a little way down Chicago, switch to night and scroll back. The sailboat, its wake, clouds, gulls and compass follow distance. The switch still owns day and night. The existing wide-screen entrance and pointer response use their original transform animations. A panel hero, an uploaded photo, a different bundled photo or a later hero keeps its existing rendering.

On the way to the services grid, watch each drawing come together. The text link keeps its original destination. With covers enabled, activating the drawing opens an illustrated version of that same CMS card. Choose **All topics** or press Escape to return to the original button. The controls for previous and next replace the selected fragment in the same history entry. Back closes the sequence and Forward reopens it. Ordinary scrolling never writes to history.

| Direct fragment | Compact drawing | Expanded cover |
| --- | --- | --- |
| `/#cover-websites` | Stacked windows | [Browser and phone with a shared wave](../src/covers/cover-websites.svg) |
| `/#cover-wordpress` | Ring and gear | [Life ring with one check](../src/covers/cover-wordpress.svg) |
| `/#cover-apps` | Stacked tiles | [Code symbol on three layers](../src/covers/cover-apps.svg) |
| `/#cover-growth` | Chart glyph and steps | [Three rising bars and one arrow](../src/covers/cover-growth.svg) |

The [fragment IDs](../src/lib/home-motion.ts) follow the service glyph across a reorder and match the SVG filenames. The original website glyph is recognized too. Without scripts, fragments target the cards. A fresh cover link waits for the initial document fragment to resolve before focusing its heading. This protects keyboard focus if another module loads later. A missing title, missing destination, unfamiliar glyph, duplicate or change in count keeps the ordinary grid.

[RoutePrint](../src/components/RoutePrint.astro) supplies the compact drawings. Only the opener buttons are added on startup. The first open builds all four covers from the existing card text, destinations and assistant context. The opening transition moves the full plate from the compact drawing's bounds. The return transition moves the compact drawing back into place.

The coral arrow button follows the card’s direct service link. When the card opens Alex, the cover puts the card’s written fallback first and uses the outline phone button for Alex. On Growth, both routes carry the marketing selection. Opening a cover never loads the call controls. At 320 × 568 the two buttons keep their 52px targets with 8px between them. At 390 × 844 the gap is 12px.

Desktop sheets can overlap if every sheet fits below the header, the viewport is at least 1081 by 700 CSS pixels and the primary pointer is fine and supports hover. Cards unpin when their text needs more room or keyboard focus moves through the controls. Phones use solid color and normal flow. On short upright screens, the illustration and intervening space contract to keep the primary service action visible at 320 × 568. Text and buttons retain their size. Longer CMS copy can extend the page normally. The header, direct actions, hosting and consultation remain available throughout.

Each supplied SVG fills its square plate. Its nested symbol already includes the intended inset. [The cover builder](../src/scripts/service-covers.ts) preserves the paint order by placing the disc behind the 24 ticks and keeping the north pointer and symbol above them. The ticks have their own SVG surface (`.cover-dial`). Only this layer turns with scroll distance. The pointer, sun and service symbol stay upright.

On stacked WebKit layouts the sky, clouds, city and foreground occupy separate SVG surfaces. They reuse the original paths, retain the horizon marks above the compass and leave the wide entrance alone.

The harbor light and its reflection follow scrolling in both directions. The nine closing strokes start at the entering edge. Each dash uses the rendered path length because the SVG stretches independently in each direction.

## Runtime and accessibility

One passive scroll listener schedules at most one outstanding animation frame. Geometry is read on layout changes. Progress is clamped, and unchanged values skip DOM writes. No wheel, swipe, arrow or page key is consumed. Previous and next use native scrolling. The opening transition moves only the print. Reduced motion and forced colors disable scroll effects, flight and stacking. The original static illustrations and links work without JavaScript. The deck is not a modal and does not trap focus.

## Local verification

Use Node 24 and the pinned pnpm. Run this only in a separate checkout with disposable local data and `remoteBindings: false`. Leave the build variable unset for the default experience. The seeded browser tests create a temporary site. The focused motion tests expect a compiled local build with the site's four standard home cards and no external integrations.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm typecheck
corepack pnpm test
corepack pnpm exec playwright install chromium webkit firefox
corepack pnpm test:browser:seeded
corepack pnpm build
corepack pnpm preview --host 127.0.0.1 --port 4372
PLAYWRIGHT_BASE_URL=http://127.0.0.1:4372 corepack pnpm exec playwright test -c tests/motion/playwright.config.ts
```

Use the setup instructions in the README only for an empty local site. To test the original timed sweep, set `PUBLIC_LAKEFRONT_MOTION=current` in the shell for both the build and the browser tests, then run `pnpm test:browser motion.spec.ts` against that preview. Switching builds does not require a database reset. For a fair comparison match the typography, device scale, viewport, scroll position and lighting. The reference homepage uses System sans. Capture a phone's first menu opening in a fresh context. Run performance trials without other browser suites or builds competing for CPU.

Also check Safari on a physical iPhone, VoiceOver and a low-power device when available. The commands above run locally.
