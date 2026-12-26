# Enquiry spam protection and conversion-measurement safeguards

**Codex implementation specification · 18 December 2026**

**Released on 18 December 2026** in `9fe3112`. The instructions below not to push, deploy or enable anything applied only to that work.

This specification records the incident and design. It does not authorize a deployment, a live CMS edit, an inbox change, a provider change, or any change to production data by itself. The reviewed checkout was `836fec1` (18 December 2026); treat the deployed Worker, EmDash database, published CMS revisions and dashboard settings as separate facts to verify before any release. Implementation and local verification are complete on branch `enquiry-spam-guard`, with the read-only preflight findings and owner-approved release gates recorded below. Do not apply `seed/seed.json` to a populated site.

## 1. Evidence reviewed

Read-only review of Gmail thread `1a2842ae2505cd76` on 18 December 2026. The spam links were not opened, fetched or unfurled.

The thread contains five notifications from `Website enquiry <website@lakefrontdigital.io>` to `henry@lakefrontdigital.io`, all shown as **Thu, 17 December 2026, 7:22 AM**. All five have the same subject, `Project enquiry: StephenPoise`, the same reply-to address `StephenPoise <mcqueenm80@yahoo.com>`, and the same page, `https://lakefrontdigital.io/contact`. No message is a consultation request, no message has an attachment, and there are no replies from Henry in the thread.

| Message | Legacy message id | Timeline shown | Notes shown |
| --- | --- | --- | --- |
| 1 | `1a2842ae2505cd76` | In 3–6 months | ALL-CAPS promotional sentence with a money figure and one link |
| 2 | `1a2842af445be5c4` | Just exploring | None |
| 3 | `1a2842afb3836cee` | In 1–3 months | None |
| 4 | `1a2842b0a802e88e` | In 1–3 months | Same promotional sentence with one link |
| 5 | `1a2842b23d048c52` | In 3–6 months | None |

No phone, website, needs or platform fields appear in the notification bodies. The five submissions have the same name and email, arrive in one burst, rotate valid timeline choices, and two carry the same link-bearing note. They passed the existing `lf_check` honeypot and field validation. The current endpoint gives every distinct token-and-payload pair its own submission id, so this pattern creates five records and five notifications.

The exact live link is deliberately omitted here and must not be copied into source, tests, logs or documentation. Regression fixtures must use a synthetic `.invalid` URL with the same shape.

### What the current checkout does

- `parseEnquiry` (`src/lib/enquiry-data.ts`) only flags the `lf_check` honeypot. It does not score content or detect a burst across tokens.
- `deliverEnquiry` (`src/lib/enquiry-inbox.ts`) archives and suppresses a honeypot hit without email or conversion counts. Every other valid insert is saved and emailed.
- `enquirySubmissionId` hashes the token and the full payload. A fresh token, or a changed timeline/note with the same token, creates a new submission identity. Existing idempotency only covers a retry of the same token and payload.
- When measurement is enabled, a non-honeypot insert records `form_saved` or `review_saved` at insert time, before the email is attempted. `alert_failed` is recorded only for a genuine send failure. Direct Alex submissions use an object token and are excluded from counts.
- The repository contains optional measurement code; production state was verified read-only on 18 December 2026. `PUBLIC_LAKEFRONT_METRICS=baseline` is active in production and `lf_enquiry_daily` exists. Both the 2026-12-16 and 2026-12-17 Chicago-day `/contact` `form_saved` rows show 5 counts. The Forms inbox shows those ten counts come from two five-submission spam bursts at 2026-12-17 03:16Z (Chicago 2026-12-16) and 2026-12-17 13:22Z (Chicago 2026-12-17); the Gmail thread above is the 13:22Z burst. A separate `consultation` `form_saved` count of 1 on 2026-12-17 is not part of the spam bursts. The aggregate table cannot identify individual spam after the fact; annotate the two dates in reporting notes rather than silently rewriting production totals.

## 2. Goals and non-goals

### Goals

