# December preparation for Lakefront enquiries

December 15, 2026 · Local preparation only

**Historical preparation record.** The [staged journey](enquiry-journey.md) contains the revised four lead stages, primary measure, reporting windows and remaining decisions. Its draft qualification rule covers all Lakefront services.

The existing homepage, form requirements, service links, consultation booking and Alex greeting are unchanged. Data collection is off by default. This work does not configure a calendar, start a baseline, send messages, deploy a Worker, modify production data or schedule an expiry task.

## Decisions for Henry

| Item | December status |
| --- | --- |
| Pre-call notice | Draft only. Keep the existing live disclosure and written alternative in place. |
| Voice retention | Plan for 30 days of audio and 90 days of transcripts on eligible new conversations. No effective date or deletion approval. |
| Lead quality | Proposed definition below. Confirm before comparing business outcomes. |
| Production measurement | Disabled. Review the aggregate fields, protections and actual privacy policy before a separate release decision. |

**Draft notice for review**

> Alex is Lakefront Digital’s AI assistant. ElevenLabs records and transcribes this call. You can use the written form instead.

The written form should be a link. Keep the notice and privacy link in view before the final call control. If recording is declined, offer the written path without collecting more details. Preserve the existing Cal.com disclosure. Booking and sending an additional brief need distinct confirmations.

**Draft policy language for the proposed measurement**

> We count how often people choose a contact option, begin a form, connect to Alex, review a draft, send an enquiry or confirm a consultation. We group these counts by day and by broad categories such as page, placement and device type. The counters exclude contact details, form text, recordings, transcripts and conversation IDs.

This paragraph describes the proposed counters only. Review separate hosting and request logs, analytics services, email, calendar and provider records. Keep the 30/90 targets out of public language until the split schedule and exceptions have been verified. Existing policy text gives unconverted enquiries an upper limit of two years. Confirm how it applies to each record class and copy before publishing a revision.

**Proposed business rule**

A qualified opportunity is a genuine project with a reachable business contact, a plausible need for ongoing hosting or care, and a useful next step Henry can offer. Count a project once in its first period, even if it produces a form, a meeting and a separate brief. Henry reconciles overlaps privately in EmDash and Cal.com. Keep only totals in the scorecard. A hosting win means paid hosting or ongoing management has started.

## Retention feasibility

The [review-only policy](alex-retention.review.json) has no effective date. The current agent has recording enabled, unlimited retention and neither automatic deletion switch enabled. Read the live settings again at release. The December check used the [published retention guide](https://elevenlabs.io/docs/eleven-agents/customization/privacy/retention), the [OpenAPI schema](https://api.elevenlabs.io/openapi.json) and the installed ElevenLabs SDK 2.82.0.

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
| Project forms / Email consults | First valid, non-spam insert in the corresponding Forms inbox. Includes reviewed forms. An email request reserves no slot. |
| Reviewed saves | A subset of written saves marked by the browser after a draft actually populated the form. The attribution is advisory. The server must still save the form. |
| Direct voice saves | A first authenticated and explicitly approved voice save. Replays do not count. A separately approved brief may belong to a booked appointment. |
| Booking tried / accepted bookings | The first claimed booking attempt in a conversation and a matching accepted calendar outcome persisted to both ledger entries. Pending, ambiguous, conflicting and replayed outcomes add no confirmations. |
| First alert failures | Initial notification attempts that failed after an inbox insert. Check current delivery state in Forms before acting. A failed alert is still a saved enquiry. |

Availability lookups go directly from ElevenLabs to Cal.com. Use the filtered widget conversation count for successful slot lookups from ElevenLabs when available. Do not infer it from attempts. Use a consistent, QA-filtered visit denominator from web analytics. Keep missing measurements blank. Qualified opportunities and wins require Henry’s review. Avoid summing channels to infer unique people.

## Privacy and operations

- The default build omits the measurement marker. A dedicated verification build is limited to local development. A baseline build recognizes only the exact HTTPS Lakefront production origins. Signed-in editors and preview pages are excluded.
- For whole-site QA, use the isolated runner. For a controlled site check, send the X-Lakefront-QA header on every request or provide a test-only lf_qa cookie. The lf_qa query flag suppresses a single page and bypasses caching. It does not follow ordinary links. The implementation sets no analytics cookie or local storage key.
- Browser events omit credentials and referrer. The collector checks Do Not Track and Global Privacy Control signals. No link labels, arbitrary URLs, search terms, form answers, personal identifiers or raw conversation IDs enter the counts. The server uses a constant form marker outside the saved fields. Automated production browsers are excluded by the client when detected.
- Server-to-server Alex requests do not carry browser preferences. Keep tool mocking enabled for QA. Never run a production voice write to test measurement. Exclude test periods that cannot be separated. Do not interpret these controls as a way to suppress provider records or operational logs.
- The daily table uses the existing DB binding. Concurrent increments use an atomic upsert. No new cron, binding, third-party tracker or visitor ID is required. Browser engagement counts are untrusted diagnostics. Review rate limits, retention for aggregates and logging before activation. Delivery and calendar behavior are independent of telemetry failure.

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

The [read-only report](../scripts/measurement/report.sql) contains two result sets for Outcomes, Journey and Placements. Set both date ranges to the same inclusive Chicago days. Treat an empty period as unknown and check coverage before reporting zeros. Compare comparable periods. On small samples report counts and use task checks to assess clarity.

**Rollback.** Refresh the private deployment, agent, procedure, menu and CMS revision reference immediately before any release. For a measurement-only release restore the recorded Worker version or a normal build. Verify that measurement markers disappear and the collector stops accepting counts. Leave stored totals in place for review. If a later change also modifies Alex and site callbacks, restore compatible agent and procedure versions before reverting dependent site code. Restore CMS revisions separately only when those pages changed. Never restore an entire database over new enquiries.
