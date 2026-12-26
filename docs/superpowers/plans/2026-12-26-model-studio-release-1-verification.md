# Model Studio Release 1 verification

**26 December 2026 · Developer preview · Public release held**

[Design and acceptance criteria](../specs/2026-12-26-model-studio-release-1-design.md) · [Implementation plan](2026-12-26-model-studio-release-1.md) · [Installation and SDK guide](../../../plugins/emdash-studio/PLATFORM.md)

The preview is a local package for trusted native EmDash extensions. Its version is still `0.1.0`. The release owner must confirm the package identity, license and publication version. The owner requested a push to `feat/model-studio-release-1`. The branch stays separate from `main`. No infrastructure changed and no package or site was published.

## Decision record

- **SDK freeze.** The R1 contract baseline is [`8e62f43`](https://github.com/henryperkins/my-wordpress-site/tree/8e62f43bdbe583fa2dea3bd1d96d610222d9a403/plugins/emdash-studio). The review opened at milestone 3 and continued through adapter, distribution and browser verification. It covers `emdash-studio/sdk`, `/platform`, `/platform/admin`, `/client`, `/testing` and `/cloudflare`. The existing package root and `/admin` remain compatible. Preserve protocol 1 and the separate contract version for each ability. Breaking changes reopen the review.
- **Review fixes.** The progress review led to registration-time defaults and independent checks of the active and candidate models. The final branch review found six more issues. Eight unit tests and two browser scenarios reproduced them before the fixes. They cover delayed retirement after promotion, partial model discovery, a late catalog lookup, invalid inspectors, nullable fields and the FAQ request example.
- **Live qualification.** Two synthetic requests passed after the SDK freeze. The Studio REST test validated structured output. An independent request reached the existing `default` Gateway. The deployed binding and binding-based Gateway integration still need qualification.
- **Public release gate.** R1-11 and the three timed trials apply to publishing the package, not to merging (owner's decision, 26 December 2026). They require separate evidence. R1-09 and R1-17 are deferred. Neither is a prerequisite for shipping the rest. A passing control or a preview install cannot substitute for a live integration or an independent participant.

## Checks performed

`Local` means an isolated process or site using synthetic data. `Controlled` means an adapter with a recorded or synthetic transport. `Partial` means some live evidence is still missing. `Pending` marks an outstanding human trial. `Deferred` covers the two optional integrations. A row describes the evidence obtained, including any limits on what it establishes.

| Check | Evidence | Outcome and limits |
| --- | --- | --- |
| R1-01 | Local | One archive installed into two fresh projects outside the repository. Both built, resolved public entrypoints, loaded the compiled admin and ran the writing extension. Compared all 78 files across the three packages with both installations. |
| R1-02 | Pending | Count words returned four on both hosts. No independent installation time recorded. |
| R1-03 | Local | Registration rejected duplicates, unsupported definitions and invalid fixtures. Two instances had isolated catalogs. Invalid input and denied guards did not execute. Invalid output stayed on the server. |
| R1-04 | Local | Chromium and WebKit exercised Local, Example, Mock and a controlled Live flow. Covered keyboard and narrow layouts, dark and reduced-motion preferences, invalid JSON, cancellation, stale approvals, late results and clearing drafts. |
| R1-05 | Local | A disposable EmDash 1.8 instance compared HTTP, Playground and MCP. Only the declared tool appeared with consent enabled. Wrong token scopes, missing session protections, malformed input and calls after revocation failed. Both temporary tokens were revoked. |
| R1-06 | Controlled | Fixtures, offline validation, inspection and disabled services made zero inference calls. Covered bad fixtures, a separate fake, stale saves and unavailable providers without fallback. |
| R1-07 | Controlled | Binding and REST tests covered original and chat responses, named and direct schemas, both token fields, tuning, timeout, cancellation, rate limiting, truncation and refusal. Reconstructed approved requests were identical after restart with metadata disabled. Retirement blocked dispatch and revoked the original grants even after promotion in a second tab. Partial discovery retained a known cutoff when schema retrieval failed. |
| R1-08 | Controlled | Checked required Gateway options, disabled cache and log requests, optional metadata allowlist and rejection of REST plus Gateway. No direct fallback or raw diagnostics. Effective Cloudflare policy requires R1-11. |
| R1-09 | Deferred | No live HTML or image-processing test. No production Markdown action is supplied. |
| R1-10 | Local | Replayed serialized synthetic enabled and disabled settings through prior → preview → SDK opt-in → prior. Compared 45 previous routes, nine built-ins, six default tools, theme fragments and settings. Seeded site tests cover public pages, site-specific panels and consent separately. No production CMS snapshot was used. |
| R1-11 | Partial | Studio REST and a standalone Gateway request passed. The live binding and SDK Gateway route remain open. See the live qualification record below. |
| R1-12 | Controlled | Setup, test, activation, evidence expiry, failed replacement, stale revision, loss of access and disable/re-enable checked. Only the testing administrator can activate. |
| R1-13 | Controlled | Editor sees schema metadata without model fixtures or review details. A portable test converter requires a separate grant and whole-input confirmation for interactive use. Legacy and SDK policies remain separate. |
| R1-14 | Local | Installed the packaged FAQ plugin and writing extension separately. From each compiled admin, reviewed and displayed the controlled FAQ result in both clients with no MCP dependency. Checked browser imports and single dispatch. |
| R1-15 | Controlled | Changed default, notice and revision. Stale requests failed and a fresh review was required. Exercised disabled, denied and unavailable services, abandoned requests and independent registries. |
| R1-16 | Local | Deep-linked nested JSON, nullable type checks, indexed error paths, local validation with no requests, distinct execution and output errors and rejection by the server after a client pass. The copyable FAQ request passes input validation and excludes the current draft. |
| R1-17 | Deferred | No EmDash Actions adapter or compatibility claim. |
| R1-18 | Controlled | Shared handle tests cover A → B → A, late responses, account changes, nested edits, reused handles and cancellation. Both clients invalidate on edit. Server rejected a changed input without inference. One confirmed submit dispatched once. |
| R1-19 | Controlled | Changes to route, notice, destination, operator revision, tuning or execution profile invalidate affected evidence. Quota waits recheck identity and retirement. Operators must use a fresh revision on rollback. Silent dashboard changes cannot be detected. |
| R1-20 | Local | Catalog, omission-preserving Form and JSON, harness, HTTP, Playground, EmDash consent, MCP discovery and invocation checked. Strict nested values, output defaults, false, zero, arrays and omitted selectors survived. After registration a default source changed from 0 to 60. The same validator returned 0 even on MCP calls. Unstable getters failed registration. |
| R1-21 | Controlled | The separate example provider passed 19/19 published cases on each host. Inspection, error redaction, converter, quota denial, throw and timeout tested offline. No inference on blocked attempts. |
| R1-22 | Local | Disposable Node Admin, Editor and Author sessions checked actual private routes. An Editor read schemas and ran Count words. All FAQ modes and Connections were denied. Lowering access during a pending review stopped confirmation. Tested both token scopes and incompatible client versions. |
| R1-23 | Pending | Independently packaged FAQ proves integration mechanics. It cannot count as an original feature by a new developer. |
| R1-24 | Local | Both clean hosts reached Local and the control flow. Browser fixtures covered Cloudflare and Advanced. Inspection, mode changes and navigation do not authorize inference. |
| R1-25 | Controlled | Missing, aliased, invalid and replaced bindings, Search-only detection, limited REST credentials, malformed reports, Gateway requirements and stale replies tested. A late unlisted lookup could not evict the replacement catalog. An invalid or rejected inspector blocked testing without exposing provider errors. Conversion detection remains conditional. |
| R1-26 | Controlled | Approved profiles survived cold starts with discovery forced to throw. Exercise included bad settings, expiry, failed candidates, conflicting saves, disabled services and disconnect. A still-valid tested B remains activatable after A retires, with no additional test. An expired B cannot hide a usable A. |
| R1-27 | Pending | No independent live trial. The unbound protocol includes deployment, outside this authorization. A prebound run is a separate measurement. |

## Reproduce the local verification

Run from the repository root on Node 24.24.0 with pnpm 11.9.0. Use the version pinned in `package.json`. The seeded command creates a separate local site. Test submissions are intercepted. WebKit's keyboard search scenario can exceed the usual 30-second limit on this machine.

```sh
pnpm typecheck
pnpm test
node --test plugins/emdash-studio/tests/*.test.mjs
pnpm build
pnpm exec playwright test model-studio-platform.spec.mjs --timeout=60000 --workers=2
corepack pnpm test:browser:seeded --project=chromium --workers=3 --timeout=60000 --retries=1
corepack pnpm test:browser:seeded --project=webkit --workers=3 --timeout=60000 --retries=1
git diff --check
```

The root runner imports the Studio tests. Counts overlap. The browser launcher invokes the current Node executable with `npm_execpath`. When pnpm is installed as a native executable, use the pinned JavaScript CLI through Corepack for that command.

- **Repository** — 413 passed. The dedicated plugin run passed 238. Type checking reported zero errors, warnings or hints. Astro and the Spacefast entry built successfully with a Vite chunk-size warning.
- **Type contracts** — Compiled `tests/sdk-types.mts` in the plugin with TypeScript 6.0.3, `--strict --skipLibCheck --noEmit --target es2022 --module NodeNext --moduleResolution NodeNext --lib ES2022,DOM --ignoreConfig`. Used the same options plus `--allowJs --checkJs` for `examples/independent-converter.mjs`. Compiled the typed FAQ consumer against each installed package. Extracted and type-checked all six TypeScript examples in the guide, supplying an environment declaration and the form's field reader for host-specific code. Ran the offline examples.
- **Distribution** — Follow the guide in each clean project. Used Astro 7.4.14, EmDash 1.8.0, React 19.2.4 and Zod 4.6.7 with `@astrojs/node` 11.1.1 and SQLite, or `@astrojs/cloudflare` 14.4.10 with local D1 and R2. Projects used cached dependencies and newly packed local archives. No Lakefront aliases or site content. Checked both admin dependency graphs for missing files and server imports. Confirmed `site-intelligence-reviews.jsx` is present.
- **Compiled admin** — Sign in to a disposable development instance, load its compiled build on the same loopback host with the shared disposable database and session store, and test 1440 × 1060 and 390 × 844 views. Tested both builds in Chromium and WebKit. Count words returned four. Playground and FAQ drafts both displayed two validated synthetic answers. No horizontal overflow or browser console errors. For a cold check, restart each host with metadata methods set to throw and verify the already approved model still runs. No real binding, credentials or remote data are needed.
- **Regression** — The full-site suite exposed a pre-existing mismatch between Lakefront's approved first consultation duration and the private editorial reference. Confirmed on the baseline. Updated that reference and its two version assertions. The unit test accepts 30 minutes and still flags 45 minutes. No live content or seed changed.
- **Browser** — The final seeded runs passed 510 checks with no retries or failures. Chromium passed 258. WebKit passed 252 and skipped six browser-specific cases. Both browsers passed all 67 Studio cases. This includes all 16 focused platform cases. The WebKit development server logged three admin module import errors during startup. The affected pages recovered during the run. Neither compiled preview reproduced these errors.
- **Earlier attempts** — The unrelated Alex settings-delay focus assertion failed once in Chromium and then passed five isolated reruns. A combined run and two concurrent WebKit runs ended on SIGTERM. Only completed runs count toward the totals.
- **Rollback** — Use the source at `ea33d7e` as the previous version for the serialized replay. Compare both directions without changing live settings. Database-level disaster recovery, production consent and a production deployment remain outside these local checks.

## Live Cloudflare qualification

On 26 December 2026, after the SDK review, two of the three authorized synthetic submissions went to `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. Each client issued exactly one inference POST with no client retry. The earlier catalog preflight returned one page and 12 schemas. The Studio test repeated those bounded metadata reads. These reads do not count as inference. No CMS content, host approvals or credentials appear in the evidence.

| Route | Result | Evidence and limits |
| --- | --- | --- |
| Studio REST adapter · 13:55:34 UTC | Passed | A disposable Studio instance detected the connection, selected the model, reviewed and confirmed the fixed structured test. HTTP 200 in 805 ms. Studio validated `{ok:true}` in 811 ms including dispatch. Usage reported 60 input and 6 output tokens. The candidate became eligible for activation. No activation or write to site settings. Trace digest `9dc1bac51156`. |
| Existing `default` Gateway · 13:55:41 UTC | Passed separately | A separate [Gateway REST request](https://developers.cloudflare.com/ai-gateway/usage/rest-api/) to `/ai/v1/chat/completions` with `cf-aig-gateway-id: default` returned HTTP 200 in 608 ms, the exact expected answer, Gateway trace headers and `cf-aig-cache-status: MISS`. Trace digest `1f6536d51e90`. |
| Live Worker binding and SDK Gateway route | Unverified | Neither test Worker exposed a usable AI binding. No Worker upload, deployment or infrastructure change was authorized. The third submission was unused. Studio requires a binding with an existing non-default ID for its Gateway option. No live claim for either path. |

The Gateway existed before the request. Authentication, cache, retries and logging settings matched before and after. The client requested [one attempt](https://developers.cloudflare.com/ai-gateway/configuration/request-handling/), [cache bypass](https://developers.cloudflare.com/ai-gateway/features/caching/) and [no log or payload collection](https://developers.cloudflare.com/ai-gateway/observability/logging/). A cache miss and a successful response cannot prove the number of billable backend attempts, storage behavior or the absence of downstream exports. The durations measure individual responses, excluding discovery. They do not measure onboarding.

For a future R1-11 check, use a separately authorized test Worker running the reviewed SDK, first through the binding and then through a preconfigured named Gateway. Confirm request options and effective policy with the operator. Record only the date, model, route, status, validation outcome and sanitized trace.

## Independent trial protocol

Use the [observer guide](../../model-studio-trials/README.md), offline clock and synthetic provider for the relevant trial. The clock passed 20 simulated cases across Chromium and WebKit, including exact thresholds, incomplete evidence and the prebound reference. The local provider handled three classifications, rejected three stale confirmations and made zero network requests. No independent participant timings have been recorded.

Run on disposable sites. Record each attempt separately, including failures. The developer must work from the guide without help. Have an observer record step times, outcome, host and versions, prior setup, errors, any intervention and inference attempts. Keep credentials, account IDs, prompts, output and participant names out of the record. Report a separate prebound live run. Never count it toward R1-27.

| Target | Start | Stop |
| --- | --- | --- |
| R1-02 · ≤600 seconds | Running EmDash site before Studio installation | Count words shows four in Playground after restart |
| R1-27 · <300 seconds | First open on an installed Worker starter with no binding, prior approval or test | Two validated FAQs from a live Playground call. Include binding setup, deployment, discovery, model selection, test, activation, confirmation, retries and wait time. A normal pass uses two inferences. |
| R1-23 · <1,800 seconds | Give the brief and guide to a developer with their own plugin and a preapproved controlled provider | Their own new typed operation returns a validated result in their own UI after review. No prepared solution, copied FAQ, replacement credentials or new provider. |

Use wall-clock elapsed time for each threshold. Split the entire interval into active work, deployment wait, inference wait and other infrastructure wait. Count overlapping work once as active. Record failed or assisted runs separately. An automation, a self-test or an agreed target supplies no human timing evidence.