1. Stop the observed pattern: repeated public submissions from the same sender to the same form in a short burst, and link-bearing promotional notes, without sending a notification for every request.
2. Keep both public enquiry workflows intact: `/contact` (Project enquiries) and `/consultation` (Website Consultation), with and without JavaScript, JSON and 303 responses, validation, private draft recovery, retry tokens, both Forms inboxes and the existing owner notification.
3. Keep Alex intact: direct `submit_enquiry` intake, `/api/alex/enquiry`, booking routes, the click-to-review written handoff, prefill and reviewed-form saves must behave as they do now. Alex must not receive a CAPTCHA, new field, extra confirmation or new failure mode.
4. Keep spam, held records, retries and direct Alex outcomes out of conversion counts. A held submission is still recoverable from Forms **Archived** for owner review.
5. Use low-friction, server-side protection that works without JavaScript and without collecting visitor IP, user agent, referer or country.
6. Make the change local, reviewable, testable and reversible without a D1 schema migration or new Cloudflare binding.

### Non-goals and rejected defaults

- Do not add a mandatory Turnstile/CAPTCHA or any third-party challenge to the public forms. It adds third-party loading, privacy disclosure, accessibility and no-JavaScript work for every genuine visitor and is unnecessary for the observed pattern.
- Do not add new visible fields, change required fields, change form copy, add a new endpoint, or require JavaScript to submit.
- Do not hard-code a blocklist for the observed sender address, spam domain, exact spam phrase or a particular TLD. Fixtures must be synthetic.
- Do not fetch, preview, unfurl or visit links in submissions. No external request is made by the guard.
- Do not add IP/UA/referer/country collection. The existing Forms metadata must remain `null` for those values.
- Do not delete existing spam records automatically, restore a whole database, change Forms retention settings, or edit live EmDash data, Alex, Cal.com or ElevenLabs settings.
- Do not enable measurement, create `lf_enquiry_daily`, or change the published privacy policy as part of this code change. Privacy review is a separate release gate.
- Do not push to `main` (Workers Builds deploys every push to `main`), run `pnpm deploy`, send real email, or test against production.

## 3. Design

### 3.1 Keep the existing first layer

Keep `lf_check` exactly as it is: a hidden text field, `aria-hidden` wrapper, `tabindex="-1"`, `autocomplete="off"`, ignored on validation errors and archived/suppressed when filled. Continue ignoring the legacy `company_site` field. Keep the existing required fields, limits, normalization, validation messages, draft recovery and response shapes.

### 3.2 Add a pure content screen

Create `src/lib/enquiry-spam.ts` with deterministic, side-effect-free scoring over the already normalized `Enquiry`. Only inspect `notes`; the `website` field is an expected URL and must not count as a link signal. Never log or return the note text.

Default constants:

```ts
export const ENQUIRY_GUARD_WINDOW_MS = 10 * 60_000;
export const ENQUIRY_GUARD_MAX_PER_SENDER = 1;
export const ENQUIRY_GUARD_COLLECTION = "enquiry_guards";
export const ENQUIRY_CONTENT_HOLD_SCORE = 3;
export const ENQUIRY_GUARD_RETENTION_MS = 24 * 60 * 60_000;
```

`assessPublicEnquiryContent(enquiry)` returns `{ held: boolean; score: number; signals: string[] }`:

- **Links:** count URLs in `notes` matching `https?://` or `www.` (case-insensitive; stop at whitespace/quotes). One link scores **1**; two or more links score **3** total.
- **Shouting:** consider words containing at least two letters. If there are at least five such words and at least 60% of them are ALL-CAPS words of at least three letters (or the alphabetic characters are at least 60% uppercase), score **2**.
- **Money promise:** score **1** when `notes` contains a dollar/USD amount with a recurring term such as `per month`, `per week`, `per day`, `per year`, `/month`, `/week` or `million`, or an amount paired with income/promotional wording such as `earn`, `income`, `profit`, `guaranteed`, `act now`, `limited time` or `work from home`.
- `held` is `score >= ENQUIRY_CONTENT_HOLD_SCORE`.

This catches the observed shape (one link + shouting + recurring money figure = 4; one link + shouting = 3; two links = 3) while allowing ordinary notes:

- one ordinary URL with mixed-case prose: score 1, not held;
- a budget such as “$5,000 per month” with no link: score 1, not held;
- one URL plus a budget: score 2, not held;
- a short ALL-CAPS word such as “ASAP”: score 2 at most (fewer than five words), not held;
- a URL in the `website` field: not counted.

Do not add domain reputation lookups, DNS calls, network access or stored content.

### 3.3 Add an atomic per-sender burst quota

