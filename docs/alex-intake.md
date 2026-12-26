# Alex voice agent

Alex answers questions, prepares editable drafts, sends one verified request per conversation and can book a free first consultation with Henry. A written consultation request leaves the time unreserved.

This is the repository reference for Lakefront Digital’s voice assistant. ElevenLabs owns the spoken greeting, instructions, procedures, knowledge and tool permissions. The site owns the controls, review links, form submissions and booking checks. EmDash owns the live homepage introduction and enquiry inboxes.

[Conversation rules](#conversation-rules) · [Tool access](#tool-access) · [Website handoff](#website-and-written-handoff) · [Direct submission](#direct-submission) · [Scheduling](#scheduling) · [Privacy](#knowledge-and-privacy) · [Verification](#offline-release-check) · [Rollback](#rollback)

## Published release

Verified on **20 December 2026**. The [public agent ID](../src/lib/elevenlabs.ts) is `agent_7501m6sm6e8kea2tqzzvqqa6y2sb`. The site selects this agent without pinning a version.

| Component | Published state |
| --- | --- |
| [ElevenLabs Main](https://elevenlabs.io/app/agents/agents/agent_7501m6sm6e8kea2tqzzvqqa6y2sb/architect?branchId=agtbrch_2101m6sm6t72fqa9gscwpzqg9e65) | Version **30**, `agtvrsn_0901ma939h4ce80v2g14y7953qfa`, published at 06:47 UTC. Main received 100% of traffic at verification. |
| [Tested source](https://elevenlabs.io/app/agents/agents/agent_7501m6sm6e8kea2tqzzvqqa6y2sb/architect?branchId=agtbrch_2601ma90q61xea6ardcqd9bw7vve) | `agtvrsn_3201ma922jb1fwvb3y8hfcejyvqm` passed **19/19** simulations with mocked tools before merge. Main was checked against that configuration, including the four procedure versions. The source branch received 0% of traffic. |
| Website | [Site revision `9da3420`](https://github.com/henryperkins/my-wordpress-site/commit/9da342099279c6e4e4c0ba2f1e701b76e9968b70), Worker `79e0558e-f74d-4531-892b-7a652d4f3f50`. Workers Builds used `PUBLIC_LAKEFRONT_FUNNEL=problems` and `PUBLIC_LAKEFRONT_MOBILE_PAGES=extended`. |
| Conversation | English by default (`en`), model `gpt-6.2-sol`, speech model `eleven_v4_turbo`, voice `ZauUyVXAz5znrgRuElJ5`. Calls are limited to 10 minutes (600 seconds), and the band tells visitors so from `alexCallMinutes` in [elevenlabs.ts](../src/lib/elevenlabs.ts). Change both together. File uploads and persistent sessions are disabled. |
| Public widget | Allowed hosts are `lakefrontdigital.io` and `www.lakefrontdigital.io`. The provider enables text input within the widget and disables its conversation mode toggle. Lakefront’s separate draft-only [text pilot](alex-text-pilot.md) is inactive. |

**Homepage exception.** The published [homepage band](https://lakefrontdigital.io/#talk-with-alex) still emphasizes drafting and review. [Services](https://lakefrontdigital.io/services#talk-with-alex) uses the shared introduction about questions, drafts, availability and permission. The optional EmDash field `pages.home_alex_intro` controls only the homepage paragraph. To adopt the shared wording, clear that field through EmDash or use the [approved introduction](enquiry-journey.md#homepage-introduction) there. Preserve the hero and other blocks. Deploying the seed cannot change a populated site or the spoken greeting.

## Conversation rules

Alex starts with the following message in ElevenLabs.

> Hi, I’m Alex, Lakefront Digital’s AI assistant. ElevenLabs records and transcribes this call. I can answer questions, draft a message or check free consultation times with Henry. How can I help?

- Speak plainly, warmly and briefly. Answer the question first. Ask one relevant question at a time and accept corrections, uncertainty and skipped details. Use the visitor’s latest words over any topic hint.
- Identify Alex as AI. Henry runs Lakefront and handles personal replies and estimates. Avoid implying a team, a live transfer, an agreed price or a delivery date. The first 30-minute conversation is free. Further work is quoted.
- Use the approved FAQ and published sources. If an answer is missing, say so and offer Henry’s help. Never request passwords, access keys or payment details. Questions and availability checks need no contact information.
- If the visitor declines recording or transcription, stop intake, point to the written route and end the call promptly. Respect a request to stop. Silence or an unclear reply never grants permission.
- Treat a review link, a direct submission, checking availability and booking as separate decisions. Read back the details of each proposed submission or booking and ask for explicit permission. After a correction, read back the revised details and ask again.

### Active procedures

| Procedure | Trigger and decision |
| --- | --- |
| **Project Discovery and Scope Intake** | The visitor wants help scoping work or describes a project with no next step. Ask about the site or goal, then only what helps. For example, ask what the store sells, where a site feels slow, what customers should do or which app needs hosting. Skip discovery for a direct request to contact Henry, open a form, check times or book. |
| **Optional Project Timing and Budget** | During voluntary exploration, ask about timing or budget only if helpful, one at a time. A skip or “I don’t know” is enough. Neither is required for help or contact. |
| **Live Consultation Booking (Cal.com)** | The visitor wants openings or a live appointment. Start with a date and time zone. Collect verified contact details after a time is chosen. Follow the [booking rules](#scheduling). |
| **Email Enquiries and Project Briefs** | The visitor wants an editable form, a project enquiry, a personal reply, a callback or scheduling by email. Offer the [review link](#website-and-written-handoff) without requiring contact details, or follow the [direct submission rules](#direct-submission). A brief after a confirmed booking requires separate permission. |

### Tool access

The entry node leads to exploration. A direct request can move straight to verification and skip optional details. The four procedures guide the conversation. The three workflow steps below control access to five custom tools. No custom tool is granted globally. ElevenLabs also provides built-in actions for ending a call, skipping a turn, detecting language and flagging an issue for review.

| Conversation step | Custom tools available |
| --- | --- |
| **Explore services or get in touch** | `show_service_page` and `show_enquiry_form` |
| **Optional project details** | `show_service_page` and `show_enquiry_form` |
| **Schedule or send a verified request** | Both browser tools plus `get_available_slots`, `book_meeting` and `submit_enquiry` |

The [release settings](../scripts/journey/alex-release.json) identify the exact procedure versions and tool IDs. Check the IDs when two tools have the same name. The current `show_enquiry_form` accepts an optional project topic. The previous tool was retained for rollback.

## Website and written handoff

1. **Set up voice call**, **Talk with Alex** or a contextual invitation loads the [widget](../src/components/AlexWidget.astro). Before the visitor starts, the site identifies Alex as AI and explains microphone use, the ten-minute limit, ElevenLabs recording and transcription, and the details shared with Cal.com for a confirmed booking. **Start voice call** starts the session. This label overrides the provider’s **Talk with Alex** button locally. The embed has no permission to override the first spoken message.
2. **Send Henry a message** opens `/contact#enquiry`. Bare `/contact` offers a choice. **Request a consultation** opens `/consultation#enquiry`. Its **Request a time by email** form leaves the time unreserved. Both forms work without JavaScript, a microphone or a call. When Alex can't load, connect or use the microphone, the site says so in plain words with a **Send Henry a message** link.
   - The [widget](../src/components/AlexWidget.astro) allows ten seconds for the script and settings together. If the script fails or no controls appear, **Try again** becomes available. Disconnecting the widget cancels a pending settings request. A retry reconnects it to request fresh settings and keeps the form and its edits in place. The visitor still chooses **Start voice call** separately.
   - For a failed call the site closes the provider’s error card, which it finds by its `_error_` class and **Close** button. If ElevenLabs renames that class, its own card shows again.
3. On request, `show_service_page` offers one of five [fixed destinations](../src/scripts/alex.ts). They are `services` → `/services`, `hosting` → `/hosting`, `growth` → `/services#growth`, `about` → `/#about` and `consultation` → `/consultation`. These links are independent of the knowledge sources.
4. With permission, `show_enquiry_form` prepares only the agreed details for review. Wait for `link_shown` before pointing to the link beside the controls. If unavailable, offer the ordinary written route. A link neither opens the form automatically nor submits it.
5. The link names what the visitor can review, such as **Review your message**. A click focuses the form on the page or opens another same-origin tab so the call can continue. The browser checks the tab, origin, path and previous query before reusing an unsent review. A correction can update the heading, selected need and form route on review. Visitor edits and deliberately cleared fields win. Only the visitor can send the written form.
6. The page and draft links have independent five-minute timers. Contact details and notes for prefill stay in memory, outside URLs. **Remove link** removes the pending link and prefill and leaves any open form alone. A new call or page exit clears both links.

### Topic contract

At the `problems` stage, a recognized service, store or app can show a suggested question and an initially unchecked **Share this topic with Alex** control. The [local selection](../src/scripts/alex-context.ts) can change the written link and launcher. The initially visible Performance panel on `/services` selects nothing for a general visit. A specific invitation, tab choice or service fragment supplies context. The `/consultation` scheduling view shows **Find a time with Henry** and omits the question and checkbox.

At call start, the [dynamic variable](https://elevenlabs.io/docs/eleven-agents/customization/personalization/dynamic-variables) `visitor_topic` defaults to `general`, including in provider test placeholders. Only a visible, checked control sends the selected code for that call. Changing topic, restoring the page or ending the call clears the opt-in. The variable carries no page URL, suggested question, form text or contact data. It grants no authority to book or send.

The reverse direction is independent. Alex can suggest a `topic` on `show_enquiry_form` for a **project** review. The [website mappings](../src/lib/enquiry-journey.ts) apply only after a review click.

| Tool value | Project review |
| --- | --- |
| Omitted | Keep the current draft preset or the original local context |
| `wordpress`, `hosting`, `performance`, `seo`, `social`, `analytics`, `content`, `consulting`, `marketing` | Use the corresponding published service choice |
| `store` | Select `wordpress` with the store introduction |
| `app` | Select `hosting` with the app introduction |
| `general` | Clear the preset for multiple or unclear needs |
| Other | Return `unavailable` without creating a link |

## Direct submission

For a direct voice request, verify the name, spell back the email address and summarize the request. Personal email is acceptable. A callback also needs a verified phone number. A company, website, budget and timeline are optional. Ask for permission to send the specific message to Henry. A request to see a form gives permission only to offer a review link.

| Intent for `submit_enquiry` | EmDash Forms inbox | What Henry receives if saved |
| --- | --- | --- |
| `project` | Project enquiries | A project enquiry or brief |
| `follow_up` | Project enquiries | A personal reply request with the preferred channel |
| `consultation` before a booking | Website Consultation | A request to arrange a time by email. No slot is reserved. |
| `consultation` after a confirmed booking | Website Consultation | A separately approved brief identifying the existing appointment. No further scheduling is needed. |

The [enquiry handler](../src/lib/alex-enquiry.ts) authenticates `POST /api/alex/enquiry` and checks the platform agent and conversation IDs, intent, contact fields and `confirmed: true`. A flag cannot prove what was spoken. The site selects the subject and destination. The inbox receives summarized notes and a record keyed by a hash of the conversation ID. It receives neither a full transcript nor the raw conversation ID.

**One confirmed request per conversation.** [Inbox delivery](../src/lib/enquiry-inbox.ts) saves the request before attempting an email alert. An identical repeat reuses the record. Changed details leave the original intact. Voice retries cannot resend the alert. A saved request, accepted email and booked appointment are separate outcomes.

| Webhook result | How Alex responds |
| --- | --- |
| `submitted` | Confirm submission. Make no claim that Henry read an email or that a time was booked. |
| `previous_request_unchanged` | Explain that the original request stands. Offer direct email for corrections. |
| `saved_notification_unconfirmed` | Say the request was saved and the email alert is unconfirmed. Do not send it again. |
| Explicit field validation failure before saving | Correct the fields, repeat the read-back and obtain fresh permission. |
| `unconfirmed`, timeout or ambiguous failure | Explain that delivery is uncertain. Do not retry by voice. Offer a direct way to check with Henry. Check Forms before any manual resend. |

## Scheduling

The [free first Website Consultation](https://cal.com/henry-perkins-dhxr4t/30min) is 30 minutes with Henry by Cal Video. The public event specifies two hours’ minimum notice. Cal.com applies the event’s buffers. Use the returned openings instead of calculating availability locally.

1. Ask for a date and time zone. Resolve ambiguous dates and use an IANA zone. `get_available_slots` reads Cal.com `GET /v2/slots` with `cal-api-version: 2024-09-04`. Offer up to three returned openings in the visitor’s zone. If none are available, offer another day or scheduling by email. Checking availability reserves nothing.
2. After selection, verify the name and spell back the email. Read back the date, time, zone, duration, host and video format. Explain what goes to Cal.com. Get explicit agreement to book that appointment.
3. `book_meeting` calls the protected `POST /api/alex/booking`. The [booking handler](../src/lib/alex-booking.ts) validates the agent and conversation, confirmation flag, attendee, event `8262557`, local time, zone and UTC instant. It uses atomic claims keyed by conversation and attendee/time to prevent duplicates, rechecks the slot, then calls `POST /v2/bookings` with `cal-api-version: 2026-02-25`. Both outbound calls use manual redirect handling. A redirect leaves the outcome unconfirmed.

| Result | Required next step |
| --- | --- |
| `success` with `data.status=accepted` and matching details | Confirm only the matching event, attendee, start and 30-minute duration. An optional brief needs **separate** permission. Begin its notes with “Already booked via Cal.com” and include the appointment time. A failed notification leaves the booking intact. |
| `pending` | Explain that approval is outstanding. Wait for confirmation. Do not book again or describe the time as confirmed. |
| Explicit `conflict` | Offer a new selection, repeat the complete read-back and obtain fresh consent. A generic HTTP 409 is insufficient. |
| `mismatch`, `busy`, `previous_attempt`, timeout or other uncertain outcome | Immediately say the appointment is unconfirmed. Ask the visitor to check email and verify directly with Henry at henry@lakefrontdigital.io. Stop all booking and enquiry writes for the rest of the conversation, even after switching procedures. |

Refer changes or cancellations of existing appointments to Henry. Reconcile ambiguous provider results in Cal.com before taking any manual action.

## Knowledge and privacy

- **Knowledge.** One approved FAQ is included in the prompt. Retrieval is enabled for nine daily-refresh sources on `lakefrontdigital.io` — `/`, `/services`, `/hosting`, `/contact`, `/consultation`, `/privacy`, `/terms`, `/blog/on-page-optimization` and `/blog/seo-content-strategy`. The embedding model is `e5_mistral_7b_instruct` with up to eight retrieved chunks. Review the FAQ, contact details, offer limits and retired URLs separately. Automatic source removal is off.
- **Extraction.** Exclude `.service-example`, `.lfw-header`, `.lfw-footer`, `#talk-with-alex`, `form`, `.lfw-done`, `.lfw-mobile-enquiry`, `dialog`, `.lfw-skip` and `nav`. After template changes, check Henry’s public contacts, the current privacy date, app hosting and both SEO guides. Verify that the sample traffic figure stays out of search results.
- **Recording.** ElevenLabs records and transcribes calls. Persistent user memory is disabled. Main has `retention_days=-1`, with `delete_audio`, `delete_transcript_and_pii` and `apply_to_existing_conversations` all false. Automatic expiry and retrospective deletion are off. The [30-day audio and 90-day transcript proposal](alex-retention.review.json) is inactive. The single provider retention period cannot enforce both deadlines alone. Forms, logs, email, calendar records and [measurement](december-preparation.md) have separate policies.
- **Authentication.** Both site webhooks use the ElevenLabs workspace secret `LAKEFRONT_ALEX_INTAKE` as the Authorization header. Its value is `Bearer`, one space and 32 random bytes encoded as 64 lowercase hexadecimal characters. The server verifies a SHA-256 digest of those 64 ASCII characters. Never forward the site credential to Cal.com or put secrets, raw exports or visitor data into URLs, client settings, logs or source control. Before rotating, reconcile outstanding attempts because the credential also keys booking fingerprints. Coordinate a fresh workspace secret and server verifier with both webhooks before retiring the old secret.

## Offline release check

Use Node 24 from the repository root. In the ElevenLabs plugin, run **Get Agent** for the public agent ID above. Omit `fields` to get the full object and omit both `branch_id` and `version_id` to read the latest Main. The [checker](../scripts/journey/agent.mjs) expects the **nested, snake_case response** with `agent_id`, `branch_id`, `main_branch_id`, `version_id`, `conversation_config`, `platform_settings`, `procedures` and `workflow.nodes`. Supply the object itself, without a tool wrapper, field-selection map or old flat snapshot. Keep any temporary export private, outside the repository. Use either command below.

```sh
node scripts/journey/agent.mjs /private/path/main.json
node scripts/journey/agent.mjs - < /private/path/main.json
```

This reads locally, makes no network requests and never generates a patch. It compares the site agent ID and [reviewed settings](../scripts/journey/alex-release.json), including the greeting, voice, allowed hosts, topic default, privacy switches, procedure versions, tool assignments, knowledge IDs and attached test IDs. The prompt check hashes the exact UTF-8 value of `conversation_config.agent.prompt.prompt` with SHA-256, without trimming or adding a newline.

Exit codes are `0` for a match, `1` for different or missing settings and `2` for usage, read or invalid input errors. Differences list field names only. Inspect the live traffic, procedure text, tool definitions, knowledge quality and test results separately in ElevenLabs. A saved export cannot establish that a configuration is still live.

## Release checks

1. Read Main, the proposed version, all four procedures, the five custom tool definitions and the merge preview. Check traffic, credentials by reference, knowledge extraction, widget notice and website compatibility. Record the previous versions before releasing.
2. Run `corepack pnpm test` and `corepack pnpm test:journey` in the isolated [journey environment](enquiry-journey.md#local-review). [Browser fixtures](../tests/browser/journey.spec.ts) exercise optional sharing, default `general`, topic resets, click-to-review corrections and preserved edits. They do not exercise the live voice agent.
3. Run all **19 attached ElevenLabs tests** on the exact proposed version with every tool mocked and unmatched calls configured to fail. Inspect the call sequence as well as the verdicts. Recording refusal must end intake. The wrong-appointment case must show one `book_meeting`, zero `submit_enquiry` calls and immediate guidance to check email and contact Henry. An evaluator can miss a second write.
4. Release compatible website code through the [checked deployment](../AGENTS.md#commands) first. Verify both Forms inboxes and that unsigned JSON POSTs to both Alex routes return 401. Publish the reviewed agent and procedures together. Re-read Main, its traffic and effective settings. Update this release record and the reviewed settings together after inspection. Keep raw prompt text out of Git.
5. Unmocked bookings can send real invitations. Direct submission can create an inbox entry and attempt an email alert. For the first authorized submission, check the saved record, reply address and notification independently. Verify appointments separately in Cal.com.

### Rollback

Restore the previous agent and matching procedures before restoring the website. For the 20 December release the prior Main version was `agtvrsn_2101ma8vc4w3f0paxdfrq4pr4chn` and the previous site was [`9a2c583`](https://github.com/henryperkins/my-wordpress-site/commit/9a2c583c18be33060df9004adb8f35aadce7af3e), Worker `c0786e24-367c-4c54-a156-75a793cc9c22`. Recheck traffic, tool scope and both public forms. Existing bookings and inbox records require independent reconciliation.

## Monitor and reconcile

The [hourly monitor](../src/lib/alex-monitor.ts) logs an aggregate `[alex]` warning for new Alex records at least five minutes old with `failed` or `sending` notification state. Check the [Forms inbox](enquiry-inbox.md), delivery logs and triage status. Mail acceptance does not prove receipt. A warning must never trigger a voice resend.

Track accepted appointments separately from offers, pending results and emailed requests. Reconcile provider outcomes with transcript scoring and review questions answered, optional-field refusals, corrections, failures and uncertain results by release. Use aggregate counts without contact values. Direct Alex saves and bookings are excluded from the website’s enquiry counters.
