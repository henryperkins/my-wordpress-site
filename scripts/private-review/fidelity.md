# Lakefront Digital acceptance review

**Release held.** The source for the original private review is
[`3b5b217`](https://github.com/henryperkins/my-wordpress-site/tree/3b5b21734df500d4eba39a554332ddb791ca470d).
The separate `review/lakefront-fidelity` branch is a proposal. Do not merge it
to `main` or refresh the private Worker during acceptance. A push to `main`
starts the production build.

## Which reference governs

Use the approved header and menu mockups for navigation, the illustrated review
for the Chicago cover, service drawings and lighthouse, and the October
[home handoff](../../LakefrontDigitalDesignSystem/templates/design_handoff_home_concept/README.md)
for hosting, consultation, the closing invitation and the footer. Compare the
unscaled original captures. Keep a record of the browser, viewport, pixel ratio,
scroll position, motion preference and input for every pair. Record the full
extent of any section that exceeds its reference frame.

## Implementation and owner decisions

| Area | Review build | Reason and acceptance needed |
| --- | --- | --- |
| Header | The section label, rule, 17px icon and button outline follow the mockups. The hit area stays at least 94 × 44px. | The header mockups take precedence where the earlier illustrated preview has a different toggle. Verify open, closed, keyboard and touch states. |
| Keyboard | The focus ring travels with Tab. The underline stays on the current section. A pointer can still move the line temporarily. | Preserve location while exploring another link. Owner decision required for the changed keyboard state. |
| Entrance | A stacked print starts still. Above 900px the boat takes 640ms, the wake 480ms and the compass ring 360ms. The day and night interaction remains available. | Reduce initial painting on phones. The shorter timing is a proposal. |
| Menu | Keep the 220ms panel opening and immediate removal from focus on dismissal. All links move with the panel. | Remove five separate row animations. Assess the opening on a real phone before accepting the change. |
| Shorter displays | At 741px and above, limit illustration size where the second action would fall below the screen. Preserve the short-screen copy-first layout. | Verify the smaller print at 360 × 741 and the unchanged print size at 390 × 844. |
| October sections | Use the handoff's line lengths and balance the closing copy. At 430px the full footer now fits the 382px frame with separate 44px targets. | Review the divider and link positions, browser text rendering and published content differences below. |

## Typography and phone spacing under review

Use **Site fonts** on the isolated CMS copy. Check that the loaded faces
are Manrope for headings and buttons and Source Sans 3 for paragraphs.
Keep the CMS choice editable. In WebKit at 360 × 741, both buttons fit
with Site fonts. The second ends at 715px, compared with 758px with
System sans on the same local build.

At 430px, compare the original 2× frames at their natural section heights.
The hosting, consultation, closing and footer frames are respectively
1060, 832, 512 and 382 CSS pixels high. Capture the full section as well
when its height differs. In WebKit hosting measures 1060.58px and rounds
to 1061px. Keep that row visible in the evidence. Fractional glyph widths
and native font rasterization can differ across browsers.

The footer now uses space within link targets instead of a second gap
between wrapped rows. Its height follows the links, type and available
width. At 430px its rule sits about 4px higher than in October. The extra
room keeps the targets separate. Check the full link list at 320px and
with enlarged text. The published contact address, Search link and
additional consultation sentence remain in place pending owner review.
These content differences can be reconciled independently of the layout.

Keep the illustrated first view at 390 × 844 with 20px side gutters, two
52px buttons and 12px between them. Compare the header and menu with
their own approved frames. None of these checks grants visual approval.

## CMS and assets

The homepage uses its existing first `lf_hero` block with `layout: wave`,
`photo: ripple` and no upload. `lfw-cover` is a presentation class. No schema
migration or change to that block is needed for this design. A different photo
or upload retains the photo treatment. Published links and text stay in EmDash.
Do not re-seed an existing database to reproduce the preview.

The local build uses the approved Latin Manrope and Source Sans 3 WOFF2 files.
Their licenses ship in [src/fonts](../../src/fonts). The six
`public/brand/lakefront-ripple-*.webp` exports come from the original review
package. They use its crop sources and quality setting for the Chicago print
only. Other bundled photos and uploads still use the normal responsive paths.

Model Studio can override the fonts. Compare **Site fonts** and the current
live choice on an isolated copy of the published settings first. A theme save
on production is a separate live change. Record the current values, review a
font-only change with the owner and avoid a full theme reset.

## Recheck without deployment

Use Node 24 and the pinned pnpm version. Use the [local setup](README.md#rebuild-locally)
in a new checkout for the CMS build. Run the following with the populated
loopback preview on port 4337. The seeded suite creates a separate local CMS.

```sh
pnpm typecheck
pnpm test
pnpm test:browser:seeded
node scripts/deploy-checked.mjs --check http://127.0.0.1:4337
PLAYWRIGHT_BASE_URL=http://127.0.0.1:4337 pnpm test:browser tests/browser/home-cover.spec.ts tests/browser/motion.spec.ts tests/browser/navigation.spec.ts
```

The private snapshot cannot exercise real CMS bindings. Check the published
blocks and menus against the CMS build separately. A passing browser suite
does not approve a visual difference.

## Release and recovery

1. Record independent decisions for visual fidelity, functional behavior,
   accessibility and performance. Include owner decisions on each deviation,
   Safari and VoiceOver on a physical iPhone, and the mobile menu's first
   opening. Obtain explicit release approval separately.
2. Before an authorized release, record the currently active production
   version and traffic allocation, routes, triggers and theme values. Verify
   rollback eligibility and identify any incompatible binding changes. Keep
   the private review and production version histories separate.
3. The checked pipeline uploads a version and checks six responses before
   routing traffic. It updates triggers **after** the traffic switch. A failed
   trigger step can leave the new version serving production. Inspect actual
   traffic and triggers even when the build reports failure.
4. If an authorized rollback is needed, restore the recorded version and
   traffic allocation in the production Worker's deployment history. Check
   triggers and routes separately. A Worker rollback cannot undo D1 changes,
   CMS publications or theme saves. Restore any separately authorized setting
   changes from the recorded values. Recheck the six routes, home, navigation,
   contact paths and cache state. Confirm which version serves traffic.

The local restoration drill checks snapshot substitution and isolation only.
It cannot prove that a future production rollback will be eligible or succeed.