Use a small document collection in the existing EmDash plugin storage table via `PluginStorageRepository`, not a new D1 table or binding. Add to `EnquiryInbox`:

```ts
export interface EnquiryGuardEntry { id: string; at: number }
export interface EnquiryGuard { entries: EnquiryGuardEntry[] }
export type EnquiryGuardStorage = Pick<StorageCollection<EnquiryGuard>, "getVersioned" | "compareAndSet">;
export interface EnquiryInbox {
  forms: Pick<StorageCollection<FormDefinition>, "getVersioned" | "compareAndSet">;
  submissions: Pick<StorageCollection<StoredEnquiry>, "getVersioned" | "compareAndSet" | "count">;
  guards?: EnquiryGuardStorage;
  send: (enquiry: Enquiry) => Promise<void>;
  logError?: (message: string) => void;
  now?: () => number;
}
```

In `openEnquiryInbox`, construct:

```ts
guards: new PluginStorageRepository<EnquiryGuard>(db, ENQUIRY_PLUGIN_ID, ENQUIRY_GUARD_COLLECTION, []),
```

The collection is separate from `forms` and `submissions`, so it does not appear in Forms admin lists, exports or submission counts. No plugin storage declaration or migration is needed; keep the plugin capability list unchanged (`email:send` only).

Guard key and record rules:

- Normalize the sender key as `email.trim().toLowerCase()` plus the resolved form id (`lakefront-project-enquiry` or `lakefront-website-consultation`). Do not strip plus aliases or dots; that could conflate genuine users. Different forms remain independent so a visitor can still send a project enquiry and a consultation request separately.
- Hash `["enquiry-guard-v1", normalizedEmail, formId]` with SHA-256 to a hex id prefixed `enquiry-guard:`. The stored key and value contain no raw email, name, notes or link. Entries store only the existing opaque submission id and a numeric timestamp.
- `claimPublicEnquirySlot(guards, { id: submissionId, key, now })` reads the record, prunes entries with `at <= now - ENQUIRY_GUARD_WINDOW_MS`, and then:
  1. If an entry already has `id === submissionId`, return `"allow"` without appending. This preserves retries after a transient insert failure and concurrent retries of the same request.
  2. If the remaining entries count is at least `ENQUIRY_GUARD_MAX_PER_SENDER`, return `"hold"`.
  3. Otherwise append `{ id: submissionId, at: now }` and write with `compareAndSet`, retrying on revision conflicts up to five attempts. Cap the stored array defensively (for example 20 entries).
- If the guard is absent, throws, or exhausts its conflict retries, log only `[enquiry] spam guard unavailable` and **fail open**: continue with honeypot and content screening so a guard outage never loses a genuine lead. Never log contact details, links or database errors.
- A held quota request is not appended (the existing entries already fill the window). A content-held first request still claims its slot: this ensures a burst whose first message looks spammy cannot let a later clean-looking message through. Honeypot hits bypass the quota entirely so an autofill false positive on the trap cannot consume a genuine sender’s slot.
- Add `expireEnquiryGuards(db, scheduledTime)` to delete guard rows older than `ENQUIRY_GUARD_RETENTION_MS` from `_plugin_storage` where `plugin_id = 'emdash-forms' AND collection = 'enquiry_guards'`. Call it from the existing hourly branch in `src/worker.ts` alongside `expireCounts`, catching and logging `[enquiry] guard cleanup unavailable` without details. Lazy overwrite on the next claim also prunes expired entries.

### 3.4 Integrate screening into delivery

Keep the public route calling `parseEnquiry` and `deliverEnquiry` with the same arguments. Put the classification inside `deliverEnquiry` so every public path gets it, while direct Alex is distinguished by its existing object token:

1. Keep the form-active check, `enquirySubmissionId`, existing-record lookup, CAS insert/retry and delivery state machine unchanged.
2. Treat `typeof token === "string"` as a public web submission. Treat the `{ alexConversationId }` object token as direct Alex and bypass both content screening and quota entirely.
3. For a new public submission (no existing record for its id), compute once per invocation:
   - `honeypotHeld = suspectedSpam` (the existing route argument).
   - If `honeypotHeld`, skip content and quota; `held = true`.
   - Otherwise compute `contentHeld = assessPublicEnquiryContent(enquiry).held`; claim one quota slot (also when `contentHeld` is true, as above); combine `held = honeypotHeld || contentHeld || quotaHeld`.
