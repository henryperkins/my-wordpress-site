# Alex and the Lakefront enquiry inbox

Alex can explain services, offer a form or send one confirmed request per conversation. Alex also lets visitors book a [Free Website Consultation](https://cal.com/henry-perkins-dhxr4t/30min) or have Henry arrange a time by email. The appointment is 30 minutes by Cal Video.

## Release checks

1. Review the [candidate and all three procedures](https://elevenlabs.io/app/agents/agents/agent_7501m6sm6e8kea2tqzzvqqa6y2sb/architect?branchId=agtbrch_2101m6sm6t72fqa9gscwpzqg9e65). Keep tool mocking enabled in tests. The simulations cover booking, refusal, unavailable slots, pending approval, uncertain results, requests by email, withdrawal, delivery failure, duplicate prevention and browsing. With mocks disabled, booking a slot sends a real invitation.
2. Release the site through its normal checked deployment before publishing Alex. Verify that the existing EmDash Forms plugin and both inboxes are active. An unsigned JSON POST to `/api/alex/enquiry` must return 401. The old widget can continue running during the rollout.
3. Check the candidate on the website with browser tools available. Confirm that an on-screen link needs a click, visitors can correct the populated form, and refusing permission ends intake. A dashboard conversation alone cannot exercise the website callbacks.
4. Publish the reviewed agent and procedures together when ready. A genuine unmocked submission will create a Forms record and notify the owner. Check the first approved submission in EmDash and verify the reply address and notification separately.

To roll back, return the agent to its previous version before rolling back the website. The public forms remain available independently.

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

The lazy-loaded widget registers `show_service_page` and `show_enquiry_form` on each call. They produce links to fixed Lakefront destinations. A click opens another page in a new tab to keep the call active, or focuses the form already on the page. Prefill fills blank fields and can correct untouched Alex values in the same call. It preserves visitor edits and asks for manual review on conflicts. It uses in-memory values, checks the new tab and origin and never submits the form. If prefill is unavailable, the visitor can type into the ordinary form. A new call, page exit or five-minute timeout clears the action.

## Monitor and reconcile

Monitor Workers logs for `[alex]` warnings. Every hour the existing schedule checks the number of new Alex submissions with a failed alert or a send pending over five minutes. The monitor only records a count. Review the saved request in Forms, verify mail delivery independently and update triage once handled. Do not send again from the voice tool.

Measure accepted calendar results separately from offers, pending requests and email scheduling. Use provider outcomes to reconcile any transcript scoring. Track information answers, optional-field refusals, corrected contact details, failed tools and unknown outcomes by release. Report counts when the denominator is small. Never include contact values in monitoring.

The agent uses the approved service FAQ plus canonical website sources. Update the FAQ when the consultation or pricing offer changes. Keep search results and form-success states out of retrieval. Review retention across conversation history, Forms, logs, email and calendar before enabling expiry. Avoid deleting existing client records via blanket form retention.
