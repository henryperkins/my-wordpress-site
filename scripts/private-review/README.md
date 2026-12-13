# Lakefront Digital private review

The existing private Worker serves the original review at `3b5b217`. This branch carries a
[separate implementation for acceptance review](fidelity.md). Building it locally leaves the
hosted comparison, CMS and production site unchanged.

The review lives at [lakefront-review.lfd.workers.dev](https://lakefront-review.lfd.workers.dev/). [The comparison](https://lakefront-review.lfd.workers.dev/review) holds the phone and desktop screenshots and a three-step walkthrough. Cloudflare Access accepts a one-time PIN for the single owner address on its application policy. The site has no public aliases.

## What runs here

The private Worker serves a point-in-time copy of the illustrated homepage and the four destination layouts rendered by the project’s production Astro build. The updated header runs across these pages, the legal pages, search and the comparison. A fresh local EmDash site supplies published pages, menus and branding. The builder takes the current legal sections from the public pages, strips their scripts and uses the project’s legal navigation code. Only the selected pages, the comparison, search and their referenced resources are packed. The blog, CMS, admin routes and customer records are absent.

[Try the skyline](https://lakefront-review.lfd.workers.dev/) with a pointer, a tap or the keyboard. Switching between day and night changes the artwork only. The [motion walkthrough](https://lakefront-review.lfd.workers.dev/review#motion) includes a night screenshot. With reduced motion enabled the view changes immediately and the compass, service illustrations and lighthouse stay still.

[Open Growth](https://lakefront-review.lfd.workers.dev/services#growth) to check the section underline. Move the pointer or tab along the header to move the line. On a phone, open **Menu** to see the active section and the two contact links. Press Escape to close the panel without losing your place. Choosing SEO in the service tabs restores the Services page marker.

Ordinary and JavaScript form submissions use the project’s enquiry validator. A checked **Test a failed submission** box returns the entered values to the same browser for a retry. A successful test acknowledges the request without storing it or sending mail. The Alex buttons simulate a call and calendar choice. Phone and email links explain the simulation. Search runs against the bundled page summaries. There is no background synchronization.

Cloudflare Access protects the exact hostname. The Worker independently checks the signed Access assertion against the configured issuer, audience and signing keys. The only outbound Worker fetch retrieves public keys from that issuer. The browser’s content policy confines resources and forms to the review origin and disables microphone access. All responses opt out of indexing and caching.

## Rebuild locally

Use the pinned pnpm version and an isolated checkout with an empty local database. Keep any populated database in its original checkout. Local Astro bindings stay local. The capture uses anonymous GET requests, blocks third-party calls and compares text, menus, links, branding and image sources on the five primary pages.

```sh
pnpm install --frozen-lockfile
pnpm exec emdash seed seed/seed.json --validate
pnpm typecheck
pnpm test
pnpm build
pnpm dev --host 127.0.0.1 --port 4336
curl --fail --silent --output /dev/null http://127.0.0.1:4336/_emdash/api/setup/dev-bypass
curl --fail --silent --output /dev/null http://127.0.0.1:4336/
pnpm exec astro dev stop
pnpm preview --host 127.0.0.1 --port 4337
node scripts/private-review/capture.mjs
node scripts/private-review/build.mjs
node scripts/private-review/local.mjs
pnpm exec astro preview stop
```

The capture directory is `.wrangler/private-review-captures`. The only deployment artifact is `.wrangler/private-review/worker.mjs`. The local harness uses temporary signing keys and a mock issuer in workerd. To exercise the full UI, start `node scripts/private-review/local.mjs --serve` and run `node scripts/private-review/check.mjs` in a second terminal. Set `REVIEW_SHOTS` to an empty output directory to capture screenshots. Stop the loopback test process with Ctrl+C. The separate `pnpm test:browser:seeded --timeout=90000` suite provisions disposable sample content for archive and admin checks.

## Keep the review isolated

The live marketing Worker and shared branch previews are separate. Refresh only the dedicated `lakefront-review` Worker with the single verified ES module. The root deploy workflow targets the marketing site. This review uses compatibility date `2026-02-24` and three public configuration values.

| Name | Source |
| --- | --- |
| `REVIEW_HOST` | Exact protected hostname |
| `ACCESS_ISSUER` | HTTPS origin of the account’s Access team domain |
| `ACCESS_AUD` | Audience tag for this Access application |

Keep the owner-only policy in place before enabling the hostname. Leave version preview URLs off. No database, mail, storage, analytics, AI, vendor credentials or schedules are required. Compare the downloaded module’s SHA-256 with the tested file. Run `node scripts/private-review/verify-access.mjs` to check the email prompt in clean phone and desktop sessions without requesting a PIN. The owner completes the real sign-in.

To retire this review, turn off its workers.dev hostname and verify it no longer serves pages before removing the review-specific Access application. Leave production and the shared preview resources alone.

[Cloudflare’s Worker Access guide](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) · [Worker Preview resource isolation](https://developers.cloudflare.com/workers/previews/resources/)
