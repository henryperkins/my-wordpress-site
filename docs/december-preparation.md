# December preparation for Lakefront enquiries

December 15, 2026 · Local preparation only

**Historical preparation record.** The [staged journey](enquiry-journey.md) contains the revised four lead stages, primary measure, reporting instructions and remaining decisions. Its draft qualification rule covers all Lakefront services.

This preparation step left the homepage, form requirements, service links, consultation booking and Alex greeting unchanged. It did not start a baseline, deploy a Worker or change production data. Collection defaults to off in an unconfigured build. See the [published Alex release](alex-intake.md#published-release) for later changes and the [current recording settings](alex-intake.md#knowledge-and-privacy) for the distinction between active settings and proposals.

## Decisions for Henry

| Item | Status on 15 December 2026 |
| --- | --- |
| Pre-call notice | Draft only. Keep the existing live disclosure and written alternative in place. |
| Voice retention | Plan for 30 days of audio and 90 days of transcripts on eligible new conversations. No effective date or deletion approval. |
| Lead quality | Proposed definition below. Confirm before comparing business outcomes. |
| Production measurement | Disabled at preparation. See the [18 December update](#privacy-update-for-the-optional-counters) for the subsequent production setting. |

**Draft notice for review**

> Alex is Lakefront Digital’s AI assistant. ElevenLabs records and transcribes this call. You can use the written form instead.

The written form should be a link. Keep the notice and privacy link in view before the final call control. If recording is declined, offer the written path without collecting more details. Preserve the existing Cal.com disclosure. Booking and sending an additional brief need distinct confirmations.

### Privacy update for the optional counters

The [sample policy](../seed/seed.json) describes measurement as disabled. The [published policy](https://lakefrontdigital.io/privacy) is managed separately in EmDash. Read-only preflight on 18 December 2026 found `PUBLIC_LAKEFRONT_METRICS=baseline` active in production; the policy was updated effective 18 December 2026 to disclose the short-lived anti-abuse guard alongside the enquiry counters. Check the disclosures and effective date when changing collection. The 90-day limit below covers aggregate totals only. The proposed ElevenLabs schedule remains a separate decision.

### Original business rule, superseded by the [staged journey](enquiry-journey.md#measurement-and-decisions)

A qualified opportunity is a genuine project with a reachable business contact, a plausible need for ongoing hosting or care, and a useful next step Henry can offer. Count a project once in its first period, even if it produces a form, a meeting and a separate brief. Henry reconciles overlaps privately in EmDash and Cal.com. Keep only totals in the scorecard. A hosting win means paid hosting or ongoing management has started.

## Retention feasibility

The [review-only policy](alex-retention.review.json) has no effective date. See [Alex’s recording settings](alex-intake.md#knowledge-and-privacy) and read the live settings again at release. The December check used the [published retention guide](https://elevenlabs.io/docs/eleven-agents/customization/privacy/retention), the [OpenAPI schema](https://api.elevenlabs.io/openapi.json) and the installed ElevenLabs SDK 2.82.0.

| When | Expected result | Required evidence |
| --- | --- | --- |
| Before activation | Preserve earlier records, clients, holds and unknown classifications. | Verify whether ElevenLabs can honor these exclusions. An agent-wide timer cannot decide client or hold status by itself. |
| Day 30 | Audio expires. The transcript remains available until day 90. | In an isolated test, verify an audio-only 30-day policy with transcript and retroactive deletion off. Confirm both sides of the boundary using synthetic data. |
| Day 90 | Identifiable transcript and related personal details expire for an eligible conversation. | Validate a second, scoped process with ElevenLabs before activation. Review eligibility ahead of the deadline, confirm precisely which records are removed and verify completion. |
| After verification | Henry approves scope, notice, actual timing and effective date in a separate release. | Check provider, export, backup, notification, email and calendar copies independently. Keep an aggregate result of the rehearsal. |

The API shows one retention period and separate data-type switches. The conversation audio resource supports retrieval. The documented [delete conversation](https://elevenlabs.io/docs/api-reference/conversations/delete) operation targets the whole conversation. No transcript-only day-90 mechanism was established. Do not use a joint 30-day setting, extend audio to 90 days, copy transcripts elsewhere or delete whole conversations as a shortcut. Seek written confirmation of the separate lifecycle and exception handling before using real records. Rolling back settings cannot recover deleted material.

The offline [review calculation](../scripts/measurement/retention-review.mjs) tests boundaries in elapsed UTC days. It accepts no contact information and has no provider connection or deletion code. A passing date calculation does not demonstrate provider enforcement.

### Draft questions for ElevenLabs support

> We want to keep new call recordings for 30 days and identifiable transcripts for 90 days. Can you confirm that setting `retention_days` to 30, `delete_audio` to true, `delete_transcript_and_pii` to false and `apply_to_existing_conversations` to false will expire only the audio of new conversations? Which timestamp starts the clock, and how long can the deletion queue take?
>
> What supported control can remove the transcript and associated personal data at day 90? What happens to metadata, tool results, exports and backups? How can an operator exclude held records or client conversations from both schedules and verify expiry without retrieving personal content?

No support request has been sent. Keep identifiers and customer material out of any initial enquiry.

## What gets counted

The browser sends fixed tuples to the same origin. Each tuple has an event, page group, placement, route and broad viewport class. The [collector](../src/pages/api/enquiry-events.ts) rejects extra fields, unknown values, browser-reported business outcomes, cross-site requests and oversized batches. It requires an exact Origin and a JSON POST. It never accepts a caller-supplied date or count. No raw event table or public reporting route exists.

| Scorecard column | Evidence and counting rule |
| --- | --- |
| Seen / Selected | One impression per invitation element when at least half visible for a second, or on an earlier trusted click. Count the first selection once. Keep its original device group after rotation. |
| Forms started | First trusted edit or deliberate submit on that form. Ignore Alex-injected changes. A reset begins a new attempt. |
| Alex opened | First selection of a widget launcher in that document. Loading the script or reaching the footer is insufficient. |
| Call started / connected | Count the widget call event and successful connection callback separately, once per call. Browser permission denial may prevent a connection. |
| Review shown / opened / draft filled | Once per call for a valid review offer, visitor click and successful transfer of at least one field. Repeated corrections are not fresh leads. An empty or fully conflicting draft need not populate any field. |
| Project forms / Email consults | First valid, non-held insert in the corresponding Forms inbox. Includes genuine reviewed forms. Held/archived submissions (missing `Origin` header, honeypot, content screen or burst quota) are excluded even if a form marker was posted. An email request reserves no slot. |
| Reviewed saves | A subset of written saves marked by the browser after a draft actually populated the form. The attribution is advisory. Held/archived submissions emit no count. The server must still save the form. |
| Direct voice saves / Booking tried / Accepted bookings | Excluded. These columns remain NULL even in an otherwise measured period. Direct Alex requests cannot carry the visitor’s browser preferences. The inbox and booking ledger still handle delivery and retries, and direct Alex calls bypass the public content screen and burst quota. |
| First alert failures | Only the initial notification failure for an eligible, non-held written form. Check current delivery state in Forms before acting. A failed alert is still a saved enquiry. |

Availability lookups go directly from ElevenLabs to Cal.com. Use the filtered widget conversation count for successful slot lookups from ElevenLabs when available. Do not infer it from attempts. Use a consistent, QA-filtered visit denominator from web analytics. Keep missing measurements blank. Qualified opportunities and wins require Henry’s review. Avoid summing channels to infer unique people.

## Privacy and operations

- The default build omits the measurement marker. A dedicated verification build is limited to local development. A baseline build recognizes only the exact HTTPS Lakefront production origins. Signed-in editors and preview pages are excluded.
- For whole-site QA, use the isolated runner. For a controlled site check, send the X-Lakefront-QA header on every request or provide a test-only lf_qa cookie. The lf_qa query flag suppresses a single page and bypasses caching. It does not follow ordinary links. The implementation sets no analytics cookie or local storage key.
- Open `/api/skip-counting` once in each browser the owner uses, before a reporting period starts. It sets the lf_qa cookie for a year, so that browser’s later visits and enquiries are not counted, signed in or not. Enquiries are still delivered. Do not link to it from public pages: the published policy says the counters use no cookies.
- Browser events omit credentials and referrer. The collector checks Do Not Track and Global Privacy Control signals. No link labels, arbitrary URLs, search terms, form answers, personal identifiers or raw conversation IDs enter the counts. The server uses a constant form marker outside the saved fields. Automated production browsers are excluded by the client when detected.
- Direct Alex enquiries and bookings never receive a counter. The shared inbox also rejects direct saves and notification failures for measurement. Keep tool mocking enabled for QA. Never run a production voice write to test measurement.
- Each hour the existing Worker schedule checks for `lf_enquiry_daily`. If present, it deletes dates at least 90 calendar days before today in Chicago. The active window includes today and the preceding 89 dates. Cleanup runs through a collection pause and without traffic. A missed check catches up on the next run. Investigate `[enquiry metrics] retention cleanup unavailable` if it appears in Worker logs.
- The same hourly schedule removes short-lived `enquiry_guards` anti-abuse rows in `_plugin_storage` older than 24 hours. Guard rows store only SHA-256 hashes of normalized email + form ID, opaque submission IDs and timestamps (no raw contact details, notes, links or visitor network metadata) and fail open on storage errors. The published Privacy Policy (effective 18 December 2026) discloses this short-lived anti-abuse storage and 24-hour deletion. Investigate `[enquiry] guard cleanup unavailable` if it appears in Worker logs.
- This cleanup never creates a table or deletes Forms, calendar, conversation or notification records. A database restore can bring back old totals. Verify the cleanup on the restored database before reporting.
- **Spam exclusion and 16–17 December 2026 reconciliation rule.** Held/archived submissions (missing `Origin` header, honeypot, content screen and burst quota) are excluded before any counter is written, even if `lf_measure=form` or `review` was posted. Because `lf_enquiry_daily` holds daily aggregates only, individual spam submissions cannot be identified from the aggregate table after the fact. Read-only preflight on 18 December 2026 found `PUBLIC_LAKEFRONT_METRICS=baseline` active in production and both the 2026-12-16 and 2026-12-17 Chicago-day `/contact` `form_saved` rows at 5 each. Those ten counts come from two five-submission spam bursts at 2026-12-17 03:16Z (Chicago 2026-12-16) and 2026-12-17 13:22Z (Chicago 2026-12-17). A separate `consultation` `form_saved` count of 1 on 2026-12-17 is not part of those bursts. Annotate the two dates in reporting notes (no SQL rewrite) rather than silently rewriting production totals or inferring conversions from the aggregate table alone. Do not add a held record later judged genuine into automatic totals; report it separately if needed.
- Keep `observability.redact_query_string` enabled in Wrangler and on the Worker. Check a synthetic request with a unique path and harmless query value in Workers Logs. Verify the path is visible and the query key and value are absent. This applies to new request URLs. It cannot erase earlier logs, redact arbitrary application messages or remove IP addresses from headers.
- Public pages send `Referrer-Policy: strict-origin`. This keeps page paths and queries out of the browser’s next Referer header, including same-site navigation. Worker URL redaction alone does not scrub that header. Other sites and custom clients control the referrers they send.
- Concurrent increments use an atomic upsert. Browser engagement counts are untrusted diagnostics. Delivery and calendar behavior are independent of telemetry failure.

## Verification and release boundary

Run the following locally with Node 24 and the pinned pnpm. The isolated runners create and remove their own CMS databases. The measurement runner exercises real local HTTP and simulated mail, checks persisted counts, then runs the browser scenarios. The Node tests cover mocked bookings, consent, delivery, duplicate protection, reporting and retention boundaries.

```sh
corepack pnpm typecheck
corepack pnpm test
corepack pnpm test:measurement
corepack pnpm test:browser:seeded
corepack pnpm build
```

A later authorized release would create the [aggregate table](../scripts/measurement/schema.sql) once on the confirmed target and opt in at build time with PUBLIC_LAKEFRONT_METRICS set to baseline. The setting is public and must never contain a credential. A normal build or any other production value keeps collection off. Check both forms and the calendar with mocked tools before widening traffic.

For home placements, `new_site`, `site_move` and `apps` identify the three illustrated enquiry routes. The latter two share the Hosting preset. The classification uses fixed illustration keys and section identities, never the link label. Report `alex_opened` separately from `call_started` because the initial button only loads a call control.

The [read-only report](../scripts/measurement/report.sql) contains two result sets for Outcomes, Journey and Placements. It covers all retained totals unless you [choose a date range](enquiry-journey.md#measurement-and-decisions) for both queries. Treat an empty period as unknown and check coverage before reporting zeros. On small samples report counts and use task checks to assess clarity.

**Rollback.** Refresh the private deployment, agent, procedure, menu and CMS revision reference immediately before any release. For a measurement-only release restore the recorded Worker version or a normal build. Verify that measurement markers disappear and the collector stops accepting counts. Keep the hourly expiry check in place while paused. If rolling back to code that lacks cleanup, restore the cleanup before any totals reach their expiry date. If a later change also modifies Alex and site callbacks, restore compatible agent and procedure versions before reverting dependent site code. Restore CMS revisions separately only when those pages changed. Never restore an entire database over new enquiries.
