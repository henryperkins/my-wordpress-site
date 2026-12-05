# Contact and Website Consultation audit follow-up

The November 23, 2026 production audit scored the two pages **14/20**. The repairs below were checked against a local production build with a disposable copy of the CMS database and simulated email.

## Draft for the Privacy Policy

> We use Google Tag Manager to manage scripts on our website. We serve it through Cloudflare on our own domain. When you visit, your browser connects to Google Tag Manager and may save an entry called `_gcl_ls` in local storage on your device.

The owner chose to keep the container. A fresh Chrome visit to the published contact page loaded the site’s `/ex7s/` script, contacted `www.googletagmanager.com` and wrote `_gcl_ls`. The draft is ready for review in EmDash. The published policy still has its existing wording.

## Findings and verification

| Audit item | Change and evidence |
| --- | --- |
| 1. Discarded enquiries | Native address autofill in Chrome 158 and Edge 159 filled the reply fields and left the new spam field empty on both forms. Each request reached its own Forms inbox before the browser received the thank-you response. Ordinary posts with JavaScript disabled also saved before confirmation on both routes. An injected D1 failure produced an enhanced error or an ordinary redirect to the failure page. Valid spam-check hits appeared once in **Archived**, with email suppressed. |
| 2. Microphone access | Public pages that host Alex allow same-origin microphone access. Both browsers captured simulated input on both routes. The approved recording notice appears before the call control, and denied permission offers a link back to the current form. Admin and API routes retain their restrictive policy. |
| 3. Submission progress | The submit button kept keyboard focus and showed “Sending…”. Its live status region contained “Sending your request…”. Repeated submission attempts produced one request while the response was held. The settled busy label measured 13.0:1 contrast in the light palette and 16.0:1 with the night tokens. |
| 4. Voice focus | A two-pixel system-colour outline appeared on the real vendor button when focused by keyboard. Focused and unfocused screenshots differed in both light and dark forced colours. |
| 5. Worker latency | Known tracking parameters now share an anonymous page cache key. Service presets, search and pagination keep their parameters. Private results and requests with credentials bypass the shared cache. Both routes emitted page and menu tags. The CMS purge path reached the entrypoint that owns the cache in local testing. |
| 6. Mobile header | At 390 and 1080 px the header made zero reads of its scroll width and zero reads of `document.fonts.ready`. Desktop overflow measurement still ran at 1081 and 1440 px. A long CMS menu switched to the collapsed layout. |
| 7. Tag Manager | The container remains enabled at Cloudflare. Its roughly 38% share of startup bytes is the production audit measurement. The proposed policy text appears above. |
| 8. Email recovery | Enhanced, offline and server-rendered delivery errors offer the email address from the CMS footer menu. Entered details remain available for retry. |
| 9. Contact choice focus | At 1280 × 620 px, forward and reverse Tab brought the entire first choice card into view, clear of the sticky header. |
| 10. Contact wording | Both choice groups now say “Optional”. “Choose a timeline” fit at 320 px. The renderer keeps separators and hyphenated words together in CMS descriptions. |
| 11. Contact sidebar | The booking link measured 44 px high. A leading desktop photo gets a responsive preload and the frame has a sunken background. At 320 and 390 px with 3× density, the browser selected the 800 px image. The published image service returned 99,533 bytes for that AVIF and 254,266 bytes for the former 1200 px candidate. |
| 12. Assets and theme | The first Cmd/Ctrl+K loads and opens search. The deferred vendor and site modules total about 24 kB gzipped. The favicon now has a one-week browser cache lifetime. CSS coverage found the service-example stylesheet in use on Services. Shared EmDash styles support editor-selected content blocks. The form and component tints use palette tokens. With a 24 px browser default, contact body text measured 25.5 px and the name field 24 px, with no horizontal overflow at 320 or 1440 px. |
| 13. Voice touch target | The loaded vendor call button measured 196 × 44 CSS px on coarse pointers at both 320 and 390 px. |

The five-minute fresh lifetime and one-day stale window were retained. A cold read-only production result-page sample took 1.45 s to first byte, including 315 ms of registry initialization. A warm sample took 0.36 s. Extending the stale window would leave cold submissions on the same path. The active audit-log plugin was retained.

Cloudflare keys Workers Cache entries by entrypoint and URL, and scopes tag purges to the calling entrypoint. The local runtime exercises URL selection, response headers and the CMS purge call. Edge hits, invalidation after a content edit and field timings require a deployed version. [Cache keys](https://developers.cloudflare.com/workers/cache/cache-keys/) · [Tag purges](https://developers.cloudflare.com/workers/cache/purge/) · [Local testing limits](https://developers.cloudflare.com/workers/cache/limitations/)

Typechecking and the production build passed. All 64 unit tests and 150 browser tests passed. Four WebKit cases were skipped because native address autofill, permission overrides and forced-colour palettes use Chromium-specific test controls.

Historical enquiry loss remains unknown. Production mailbox receipt and a consented end-to-end voice call remain unverified. The voice checks used simulated microphone input and loaded only the public widget assets and configuration. Screen-reader speech and physical-device touch were outside the local checks.

## Production release · November 23, 2026

Cloudflare routed 100% of production traffic to Worker version `64c63fa9-cbc6-45c7-86ff-0d69662dacf1` at 3:18 p.m. Chicago time. During the first production pass, both submit buttons exceeded their form columns at 320 px with a 32 px browser default. The consultation label and contact timeline prompt were visibly clipped. The final release lets the labels wrap and gives the native timeline control room for its longest option. The final local build passed typechecking, 64 unit tests and 151 browser tests. Five Chromium-specific cases were skipped in WebKit.

The production cache recheck exercised the deployed tag-purge operation on a single edge connection. Both enquiry pages went from HIT to MISS to HIT, and the cached Services control retained its original render. No CMS edit was needed for this check.

The combined production re-audit scored **19/20**. Chrome and Edge autofilled both forms without triggering the spam check, captured simulated microphone input with permission and offered the form when permission was denied. All production form submissions were intercepted. The two remaining findings cover cold Worker response times and the retained Tag Manager transfer of about 126 kB per visit. The published privacy text matched its pre-release capture. The disclosure above remains a draft.
