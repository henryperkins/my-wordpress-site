# Lakefront enquiry inbox

`@emdash-cms/plugin-forms` runs natively in the site Worker. The adapter in
`src/lib/forms-plugin.ts` retains the official Forms admin pages, submissions
management, CSV/JSON export and Recent Submissions widget. Its first activation
creates `lakefront-project-enquiry` and `lakefront-website-consultation` using
insert-only writes. Existing definitions and submissions survive deployment and
reactivation.

## Public submission path

The CMS-owned `lf_enquiry` blocks keep their existing fields, choices and copy.
See [enquiry copy for existing pages](enquiry-copy.md) for saved copy and service link defaults.
They post to `POST /api/enquiry`, which:

1. Normalizes and validates the visible fields, including on a spam-check hit. A phone number is optional.
   When given, it needs ten digits with a US area code, with or without `+1` or `1` first. Alex's own tool
   accepts any number with at least seven digits, because the caller has already confirmed it aloud.
2. Uses the request-scoped database, including EmDash's anonymous middleware path.
3. Checks that Forms and the destination inbox are active.
4. Saves the submission in its form’s inbox. Public web submissions are screened by four server-side layers with no CAPTCHA or extra fields: a missing `Origin` header (browsers send one with every form post, even without JavaScript; a `null` value from a privacy setting passes), the `lf_check` honeypot, a pure content screen over `notes` (combining links, shouting/ALL-CAPS prose and recurring money-promise wording; never fetching links or scoring `website`), and an atomic per-sender burst quota (`enquiry_guards` in EmDash plugin storage, allowing one new public submission per normalized email and form every 10 minutes). Held submissions enter **Archived** as `Suppressed (spam check)` without emailing the owner or recording conversion counts. Other valid enquiries enter **New** before the site attempts an owner alert through `ENQUIRY_EMAIL`.
5. Returns the existing JSON response or ordinary form-post 303 redirect without revealing whether a submission was held.

The native adapter removes Forms' stock public `submit` and `definition` routes,
its Portable Text block and its Astro component registration. There is no second
anonymous endpoint, file-upload path or public form embed. Forms editor changes
affect inbox definitions; they do not change a Lakefront page block. Field rules,
spam settings, notification recipients, autoresponders and webhooks in the Forms
editor do not control `/api/enquiry`. That endpoint retains Lakefront's existing
validation, honeypot, sender, recipient and visitor Reply-To.

## Delivery and retries

**Email notification** in submission details records `Sending`, `Sent`,
`Failed` or `Suppressed (spam check)`. `Sent` means the provider accepted the email.

Review **Archived** under each form’s **Submissions**. A record marked
`Suppressed (spam check)` contains the visitor’s normalized fields. The owner
can reply directly if it is a genuine enquiry. Triage changes and duplicate POSTs
do not send a notification for a held record, and held records are excluded from
optional conversion counts (do not fold a held record later judged genuine into
automatic totals; note it separately if needed). Older open forms may submit
`company_site` with a company name from browser autofill. The endpoint ignores
that legacy field. A failed inbox write follows the ordinary delivery-error path.

### Spam guard privacy and retention

The burst quota uses a separate `enquiry_guards` collection in `_plugin_storage`
(invisible to Forms admin lists, exports and submission counts, with no new D1
table, migration, plugin capability or Cloudflare binding). Each key is a
SHA-256 hash of normalized `email.trim().toLowerCase()` plus destination form ID
(prefixed `enquiry-guard:`), keeping `/contact` and `/consultation` independent
without stripping plus aliases or dots. Stored values contain only opaque
submission IDs and numeric timestamps — never raw email addresses, names, notes,
URLs, IPs, user agents, referers or countries.

- Honeypot hits and posts without an `Origin` bypass the quota so an autofill false positive cannot consume a genuine sender’s slot.
- A content-held first submission consumes the sender’s slot so a burst cannot slip a later clean-looking message through.
- Same-ID retries and duplicate POSTs bypass the quota and preserve idempotency; direct `/api/alex/enquiry` submissions use an object token and bypass both the content screen and the quota.
- If guard storage is absent, throws or exhausts compare-and-set retries, delivery logs `[enquiry] spam guard unavailable` (with no contact or database details) and fails open so genuine leads are never lost while honeypot and content screening still run.
- Expired entries are pruned lazily on the next claim, and the hourly maintenance schedule removes `enquiry_guards` rows older than 24 hours (`[enquiry] guard cleanup unavailable` on failure). The published Privacy Policy (effective 18 December 2026) discloses this short-lived hashed sender anti-abuse storage and 24-hour deletion.

