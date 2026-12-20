# Alex and the Lakefront enquiry inbox

Alex can explain services, offer a form or send one confirmed request per conversation. Alex also lets visitors book a [Free Website Consultation](https://cal.com/henry-perkins-dhxr4t/30min) or have Henry arrange a time by email. The appointment is 30 minutes by Cal Video.

## Release checks

1. Review the [candidate](https://elevenlabs.io/app/agents/agents/agent_7501m6sm6e8kea2tqzzvqqa6y2sb/architect?branchId=agtbrch_2601ma90q61xea6ardcqd9bw7vve) against [Main](https://elevenlabs.io/app/agents/agents/agent_7501m6sm6e8kea2tqzzvqqa6y2sb/architect?branchId=agtbrch_2101m6sm6t72fqa9gscwpzqg9e65). Check all four procedures, the scoped client tools, knowledge sources, greeting and the merge preview. Run the 19 attached tests on the exact candidate version with all tools mocked and unmatched mocks set to raise an error. An unmocked booking sends a real invitation.
2. Release the site through its normal checked deployment before publishing Alex. Verify that the existing EmDash Forms plugin and both inboxes are active. An unsigned JSON POST to `/api/alex/enquiry` must return 401. The old widget can continue running during the rollout.
3. Check the website with the browser fixtures. Verify that the new visitor topic defaults to `general`, a service change clears the opt-in and only a click can apply a correction. Test the agent’s part separately with simulated tools. Confirm that refusing recording ends intake and mismatched booking details lead to verification with Henry without a second write.
4. Publish the reviewed agent and procedures together when ready. A genuine unmocked submission will create a Forms record and notify the owner. Check the first approved submission in EmDash and verify the reply address and notification separately.

To roll back, return the agent to its previous version before rolling back the website. The public forms remain available independently.

Check the actual tool calls as well as each test verdict. In the wrong-appointment simulation, expect one `book_meeting` and zero `submit_enquiry` calls. The first response after the mismatch should say the appointment is unconfirmed and direct the visitor to check email and contact Henry. An evaluator can treat an additional enquiry as a separate action and still report a pass. An uncertain result ends writes for that conversation, including after a procedure switch.

## What gets delivered

| Request | EmDash Forms inbox | Follow-up |
| --- | --- | --- |
| Consultation by email | Website Consultation | Henry emails to arrange a time |
| Confirmed Cal.com consultation with approved brief | Website Consultation | The notes identify the existing appointment. No further scheduling is needed. |
| Project | Project enquiries | Henry replies about the brief |
| Personal follow-up | Project enquiries | The notes include the requested reply channel |

The `submit_enquiry` webhook requires a name, email, intent, explicit confirmation and the platform-provided agent and conversation IDs. Alex must verify the details and obtain permission after the read-back. The server checks the tool’s confirmation flag. It cannot independently assess speech. A requested callback also requires a phone number. The subject and destination come from the site. Optional context is summarized in notes. The inbox receives no full transcript or raw conversation ID.

The handler reuses the [existing inbox and email delivery](enquiry-inbox.md). A hash of the conversation ID identifies one record. Identical retries after success reuse it. Changed details after submission leave the first request in place. An interrupted or ambiguous send may already have reached the inbox. Check the record before any manual retry.

| Result | What Alex can say |
| --- | --- |
| `submitted` | The request was submitted. This status alone cannot confirm a booking. |
| `previous_request_unchanged` | The earlier request remains unchanged. Offer direct email for a correction. |
| `saved_notification_unconfirmed` | The inbox has the request. Email notification is unconfirmed. |
| Validation failure | Correct the affected fields and repeat verification and permission. |
| Timeout or other failure | Delivery is uncertain. Offer the form or direct email. Never automatically resubmit. |

## Scheduling

Only the verification step can use the two calendar webhooks. Availability uses the public 30-minute event. Booking and enquiry requests must authenticate to the website. Never forward the website credential to Cal.com.

- `get_available_slots` reads `GET /v2/slots` using version `2024-09-04`. Alex asks for the date and visitor’s time zone and offers returned openings in that zone. The 15-minute buffer follows the appointment. Cal.com controls availability and the two-hour minimum notice.
- `book_meeting` calls the protected site booking route. It requires an explicit confirmation flag, verified contact, local wall time, zone, UTC instant, fixed event and system context. The agent obtains permission after a complete read-back. A model flag cannot independently prove spoken consent.
- The server checks local time with IANA rules and rechecks availability. It claims the conversation and attendee/instant using atomic storage operations and keyed fingerprints. A confirmed response requires a matching accepted event, attendee, start and 30-minute duration. A timeout, in-flight attempt, pending response or mismatch cannot trigger another booking. Only an explicit slot conflict allows a new selection after a fresh read-back.
- Both calendar requests use [manual redirect handling](https://developers.cloudflare.com/workers/runtime-apis/request/). A redirect returns an unconfirmed outcome for review. The Worker never forwards the attendee to a new destination. Its pinned compatibility settings reject the Fetch API’s error mode before a request leaves the Worker.
- For a pending request, wait for confirmation. If the provider outcome is uncertain, verify it in Cal.com before taking further action. Review outstanding attempts before rotating the shared credential because it also keys the deduplication hashes.
- If the visitor approves sending the brief, the agent records an accepted appointment in EmDash with notes beginning “Already booked via Cal.com”. A failed inbox notification leaves the appointment intact. The existing form and email request remain available independently.

## Credentials and browser behavior

The ElevenLabs workspace secret `LAKEFRONT_ALEX_INTAKE` supplies the Authorization header. It contains the word Bearer, one space and 32 cryptographically random bytes encoded as 64 lowercase hexadecimal characters. The server route holds only the SHA-256 digest of the 64 ASCII characters. The digest cannot authenticate a request. For rotation, create a fresh workspace secret, update the server verifier and coordinate the webhook change before retiring the old secret. Never put the bearer, a personal API key or visitor data into client configuration or URLs.

The lazy-loaded widget registers `show_service_page` and `show_enquiry_form` on each call. A page link and an editable review can coexist. Both use fixed Lakefront destinations. A click opens another page in a new tab to keep the call active, or focuses a form already on the page. The review checks the tab, origin, path and previous query before reusing an unsent form. It preserves typed and cleared values. Visitors can always edit the ordinary form and decide whether to submit it. **Clear draft** removes the pending link and prefill. It leaves any open form alone. The links have separate five-minute timers. A new call or page exit clears both.

### Topic contract

The site sets the ElevenLabs [dynamic variable](https://elevenlabs.io/docs/eleven-agents/customization/personalization/dynamic-variables) `visitor_topic` at voice start. Only the unchecked-by-default **Share this topic with Alex** control can opt in a specific topic. Use the same `general` fallback in provider test placeholders and every website embed. The site sends no page URL, proposed question, form text or contact information in this variable. The agent treats the value as a hint and follows the visitor’s latest words. A service topic cannot authorize a write.

The optional string `topic` on the client tool `show_enquiry_form` applies only to project reviews. The procedure can change it during a conversation. Keep the schema aligned with [the website mappings](../src/lib/enquiry-journey.ts).

| Tool value | Project review |
| --- | --- |
| Omitted | Keep the current draft preset or the original local context |
| `wordpress`, `hosting`, `performance`, `seo`, `social`, `analytics`, `content`, `consulting`, `marketing` | Corresponding published service choice |
| `store` | `wordpress` with the store introduction |
| `app` | `hosting` with the app introduction |
| `general` | Clear the preset for multiple or unclear needs |
| Other | Return `unavailable` without creating a link |

The 20 December candidate uses a separate client tool with the same name on the existing three workflow nodes. The shared original remains available for rollback. The browser returns `link_shown` after rendering the link. The visitor must still open, check and send the form. A service change updates the heading, checked need and form route only on review. A visitor’s edits win.

### Published knowledge

The candidate uses a verified FAQ and nine daily-refresh URL sources. These cover Home, Services, Hosting, Contact, Website Consultation, Privacy, Terms, On-page optimization, and SEO and content strategy for small businesses. They read the public output of EmDash. Keep the FAQ’s public contact details and offer limits under editorial review. Check for stale or retired URLs separately because automatic removal is off. The old documents remain available outside the candidate for rollback.

Exclude `.service-example`, `.lfw-header`, `.lfw-footer`, `#talk-with-alex`, `form`, `.lfw-done`, `.lfw-mobile-enquiry`, `dialog`, `.lfw-skip` and `nav`. After a template change, inspect the extracted text and search for Henry’s public contacts, the current privacy date, app hosting, the two SEO guides and the sample traffic figure. No example figure should appear as a searchable result.

## Monitor and reconcile

Monitor Workers logs for `[alex]` warnings. Every hour the existing schedule checks the number of new Alex submissions with a failed alert or a send pending over five minutes. The monitor only records a count. Review the saved request in Forms, verify mail delivery independently and update triage once handled. Do not send again from the voice tool.

Measure accepted calendar results separately from offers, pending requests and email scheduling. Use provider outcomes to reconcile any transcript scoring. Track information answers, optional-field refusals, corrected contact details, failed tools and unknown outcomes by release. Report counts when the denominator is small. Never include contact values in monitoring.

The [retention review](alex-retention.review.json) remains a proposal. ElevenLabs provides one [retention period](https://elevenlabs.io/docs/eleven-agents/customization/privacy/retention) with separate deletion switches for audio and transcripts. A 30-day audio and 90-day transcript split would need a second verified mechanism. Until the owner approves an enforceable schedule, leave expiry and retrospective deletion off. Keep Forms, logs, email, calendar and counter policies separate.
