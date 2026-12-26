# Lakefront enquiry journey

The **16 December 2026** website rollout introduced the six changes below with the `problems` stage and extended mobile actions. It left the provider configuration unchanged at that time. The [Alex reference](alex-intake.md#published-release) records the subsequent website and ElevenLabs release, production settings and homepage exception.

## What changes for visitors

1. The header and consultation invitations say **Request a consultation**. The named offer and link destinations stay the same.
2. The homepage keeps the Chicago print and headline. **Send Henry a message** opens the project form. The other two routes lead to Alex or the free consultation.
3. Contextual invitations load Alex’s controls. **Start voice call** remains a separate choice. Visitors can write instead or review and edit a draft before sending it.
4. The project form uses the selected CMS need. Only `wordpress` accepts `context=store`, and only `hosting` accepts `context=app`. Both hints travel in allowlisted URLs. No new form fields are sent. Cleared, multiple and unknown services show the general introduction.
5. The two mobile actions follow the active section, including illustrated routes created after page load. Corrections from the same Alex conversation can reopen the same unsent review. Edits and intentional clears take priority.
6. The two written confirmations describe an email reply. A consultation request leaves the calendar open. The browser receives no independently verified calendar result, so only Alex can confirm an accepted appointment.

The [release copy](../seed/enquiry-copy.json) and [rendering rules](../src/lib/enquiry-content.ts) operate on matching version 1 EmDash blocks and the existing header action. The page, block key, previous fields and destination constrain each change. The Worker leaves saved pages, menus, drafts and revisions intact. Visual editing and draft previews show the underlying CMS values. An editor can replace those values in EmDash. Once the wording has been adopted there, the corresponding rules can be retired. A rollback to the previous Worker version restores the prior presentation for unedited content.

## Local review

Use Node 24, Corepack and the pinned pnpm. Install the browser system libraries for Chromium and WebKit.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm exec playwright install chromium webkit
corepack pnpm dev:journey
```

Open the printed loopback URL. The runner prepares a disposable EmDash site from sample content, puts the two sample articles in the local blog and leaves existing databases alone. Stop it with Ctrl+C. Use synthetic form data only. The interactive preview loads the real widget when requested. Starting a voice call can reach the real agent. Use the automated checks below for simulated calls, scheduling, email and the text pilot.

Use `corepack pnpm dev:journey home` to inspect an earlier phase. No argument selects `problems`, with the mobile extension on for homepage and article review. A build without a funnel setting uses the baseline. Workers Builds supplies the production setting explicitly. The [phase selector](../src/lib/enquiry-journey.ts) reads a build setting, never a query parameter or stored audience ID.

| PUBLIC_LAKEFRONT_FUNNEL | What this stage adds |
|---|---|
| Unset or unknown | Baseline. Preserve the current CMS pages, menu and voice band. |
| `alex` | Explain an editable draft by the short form and in the Alex guide. Show AI, recording, transcription and calendar disclosures. Separate loading the controls from **Start voice call**. |
| `home` | Lead with a message to Henry and offer Alex beside it. Keep the direct free consultation link, both header actions and the four illustrated starting points. Remove the clear-brief expectation in the closing band. |
| `context` | Use different written invitations for each service and the store, hosting, article and founder routes. Offer Alex on performance and growth. |
| `availability` | Offer a time check beside the email request. Explain the time zone, separate confirmation and the fact that email does not reserve a slot. |
| `mobile` | Pilot the fixed actions on Services and Hosting only. |
| `problems` | Turn the four illustrated routes into customer questions. Keep the app route, explain hosting and offer help choosing. Outside the scheduling view, show a suggested question and optional one-call topic sharing for a recognized service, store or app. Enable corrections to an unsent review. |

Stages are cumulative. From the mobile stage onward, `PUBLIC_LAKEFRONT_MOBILE_PAGES=extended` also covers home and blog articles. The bar waits until the intro has passed and stays out of forms, menus, active calls or chats, search, keyboard entry, zoom and nearby contact actions. Hosting’s E-commerce panel selects WordPress. The bar respects bottom safe areas. The ordinary links and both written forms work without JavaScript. The voice and text options need JavaScript.

## Prepare existing CMS pages

[Candidate edits](../seed/enquiry-journey.json) use the current EmDash block versions. Generate a review list for one phase, or validate a sample seed for a new local installation.

```sh
node scripts/journey/content.mjs problems > review-changes.json
node scripts/journey/content.mjs problems --seed > /tmp/lakefront-sample.json
corepack pnpm exec emdash seed /tmp/lakefront-sample.json --validate
```

The list includes slug, block, optional nested item, prior sample values and proposed fields. It contains sample keys. Compare the current revisions and identify each live block by type, purpose and anchor. A sample key or a default field is insufficient evidence of a live match. Stop on missing or duplicate targets. Preserve intervening edits, all unmentioned fields and the existing primary menu. On a separately authorized release, use EmDash’s content tools to prepare and preview the exact revisions, pair those changes with the matching site stage and verify cache invalidation. Never apply the sample seed to a populated site.

The staged home hero uses the lead for the introduction to Henry and the note for the sentence about Alex. At `problems`, the [rendering rules](../src/lib/enquiry-content.ts) combine matching older fields into a single lead and clear the separate note for display. The special layout requires both expected destinations and the home stage. Other hero blocks keep their normal renderer. Only the literal assistant fragment produces a voice launcher for service actions. No external URL or visitor-provided text determines a service preset.

### Homepage introduction

The optional `pages.home_alex_intro` field controls the paragraph under **Talk with Alex** on the homepage. Use EmDash to edit just this field. Preserve the hero and every other block. An empty field uses the shared introduction below. When a suggested question appears, the default introduction keeps just the permission reminder. A custom introduction stays intact. The [seed](../seed/seed.json) supplies this text for fresh installations. A code deployment leaves existing CMS values untouched. The [spoken greeting](alex-intake.md#conversation-rules) is configured in ElevenLabs.

> Ask questions, draft a message or check free consultation times. Alex asks before sending or booking.

## Alex and the written handoff

- An invitation or **Set up voice call** loads the controls. Only **Start voice call** starts a voice session. The site identifies Alex as AI, discloses recording and transcription, and describes the name, email, time and time zone shared with Cal.com after confirmation.
- Give a visitor who declines recording a direct written path. Keep the privacy link and Cal.com explanation. Verify microphone denial and widget failure in both form contexts.
- At `problems`, opening Services leaves the initial Performance tab unselected for enquiries. A tab choice, service invitation or direct service fragment can supply local context. The question stays on screen. A voice call defaults to `general`. Only checking **Share this topic with Alex** sends the [topic code](alex-intake.md#topic-contract) for one call. Changing topic or ending the call clears this choice.
- A changed project topic can replace the original preset on review. Contact details and notes stay in memory. A review requires a click. Different pages use a same-origin tab to keep the call open. Existing form edits, including intentionally cleared fields, take precedence over corrections. A draft never auto-submits. A separate page link leaves the draft and its five-minute deadline intact.
- The [active procedures](alex-intake.md#active-procedures) require separate consent for a calendar booking and direct voice submission. An email request, slot search or pending booking does not establish a confirmed meeting. Preserve the accepted-calendar check, replay protection and notification recovery.

The website sets the call button label locally. ElevenLabs owns the spoken greeting. Use the [offline release check](alex-intake.md#offline-release-check) for a private Main export and follow the [agent release checks](alex-intake.md#release-checks) for changes. The checker is read-only. The widget styling command is separate.

### Optional text pilot

The public website has no text agent configured. The [voice agent](alex-intake.md) uses a recorded-call greeting and authenticated write tools. The optional interface requires a different, approved public agent via `PUBLIC_LAKEFRONT_TEXT_AGENT_ID` and at least the `alex` stage. A missing, malformed or identical ID keeps it off. An ID is public. Never pass a secret.

Configure that agent separately for text only. Require the draft-only instructions and client tools in [the text pilot specification](alex-text-pilot.md). Confirm the processor notice, retention and text-only override before making this available. The SDK loads only after **Start text chat**. Voice and text controls are mutually exclusive. Ending the chat clears local messages and draft links. That action does not remove provider records.

## Measurement and decisions

The [measurement implementation](december-preparation.md) is controlled independently of the invitation stage. The production setting `PUBLIC_LAKEFRONT_METRICS=baseline` enables the optional counters. Reporting dates never restrict releases. When comparing periods, note any changes to the site, agent or collection settings during each period. The six December changes shipped together, so a difference in totals cannot identify the effect of any one change.

Check each route with five small-business owners. Aim for at least four finding each route unaided and all five understanding when recording, delivery and appointment confirmation happen. Record misunderstood or abandoned interactions. Record physical iPhone Safari and Android Chrome checks separately from browser emulation.

The proposed business metric is **qualified enquiries × 100 ÷ distinct eligible visitors in the same window**. The earlier care-only rule and opportunities per 1,000 visits are superseded proposals. Use the following draft stages for Henry’s review.

| Stage | Evidence |
|---|---|
| Enquiry | Genuine saved request. Remove QA, spam, retries and duplicate projects. |
| Qualified enquiry | Reachable prospect with an identifiable need for any Lakefront service. Budget, technical requirements and timeline can all be unknown. |
| Opportunity | Qualified prospect agrees to discuss scope, ongoing management or a quotation. |
| Customer | Prospect accepts a paid engagement. |

Reconcile in EmDash and Cal.com privately. Use one project in its first enquiry window, update cumulative stages and allow equal follow-up time. A booking plus a brief can yield one enquiry and one confirmed consultation. Never sum them as two leads. Track accepted consultations separately by confirmation date. Review hosting and ongoing care outcomes at equal 30-, 60- and 90-day intervals.

Run `pnpm --silent journey:report` to print both [read-only queries](../scripts/measurement/report.sql) for all retained days. To filter both queries, use `pnpm --silent journey:report YYYY-MM-DD YYYY-MM-DD` with the first and last Chicago dates, inclusive. Supply the same date twice for one day. These dates replace the former `baseline`, `alex` and `home` report presets. The generator makes no connection. The placement codes include `mobile_bar`, `ecommerce`, `growth`, `unsure` and `chooser`.

- Only count distinct eligible human visitors across each entire Chicago window after checking consent coverage and excluding staff, bots, QA and previews. [Cloudflare visits](https://developers.cloudflare.com/web-analytics/data-metrics/high-level-metrics/) and [unique IPs](https://developers.cloudflare.com/analytics/faq/about-analytics/) do not establish this. Never sum daily uniques. Keep the rate blank if the denominator is unavailable. The event table stores no person key.
- Use comparable form starts and saves only. A server save may come from an unmeasured or earlier start. Reviewed saves already belong to the written total. The optional text pilot can produce a reviewed save. It never generates voice connection events.
- Direct Alex saves, alerts, booking attempts and confirmations never enter the conversion counts. Their report columns stay blank. The 90-day window applies to the daily counters alone. Browser interactions with Alex and reviewed written forms are eligible only under the same opt-out rules as other browser activity.
- The five December widget calls may include testing. They cannot establish a conversion rate. Do not backfill the baseline or infer lead quality from an interaction.

Keep the 30-day audio and 90-day transcript targets limited to eligible new conversations. [Provider enforcement](alex-retention.review.json) is unverified. Get written confirmation and test both boundaries, exceptions and processing delays in isolation. Preserve prior conversations, clients, legal holds and unknown classifications. No expiry or retroactive change is enabled.

## Verification and rollback

```sh
corepack pnpm typecheck
corepack pnpm test
corepack pnpm test:measurement
corepack pnpm test:journey
corepack pnpm test:browser:seeded
corepack pnpm build
```

The measurement and journey runners create disposable local databases. The journey tests use a synthetic text agent and intercept the WebSocket. For compiled checks use a separate local project with its own seeded database and matching build settings. Point Wrangler at that project's absolute `.wrangler/state` directory with `--local --persist-to`. Check the six templates using `node scripts/deploy-checked.mjs --check http://127.0.0.1:PORT`. Never omit `--check` for review. Run the journey Playwright file with its matching phase and loopback base URL. Keep the public site, provider calls and real calendar out of QA.

Pause on lost edits, inaccessible controls, an unexpected recording, privacy leakage, duplicate delivery or a false booking. Restore the matching approved provider version first if it changed. Revert only the affected CMS revisions and site stage. Check direct forms and header links again. Roll back measurement separately by removing its build opt-in, then verify zero collection. Preserve submitted records and stored totals. Never restore a whole database over incoming work.