4. Do not claim a quota slot for an existing submission id; retries and duplicate POSTs must reuse the existing record and must not become held. Do not re-run the guard after a CAS insert conflict loops to an existing record. If a new insert throws after a slot was claimed, leave the entry; a same-id retry is still allowed by rule 1 and other senders are unaffected.
5. Use `held` wherever `suspectedSpam` currently controls the new record: `status: "archived"`, `deliveryState: "suppressed"`, `data.email_notification: "Suppressed (spam check)"`, no `inbox.send`, return the id before sending. Keep the existing response to the visitor: enhanced forms receive `{ ok: true }`, ordinary posts receive the 303 `?enquiry=sent#...` redirect. Do not reveal whether a submission was held.
6. Preserve the Forms submission counter update and existing triage/revision fencing. Preserve `meta` nulls.

### 3.5 Conversion-measurement safeguards

- Compute `measure` only when `inserted && !held && typeof token === "string" && count` is present. A honeypot, content-held or quota-held submission must never call `recordOutcome` with `form_saved`, `review_saved` or `alert_failed`, even if `lf_measure=form` or `lf_measure=review` was posted.
- Keep `reviewed` selection unchanged for genuine public forms: a genuine browser submission after Alex prefill records `review_saved` once; a held submission with a forged or legitimate `review` marker records nothing. Direct Alex never records any counter.
- Keep `alert_failed` only on the genuine send-failure path; held submissions return before `inbox.send`. Keep existing retry behavior: a failed genuine notification can be retried with the same token without a second `form_saved`; `alert_failed` still records only the first failure per submitted record as today.
- Do not add new event types, columns, raw logs, cookies or local storage. Keep the existing `lf_measure` allowlist (`form` / `review`), `pageMeasurement`, `excluded` checks (signed-in, preview, QA, DNT, GPC, Authorization, cookies) and counter failure isolation unchanged.
- Keep `scripts/measurement/schema.sql` and `report.sql` behavior unchanged. Update comments/docs to state that held/archived records are excluded and that an aggregate table cannot identify individual spam after the fact.
- Release/reporting rule: before enabling or reporting measurement, verify the actual production `PUBLIC_LAKEFRONT_METRICS` value, `lf_enquiry_daily` existence and the published privacy policy. Read-only preflight found `PUBLIC_LAKEFRONT_METRICS=baseline` active and the `/contact` `form_saved` rows of 5 each on Chicago 2026-12-16 and 2026-12-17 coming from the two spam bursts above (plus a separate consultation count of 1 on 2026-12-17). Annotate the period in reporting notes rather than silently rewriting production totals or inferring conversions from the aggregate table alone. Do not count a held record later judged genuine in the automatic totals; report it separately if needed.

### 3.6 Alex preservation

- `handleAlexEnquiry` (`src/lib/alex-enquiry.ts`) continues to validate authentication, agent/conversation context, consent, fields and one-request-per-conversation. It calls `deliverEnquiry` with an object token, so a direct Alex brief containing a URL or ALL-CAPS note still saves and notifies normally and still emits no conversion count.
- Keep `get_available_slots`, `book_meeting`, `/api/alex/booking`, `alex-booking.ts` and `alex-monitor.ts` unchanged.
- Keep `show_enquiry_form` click-to-review, same-page and same-origin new-tab handoff, prefill conflict rules, focus/notice behavior and the rule that prefill never submits. The reviewed form remains an ordinary public POST with a string token and `lf_measure=review`; ordinary genuine content passes the content screen and quota, and one save counts once. No new field, challenge, storage or URL parameter is added to the Alex handoff.
- Keep the existing `AlexRequestChanged`, `previous_request_unchanged`, `saved_notification_unconfirmed`, `submitted`, `unconfirmed` statuses and notification recovery behavior.

## 4. Files and changes

