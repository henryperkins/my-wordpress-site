# EmDash upgrade work order

This file is the handoff for upgrading the project at `C:\Users\htper\my-wordpress-site` to the npm `latest` release. The updater resolved the direct packages, changed and installed them where needed, refreshed the project EmDash skills, and compared the installed core migration manifests. It did not edit application code, apply a database migration, or deploy the site.

## Package changes

- `@emdash-cms/cloudflare`: `1.6.0` → `1.7.1` (`^1.6.0` → `^1.7.1`)
- `@emdash-cms/plugin-forms`: `0.2.14` → `0.2.16` (`0.2.14` → `0.2.16`)
- `emdash`: `1.6.0` → `1.7.1` (`^1.6.0` → `^1.7.1`)

## Release entries to assess

These are the complete authored major, minor, and patch entries crossed by the direct EmDash packages in this project. Changesets dependency-bump entries and attribution wrappers have been removed. Check whether each entry affects code or configuration in this project. Do not adopt an unrelated feature merely because it appears here.

### Change 1

Applies to: `@emdash-cms/cloudflare@1.7.1` (patch)\
Source: [#5296](https://github.com/emdash-cms/emdash/pull/5296)

Fixes Cloudflare AI Search returning scheduled content once its scheduled time passed, even if it had not been published yet. Scheduled entries now appear in search results only after they are published. If you upgrade with scheduled entries already indexed, they appear once publication re-indexes them; reindex from the AI Search settings page if a published entry is missing.

### Change 2

Applies to: `@emdash-cms/cloudflare@1.7.1` (patch)\
Source: [#5025](https://github.com/emdash-cms/emdash/pull/5025)

Fixes the `durableObjects()` database adapter retrying every coalesced read one by one after the Durable Object rejects the batch as overloaded, which added load to an object that was already overloaded. Those reads now fail with the original overload error.

### Change 3

Applies to: `@emdash-cms/cloudflare@1.7.1` (patch), `emdash@1.7.1` (patch)\
Source: [#2449](https://github.com/emdash-cms/emdash/pull/2449)

Fixes Cloudflare image renditions ignoring Astro's `fit` and single-keyword `position` options. Images requested with `fit="cover"` now crop to fill their box, and `cover`, `contain`, and `inside` never enlarge small sources. `fill` uses Cloudflare's `squeeze` mode, which can enlarge small sources.

  Cached renditions that revalidate by ETag refresh after upgrading, and renditions with different crop positions no longer share an ETag. Image requests with a `fit` value that is not valid in an HTTP header no longer fail with a 500 error, and on Cloudflare the same holds for `position`.

### Change 4

Applies to: `@emdash-cms/cloudflare@1.7.1` (patch)\
Source: [#5311](https://github.com/emdash-cms/emdash/pull/5311)

Speeds up sandboxed plugin storage `putMany()` on Cloudflare D1 by writing records in batches instead of making a separate request for every record.

  Failure recovery changes: writes commit in chunks of up to 100 items. Previously, each successful item remained committed when a later item failed. A failed write now rolls back the entire failing chunk, including earlier writes and revision changes in that chunk. Completed chunks remain committed, and later chunks are not attempted. After a rejection, read stored values before deciding what to retry. Use sequential individual `put()` calls if recovery depends on per-item commits.

### Change 5

Applies to: `@emdash-cms/cloudflare@1.7.1` (patch), `emdash@1.7.1` (patch)\
Source: [#5299](https://github.com/emdash-cms/emdash/pull/5299)

Fixes site settings and redirect rules on requests that use a per-session database, such as playground sessions and Durable Object preview sessions created with `createPreviewMiddleware()`. Each session now reads its own `getSiteSettings()` values and redirect rules. Previously, sessions that shared a Worker isolate could receive the title, tagline and other settings, or the redirects, of a different session.

### Change 6

Applies to: `@emdash-cms/cloudflare@1.7.1` (patch)\
Source: [#5299](https://github.com/emdash-cms/emdash/pull/5299)

Updates the playground reset endpoint, `/_playground/reset`, to start a new session only on a `POST` request that sends the `X-EmDash-Request: 1` header. Following a link to the endpoint no longer clears the current playground session. The playground toolbar's reset button and the loading page's retry button send the new request, and the toolbar shows "Reset failed" when the reset does not complete.

### Change 7

Applies to: `@emdash-cms/cloudflare@1.7.1` (patch)\
Source: [#5296](https://github.com/emdash-cms/emdash/pull/5296)

Updates the Cloudflare Stream media provider to hide videos that require signed URLs, matching how the Cloudflare Images provider treats signed-only images. These videos no longer appear in the media picker, and looking one up by ID returns nothing. Entries that already reference such a video keep their saved media value.

### Change 8

Applies to: `@emdash-cms/cloudflare@1.7.0` (minor)\
Source: [#5109](https://github.com/emdash-cms/emdash/pull/5109)

Adds a `matchGroupsBy` option to the Cloudflare Access adapter so `roleMapping` can be keyed by IdP group ID instead of group display name. Some identity providers allow several groups with the same name and let members create groups, so with name matching a group named like a mapped key receives that key's role.

  Name matching stays the default. If members of your directory can create or rename groups, set `matchGroupsBy: "id"` and replace each group-name key with the group's `id` as reported by Access:

  ```ts
  auth: access({
    teamDomain: "myteam.cloudflareaccess.com",
    matchGroupsBy: "id",
    roleMapping: {
        "0b5c8e2a-3f1d-4c7e-9a61-2d4f8b7c1e90": 50,
    },
  }),
  ```

  The `[cf-access] Identity from Access` log line now includes each group's `id` as well as its name. Matching by ID only helps when those differ: some generic SAML and OIDC providers report the group name as its `id`, and in that case you should restrict who can create groups in your identity provider instead. GitHub team keys keep the `"organization-name/team-name"` form with either setting.

### Change 9

Applies to: `@emdash-cms/cloudflare@1.7.0` (minor), `emdash@1.7.0` (patch)\
Source: [#5152](https://github.com/emdash-cms/emdash/pull/5152)

Fixes scheduled Workers Cache purges by adding the named `EmDashWorker` entrypoint for sites that re-export it as their default Worker export.

  To enable the fix on an existing site, replace the object-style default export in `src/worker.ts` with this re-export:

  ```ts
  export {
    EmDashWorker as default,
    EmDashRoom,
    EmDashRoomSite,
    PluginBridge,
  } from "@emdash-cms/cloudflare/worker";
  ```

  Sites with custom fetch or scheduled handling should extend `EmDashWorker`; see the [Cloudflare deployment documentation](https://docs.emdashcms.com/deployment/cloudflare/#a-custom-fetch-handler) for the `handleRoomUpgrade` and `createScheduledHandler()` delegation points. Custom scheduled handlers must pass `invalidateViaDefaultEntrypoint: true` to opt into RPC invalidation. The legacy object default export and direct `createScheduledHandler()` usage remain compatible, but scheduled Workers Cache purges require `EmDashWorker` as the site's default. `emdash doctor` recognizes the subclass form and adds a migration hint for legacy object-style entrypoints while continuing to accept their scheduler wiring. Cache invalidation from co-editing rooms and the plugin bridge is unchanged.

### Change 10

Applies to: `@emdash-cms/cloudflare@1.7.0` (minor), `emdash@1.7.0` (minor)\
Source: [#4686](https://github.com/emdash-cms/emdash/pull/4686)

Adds editorial comments: threads that staff leave on an entry while reviewing it, separate from the public comments visitors post.

  A thread points at the whole entry, a field, a Portable Text block, or a range of text in a block, and holds a conversation that can be resolved and reopened. Threads are private to staff and never appear on the site.

  In the entry editor, select text in any Portable Text field and choose **Comment** in the formatting toolbar, or press ⌘⌥M (Ctrl+Alt+M), to start a thread beside it. To comment on an image, embed, divider or other non-text block, choose **Comment** in its block menu (or, without edit access, select the block and choose **Comment** in the toolbar above it), and to comment on a whole field, use the comment button at the end of the field's label row. The comment button in the editor bar, just before the settings panel toggle, shows or hides the margin and shows how many threads are open. Commenting needs no edit access: Contributors who can't edit an entry, and anyone viewing an entry while someone else holds its edit lock, can still select text and comment. Commented text stays highlighted as you edit, and a thread whose text was deleted is listed as detached with the text it referred to. Links of the form `?thread=<id>` open the editor with that thread selected and its text in view, and **Go to text** on an open thread selects the text it refers to.

  The API lives under each entry, at `/_emdash/api/content/{collection}/{id}/threads`, with routes to list and start threads, reply, edit and delete comments, resolve and reopen threads, and store anchors after the entry's content changes. Each thread and comment in a response carries `can` flags that say what the caller may do with it.

  #### Mentions and email

  Type `@` in a comment to mention someone who can take part in threads. A comment body stores each mention as `<@USER_ID>`, and every thread in a response lists the users it mentions under `mentions`, with their current names, so a renamed user shows the new name. `GET …/threads/mentionable?q=` returns up to 10 people to mention, matched by display name, without email addresses. A new comment, or an edit that adds a mention, fails with `VALIDATION_ERROR` when it mentions a user who doesn't exist or can't take part. Mentions already in a comment don't stop it being edited.

  When the site has an email provider, a new comment emails the people it mentions, the thread's creator and the authors of its earlier comments that weren't deleted, except its own author, anyone who can no longer take part, and users whose email address isn't verified. Editing a comment to mention someone new emails only that person. The email has the entry's title, an excerpt of the comment and a link to the thread. Without an email provider, nothing is sent, and the comment is still saved. See [Comment on an entry](https://docs.emdashcms.com/guides/working-with-content/#comment-on-an-entry) for mentions and comment emails.

  #### MCP tools

  AI agents can review entries through five MCP tools: `editorial_thread_list`, `editorial_mentionable_list`, `editorial_thread_create`, `editorial_comment_create` and `editorial_thread_resolve`. A token needs the `content:read` scope for `editorial_thread_list` and `editorial_mentionable_list`, and the `content:write` scope for the other three. `editorial_mentionable_list` finds the user IDs that comment bodies mention as `<@USER_ID>`. The user behind the token needs the `editorial:comment` and `content:read_drafts` permissions for every tool.

  `editorial_thread_create` starts a thread on the whole entry, or on one field when you pass `field`. To comment on specific text, pass `field` and the exact `quote`, with optional `prefix` and `suffix` to tell repeated text apart. The tool finds the quote in the entry's current draft. Passing `prefix` or `suffix` without `quote` fails with `VALIDATION_ERROR`.

  #### Visual editing

  Editors can review threads on the site itself. In edit mode, each element bound with `{...entry.edit}` or `{...entry.edit.field}` shows a badge with the number of its open threads; threads on text and blocks in a field count toward that field's badge, and threads on a field the page doesn't show count toward the entry's badge. Hover over or tab to a bound element to show its comment button, which opens a popover where you can reply, resolve a thread you're allowed to resolve, follow **Open in admin**, and start a new thread on the entry or field.

  A Portable Text field rendered with `<PortableText>` in edit mode gets a badge of its own even when no element around it is bound with `{...entry.edit.field}`. Its text and block threads are highlighted in the page editor, and clicking a highlight opens a popover next to it with just the threads on that text while the cursor stays in the text, and the field's badge still lists all of them; press ⌘⌥M (Ctrl+Alt+M) in a highlight to move to its reply box instead. To start a thread on text, select it and choose **Comment** in the formatting toolbar, or press ⌘⌥M (Ctrl+Alt+M). When you edit text that a thread points at, the thread moves with it on the next save. The page editor now keeps each block's `_key` when it saves, instead of giving every block a new one, so links to a block from comments and other content survive edits made on the page.

  The toolbar loads threads with one request per entry on the page, at most four at a time, and only for signed-in users in edit mode who can take part in threads. The popover's code loads the first time someone opens it, from the editor-only `/_emdash/visual-editing/comments` page, which the site's Astro build bundles with `@astrojs/react`, as it does the inline editor. Pages for logged-out visitors don't change.

  #### Permissions

  Two permissions are new in `@emdash-cms/auth`. Every editorial route also needs `content:read_drafts`.

  - `editorial:comment` (Contributor and above): read threads, start them, and reply.
  - `editorial:manage` (Editor and above): resolve, reopen and delete any thread, and delete anyone's comment.

  A thread's creator may also resolve and reopen it, and so may the entry's author when they hold `content:edit_own`. A creator may delete their own thread until someone else replies, and only a comment's author may edit it. Storing recomputed anchors needs edit access to the entry and its current `_rev`.

  New playground sessions open with example threads on the "Building for the Long Term" post, from a demo reviewer, so visitors can reply, resolve and add their own.

  #### Upgrading

  A migration adds two tables, `_emdash_editorial_threads` and `_emdash_editorial_comments`. Threads stay while an entry is in the trash, where their comments and threads can still be deleted but not added, edited, resolved or moved, and are deleted with the entry or its collection. Site transfer leaves them out.

### Change 11

Applies to: `@emdash-cms/cloudflare@1.7.0` (patch), `emdash@1.7.0` (patch)\
Source: [`822ac68`](https://github.com/emdash-cms/emdash/commit/822ac68065a54a72252192919d8782846678a131)

On sites with an Astro `base`, admin and API requests under the base path, such as `/blog/_emdash/api/...`, now get the same authentication and request checks as the unprefixed paths. This includes the external auth provider, the `X-EmDash-Request` header, the admin Content-Security-Policy, the setup redirect and the write checks that run during a site transfer. Redirect rules, 404 logging and the visual editing toolbar no longer apply to these paths. This also covers a base with spaces or non-ASCII characters, such as `/my blog` or `/über`, whose requests arrive percent-encoded.

  API tokens sent to paths under the base were previously ignored. They are now accepted and scope-checked as on the unprefixed paths.

  In `@emdash-cms/cloudflare`, preview mode and playground mode now apply their route restrictions to paths under the base, and Hyperdrive no longer serves `_emdash` reads under the base from the cached binding.

### Change 12

Applies to: `@emdash-cms/cloudflare@1.7.0` (patch), `emdash@1.7.0` (patch)\
Source: [#5106](https://github.com/emdash-cms/emdash/pull/5106)

Fixes the D1 and Durable Object read-replica bookmark cookies (`__em_d1_bookmark`, `__em_do_bookmark`) being set on requests that carry an `Authorization: Bearer` header the site never verified. The cookie is now set only for a signed-in session or a token the site has accepted, so a valid token sent to a public page no longer receives one. Requests with a Bearer header are still routed to the primary database.

### Change 13

Applies to: `@emdash-cms/cloudflare@1.7.0` (patch)\
Source: [#5027](https://github.com/emdash-cms/emdash/pull/5027)

Fixes Cloudflare Access `roleMapping` ignoring GitHub teams and assigning `defaultRole` to new users. Use organization-qualified team names as mapping keys, such as `"my-org/Web Admins": 50`; bare team names are not matched because users can create identically named teams in other organizations. Teams are matched in the order returned by Access, after any IdP groups. Existing users keep their assigned roles unless `syncRoles` is enabled.

### Change 14

Applies to: `@emdash-cms/cloudflare@1.7.0` (patch), `emdash@1.7.0` (patch)\
Source: [#5143](https://github.com/emdash-cms/emdash/pull/5143)

Fixes the visual editing toolbar and Cloudflare preview toolbar overflowing on narrow screens. Both toolbars now wrap to fit the viewport, keeping the visual editing toolbar's **Publish** button, close buttons, and long status or error messages visible on mobile and in languages with longer labels.

### Change 15

Applies to: `@emdash-cms/cloudflare@1.7.0` (patch), `emdash@1.7.0` (patch)\
Source: [#4701](https://github.com/emdash-cms/emdash/pull/4701)

Fixes media served through EmDash's media route (R2 or local storage without a public bucket URL) being served as full-size originals in production when `siteUrl` isn't set in `astro.config.mjs` and neither `EMDASH_SITE_URL` nor `SITE_URL` is set at build time, as in the Cloudflare templates. On pages rendered on demand, the `Image` and `Gallery` components from `emdash/ui` now get resized WebP renditions and a responsive `srcset` without extra configuration, through the Cloudflare Images binding with the Cloudflare adapter's default image service, or through sharp on Node. Prerendered pages still need `siteUrl`, `EMDASH_SITE_URL` or `SITE_URL` when `astro build` runs. These images are served as the original file instead of failing when the Cloudflare Images binding returns an error, for example after the plan's monthly transformations run out, or on Node without `sharp` installed.

### Change 16

Applies to: `@emdash-cms/cloudflare@1.7.0` (patch), `emdash@1.7.0` (patch)\
Source: [#5164](https://github.com/emdash-cms/emdash/pull/5164)

Makes `emdash media repair-usage` stop safely before exhausting D1's per-request query allowance on Workers Paid, leaving queries available to release write leases and save status. Repair returns `CONTENT_USAGE_QUERY_LIMIT` and preserves its indexed-source count instead of returning a generic failure. This does not enable large collections to finish: resumable batches are not yet supported, and repeated runs restart at the first entry. Use `--json` and check the returned status rather than treating exit code `0` as complete coverage. The lower query allowance on Workers Free is not covered by this safeguard.

### Change 17

Applies to: `@emdash-cms/cloudflare@1.7.0` (patch)\
Source: [`770d9c8`](https://github.com/emdash-cms/emdash/commit/770d9c84c183b1fb47853227bcd42afb0c299e87)

Updates the plugin bridge for sandboxed plugins on Cloudflare to declare its internal helper methods as JavaScript private (`#`) members instead of TypeScript `private`. The bridge methods that plugins call are unchanged.

### Change 18

Applies to: `@emdash-cms/plugin-forms@0.2.16` (patch)\
Source: [#5295](https://github.com/emdash-cms/emdash/pull/5295)

Fixes form submission CSV exports so a value containing a carriage return is quoted and stays in one cell.

### Change 19

Applies to: `@emdash-cms/plugin-forms@0.2.16` (patch)\
Source: [#5246](https://github.com/emdash-cms/emdash/pull/5246)

Fixes radio and checkbox-group fields having no accessible name. The field label now renders as the group's `<legend>` inside the `<fieldset>` (still with the `ec-form-label` class) instead of a `<label>` that pointed at an element that does not exist, so screen readers announce the question together with its options. If your site styles forms with its own CSS, check any selectors that target `label.ec-form-label` or expect the label before the fieldset.

### Change 20

Applies to: `@emdash-cms/plugin-forms@0.2.16` (patch)\
Source: [#4419](https://github.com/emdash-cms/emdash/pull/4419)

Fixes two saves of the same form undoing each other's changes. A form update now leaves any field it does not send unchanged, instead of writing back the value it read at the start of the request. Saving a form in the editor no longer sets a form that was just paused from the forms list back to active, and pausing a form no longer reverts edits saved in the editor at the same moment.

### Change 21

Applies to: `@emdash-cms/plugin-forms@0.2.16` (patch)\
Source: [#5295](https://github.com/emdash-cms/emdash/pull/5295)

Fixes form file fields with an `accept` list allowing files whose declared content type is not in the list. An extension entry such as `.png` now matches only when the file name has that extension and the content type is the matching type, such as `image/png`, so `photo.png` sent as `image/jpeg` is rejected.

### Change 22

Applies to: `@emdash-cms/plugin-forms@0.2.15` (patch)\
Source: [#5127](https://github.com/emdash-cms/emdash/pull/5127)

Fixes form changes and submission counts overwriting each other. Recording a submission, deleting one and the retention cleanup now write only the form's submission counters, so a form paused, edited or deleted while a submission is being processed stays that way. Saving a form now writes only the fields it edits, so it no longer resets the submission count, and it returns not found instead of recreating a form that was deleted while the save was in progress. The submission count is recalculated from the stored submissions each time, which also corrects a count that was already wrong. The plugin now requires `emdash` 0.38.0 or later.

### Change 23

Applies to: `emdash@1.7.1` (patch)\
Source: [#5259](https://github.com/emdash-cms/emdash/pull/5259)

Fixes admin text resizing when Noto Sans finishes loading. The system-font fallback the admin shows first is now sized from the upright Latin face of Noto Sans rather than an italic Cyrillic one, so it closely matches the web font and text barely reflows when the font arrives.

### Change 24

Applies to: `emdash@1.7.1` (patch)\
Source: [#5300](https://github.com/emdash-cms/emdash/pull/5300)

Fixes the EmDash CLI sharing one stored login between every local dev server in the same project. Credentials saved by `emdash login` for a `localhost`, `127.0.0.1`, or `[::1]` URL now apply only to that exact scheme, host, and port, so dev servers on different ports keep separate logins.

  Existing local logins keep working: the first command you run against a local URL after upgrading moves the stored login to that URL. To use another local URL from the same project, run `emdash login --url <url>` for it.

### Change 25

Applies to: `emdash@1.7.1` (patch)\
Source: [#5300](https://github.com/emdash-cms/emdash/pull/5300)

Updates the EmDash CLI and `EmDashClient` from `emdash/client` to follow HTTP redirects only when they stay on the same origin. A redirect to a different scheme, host, or port, or a 307 or 308 redirect for a request with a body, is no longer followed with your stored token, refresh token, or `--header` values; the command reports the redirect status instead, and `emdash login` names the origin the site redirects to.

  If your site URL redirects elsewhere, for example from `http://` to `https://` or from `example.com` to `www.example.com`, pass the final URL with `--url` or `EMDASH_URL`, then run `emdash login` again for that URL.

### Change 26

Applies to: `emdash@1.7.1` (patch)\
Source: [#5300](https://github.com/emdash-cms/emdash/pull/5300)

Fixes EmDash CLI commands printing raw control characters from site responses in interactive terminal output. Line breaks, escape sequences, and other control characters in keys, values, and cursors now appear as visible escapes such as `\n` and `\x1b`, as do the site name, user details, and verification URL and code shown by `emdash login` and `emdash whoami`. Output with `--json`, or when stdout is not a terminal, is unchanged.

### Change 27

Applies to: `emdash@1.7.1` (patch)\
Source: [#5298](https://github.com/emdash-cms/emdash/pull/5298)

Updates client IP resolution on Cloudflare so EmDash no longer reads `X-Forwarded-For` implicitly when `CF-Connecting-IP` is absent. The IP used by auth rate limits, comment rate limits, comment reactions and plugin request metadata now comes from `CF-Connecting-IP` or from a header you list in `trustedProxyHeaders`.

  Requests from Cloudflare's edge always carry `CF-Connecting-IP`, so most sites see no change. If your Worker receives requests without it, for example through another proxy you control, add that proxy's header to `trustedProxyHeaders`, such as `trustedProxyHeaders: ["x-forwarded-for"]`.

### Change 28

Applies to: `emdash@1.7.1` (patch)\
Source: [#5220](https://github.com/emdash-cms/emdash/pull/5220)

Fixes long-running CLI commands failing when a stored login token expires. The CLI refreshes the token during the command and reuses it for later requests. If an import execution step still fails, the error includes the `emdash site import resume` command to continue it.

### Change 29

Applies to: `emdash@1.7.1` (patch)\
Source: [#5292](https://github.com/emdash-cms/emdash/pull/5292)

Decodes HTML entities (such as `&amp;` and `&#039;`) in WordPress site titles and taglines during WordPress plugin imports instead of storing them literally.

### Change 30

Applies to: `emdash@1.7.1` (patch)\
Source: [#5298](https://github.com/emdash-cms/emdash/pull/5298)

Fixes content saves by users who can edit only their own drafts, such as Contributors, so a save sent with an empty `_rev` fails with `409 CONFLICT` when the entry is published before the write, instead of changing the published entry's slug.

### Change 31

Applies to: `emdash@1.7.1` (patch)\
Source: [#5298](https://github.com/emdash-cms/emdash/pull/5298)

Fixes `POST /_emdash/api/content/{collection}/{id}/terms/{taxonomy}` for users who can edit only their own drafts, such as Contributors, so the request fails with `409 CONFLICT` when the entry is published while the request is in progress, instead of changing the published entry's terms.

### Change 32

Applies to: `emdash@1.7.1` (patch)\
Source: [#5285](https://github.com/emdash-cms/emdash/pull/5285)

Reduces server bundle size for sites that do not use the inline Portable Text editor or co-editing by keeping TipTap and ProseMirror out of the server build (for example, the Cloudflare blog template shrinks by about 240 KiB gzipped).

### Change 33

Applies to: `emdash@1.7.1` (patch)\
Source: [#5294](https://github.com/emdash-cms/emdash/pull/5294)

Fixes redundant layout-data reads on Cloudflare sites using both the object cache and Astro's route cache. Layout prefetch now reads fresh data in the page render's cache scope instead of reading the object cache and forcing the render to load the same data again.

### Change 34

Applies to: `emdash@1.7.1` (patch)\
Source: [#5242](https://github.com/emdash-cms/emdash/pull/5242)

Fixes dashboard Recent Activity showing an entry's slug instead of its title when the collection's `titleField` is set to a field other than `title`.

### Change 35

Applies to: `emdash@1.7.1` (patch)\
Source: [#5291](https://github.com/emdash-cms/emdash/pull/5291)

Fixes `getComments()` silently stopping at 100 approved comments on posts with larger threads by walking cursor pages up to the 500-comment cap.

### Change 36

Applies to: `emdash@1.7.1` (patch)\
Source: [#5018](https://github.com/emdash-cms/emdash/pull/5018)

Reduces SQLite and D1 rows read when listing plugin settings and other options by prefix, avoiding full-table scans while preserving existing prefix matching.

  Adds an index through a database migration. Sites using `check` migration mode must apply pending migrations before the upgraded application can initialize. Sites using `manual` mode can continue without the migration, but must apply it to benefit from the index.

### Change 37

Applies to: `emdash@1.7.1` (patch)\
Source: [#5287](https://github.com/emdash-cms/emdash/pull/5287)

Defers loading `sanitize-html` in `Embed` and `HtmlBlock` until raw HTML sanitization is needed. Pages rendering Portable Text without inline HTML or provider embed HTML no longer load the HTML sanitizer on cold start.

### Change 38

Applies to: `emdash@1.7.1` (patch)\
Source: [#5275](https://github.com/emdash-cms/emdash/pull/5275)

Reduces database work when loading dashboard content counts on large sites. On SQLite and D1, counts can use existing indexes without reading every full content row. Counts remain current on each load.

### Change 39

Applies to: `emdash@1.7.1` (patch)\
Source: [#5257](https://github.com/emdash-cms/emdash/pull/5257)

Adds each collection's `description` to the admin manifest, so the admin can size the Content Types list's loading rows before the full schema arrives. The field is present only when a collection has a description.

### Change 40

Applies to: `emdash@1.7.1` (patch)\
Source: [#5297](https://github.com/emdash-cms/emdash/pull/5297)

Limits marketplace plugin bundle downloads to 512 KB. Installing or updating a plugin from the marketplace now stops downloading a larger bundle and fails with `INVALID_BUNDLE`, instead of reading the whole response into memory before checking it. Bundles that unpack to more than 256 KB were already refused, so valid plugins are not affected.

### Change 41

Applies to: `emdash@1.7.1` (patch)\
Source: [#5297](https://github.com/emdash-cms/emdash/pull/5297)

Applies `maxUploadSize` to the whole request body of media uploads (`POST /_emdash/api/media`) and media replacements (`PUT /_emdash/api/media/{id}/replace`), including requests sent without a `Content-Length` header. The server now stops reading a multipart body once it exceeds `maxUploadSize` plus a 64 KB allowance for form fields and multipart framing, and responds with `413 PAYLOAD_TOO_LARGE`. Previously such a body was read in full before the file size was checked, and extra form fields were not counted. Clients that send larger bodies need a higher `maxUploadSize` in the EmDash integration options.

### Change 42

Applies to: `emdash@1.7.1` (patch)\
Source: [#5312](https://github.com/emdash-cms/emdash/pull/5312)

Returns mutable `no-store` `302` responses from `/_emdash/oauth/authorize` instead of `Response.redirect()`, so custom Astro middleware can add response headers without throwing `Can't modify immutable headers`.

### Change 43

Applies to: `emdash@1.7.1` (patch)\
Source: [#5300](https://github.com/emdash-cms/emdash/pull/5300)

Fixes rich text read through the CLI, MCP content tools, `EmDashClient`, or `portableTextToMarkdown` from `emdash/client` ending a preserved block's `<!--ec:block ... -->` comment early when the block's data contains `-->`. Markdown output now writes `<` and `>` in preserved block data as the JSON escapes `\u003c` and `\u003e`, which read back to the same block. Markdown written by earlier versions still reads back unchanged.

### Change 44

Applies to: `emdash@1.7.1` (patch)\
Source: [#5302](https://github.com/emdash-cms/emdash/pull/5302)

Fixes reference field limits on PostgreSQL so that two entries saved at the same moment can no longer both take the last slot on a relation limited by `maxParentsPerChild` or `maxChildrenPerParent`. The save that comes second is refused in the same way as a save made after the slot was taken. SQLite, libSQL and D1 already held the limit and are unaffected.

### Change 45

Applies to: `emdash@1.7.1` (patch)\
Source: [#5286](https://github.com/emdash-cms/emdash/pull/5286)

Omits client-only `react-day-picker/locale/*` calendar locales from SSR server bundles, and prunes excluded `react-day-picker/locale/*` chunks from client builds when `admin.locales` is configured.

### Change 46

Applies to: `emdash@1.7.1` (patch)\
Source: [#4917](https://github.com/emdash-cms/emdash/pull/4917)

Speeds up content saves, including admin autosave, on collections with revisions. Also fixes a save with a stale `_rev` that could store its draft over a schedule or unschedule landing at the same moment; it now returns `CONFLICT`.

### Change 47

Applies to: `emdash@1.7.1` (patch)\
Source: [#5297](https://github.com/emdash-cms/emdash/pull/5297)

Limits the size of remote images the Node.js image endpoint fetches for transformation to the site's `maxUploadSize` (50 MB by default). The endpoint now stops downloading a source image once it exceeds the limit and responds with `404`, instead of reading the whole response into memory. Sites that transform larger remote images can raise `maxUploadSize` in the EmDash integration options.

### Change 48

Applies to: `emdash@1.7.1` (patch)\
Source: [#5298](https://github.com/emdash-cms/emdash/pull/5298)

Updates co-editing presence so a user with no display name appears to others in the room as "Unnamed user", in each viewer's admin language, instead of by their email address. Give users a display name to have them shown by name.

### Change 49

Applies to: `emdash@1.7.1` (patch)\
Source: [#5302](https://github.com/emdash-cms/emdash/pull/5302)

Fixes co-editing on Node.js so a room socket that stops reading is disconnected once 8 MB of output is waiting to be sent to it, instead of the server holding an ever-growing queue in memory. The editor reconnects and resyncs as it does after any dropped connection.

### Change 50

Applies to: `emdash@1.7.1` (patch)\
Source: [#5264](https://github.com/emdash-cms/emdash/pull/5264)

Fixes content updates publishing draft edits when a collection schema read fails. The save now returns an error without changing content or revisions, rather than bypassing draft staging and field normalization.

### Change 51

Applies to: `emdash@1.7.1` (patch)\
Source: [#5271](https://github.com/emdash-cms/emdash/pull/5271)

Fixes local `$media.file` imports in the setup wizard and dev-bypass on Cloudflare Workers, including `astro dev`. Astro embeds referenced files from the seed directory so setup does not need runtime filesystem access. Embedded media increases the server bundle size and can exceed Cloudflare Workers script-size limits; use public URLs for large media collections.

### Change 52

Applies to: `emdash@1.7.1` (patch)\
Source: [#5302](https://github.com/emdash-cms/emdash/pull/5302)

Fixes the Node.js cron scheduler so that scheduling or cancelling several plugin cron tasks at once, or while a scheduled run is in progress, leaves a single wake-up. Previously, overlapping changes could leave extra timers that kept running cron and maintenance work more often than intended until the server restarted.

### Change 53

Applies to: `emdash@1.7.1` (patch)\
Source: [#5300](https://github.com/emdash-cms/emdash/pull/5300)

Fixes `emdash site export` accepting an export whose file index lists the same record chunk content under more than one path. Such an index never comes from a valid export. The command now stops with `TRANSFER_MANIFEST_INVALID` before downloading any files. A media file whose bytes match a record chunk is still downloaded once and written under both paths.

### Change 54

Applies to: `emdash@1.7.1` (patch)\
Source: [#5217](https://github.com/emdash-cms/emdash/pull/5217)

Fixes duplicate entries in revision history when publishing an unmodified draft. **Publish now** in the admin no longer saves first when there are no unsaved edits, and a content update (`PUT /_emdash/api/content/:collection/:id`) whose fields, slug, and reference selections match the current draft no longer creates a revision or stages a draft on a published entry. A manual save that matches an existing autosave now keeps that autosave revision instead of adding a copy.

### Change 55

Applies to: `emdash@1.7.1` (patch)\
Source: [#5216](https://github.com/emdash-cms/emdash/pull/5216)

Fixes media-usage maintenance getting stuck after an interrupted bulk repair, such as one that exceeded Cloudflare D1's per-invocation request limit. Maintenance can resume incremental reindexing 15 minutes after the last bulk repair attempt, allowing collection readiness and media usage counts to recover. Starting another bulk repair restarts that wait and can restart the maintenance scan from the first entry. A manual repair still running after 15 minutes can also be superseded by maintenance, including unbounded repairs on Node.js.

### Change 56

Applies to: `emdash@1.7.1` (patch)\
Source: [#5279](https://github.com/emdash-cms/emdash/pull/5279)

Fixes `emdash export-seed` leaving images in rich text, galleries, and content blocks pointing at the source database. Nested media now exports as `$media` references so seeding the export imports those images into the destination site.

### Change 57

Applies to: `emdash@1.7.1` (patch)\
Source: [#5204](https://github.com/emdash-cms/emdash/pull/5204)

Fixes JPEG image requests using Astro's `f=jpg` parameter falling back to the full-size original on Cloudflare. Both `jpg` and `jpeg` now select JPEG output for image transformations.

### Change 58

Applies to: `emdash@1.7.1` (patch)\
Source: [#5300](https://github.com/emdash-cms/emdash/pull/5300)

Fixes how `emdash import wordpress --execute` applies custom field mappings. A custom field mapped to `status`, or to a nested field under `status`, no longer replaces the `draft` status of a post that is password-protected in WordPress. Custom field names that contain a `__proto__`, `constructor`, or `prototype` segment, such as `section.__proto__.title`, are now skipped.

### Change 59

Applies to: `emdash@1.7.1` (patch)\
Source: [#5297](https://github.com/emdash-cms/emdash/pull/5297)

Limits the size of each attachment the WordPress importer downloads to the site's `maxUploadSize` (50 MB by default). An attachment over the limit is now reported as failed with "File exceeds the upload size limit", and the importer stops downloading it, instead of reading the whole file into memory. To import larger attachments, raise `maxUploadSize` in the EmDash integration options before running the import.

### Change 60

Applies to: `emdash@1.7.1` (patch)\
Source: [#5289](https://github.com/emdash-cms/emdash/pull/5289)

Removes a redundant redirect and settings freshness check on cacheable page requests to cold Workers, reducing database round trips before the response is returned.

### Change 61

Applies to: `emdash@1.7.0` (patch)\
Source: [#5104](https://github.com/emdash-cms/emdash/pull/5104)

Fixes Cloudflare Access sign-in for people whose Access email contains capital letters. New accounts are now stored with a lowercase email, so these sign-ins no longer fail with "Failed to provision user", and simultaneous first sign-ins no longer create a second account for the same person.

### Change 62

Applies to: `emdash@1.7.0` (patch)\
Source: [#5106](https://github.com/emdash-cms/emdash/pull/5106)

Fixes work deferred with `after()` possibly being dropped on Vercel and Netlify once the response is sent. `after()` now hands the task to the host's `waitUntil`: Netlify's request context, Vercel's request context, or `locals.waitUntil` when the site's own middleware sets one. Cloudflare keeps using its own `waitUntil`, and `@astrojs/node` still runs deferred work in the long-lived process.

### Change 63

Applies to: `emdash@1.7.0` (patch)\
Source: [#5106](https://github.com/emdash-cms/emdash/pull/5106)

Updates production responses from `/_emdash/api` routes to omit the `Server-Timing` header, so query counts and durations no longer vary between API requests that otherwise get the same answer. Pages and the admin still send the header, and `astro dev` still sends it on API responses.

### Change 64

Applies to: `emdash@1.7.0` (patch)\
Source: [#5116](https://github.com/emdash-cms/emdash/pull/5116)

Fixes Atmosphere sign-in leaving records in the database that were never removed. An OAuth state now stops working 10 minutes after the sign-in starts, as intended, and scheduled cleanup deletes the states of sign-ins that were started and never finished. Before, every abandoned attempt left a row in `_plugin_storage` that stayed there.

  Atmosphere sign-in also no longer stores the access and refresh tokens it receives from an account's provider. They were written for every completed callback, including accounts the site then refused, and never used again. Scheduled cleanup deletes the token sets stored by earlier versions.

  The cleanup of existing rows needs `emdash` upgraded, and the 10-minute state expiry and the end of token storage need `@emdash-cms/auth-atproto` upgraded.

  Also fixes `/.well-known/atproto-client-metadata.json` using the host of the incoming request for `client_id` and `redirect_uris`. It now uses `siteUrl` (or `EMDASH_SITE_URL`), the same origin the login route sends to the account's provider, so sign-in no longer fails behind reverse proxies that forward a different `Host`.

### Change 65

Applies to: `emdash@1.7.0` (patch)\
Source: [#5106](https://github.com/emdash-cms/emdash/pull/5106)

Updates `POST /_emdash/api/auth/magic-link/send` and `POST /_emdash/api/auth/signup/request` to respond before looking up the account and sending the email, so the response time is the same for every address and no longer depends on the email provider's speed. This applies on Cloudflare, `@astrojs/node`, Vercel and Netlify, and on sites whose own middleware sets `locals.waitUntil`. On other hosts the email is still sent before responding, as before. Delivery errors are still logged on the server.

### Change 66

Applies to: `emdash@1.7.0` (patch)\
Source: [#5145](https://github.com/emdash-cms/emdash/pull/5145)

Fixes admin content list and list API searches failing on Cloudflare D1 with long or multibyte search terms, whether collection search is enabled or disabled.

### Change 67

Applies to: `emdash@1.7.0` (patch)\
Source: [#5077](https://github.com/emdash-cms/emdash/pull/5077)

Fixes plugin routes on Cloudflare staying broken with the error "This promise was created by a request that has since ended, so it can never settle" after cancellation during storage index checks or creation. Later requests can recover, and requests that wait too long for synchronization receive a `503 STORAGE_INDEXES_NOT_READY` response instead of hanging.

  If cancellation interrupts an index removal whose outcome remains unknown, state-changing plugin routes stay blocked with 503. If its response never settles, this block lasts for the runtime's lifetime and a restart is required to clear it. Automatic recovery from an abandoned destructive schema operation is not included.

### Change 68

Applies to: `emdash@1.7.0` (patch)\
Source: [`69a77ad`](https://github.com/emdash-cms/emdash/commit/69a77ad6c74154ecd97781002c1b1176a4a47ad5)

Updates how EmDash decides that it is running in development. The development-only endpoints (`auth/dev-bypass`, `setup/dev-bypass`, `setup/dev-reset`, `dev/emails`, `dev/scheduled-tasks`, and `typegen`), the passkey sign-in fallback for external auth, the console email provider, the relaxed admin `Content-Security-Policy`, `Server-Timing` on `/_emdash/api` responses, and OAuth credentials read from build-time environment variables now apply only under the `astro dev` command. Before, a site built with `astro build` and `NODE_ENV` set to anything other than `production` also got them.

### Change 69

Applies to: `emdash@1.7.0` (patch)\
Source: [#5015](https://github.com/emdash-cms/emdash/pull/5015)

Fixes `emdash content get --published` returning draft values when an entry has a pending draft. It now returns the published values. `EmDashClient.get()` also accepts a `published: true` option.

### Change 70

Applies to: `emdash@1.7.0` (patch)\
Source: [#5088](https://github.com/emdash-cms/emdash/pull/5088)

`emdash login` and `emdash-plugin login` now open the sign-in page in your browser only when its address is an `http:` or `https:` URL. Any other address is still printed, so you can open it yourself. On Windows, `emdash-plugin login` now passes the full authorization URL to the browser, including the part after the first `&`.

### Change 71

Applies to: `emdash@1.7.0` (patch)\
Source: [#5172](https://github.com/emdash-cms/emdash/pull/5172)

Fixes `emdash login` giving up with "Token exchange failed: [object Object]" while it waits for approval. When the token endpoint's rate limit answers with 429, for example because a second login is polling from the same IP address, the command now waits for `Retry-After` and keeps polling. Other API errors are reported with their message.

### Change 72

Applies to: `emdash@1.7.0` (patch)\
Source: [#5042](https://github.com/emdash-cms/emdash/pull/5042)

Fixes Cloudflare dev servers reloading the worker several times on the first page an editor visits, which could make that request take ten seconds or more. The inline editor's dependencies are now optimized when the dev server starts, whether or not co-editing is enabled.

### Change 73

Applies to: `emdash@1.7.0` (patch)\
Source: [#5119](https://github.com/emdash-cms/emdash/pull/5119)

Updates `comment:beforeCreate` so that only the `authorName`, `authorEmail`, `body`, and `metadata` a handler returns are used. Changes a handler makes to `collection`, `contentId`, `parentId`, `authorUserId`, `ipHash`, or `userAgent` are now ignored, and the comment keeps the values from the submission. A plugin that rewrote those fields from this hook no longer can.

### Change 74

Applies to: `emdash@1.7.0` (patch)\
Source: [#5096](https://github.com/emdash-cms/emdash/pull/5096)

Limits the length of two values stored from public requests:

  - The public comment endpoint now rejects an author email address longer than 254 characters with a `400` validation error, as it already does for over-long names and comment bodies. The `<CommentForm>` email input has a matching `maxlength`. Comments stored before upgrading are not changed.
  - The 404 log no longer records requests whose path is longer than 2,048 characters. Visitors still get the same 404 response.

### Change 75

Applies to: `emdash@1.7.0` (patch)\
Source: [#5090](https://github.com/emdash-cms/emdash/pull/5090)

Fixes the public comment endpoints returning comments for entries that are drafts, unpublished, or in the trash. `GET /_emdash/api/comments/:collection/:contentId` now answers `404 Content not found` for such an entry, as submitting a comment to it already did. The reactions endpoint on the same path returns no counts for such an entry and no longer accepts reactions on its comments.

### Change 76

Applies to: `emdash@1.7.0` (patch)\
Source: [`00367c1`](https://github.com/emdash-cms/emdash/commit/00367c12f4494f34b09ec97de7f42cbbabce5ff5)

Changes `GET /_emdash/api/content/{collection}/authors` so it includes each author's `email` only for callers who hold `users:read` (admins), and for API tokens only when they also carry the `admin` scope. Contributors, authors, editors and narrower tokens receive `id`, `name` and `avatarUrl`. The content list's author filter labels an author with no name "Unnamed user".

  If you call the exported `handleContentAuthors` directly, it now omits `email` unless you pass `{ includeEmail: true }`.

### Change 77

Applies to: `emdash@1.7.0` (patch)\
Source: [#5115](https://github.com/emdash-cms/emdash/pull/5115)

Applies link scheme checks to more of the places content stores a URL.

  - The `src`, `url`, and `previewUrl` of `image` and `file` values, including a `darkVariant` and image sub-fields of repeaters, now accept only `http:` and `https:` URLs and paths without a scheme. The content API, MCP tools, seeds, and plugin content writes reject other schemes, such as `javascript:`, `data:`, and `blob:`, with a validation error. Seeds and plugin content writes check these values outside `blocks` fields, and also reject a URL that is not text.
  - Seeds, plugin content updates, and site imports reject a `url` field value that is not text, or text that starts with `[` or `{`. Queries return stored text that looks like JSON as an array or object, so such a value did not read back as the text that was checked.
  - Site import analysis reports a `dangling_reference` blocker for a block in an entry or revision whose block type or version is not in the package. Previously the URL fields of such a block were not checked.
  - `getEmDashEntry()` and `getEmDashCollection()` drop a `__proto__` key in stored content instead of turning it into the prototype of the returned object, so a repeater row no longer exposes values that were stored under that key as its own fields. Search indexing ignores the key as well.

  Existing entries are not changed. A stored value that the new checks reject is still returned by queries, but saving or duplicating that entry fails until the field is corrected. To render older values safely, pass the URL through `sanitizeHref()` before putting it in an `href`.

### Change 78

Applies to: `emdash@1.7.0` (patch)\
Source: [#5098](https://github.com/emdash-cms/emdash/pull/5098)

Fixes the single-entry content API answering differently for missing and existing entries when the caller's role can never perform the action. Updating, deleting, locking, publishing, unpublishing, scheduling, restoring or discarding the draft of an entry, restoring a revision, saving a recovery revision, joining an entry's co-editing room, and calling a plugin's editor panel or action now answer `403` to such a caller whether or not the entry exists. Previously a missing entry answered `404` and an existing one `403`. Roles that can perform the action still get `404` for a missing entry.

### Change 79

Applies to: `emdash@1.7.0` (patch)\
Source: [#5013](https://github.com/emdash-cms/emdash/pull/5013)

Fixes `decodeSlug()` so a slug containing a NUL byte (for example `/posts/%00`) returns `undefined`. On PostgreSQL, routes that decode their slug with it now show their 404 for such URLs instead of failing the content query with a 500.

### Change 80

Applies to: `emdash@1.7.0` (patch)\
Source: [#5091](https://github.com/emdash-cms/emdash/pull/5091)

Fixes feeds, JSON endpoints and other responses that are not full HTML pages keeping their route's `Cache-Control` header when rendered for an editor with the toolbar's edit mode on. These responses include unpublished revisions, so a CDN or caching reverse proxy in front of the site could store one and serve it to visitors. Every edit-mode response is now sent with `Cache-Control: private, no-store`, as pages showing the toolbar already were. This also applies to pages on sites that set `toolbar: false`. Stored media served through the image endpoint stays cacheable.

### Change 81

Applies to: `emdash@1.7.0` (patch)\
Source: [#5212](https://github.com/emdash-cms/emdash/pull/5212)

Updates the editorial comments UI so the page editor and the admin match. Each comment shows the person's photo or generated avatar with their name and time on one line, long threads collapse their middle replies, and the reply box keeps its send button in place. Opened from highlighted text, the page editor's comments popover no longer repeats the field name or the quoted text, and it fits short screens and long names.

### Change 82

Applies to: `emdash@1.7.0` (patch)\
Source: [#4828](https://github.com/emdash-cms/emdash/pull/4828)

Fixes `emdash types` typing blocks fields as `unknown[]`. The generated `.emdash/types.ts` now types each blocks field as the union of its block types, with every retained version, matching the `emdash-env.d.ts` the dev server writes. The site that `emdash types` connects to generates the types, so a site you reach with `--url` needs this release before the output changes.

### Change 83

Applies to: `emdash@1.7.0` (patch)\
Source: [#5104](https://github.com/emdash-cms/emdash/pull/5104)

Fixes setup getting stuck when the first admin is created through GitHub, Google, Microsoft, or AT Protocol sign-in but linking the sign-in account fails partway through. Signing in again with the same account now finishes setup; any other account is still refused.

  `canSelfSignup`'s `createUser` function in `@emdash-cms/auth` now also receives the account being linked, as `createUser(user, account)`, and may return an existing user for `findOrCreateOAuthUser()` to link that account to.

### Change 84

Applies to: `emdash@1.7.0` (patch)\
Source: [#4306](https://github.com/emdash-cms/emdash/pull/4306)

Fixes the WordPress plugin import review screen so it lists the source site's navigation menus, letting you see which menus will be imported before running the import. Reports skipped menus when a same-named menu already exists, so the import result shows how many were created vs. skipped instead of silently dropping them.

### Change 85

Applies to: `emdash@1.7.0` (patch)\
Source: [#5118](https://github.com/emdash-cms/emdash/pull/5118)

Fixes isolated HTML blocks seeing the full address of the page they are on, including its query string and fragment, when the block's JavaScript removes the frame's `<base>` element. `document.baseURI` in an isolated block is now always the site's root address, in the admin preview as well as on the site.

  The block's document now sits in a second sandboxed frame inside the block's frame. Blocks render, resize and open links as before. A few details change:

  - **Block JavaScript:** `parent` is now the outer frame, so it is no longer the same as `top`, and `document.referrer` is empty. Send messages to the page with `parent.postMessage()`, not `top.postMessage()`: the outer frame passes them on, and the site only accepts messages from it. Messages from the page arrive with the outer frame as `event.source` and an `origin` of `"null"`.
  - **Sites with a content security policy:** if the policy blocks the block's styles, the block's content stays 150 pixels tall even if your site's styles make the frame taller. If the policy sets `base-uri 'none'`, isolated blocks don't load; allow `'self'` in `base-uri` to show them.
  - **Browser tests:** a test that looks inside an isolated block needs one more frame step, such as `page.frameLocator("iframe[data-emdash-html-block]").frameLocator("iframe")`.
  - **`buildHtmlBlockFrame()`** from `@emdash-cms/admin/html-block` accepts an optional `title` for the inner frame.

### Change 86

Applies to: `emdash@1.7.0` (patch)\
Source: [#5053](https://github.com/emdash-cms/emdash/pull/5053)

Fixes WordPress imports dropping the alt text and caption of every media item. Media imported from a WXR file or through the EmDash Exporter now keeps the alt text and caption set in the WordPress media library. Media imported before this release keeps its empty alt text and caption, even if you rerun the media step, because the import reuses files it has already stored; add them in the media library. `parseWxr()` and `parseWxrString()` return each attachment's caption as `caption`, and `parseWxrString()` now fills each attachment's `meta`, as `parseWxr()` already did.

### Change 87

Applies to: `emdash@1.7.0` (patch)\
Source: [#5056](https://github.com/emdash-cms/emdash/pull/5056)

Fixes WordPress imports placing every category and hierarchical term at the top level. Categories and terms imported from a WXR file or through the EmDash Exporter now keep their WordPress parent when the EmDash taxonomy is hierarchical. Terms that already exist in EmDash keep their current parent, so importing again does not rearrange the categories of an earlier import. To nest those, edit each term in the admin and choose its parent.

### Change 88

Applies to: `emdash@1.7.0` (patch)\
Source: [#5153](https://github.com/emdash-cms/emdash/pull/5153)

The visual editor now reads and saves rich text with the admin editor's schema and converter, so a Portable Text field saves the same way from either editor. When you edit on the page, spans and link definitions keep their `_key`s (as blocks already did). Tables, galleries, embeds, videos and plugin blocks still show as placeholders to edit in the admin, and they save the way the admin editor saves them. If a field contains a table the admin editor can't open, the visual editor says so instead of loading the field.

  Both editors now keep the `_key`, dimensions, display size, alignment, link and blur placeholder (`blurhash` and `dominantColor`) of an image block stored with only a `url` and no `asset`, such as imported content. Before, the admin editor dropped them on save.

### Change 89

Applies to: `emdash@1.7.0` (patch)\
Source: [#5114](https://github.com/emdash-cms/emdash/pull/5114)

Fixes the Image, Gallery, Cover and Columns Portable Text blocks and the `Image` component so they render stored color and size values only when each is a single valid CSS value.

  `dominantColor` and `overlayColor` must be a color, a keyword or a `var()` reference. `minHeight` and a column's `width` must be a length, a percentage, a keyword such as `auto`, a `calc()`, `min()`, `max()` or `clamp()` of numbers and units, or a `var()` reference. A `var()` fallback must itself be one of these values. `overlayOpacity` can be a number, a numeric string or a percentage, and a gallery's `columns` must be a positive integer. Any other value is ignored and the block uses its default: a 300px minimum height, a black overlay at the block's opacity, an automatic column width, or three gallery columns. When an image block's own `dominantColor` is ignored, the color stored with the media is used.

### Change 90

Applies to: `emdash@1.7.0` (patch)\
Source: [#5090](https://github.com/emdash-cms/emdash/pull/5090)

Fixes comment reactions and per-client rate limits treating each address in an IPv6 /64 network as a separate visitor. IPv6 clients are now counted by their /64 network for comment reactions and for the comment, sign-in, signup, and OAuth rate limits; IPv4 clients are still counted by address. Reactions already stored by IPv6 visitors keep counting, but each of those visitors can react to the same comment once more. For IPv6 commenters, the comment `ipHash` passed to comment hooks and returned by the admin comments API now identifies the /64 network, and differs from hashes stored before the upgrade, so plugins that match comments on `ipHash` should expect older and newer hashes of the same visitor not to match.

### Change 91

Applies to: `emdash@1.7.0` (patch)\
Source: [#5094](https://github.com/emdash-cms/emdash/pull/5094)

Fixes several behaviours of the legacy `marketplace` option. Sites that do not set `marketplace` are unaffected.

  - Plugin and theme search and detail lookups, update checks, installs, and updates follow redirects only while they stay on the marketplace origin. A redirect to another host is refused: installs and updates fail with `MARKETPLACE_REDIRECT_UNTRUSTED`, search and detail lookups fail with their usual error, and update checks skip the affected plugin. The install statistics request follows no redirects.
  - The plugin icon and theme thumbnail proxies relay only PNG, JPEG, and WebP images, served as downloads. Other responses, including the marketplace's generated SVG fallback avatars, return `502 PROXY_ERROR`; an upstream 404 returns `404 NOT_FOUND`. Rejected upstream response bodies are no longer passed through.
  - Installing a marketplace plugin fails with `PLUGIN_ID_CONFLICT` when the ID is already used by a `sandboxed: []` plugin or by a plugin installed from another source.
  - Plugin bundles whose file names repeat, including `package/backend.js` next to `backend.js`, are refused with `INVALID_BUNDLE`.

### Change 92

Applies to: `emdash@1.7.0` (patch)\
Source: [#5099](https://github.com/emdash-cms/emdash/pull/5099)

Fixes `PUT /_emdash/api/media/{id}/replace` storing a file for a media item that was deleted while the replacement was still uploading. The route now checks the item again once the upload has arrived and responds with `404` if it is gone. If the item is deleted while the new file is being written, the route removes that file.

### Change 93

Applies to: `emdash@1.7.0` (patch)\
Source: [#5099](https://github.com/emdash-cms/emdash/pull/5099)

Fixes S3 signed media uploads so a confirmed file can no longer change afterwards. The upload URL from `POST /_emdash/api/media/upload-url` stays valid for an hour, and confirming the upload kept the file at the key that URL writes, so a later upload to the same URL replaced the confirmed file. Confirming a signed upload, through `POST /_emdash/api/media/{id}/confirm` or the MCP `media_create` tool, now copies the file to a new storage key and makes the item ready under that key.

  The confirmed item's `storageKey` and `url` therefore differ from the `storageKey` in the upload URL response, as they already did for uploads sent through EmDash. Clients should use the values from the confirm response. Storage adapters can implement the new optional `copy()` method to copy files inside the storage service, as the S3 adapter does; adapters without it download and re-upload the file.

### Change 94

Applies to: `emdash@1.7.0` (patch)\
Source: [`0f67ed9`](https://github.com/emdash-cms/emdash/commit/0f67ed9e852a0a238cf6476987e0be47e6c893dd)

On sites that use an external auth provider such as Cloudflare Access, the OAuth consent page (`/_emdash/oauth/authorize`) now checks the provider on every request, as the admin and API routes do, including on sites with a non-root Astro `base`. With `syncRoles: true`, role changes from the provider apply before the page grants scopes. A request without a valid provider identity now gets a `401` instead of being identified by the EmDash session alone.

### Change 95

Applies to: `emdash@1.7.0` (patch)\
Source: [#5100](https://github.com/emdash-cms/emdash/pull/5100)

Fixes GitHub, Google, and Microsoft sign-in so the callback only signs in the browser that started the sign-in. Opening a callback link that was started in another browser now returns to the login page with `invalid_state` and leaves the current session unchanged.

  Starting a sign-in now sets a short-lived `HttpOnly` cookie named `emdash_oauth_state_` followed by part of the sign-in's state, which the callback checks. Sign-ins started in several tabs of one browser can each finish. A sign-in that is in progress during the upgrade has to be started again. If you set a site URL, start sign-in from that host name: a sign-in started on another host name, such as `www.` instead of the bare domain, fails with `invalid_state`.

### Change 96

Applies to: `emdash@1.7.0` (patch)\
Source: [`ef0e581`](https://github.com/emdash-cms/emdash/commit/ef0e5816fcf60e50bf20b43c07c841479262de89)

Updates the OAuth consent page at `/_emdash/oauth/authorize` and the device authorization page in the admin. The Approve and Authorize buttons now respond only after the page has been visible and in focus for one second; a bar fills the button while it waits, and Deny works at once. On the consent page, the delay comes from a script served by the site at `/_emdash/oauth/authorize-guard`, and the page's `Content-Security-Policy` allows only same-origin scripts. If that script cannot run, Approve stays disabled and the page says the script is needed. A consent form opened before a different user signs in on the same browser is rejected; reload the page to get a fresh one. The consent page can no longer be displayed inside a frame, and its form is accepted only when the browser submits it from the consent page on the same site. A script that posts the consent form directly must send the site's `Origin` header. A site behind a proxy that terminates HTTPS must set `siteUrl` (or `EMDASH_SITE_URL`) to its public address, or the form is rejected as cross-origin.

### Change 97

Applies to: `emdash@1.7.0` (patch)\
Source: [#5101](https://github.com/emdash-cms/emdash/pull/5101)

Fixes `ctx.content.restore()` in plugins so restoring an entry that is not in the trash fails with `NOT_FOUND`, the same error a missing entry gets, instead of `CONFLICT`. Restoring trashed entries is unchanged.

### Change 98

Applies to: `emdash@1.7.0` (patch)\
Source: [#5102](https://github.com/emdash-cms/emdash/pull/5102)

Fixes updating a disabled marketplace or registry plugin so it stays disabled. The update installs the new version, and the plugin's hooks and routes stay off until an admin enables it again.

### Change 99

Applies to: `emdash@1.7.0` (patch)\
Source: [#4648](https://github.com/emdash-cms/emdash/pull/4648)

Fixes WordPress imports from sites translated with Polylang. Posts in a WordPress export of **All content** are linked to their translations, and translated categories, tags, and other terms arrive in their own language, under their own names, linked to their translations. Previously each post arrived unlinked, and every term was created in the default locale and copied into the others under its slug, so posts outside the default locale showed slugs such as `past` instead of category names, and each locale listed the terms of every other. An export of **Posts** leaves out the translations of categories and tags, so its posts still arrive unlinked. Polylang's internal taxonomies are no longer reported as missing.

  Imported terms join their translations that already exist on the site. When a term's existing translations sit in different translation groups, the import stops with a conflict that names them, because existing terms can't be linked. This happens when you import a Polylang site again after importing it with an earlier version: delete the entries, terms, and menus the earlier import created, empty those entries from the trash, then import again.

### Change 100

Applies to: `emdash@1.7.0` (patch)\
Source: [#5092](https://github.com/emdash-cms/emdash/pull/5092)

Fixes several gaps in preview links and the published-only snapshot:

  - `POST /_emdash/api/content/{collection}/{id}/preview-url` now requires an API or OAuth token to hold `content:read` as well as `content:write`. A token without `content:read` gets `403 INSUFFICIENT_SCOPE`. Signed-in admin sessions are unaffected.
  - The same endpoint now accepts an `expiresIn` of at most seven days and responds with `400 VALIDATION_ERROR` for a longer, zero, negative, or unrecognized value instead of signing it. The admin uses the one-hour default and is unaffected; API clients that request longer links must ask for `"7d"` or less.
  - Links from that endpoint are now always signed for the entry's database ID, so a link requested by slug no longer opens a different entry that later takes the same slug.
  - The published-only snapshot (`GET /_emdash/api/snapshot` with a preview signature, or without `?drafts=true`) no longer includes SEO metadata or the social image of an unpublished entry whose translation is published, and exports `draft_revision_id` and `scheduled_at` as `NULL` on content rows. Snapshots with `?drafts=true` and backups are unchanged.

  Preview links issued before upgrading stay valid until they expire. To end them sooner, rotate the preview secret, then restart or redeploy every serving instance so none keeps using the old secret. When `EMDASH_PREVIEW_SECRET` is set, change it; deleting the `emdash:preview_secret` option has an effect only when no environment override is set. See [Preview secret](https://docs.emdashcms.com/deployment/secrets/#preview-secret) for the rotation steps.

### Change 101

Applies to: `emdash@1.7.0` (patch)\
Source: [#5069](https://github.com/emdash-cms/emdash/pull/5069)

Fixes image fields losing alt text and other media metadata when saving legacy values that contain a URL in `src` without an ID or provider, including images inside repeaters.

### Change 102

Applies to: `emdash@1.7.0` (patch)\
Source: [#5158](https://github.com/emdash-cms/emdash/pull/5158)

Fixes links into the public site on sites that set Astro's `base` (for example `/blog`). These links now include the base instead of 404ing:

  - Preview links from the admin and the preview URL API, when they come from the collection's URL pattern or the default `/{collection}/{id}` path. A `pathPattern` in the request or `EMDASH_PREVIEW_PATH_PATTERN` is still used exactly as given.
  - Menu items that point to content, taxonomy terms, and collection archives. Custom menu URLs are unchanged.
  - The admin's View Site, Live View, View published, and calendar View live links.
  - Links you insert with the editor's link picker from now on. Links already saved in your content keep their old paths.
  - URLs returned by the plugin content API's `getPublicUrl()`, for trusted and sandboxed plugins.

  If you worked around this, remove the workaround after upgrading, or the base will appear twice:

  - A base written into a collection's URL pattern.
  - A template that puts the base in front of `item.url` from `getMenu()`.
  - A plugin that adds the base to what `getPublicUrl()` returns.

### Change 103

Applies to: `emdash@1.7.0` (patch)\
Source: [#5122](https://github.com/emdash-cms/emdash/pull/5122)

Fixes redirects from public raw plugin routes on sites behind a TLS-terminating proxy. The host now checks a plugin's `Location` against the site's public origin from `siteUrl` or `EMDASH_SITE_URL`, not the internal request URL, and treats a value with a scheme, such as `http:other.example/path`, as an absolute URL. As a result, an absolute redirect to the site's public `https://` address is accepted, and one to another host or to the same host over `http://` is refused. When `siteUrl` or `EMDASH_SITE_URL` is set, absolute redirects must use that origin, so use a relative path such as `/thanks` to stay on whichever host served the request. Relative redirects are unaffected.

### Change 104

Applies to: `emdash@1.7.0` (patch)\
Source: [#5120](https://github.com/emdash-cms/emdash/pull/5120)

Fixes `PUT /_emdash/api/content/{collection}/{id}` with `status: "draft"` so it unpublishes a published or scheduled entry the same way `POST .../unpublish` and the `content_update` MCP tool do. The request now needs `content:publish_own` or `content:publish_any`, a `content:beforeUnpublish` hook can reject it, `content:afterUnpublish` hooks run, and the live revision and any pending schedule are cleared. Other fields in the same request are saved first. If the unpublish then fails, the error says the fields were saved, and its `details._rev` is the `_rev` of that save. A draft that still has a live revision or pending schedule from an earlier version is unpublished the same way. On any other draft, `status` is ignored.

### Change 105

Applies to: `emdash@1.7.0` (patch)\
Source: [`46f8a08`](https://github.com/emdash-cms/emdash/commit/46f8a08f611499936ab5b253d85a993bb8c8b1ec)

Updates how `/_image` handles requests on Node.js:

  - Images that are not EmDash media go to the image endpoint your adapter configured, so `@astrojs/node` reads bundled images from the build output.
  - Images from other sites are fetched by EmDash itself, without the visitor's request headers, and only from hosts allowed by `image.domains` or `image.remotePatterns`. Every redirect must lead to an allowed host too, and never to an EmDash media route. A fetch that takes longer than 10 seconds answers `504`.
  - With an adapter that does not read images from disk, a bundled image is fetched from your configured `siteUrl` (or `EMDASH_SITE_URL`). Without one, `/_image` answers `404` for it, so set `siteUrl` if you use such an adapter.
  - An SVG opened directly at its `/_image` URL downloads instead of displaying; SVGs in `<img>` tags still render. A cached SVG is only confirmed as current by its `ETag`, not by date.
  - The endpoint processes a limited number of images at once, with separate limits for images fetched from other sites and images read locally. Other requests wait, and when too many are waiting it answers `503` with `Retry-After`.
  - A width or height above 4000 pixels returns the original image for media read from storage, and is scaled down to fit 4000 pixels for other images. For images that are not EmDash media, a width or height that is not a positive number answers `400`.
  - AVIF renditions are served as `image/avif`.
  - With `images: false` or a custom image endpoint, a configured site URL no longer adds the media route to `image.remotePatterns`, so EmDash media renders as a plain `<img>` there.

### Change 106

Applies to: `emdash@1.7.0` (patch)\
Source: [#5060](https://github.com/emdash-cms/emdash/pull/5060)

Fixes extending a saved link over adjacent text producing separate links on the rendered page. Saving now joins adjacent link spans with equivalent options while preserving stored link keys where possible. Existing split links are repaired the next time the content is edited and saved; links separated by unlinked text or with different options remain distinct.

### Change 107

Applies to: `emdash@1.7.0` (patch)\
Source: [`c5877be`](https://github.com/emdash-cms/emdash/commit/c5877be40fb3351bff47e5ce5be41c439ab4f559)

Changes which redirects plugin routes declared with `response: "raw"` can return. A redirect can no longer make the browser repeat a request other than `GET` or `HEAD`: EmDash now answers `500` when a raw route returns `307` or `308` with a `Location` header for such a request, or `301` or `302` for a request other than `POST`.

  If a raw route redirects after a form submission or other write, return `303 See Other` instead. The browser follows it with `GET`. Redirects in response to `GET` and `HEAD` requests are unchanged.

  The Portable Text block editor no longer follows redirects when it loads select options from a plugin's `optionsRoute`. The route must answer with the options directly. The editor also requests options only when `optionsRoute` is a valid plugin route name, such as `forms/list`, that stays inside the plugin's own routes, and when the plugin ID contains only lowercase letters, digits, `_` and `-`. Otherwise it sends no request and shows the field's static `options`.

### Change 108

Applies to: `emdash@1.7.0` (patch)\
Source: [#5123](https://github.com/emdash-cms/emdash/pull/5123)

Fixes redirect loop detection never finishing when a pattern redirect's destination is matched again by a pattern redirect, such as `/[...path]` → `/moved/[...path]` or `/[...path]` → `/[...path]/[...path]`. Listing redirects, saving a redirect, or analyzing a site package with such a rule ran until the server ran out of memory. Such a chain now counts as a loop: the Redirects page flags the rule, a site import writes it disabled, and a new redirect that leads into the chain is refused. A chain through more than 20 pattern redirects, or one that grows a path past 8,192 characters, is treated the same way.

  Saving a redirect whose source has percent-encoded brackets, such as `/posts/%5Bslug%5D`, is no longer refused as a loop when its destination leads through other redirects to a path that the source would match as a pattern.

### Change 109

Applies to: `emdash@1.7.0` (patch)\
Source: [#5117](https://github.com/emdash-cms/emdash/pull/5117)

Fixes two problems with how registry plugin requests handle unusual responses:

  - Registry plugin verification, install, update, update checks, and the registry image proxy no longer follow HTTP redirects from the aggregator. A redirect is now reported as an aggregator error. If your `registry` option points at a URL that redirects, change it to the final URL.
  - On Node.js, a registry plugin's icon, banner, screenshot, or bundle host that answers with an HTTP status outside 200–599 no longer stops the server process. The download now fails like any other unavailable artifact.

### Change 110

Applies to: `emdash@1.7.0` (patch)\
Source: [`52d7880`](https://github.com/emdash-cms/emdash/commit/52d78807957158096d8853828096a551f51e1110)

Fixes images on sites that use Astro route caching with a route rule covering `/_image` or the media file route. A `304 Not Modified` answer to one browser's revalidation could be stored by the route cache and served to every visitor until the rule's `maxAge` expired, which broke the image for them. The route cache no longer stores `304` responses on any route, or any response other than `200` from the image endpoint route (`/_image` or your `image.endpoint.route`), such as a `404` for a missing file or an error. This applies whichever image endpoint serves the route, including a custom one.

### Change 111

Applies to: `emdash@1.7.0` (patch)\
Source: [#5093](https://github.com/emdash-cms/emdash/pull/5093)

Fixes sign-in keeping the session ID the browser already had. Signing in with a passkey, magic link, OAuth, Atmosphere, an invite, signup, first-admin setup or external authentication now starts the session under a new ID and removes the previous one from the session store.

### Change 112

Applies to: `emdash@1.7.0` (patch)\
Source: [#5104](https://github.com/emdash-cms/emdash/pull/5104)

Fixes first-admin creation so only one person becomes admin when several first sign-ins happen at the same moment.

  - **GitHub, Google, Microsoft, and AT Protocol sign-in during setup:** the first sign-in becomes admin. A sign-in that finishes at the same time is now refused with `signup_not_allowed` instead of creating a second admin. With AT Protocol, only the account that becomes admin receives the email entered in the setup wizard, so another account can no longer be linked to the admin by that email.
  - **Cloudflare Access:** when several people sign in to a new site at once, one becomes admin and the others get the role from their Access groups.

  While setup is still open, a sign-in from a new identity is refused once any user exists, matching the passkey setup step.

  `@emdash-cms/auth` adds an optional `createUser(user)` function to `canSelfSignup` results. When present, `findOrCreateOAuthUser()` calls it instead of `adapter.createUser()`. If it returns `null`, the sign-in is refused with `signup_not_allowed`.

  `@emdash-cms/auth-atproto` now requires `emdash` 1.7.0 or later.

### Change 113

Applies to: `emdash@1.7.0` (patch)\
Source: [#5107](https://github.com/emdash-cms/emdash/pull/5107)

Fixes slug lookups that name no locale picking an arbitrary or lowest-code entry when entries in several locales share the slug.

  - `getEmDashEntry` without a locale returns the default locale's published entry. An entry whose ID matches comes before one whose slug equals that ID, and a draft no longer hides a published entry with the same slug.
  - Reads by slug through the REST API, CLI, `EmDashClient` and MCP return the default locale's entry, falling back to the lowest locale code only when the default locale has none.
  - Changes addressed by a slug that exists in more than one locale now fail with `AMBIGUOUS_LOCALE` (400) unless the request names a locale. This covers update, delete, permanent delete, restore, publish, unpublish, schedule, unschedule, discard-draft, duplicate, edit locks, term assignment and plugin editor actions, through REST, the CLI, `EmDashClient` and MCP. Scripts that act on shared slugs without a locale must pass one or use the entry's ID. Changes addressed by ID are unaffected.
  - Restore and permanent delete by slug prefer a trashed entry over a live entry with the same slug.

  To name a locale, `emdash content delete`, `publish`, `unpublish`, `schedule` and `restore` now accept `--locale`. The matching `EmDashClient` methods accept a `locale` option, the restore and permanent-delete endpoints accept `?locale=`, and the MCP tools `content_delete`, `content_restore`, `content_permanent_delete`, `content_publish`, `content_unpublish`, `content_schedule`, `content_unschedule` and `content_discard_draft` accept a `locale` argument.

### Change 114

Applies to: `emdash@1.7.0` (patch)\
Source: [`a14daef`](https://github.com/emdash-cms/emdash/commit/a14daef8b034633132ba2d3c7c848ca3a9e9f6ac)

Updates the setup and sign-in APIs on sites that sign in through an external auth provider such as Cloudflare Access. Outside `astro dev`, `POST /_emdash/api/setup/admin`, `/_emdash/api/setup/admin/verify`, and the OAuth and auth-provider sign-in routes under `/_emdash/api/auth/` now answer 400 `NOT_SUPPORTED` on those sites, because users are created by signing in through the external provider. The setup wizard never showed the passkey step in this mode, so only scripts that called these routes directly are affected. If the provider is configured with `autoProvision: false`, turn it on for the first sign-in so that the first admin can be created.

### Change 115

Applies to: `emdash@1.7.0` (patch)\
Source: [#5089](https://github.com/emdash-cms/emdash/pull/5089)

Fixes read-only API responses showing users without `content:read_drafts`, such as subscribers, details of unpublished content:

  - `GET /_emdash/api/menus/:name`, `GET /_emdash/api/menus`, and the `menu_get` and `menu_list` MCP tools now leave out menu items that link to draft, scheduled or trashed entries, along with the items nested under them, and count only the remaining items in `itemCount`. Subscribers now get the same items the site renders for visitors.
  - `GET /_emdash/api/content/:collection/:id/terms/:taxonomy` now returns an empty `unresolved` list to these users, because those assignments can come from an unpublished translation. `terms` is unchanged.
  - The content list and single-entry reads, over REST and through the `content_list` and `content_get` MCP tools, no longer return `draftRevisionId`, `version` or `_rev` to these users. Saving or discarding a draft changes these values while the published entry stays the same. These users cannot edit content, so they have no use for `_rev`.

  Contributors and above still get the full responses.

### Change 116

Applies to: `emdash@1.7.0` (patch)\
Source: [#5001](https://github.com/emdash-cms/emdash/pull/5001)

Fixes the visual editor placing the caret at the start of an image-first body instead of where you first click in the text.

### Change 117

Applies to: `emdash@1.7.0` (patch)\
Source: [#5161](https://github.com/emdash-cms/emdash/pull/5161)

Fixes LiveSearch result links ignoring the collection's `urlPattern`, which sent root-level pages to URLs such as `/pages/my-page` instead of `/my-page`. Search and autocomplete results now include a resolved `url` with date tokens and locale prefixes. Explicit `routeMap` entries still override the default links. `WebMcpSearch` also uses the resolved URLs, and default search result URLs honor Astro's `trailingSlash` setting.

### Change 118

Applies to: `emdash@1.7.0` (patch)\
Source: [#4889](https://github.com/emdash-cms/emdash/pull/4889)

Fixes stale route caches on Node after scheduled publishing or plugin content actions from hooks and cron tasks. Background purges become available once a non-prerendered request with route caching enabled accesses the EmDash runtime in that process. With `memoryCache()`, publishing invalidates the collection and entry tags so cached listings and articles refresh on the next request rather than waiting for expiry; other server processes retain their own caches until they expire.

  With a compatible media cache provider, Node hook/cron media deletes and hourly cleanup also purge removed images once a route-cache-enabled request has accessed the EmDash runtime in that process. This does not enable automatic media caching with `memoryCache()`.

### Change 119

Applies to: `emdash@1.7.0` (patch)\
Source: [#4850](https://github.com/emdash-cms/emdash/pull/4850)

Fixes creating a translation when the collection has a non-translatable reference field. The create failed, and on PostgreSQL the API reported the collection as missing.

### Change 120

Applies to: `emdash@1.7.0` (patch)\
Source: [#5103](https://github.com/emdash-cms/emdash/pull/5103)

Fixes creating a translation and restoring a revision so the permission check uses the same entry the action changes. Both now look up the entry by ID only:

  - Creating a translation with `translationOf` (REST and the MCP `content_create` tool) checks edit permission on the entry with that ID. Previously, when that ID was also another entry's slug, the permission was checked against the other entry.
  - Restoring a revision (`POST /_emdash/api/revisions/{id}/restore` and the MCP `revision_restore` tool) checks ownership of the revision's own entry, with the same correction.

### Change 121

Applies to: `emdash@1.7.0` (patch)\
Source: [#4888](https://github.com/emdash-cms/emdash/pull/4888)

Fixes `emdash seed --validate` accepting unsupported repeater sub-field types. Invalid or missing types and non-object sub-field entries now produce an error identifying the sub-field instead of reporting the seed as valid. These errors also prevent the seed from being applied.

### Change 122

Applies to: `emdash@1.7.0` (patch)\
Source: [#4828](https://github.com/emdash-cms/emdash/pull/4828)

Fixes `emdash-env.d.ts` declaring the same type name twice when a name generated for a blocks field or one of its block types matched a collection's interface name, another generated block name, or a type imported from `emdash`. For example, a `content` blocks field on `pages` next to a `page_content_blocks` collection declared `PageContentBlock` twice, and one of the two silently took the other's type. The clashing declaration now gets a number suffix, such as `PageContentBlock2`, and `.emdash/types.ts` uses the same names. Collection interface names, and generated block names that don't clash, stay the same.

### Change 123

Applies to: `emdash@1.7.0` (patch)\
Source: [#5097](https://github.com/emdash-cms/emdash/pull/5097)

Fixes the WordPress import wizard accepting a "Connect with WordPress" approval that it did not start. The wizard now sends a one-time value through WordPress, and `GET /_emdash/api/import/wordpress-plugin/callback` sends the admin back to the wizard without connecting unless that value returns within ten minutes. The callback also requires the `import:execute` permission, like the other import routes. When WordPress does not approve the connection, or the approval expires, the wizard now shows a message and its starting screen so the admin can reconnect.

### Change 124

Applies to: `emdash@1.7.0` (patch)\
Source: [#5097](https://github.com/emdash-cms/emdash/pull/5097)

Fixes the exported `wxrSource` import source treating password-protected WordPress posts as published. Such posts now have the status `private`, so they import as drafts, as they do in the admin and CLI WordPress importers, and they are left out when `includeDrafts` is false.

### Change 125

Applies to: `emdash@1.7.0` (patch)\
Source: [#4927](https://github.com/emdash-cms/emdash/pull/4927)

Fixes MCP schema tools to accept URL and repeater fields, widget configuration and field sort order on creation, and collection admin settings, visibility and sidebar order on update. Adds `schema_reorder_fields` to reorder a collection's fields in one call.

  `schema_create_field` now creates reference fields the same way as the REST API: set `validation.targetCollection` to create a relation, or `validation.relation` to bind an existing one. The older `options.collection` target remains accepted and now also creates a relation. A reference field with neither a target collection nor an existing relation is now rejected with `VALIDATION_ERROR` instead of being created without a relation.

## Agent skills

The updater ran:

```sh
npx --yes skills@1.7.0 add emdash-cms/skills -y
```

Use the refreshed `upgrading-emdash` skill for this work order. If the skills command reported a conflict or failure, resolve that before continuing.

## Core database migrations

Installed EmDash changed from `1.6.0` to `1.7.1`.

The target package adds these core migrations:

- `099_editorial_comments`
- `100_options_prefix_index`

Do not apply migrations until the application changes compile and the target build has generated `.emdash/migrations.json`. Before starting or deploying the upgraded build, follow [Backups and recovery](https://docs.emdashcms.com/guides/backups/) to create a restorable database backup, back up media storage separately, and retain the `EMDASH_ENCRYPTION_KEY` rotation list. A JSON backup is not a recovery point. Apply migrations from the same build artifact that will be deployed.

Build the upgraded project and inspect the exact database target:

```sh
pnpm build
pnpm exec emdash migrate --status --wrangler-config wrangler.jsonc
```

After a human has reviewed the target and backup, apply pending migrations:

```sh
pnpm exec emdash migrate --wrangler-config wrangler.jsonc
```

The command shows the target and asks for confirmation. In a non-interactive shell, add `--expected-target-fingerprint` with the target fingerprint that the status command printed for the reviewed database.

Deploy the same build artifact with the project's deployment workflow, without rebuilding it. On Cloudflare Workers, run `wrangler deploy`.

Verify the deployed database against that artifact:

```sh
pnpm exec emdash migrate --check --wrangler-config wrangler.jsonc
```

Do not run migration `down()` functions or delete migration records to roll back. Restore the matching pre-migration database, media, keys, and application artifact together if recovery is required.

The production D1 database `my-dash-site` and preview database `my-wordpress-site-preview` both reported `099_editorial_comments` and `100_options_prefix_index` pending, with no unknown migrations. For the shared preview, use `--d1 my-wordpress-site-preview` to select that database explicitly.

## Lakefront Digital compatibility

- Scheduled publishing and CMS writes already purge through `PublicPages.purgeTags()`. The named `PublicPages` entrypoint owns the Workers Cache, so the site's cache provider supplies the RPC path that the upstream default-entrypoint change introduces for standard sites.
- Lakefront's public forms use `/api/enquiry` and their own markup. Forms 0.2.16 provides the CMS inbox and CSV export through the existing adapter.
- The sandbox still uses the local subrequest budget and registry admin repairs. See [sandbox compatibility](../docs/plugin-sandbox.md).

## Verification

1. Assess every release entry above and make the project changes it requires.
2. Run the project's format, tests, typecheck, and build commands.
3. Inspect the migration target and pending names before applying them.
4. Verify the public site, admin sign-in, content editing, media reads, and encrypted plugin settings after deployment.

The local rehearsal applied both migrations to a copy of a populated 1.6.0 database. The upgraded home page returned HTTP 200, all eight page records and four post records matched their pre-upgrade values, and SQLite passed its integrity check.

## Cloudflare rollout on 2026-12-07

Both D1 targets applied `099_editorial_comments` and `100_options_prefix_index`. Post-deployment checks reported 99 known migrations applied with zero pending or unknown migrations on each target.

The same verified build serves the [release preview](https://emdash-1-7-1.my-wordpress-site.lakefrontdigital.io) and 100% of production traffic on Worker version `2bb723ba-a6eb-46d0-9762-f25ec0b3eb9b`. Production routes, a media checksum, live AI search, and eight focused Chromium and WebKit checks passed. The admin sign-in screen loaded. Authenticated editing still requires a signed-in session.

## Restored from `main` on 2026-12-12

The 1.7.1 upgrade was deployed by hand and not committed. At 21:55 UTC on 2026-12-07, the automatic Workers Builds deployment of the next commit on `main` replaced Worker version `2bb723ba` with a 1.6.0 build. That build ran on the migrated databases until PR #10 committed the upgrade; its merge deployed 1.7.1 as version `4fd33ce9` at 12:13 UTC on 2026-12-12. Commit hand-deployed upgrades before anything else lands on `main`.