An opaque UUID and a hash of the normalized enquiry identify a submission.
Enhanced forms retain the UUID through retries and rotate it for a new enquiry.
Without JavaScript, a failed return URL carries the UUID back to its hidden
field. The key is not authentication and grants no read access. Changed details
or a new key create a separate enquiry.

Ordinary form validation and inbox storage failures retain normalized form values and
field errors for 30 minutes in the adapter's existing `SESSION` KV binding. Each
failure uses a fresh `lf-enquiry-draft:` key with KV `expirationTtl: 1800`;
`lf_enquiry_draft` is an opaque HttpOnly, SameSite=Lax cookie, Secure on HTTPS.
The draft is scoped to its return page, form anchor and status; delivery failures
also require the matching retry token. Personal details and the draft read key
never enter the URL. Result pages bypass edge caching and send
`Cache-Control: private, no-store` before streaming. Reloads retain the draft;
replacement and successful submissions delete it and success clears the cookie.
Abandoned records expire in KV. Recovery can be unavailable if cookies are
blocked or KV is unavailable or has not yet made a write visible; delivery
feedback and the retry link still work.

Insert-only and revision-fenced writes prevent concurrent requests from claiming
the same send and preserve owner triage changes. The adapter also replaces the
stock admin update handler with revision-fenced writes, so an owner edit cannot
restore an old delivery state over an accepted send.

Both web forms confirm receipt once the inbox has saved the enquiry, even if
notification fails. Check the delivery state in Forms to find affected records.
Worker diagnostics retain a provider error code when available and omit submission
IDs, provider messages and database exceptions. Resubmitting the same written form with the same key can retry a failed notification.
A recorded successful send is never automatically repeated. If the Worker ends after provider acceptance but before recording it,
the enquiry stays `Sending`; inspect delivery logs before manually handling it.
Provider errors can themselves be ambiguous, so exactly-once email is not
guaranteed. Mail acceptance followed by an acknowledgement-write failure returns
success, logs the issue and leaves the saved record for review.

[Direct Alex submissions](alex-intake.md#direct-submission) are limited to one saved
request per conversation. An uncertain voice send must never be retried by voice.
Check Forms and the email delivery state independently. The hourly monitor only
reports a count of records needing review.

Submission counters are updated after persistence without overwriting current
form settings. Counter failures are logged and do not discard enquiries.

## Inbox operations

Open **Forms** in the admin, then choose **Submissions** for the relevant form.
Submissions can be marked read, starred, annotated, archived or exported.
Pausing a managed form stops new submissions for that destination.

The official 0.2.9 inbox displays the newest 50 matching records without a paging
control. CSV and JSON export paginate through all matching records; select the
stored form in the admin, which supplies its actual ID. Exporting via the plugin
API should likewise use the actual ID, not a slug alias.

The upstream inbox has a cramped mobile split view: opening details collapses
the adjacent submissions list at narrow widths. Details remain readable; return
to the list before choosing another record, or use a wider screen.

Initial definitions use no additional notification recipients, daily digest,
autoresponder or webhook. The existing enquiry email remains the single immediate
notification. Retention defaults to `0` (no automatic deletion); choose a policy
in Forms settings when the business retention period is decided. The existing
scheduled Worker handles Forms' weekly cleanup if retention is later configured.
The adapter grants only `email:send`, with no wildcard network or media-write
capability. Additional visitor IP, user-agent, referer and country metadata is
not collected by the enquiry integration.

## Verification

Run `pnpm test` on Node 24, `pnpm typecheck`, `pnpm build`, and
`pnpm exec playwright test --workers=1` against a populated local instance.
Browser tests intercept normal sends and exercise invalid redirects, draft cleanup
and a valid archived submission on localhost. Wrangler's local email simulation
supports checking the saved record, its notification state and duplicate retries
through the real endpoint.

After deployment, verify Forms is active, both definitions exist, the inbox
loads while signed in, private routes reject anonymous access, and the stock
submit route is absent. A single marked live test can verify saved data and
provider submission; inspect its stored delivery state and logs before retrying.
Send an `Origin` header with any scripted post, or the enquiry is archived as spam.
Cloudflare Email Routing and Google Workspace DNS are unrelated to this inbox
and need no changes.