| File | Change |
| --- | --- |
| `src/lib/enquiry-spam.ts` | New pure content assessment, guard key/claim helpers, cleanup SQL helper and constants |
| `src/lib/enquiry-inbox.ts` | Add optional `guards`/`now` to `EnquiryInbox`; integrate public-only content + quota classification; gate counts on `held` |
| `src/lib/open-enquiry-inbox.ts` | Create `enquiry_guards` `PluginStorageRepository` and pass `guards` |
| `src/worker.ts` | Call `expireEnquiryGuards` in the existing hourly maintenance branch |
| `tests/enquiry-spam.test.ts` | New unit tests for content scoring, guard key/claim, expiry, conflicts and cleanup |
| `tests/enquiry-inbox.test.ts` | Extend fixture with guard storage/fake clock; add burst, retry, Alex bypass and measurement-exclusion tests |
| `tests/enquiry-metrics.test.ts` / `tests/metric-retention.test.ts` | Add guard cleanup and reporting safeguards as appropriate |
| `scripts/measurement/check-local.mjs` | Extend disposable local HTTP/DB scenario with burst spam, content spam, Alex direct and reviewed form |
| `tests/browser/enquiry.spec.ts`, `alex.spec.ts`, `measurement.spec.ts` | Keep existing coverage meaningful; add only focused no-new-friction assertions if needed |
| `docs/enquiry-inbox.md`, `docs/december-preparation.md` | Document held/archived exclusion, guard privacy/retention and Dec 17 reconciliation rule |

Do not change `seed/seed.json`, CMS copy, form fields, `src/components/blocks/Enquiry.astro`, `src/scripts/enquiry.ts`, `src/scripts/alex.ts`, `src/pages/api/enquiry.ts` response shapes, email MIME format, Alex/Cal providers, `wrangler.jsonc` bindings, or the optional measurement schema/report result shapes.

## 5. Regression tests

Use Node 24 and the pinned pnpm. All tests use synthetic data, local bindings and intercepted/simulated email. Never include the observed live spam URL.

### Unit: content screen (`tests/enquiry-spam.test.ts`)

- The synthetic observed shape is held: `READ THE NEWS AND XPRESS CONFIDENCE IN $50,000,000 PER MONTH https://example.invalid/promo` scores at least 3.
- Two URLs in notes are held; one URL plus a five-word ALL-CAPS phrase is held; one URL plus a recurring money promise plus shouting is held.
- Near misses are not held: one ordinary URL in mixed-case prose; a budget with no URL; one URL plus a budget; a short ALL-CAPS word; an empty note; a URL only in `website`; Unicode and punctuation variants; bounded maximum-length notes.
- Normalization from `parseEnquiry` still bounds notes/needs/name; honeypot and legacy `company_site` tests remain unchanged and pass.

### Unit and integration: guard + delivery (`tests/enquiry-inbox.test.ts`)

- First new public submission from a sender/form is allowed, saved in **New**, emailed and counted once when a counter is supplied.
- A second new submission (different token) from the same normalized email and same form inside 10 minutes is archived, `deliveryState: "suppressed"`, labelled `Suppressed (spam check)`, sends no email and emits no `form_saved`, `review_saved` or `alert_failed` count. Email case and surrounding whitespace normalize to the same key.
- The same sender can still submit the other form (`/contact` vs `/consultation`) inside the window; a different sender/form is allowed; after the window boundary the sender is allowed again; guard timestamps use the injected clock.
- A same-id retry after a failed insert or failed send is allowed by the guard and follows existing retry behavior; a duplicate POST after success returns the saved id and sends nothing; a changed payload with the same token gets a new id and is subject to the quota.
- A content-held first submission consumes the quota: a following clean-looking submission from the same sender/form in the window is also held; no email and no counts for either. A honeypot hit does not consume the quota, so a later genuine submission can still pass.
- Concurrent different-token submissions for the same sender/form produce one allowed/sent record and one held/archived record; concurrent retries of the same token still produce one send. Simulate CAS conflicts explicitly.
- Missing or throwing guard storage fails open for a genuine submission (delivery and count still work), still holds content-spam, and logs only the fixed sanitized message with no contact details or database exception text.
- Held records increment Forms submission count as today; owner triage/update does not resend or restore a held record; retry of a held record sends nothing.
- Direct Alex submission with URL/ALL-CAPS notes still saves and notifies normally and emits no counter; direct Alex retries/statuses unchanged. Alex reviewed web form with genuine content emits `review_saved` once; with held spam content emits nothing.
- Guard cleanup deletes only old `enquiry_guards` rows in `_plugin_storage`, preserves forms/submissions/other plugin rows, is a no-op when the table is absent, and logs a sanitized warning on failure without blocking maintenance.

