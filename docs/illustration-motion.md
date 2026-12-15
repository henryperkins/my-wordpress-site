# Illustrated homepage experiment

Scroll effects and service covers are off by default. There is no CMS migration, route change, stored preference or request parameter. A build variable selects a design for one isolated Worker.

| `PUBLIC_LAKEFRONT_MOTION` | Home page |
| --- | --- |
| Unset or unrecognized | The original timed lighthouse sweep and ordinary service links |
| `flow` | Scroll the existing artwork. Keep the ordinary service grid. |
| `covers` | Flow with a second action on each of the four service drawings |

The two illustrated builds render on `/` outside EmDash edit mode. The experiment adds no comparison controls to the site. The preview bar, film controls and offline link handling belong to the separate review files.

## Compact homepage spacing

All three branch builds use the selected tighter spacing around the illustrated Chicago header. It removes up to 24 CSS pixels of vertical space on compact screens, with the original gaps restored as space allows. At 360 × 741 the skyline keeps its 169 px width. At 390 × 844 the original spacing already fits. Short screens with the copy above the drawing, desktop layouts and alternative CMS photos keep their earlier spacing. This works without JavaScript or motion.

## What to try

Scroll a little way down Chicago, switch to night and scroll back. The sailboat, its wake, clouds, gulls and compass follow distance. The switch still owns day and night. The existing wide-screen entrance and pointer response use their original transform animations. A panel hero, an uploaded photo, a different bundled photo or a later hero keeps its existing rendering.

On the way to the services grid, watch each drawing come together. The text link keeps its original destination. With covers enabled, activating the drawing opens an illustrated version of that same CMS card. All four or Escape returns to the original button. The controls for previous and next replace the selected fragment in the same history entry. Back closes the sequence and Forward reopens it. Ordinary scrolling never writes to history.

| Direct fragment | Drawing |
| --- | --- |
| `/#cover-websites` | Website windows |
| `/#cover-wordpress` | Hosting ring |
| `/#cover-apps` | App layers |
| `/#cover-growth` | Growth chart |

The IDs follow the service glyph across a reorder. The original website glyph is recognized too. Without scripts, fragments target the cards. A fresh cover link waits for the initial document fragment to resolve before focusing its heading. This protects keyboard focus if another module loads later. A missing title, missing destination, unfamiliar glyph, duplicate or change in count keeps the ordinary grid. The expanded views read the existing links and text and reuse the same drawing. Only the opener buttons are added on startup. The four large views are built on demand.

Desktop sheets can overlap if every sheet fits below the header, the viewport is at least 1081 by 700 CSS pixels and the primary pointer is fine and supports hover. Cards unpin when their text needs more room or keyboard focus moves through the controls. Phones use solid color and normal flow. On short upright screens, the illustration and intervening space contract to keep the primary service action visible at 320 × 568. Text and buttons retain their size. Longer CMS copy can extend the page normally. The header, direct actions, hosting and consultation remain available throughout.

The dial has its own SVG so its ticks can rotate without repainting the illustration and chart. On stacked WebKit layouts the sky, clouds, city and foreground occupy separate SVG surfaces. They reuse the original paths, retain the horizon marks above the compass and leave the wide entrance alone.

The harbor light and its reflection track the scroll instead of playing a second timed sweep. The nine closing strokes start at the entering edge. Each dash uses the rendered path length because the SVG stretches independently in each direction.

## Runtime and accessibility

One passive scroll listener schedules at most one outstanding animation frame. Geometry is read on layout changes. Progress is clamped, and unchanged values skip DOM writes. No wheel, swipe, arrow or page key is consumed. Previous and next use native scrolling. The opening transition moves only the print. Reduced motion and forced colors disable scroll effects, flight and stacking. The original static illustrations and links work without JavaScript. The deck is not a modal and does not trap focus.

## Local verification

Use Node 24 and the pinned pnpm. Run this only in a separate checkout with disposable local data and `remoteBindings: false`. Set the variable in that checkout's ignored `.env.local` before starting Astro or building. The full project suite creates its own temporary site with the default experience. The new suite expects a populated local build with `covers`, the site's four standard home cards, and no external integrations.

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

Use the setup instructions in the README only for an empty local site. Switching among the three builds does not require a reset. For a fair comparison match the typography, device scale, viewport, scroll position and lighting. The reference homepage uses System sans. Capture a phone's first menu opening in a fresh context. Run performance trials without other browser suites or builds competing for CPU.

Physical iPhone Safari, VoiceOver and a low-power device remain important before release. No deployment is part of these checks.