### Measurement and local runner

- Extend `scripts/measurement/check-local.mjs` so the disposable local site posts a clean contact enquiry, a same-sender new-token repeat (archived/suppressed, not counted), a content-spam enquiry (archived/suppressed, not counted), a honeypot hit (unchanged), a consultation enquiry (counted separately), a reviewed contact save (counted once), GPC/DNT/QA opted-out saves, and direct Alex submissions with ordinary and spam-like content (not counted). Assert persisted Forms records' status/delivery state and exact `lf_enquiry_daily` totals.
- Existing `tests/enquiry-metrics.test.ts` and `tests/metric-retention.test.ts` must still pass, including direct Alex columns `NULL`, reviewed saves counted once, retention boundaries and sanitized failure logs.
- Confirm `report.sql` still does not add a summed conversions column and still ignores old direct-Alex server rows.

### Browser and workflow coverage

- Keep all existing `tests/browser/enquiry.spec.ts` coverage passing: both forms, JavaScript on/off, JSON and 303, draft recovery, retry tokens, validation, no-JS post, local archived honeypot path, 320px/390px/desktop layouts, focus, reduced motion and both engines.
- Add a focused assertion that the public forms have no new visible field, no new required attribute, no new third-party script/iframe and no new hidden field beyond the existing CMS/page/token/measurement/honeypot fields; a no-JavaScript submission still posts normally.
- Keep `tests/browser/alex.spec.ts` and `tests/browser/measurement.spec.ts` passing: three Alex intents, click-to-review, cross-tab handoff, prefill conflicts, no auto-submit, reviewed save marker and opt-outs. Browser interception alone is not proof of server guard behavior; the Node/local-DB tests above must prove it.

### Verification commands

```sh
corepack pnpm typecheck
corepack pnpm test
corepack pnpm test:measurement
corepack pnpm test:journey
corepack pnpm test:browser:seeded
corepack pnpm build
git diff --check
```

If any seed file changes (none expected), also run `corepack pnpm exec emdash seed seed/seed.json --validate`. Run browser tests only against disposable local sites with intercepted/simulated email. Confirm `pnpm exec emdash seed` is not run against a populated site.

## 6. Preflight, release boundary and rollback

Before implementing or reviewing a release, verify against the actual target rather than assuming this checkout is production:

- current branch/HEAD and the deployed Worker version, routes, bindings and `PUBLIC_LAKEFRONT_METRICS` value;
- both Forms definitions are active and use the same IDs; check the Forms inbox for the five 17 December records and their delivery states;
- whether `lf_enquiry_daily` exists and has 17 December totals; do not create or edit it without a separate authorized migration/decision;
- published Privacy Policy revision/effective date and whether anti-abuse processing of a short-lived hashed sender key needs an owner-approved policy update before enabling;
- published CMS revisions and Alex/Cal configuration are untouched by this change.

**Preflight result (18 December 2026):** `PUBLIC_LAKEFRONT_METRICS=baseline` is active in production; `lf_enquiry_daily` exists with the `/contact` `form_saved` rows described above (5 on each Chicago day, from the 03:16Z and 13:22Z bursts) and a separate `consultation` row of 1 on 2026-12-17. Published `/privacy` was revision `01MA0X4VQX8X18JPK8ZBYTNW8D`, effective 15 December 2026; the owner approved an anti-abuse disclosure update, published as revision `01MA653C1GYYB8727GD1Z5CGT9` effective 18 December 2026. The ten Forms records from the two bursts are to be archived in the Forms inbox, and the aggregate rows are annotated in reporting notes rather than rewritten.

Implementation stays on a local reviewable branch. Do not push to `main`, deploy, send real email, call Alex, book Cal.com, edit ElevenLabs, change DNS/Email Routing, or alter live EmDash data/inboxes. If a future owner-approved deployment is made, verify locally first and check a marked synthetic submission in Forms/logs rather than a production spam link.

Rollback is a code revert or Worker version rollback. There is no schema migration to undo. Guard rows are harmless and expire by cleanup; Forms submissions, drafts, notifications and measurement totals remain untouched. Never restore a whole database over incoming enquiries. If measurement is paused, remove its build opt-in and verify zero collection while leaving the expiry cleanup in place.
