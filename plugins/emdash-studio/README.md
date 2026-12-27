# Model Studio for EmDash

> **Connect AI once. Build capabilities anywhere in EmDash.**

Model Studio exists to make AI a shared, extensible capability of EmDash, empowering developers to build, test, and deploy intelligent features while giving site owners control over their data, models, and usage.

| Objective | What Model Studio does about it |
| --- | --- |
| **Connect once** | One provider and one approved model, set up in Settings, serve every registered plugin. |
| **Build anything** | A TypeScript SDK for abilities and workflows that other plugins can reuse. |
| **Experiment freely** | A Playground with saved examples, mock runs, validation and run details. It works before AI is connected. |
| **Execute responsibly** | EmDash permissions, separate approvals, usage limits and run history in one place. |
| **Scale naturally** | Background runs on Cloudflare Workflows, with a core that doesn't depend on Cloudflare. |

**Development preview.** Start with [the platform and SDK guide](./PLATFORM.md) for the local quick start, Cloudflare setup, approval rules and an independent FAQ plugin, then [the workflow guide](./WORKFLOWS.md). The package has not been published or qualified for live inference.

## Two installations, one interface

| | Platform | Full |
| --- | --- | --- |
| Entry points | `emdash-studio/platform` and `/platform/admin` | `emdash-studio` and `/admin` |
| Provider | Any provider that implements the contract | Cloudflare Workers AI |
| Tools | What your extensions register | The same, plus writing, design and site checks |
| Settings | Shared AI, background runs, data and access | The same, plus an AI switch and models for the built-in tools |

Both have the same six tabs: **Overview**, **Tools**, **Workflows**, **Playground**, **Runs** and **Settings**. A full installation needs the SDK for registered abilities, workflows and shared AI. Pass `sdk` to its server services, or follow **Playground → Build your own**, which shows the code for the installation you have.

| Word | Meaning |
| --- | --- |
| **Ability** | One typed operation that a plugin registers |
| **Tool** | An ability, or a built-in feature, presented for someone to use |
| **Workflow** | Several abilities run in order |
| **Playground** | Where developers try abilities and workflows, and copy code that calls them |
| **Run** | One use of a tool or workflow, with its result and details |

The rest of this guide covers the full installation. It is a native EmDash plugin for preparing blog drafts, reviewing page search text and site links, comparing copy with approved wording and trying changes to an existing theme. It follows the [WordPress Abilities API](https://developer.wordpress.org/apis/abilities-api/) pattern. Trusted code registers named operations, and the admin UI, authenticated HTTP clients and approved MCP tools use the same definitions.

EmDash owns the content lifecycle. Use its [native tools](https://docs.emdashcms.com/reference/mcp-server/) for content, media, taxonomies, revisions, menus and publishing. Studio adds Workers AI suggestions and reviewable styling for your theme. Before registering a custom ability, check the built-in tools for an existing operation.

## Try it in Lakefront

Start the site with `pnpm dev`. Sign in to EmDash and open **Model Studio** at `/_emdash/admin/plugins/model-studio/studio`. Refresh, Back and shared links keep your place. What you've typed stays while you move between tabs and is cleared when you leave Model Studio or your access changes.

**In Tools**

- **Write a post** — Try the example, type your own copy or generate a suggestion. Review the facts and edit the title, excerpt and body. Put each paragraph on its own line. Start a line with `## ` for a heading, `### ` for a subheading, `- ` for a bullet or `1. ` for a numbered item. **Save as draft** sends the reviewed fields to EmDash as a new, unpublished post. Follow **Open saved draft** to continue in the native editor. Publish separately there.
- **Customize theme** — Try the example or describe a look, such as “Use warm ivory, soft parchment panels, forest green links, editorial serif headings, subtle corners and generous spacing.” Adjust core colors, then open **More colors**, **Fonts** or **Shape and spacing** for the rest. Use **Match surfaces** to derive harmonious card, panel, border and muted text colors from your core palette, and expand **Contrast check** to inspect live WCAG AA/AAA ratios before confirming. Switch pages in the preview toolbar to check desktop and mobile layouts across your site, and copy the **Review link** to share a non-destructive preview URL with another admin. Confirming a change applies it across the site. Restoring the original theme removes the overrides.
- **Find a phrase**, **Find places to add links** and **Compare with approved wording** — [Read-only site checks](#site-checks) that use no AI. Evidence stays in memory and every finding cites its source.
- **Ask about your site** — Ask “Which fields does a blog post have?” Check the field names, types and required flags. Follow up with “Which ones are required?” or “And the others?” Choose **Draft fields** to see the configured title, excerpt and body mappings. With site checks configured, it also answers questions such as “Where do we mention backups?”, “Which articles could link to Hosting?” and “Does our copy match the approved wording?”. Lakefront development uses an example schema, which may differ from the running site.
- **Tools from other extensions** — An SDK ability with its Playground turned on gets a page here, under its extension's name. Search and filters appear once there are enough tools to need them.

**In the Playground** — Every ability, including the built-in ones, with its input, output, required permission and MCP availability.

**In Settings** — Choose and test Workers AI models, turn on shared AI and background runs, and see where text goes, what's kept and who can do what. Only users with `plugins:manage` can change these. Everyone else sees why.

### Review a saved post

Open a saved post and expand **Model Studio** in the EmDash sidebar. **Write an excerpt** and **Suggest titles** use the current draft text only after you approve sending it to Cloudflare Workers AI for this entry. Each updates just the reviewed field. Posts with body text default to **Write an excerpt**, or **Suggest titles** when the collection has no excerpt field.

To add a section from a brief, follow these steps.

1. Choose **Draft from brief**. Describe the section and include the facts it needs. Generation sends your brief and the configured writing guidance to Workers AI. The current post stays in the editor. **Try example** works without inference.
2. Compare each current value with the editable suggestion. Check only the fields you want to change. Use **Preview formatting** to see the proposed headings, paragraphs and single-level lists. Long bodies show a shortened preview and a count of embedded items.
3. Check the body field (**Content** in Lakefront). **Append to body** is the default when the body contains blocks, even if it contains only an image. Appending keeps every existing block, link, mark and inline image. **Replace body** removes the entire existing body. An empty body offers **Insert body**.
4. Apply the selected changes together or choose **Discard**. If the draft changed during review, Studio refreshes the current values, keeps your edits and clears the selections. Review the fields and choose them again. The normal editor autosave applies after insertion. Studio leaves the slug and SEO fields alone.

Examples and manual edits work without inference. To enable generation locally, add `STUDIO_ACCOUNT_ID` and `STUDIO_AI_TOKEN` to the site's ignored `.dev.vars` file and restart the dev server. Scope the token to that account and allow Workers AI catalog reads and inference as needed. Each operation can be denied separately. Lakefront’s adapter makes these requests server-side through the Cloudflare REST API. Keep remote bindings disabled for local development.

In production the adapter uses the Worker’s `AI` binding. The default model is `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. Generation consumes inference quota. Keep secrets and private client material out of prompts and draft text you approve for sending. Generation alone saves nothing.

### Check a saved page

Open a saved page as an administrator and expand **Model Studio** in the editor sidebar.

1. Choose **Check page** to check the current draft in your browser. The checklist flags missing titles, heading issues, empty or oversized summaries and missing or repeated keywords. Use **Check again** after edits. These checks use no inference, make no edits and never block publication.
2. Expand **Page text to send** to inspect the title and copy. The Lakefront reader selects text from known block fields and repeaters, or the Portable Text body on the legal layout. It skips unknown blocks, images, link destinations and form configuration. The blog introduction is part of the source. Visible copy can still contain sensitive information. Studio previews up to 300 characters of title and 16,000 of page text and indicates any shortening.
3. Use **Try example** offline, or add optional instructions, approve sending the preview to Cloudflare Workers AI and choose **Generate suggestions**. This uses the **Writing** model, tuning and site writing guidance. Editing the draft before sending requires a new check and approval.
4. Compare and edit the suggestions. Check **Summary**, **Search keywords** or both and choose **Apply selected**. Studio allows 240 characters for a summary and 500 for comma-separated keywords, or the field's smaller limit. If the draft changes, Studio refreshes the current values, keeps your suggestions and clears the selections. **Discard** leaves the draft unchanged.

EmDash autosaves selected collection fields together. Studio leaves blocks, legal body, title, slug and native SEO settings alone. Publishing remains a separate action. The summary can also appear as public copy on the blog index, legal pages and pages without blocks.

### Site checks

**Find a phrase** compares supported page copy with the configured search fields. Published pages are the default source once they're connected, and the example pages otherwise. The page always says which, and **What gets checked** has the choice and the details. The example reads the starter seed through a private route and matches phrases in the browser; it stays separate from the running site’s content. Live checks run only on request. Results stay in memory for the active review and clear when you leave Model Studio, change identity or lose access. Published results are verified again when you come back to them. Studio stores no page text, calls no model and makes no content edits. **Keep as is** marks an entry reviewed for that check only; **Undo** clears the marker. **Open in EmDash** links to the native editor in a separate tab without copying or applying text.

A check binds its requester, site, locale, collection, phrase and read time. It normalizes case and whitespace, matches whole words in order within one passage or field, and keeps word forms distinct. Copy counts use the same active-layout rules as **Check a saved page** and preserve block, repeater and field locations. The blog summary counts only in its own field. Legal bodies and posts stay out of the 0.2 scope. Empty fields are **Absent**; unavailable or unreadable fields are **Unknown** and mark the entry **Incomplete**.

| Situation | What the editor sees |
| --- | --- |
| Published pages not connected | “Checks example pages, because this site’s published pages aren’t connected.” Results stay labeled as example data, and a failed live read never switches to it |
| Permission lost | “Access changed. Reconnect to check again.” Results, links and pending responses are cleared |
| Interrupted or truncated check | “Partial check. N pages checked.” Confirmed observations keep their scope; site-wide absence claims are suppressed and a fresh check is offered |
| Unsupported block or field | “Some text was skipped.” The entry is marked incomplete and unreadable evidence shows **Unknown** |
| Complete, no match | “No matches in the N pages checked.” Shows the phrase and exclusions |
| Published version changed | “This page changed since the check.” Invalidates the comparison and offers **Check again** |

**Find places to add links** lists nothing until you press **Load published destinations** or **Load example pages**. It then uses one published destination and a topic phrase (defaulting to the destination title) to match whole-word passages across the configured link collections. The host supplies `links.collections` with a reader and public `paths` function per collection, plus an optional `links.example()`. Readers return `links: [{ href, location, field? }]` alongside passages. Existing links to the destination path, its aliases, anchors, query strings and self-links are suppressed and counted separately. External URLs, mailto/tel links and ambiguous or unpublished entries stay out. Source and destination links open in EmDash without copying or applying text. Revalidation compares published fingerprints, including links, across collections.

**Compare with approved wording** compares passages with the host-supplied `reference`, which should be owner-approved and versioned. `reference.approvedText` records the approved wording. `reference.rules` list literal `detect` phrases, optional `requires` qualifiers and `contradictions`; `reference.prohibited` lists prohibited phrases. Studio matches literally with no inference and reports **Contradicts reference**, **Needs qualifier** or **Not in reference** separately, including the entry, location, field and highlighted excerpt for every finding. Claim-like amounts, percentages, dates, durations and qualifiers outside the approved wording are reported as absent support rather than contradictions. It can't tell whether a fact is true. Optional AI review is not part of this release; the editor sees exact excerpts first.

**Site questions**, asked in **Ask about your site**, are parsed locally into the same three bounded checks. The answer shows the interpreted phrase, destination or reference, the source scope and source entries, and clear limits for unsupported questions. Site answers make no AI requests, expose no MCP tools and never edit content. Live answers use the same `content:read` grant as the site checks.

The optional runtime `siteIntelligence` service describes the host without adding MCP tools. Its `scope` sets the collection, locale, labels and field mappings; `example()` returns raw starter entries; `readEntry(fields, meta)` returns `{ passages: [{ location, field, text }], links?, skipped?, skippedDetails? }` or `{ excluded: true }`. Omitting `connect(userId, context)` leaves published checks disconnected. Lakefront supplies the scope, six-page example, page and article readers, link paths and owner-approved reference; **Published content** stays **Not connected** until `STUDIO_SITE_TOKEN` is configured.

When a host supplies `connect(userId, context)`, it returns `{ userId, client }` or `null` for a verified, user-bound grant. The plugin passes only the signed-in user’s ID and the request’s site origin, checks the returned owner and closes the client after each request. A host may also supply `liveAvailable(userId, context)` to report whether a verified grant is currently available without opening a content connection; the status route checks it before enabling **Published content** and makes no content requests. Discovery requires one compatible read-only `content_list` and `content_get` tool; Studio constructs every tool argument on the server. Live reads list published entries in the configured locale with bounded pagination, detect repeated cursors, treat a returned count that disagrees with the declared total as partial, skip entries outside the locale, future-dated entries and entries whose published version is ambiguous, and use `liveData` when EmDash 1.8 overlays a pending draft on `data`. Scheduled revisions keep their published `liveData`. Permission errors fail closed; other tool or transport failures return partial results. Revalidation compares published fingerprints without returning page text. No shared admin credentials, external crawling, background scans, prompts or model calls are used.

For the Lakefront pilot, live access is off by default. Create an EmDash personal access token in the admin for the editor account with only `content:read`, then set `STUDIO_SITE_TOKEN` as a Worker secret (or in the ignored `.dev.vars` locally) and restart. The [Lakefront live adapter](../../src/lib/model-studio-site-intelligence-live.ts) hashes the token and verifies the matching `_emdash_api_tokens` row: the owner must equal the signed-in user, scopes must be exactly `content:read`, the user must be enabled with `content:read`, and `expires_at` must be unset or in the future. It sends the bearer token only to this Worker’s `/_emdash/api/mcp` route through the `exports.default` loopback binding, never forwards the admin cookie and makes no external network request. Removing the secret, revoking or expiring the token, or changing its owner or the user’s role clears results and reports **Access changed**. Production stays disconnected until the secret is set.

Private routes use EmDash session authentication and CSRF protection, add no MCP tools, and keep responses private:

| Request | Permission | Result |
| --- | --- | --- |
| `GET /site-intelligence` | `plugins:read` | Connection flags, scopes, labels, link and consistency capabilities, site, account and access key |
| `GET /site-intelligence/example` | `plugins:read` | Normalized phrase example entries; never touches a live connection |
| `POST /site-intelligence/check` | `plugins:read`, `content:read` | Live phrase check for `{ phrase }` |
| `POST /site-intelligence/revalidate` | `plugins:read`, `content:read` | Compare `{ phrase, entries: [{ id, fingerprint }] }` with the published versions |
| `GET /site-intelligence/links/example` | `plugins:read` | Normalized page and article example entries with links, paths and aliases |
| `POST /site-intelligence/links/destinations` | `plugins:read`, `content:read` | List proven published destinations from the configured link collections |
| `POST /site-intelligence/links/check` | `plugins:read`, `content:read` | Live link review for `{ destination: { collection, id }, topic? }` |
| `POST /site-intelligence/links/revalidate` | `plugins:read`, `content:read` | Compare `{ entries: [{ collection, id, fingerprint }] }` with published versions |
| `GET /site-intelligence/consistency/example` | `plugins:read` | Normalized example entries and public owner-approved reference |
| `POST /site-intelligence/consistency/check` | `plugins:read`, `content:read` | Live consistency check across the review collections |
| `POST /site-intelligence/consistency/revalidate` | `plugins:read`, `content:read` | Compare `{ entries: [{ collection, id, fingerprint }] }` with published versions |

## Configure Workers AI

Open **Model Studio → Settings → Connection and models** with a plugin administrator account. On an existing site with the `AI` binding, changing models needs no code or deployment. The connection badge identifies the configured adapter. A passed sample verifies that a particular task worked at the displayed time.

1. Use **Browse models** to set the default. Search by model name or tag, or filter by task, author and compatibility. Studio lists the Workers AI catalog returned to this account. Image, speech, embedding and other unrelated models remain visible for reference.
2. Use **Change** beside **Writing**, **Design** or **Post-field questions** to override one of the built-in tools. **Use the default model** removes that override. Writing also drives the editor sidebar. Changing an effective model clears that task’s tuning. Expand **Advanced controls** to review the available reasoning and sampling settings.
3. Choose **Test model** for a task. **Run test** sends one synthetic sample to Cloudflare and uses inference quota. It sends no site content, writing guidance, admin credentials or MCP results. Nothing is saved to content, theme or preferences. Studio checks the response against the task schema and shows the outcome and elapsed time. Models marked **Needs test** require a pass for every affected task and its current tuning. A failed retest supersedes the previous pass.
4. Review the affected tasks and choose **Save settings**. Another administrator’s change causes a conflict. Use **Reload settings** to get their version before reapplying your changes. **Discard** reverts local edits. **Restore defaults** stages the enabled, untuned site default and clears all overrides. It requires a save. Saving a different default model stops shared AI until the new model is tested and turned on. Turning AI off pauses shared AI, and turning it back on resumes it without a new test. The page says so before you save.

Turn **Enable Workers AI** off and save to block tests, AI interpretation and generation, including any already authorized generation tool. Local field questions still require a configured assistant source. Examples, manual review and theme previews remain available. Model assignments and advanced controls can be edited after Workers AI is enabled and saved. Saving the switch does not grant MCP access or change the public site.

### Model discovery

Studio reads the Workers AI catalog and inspects the input schema of each selected model. **Refresh catalog** checks for new models and replaces the cached schemas. Discovery uses metadata requests only. It sends no prompts or site content and runs no inference.

- The catalog shows the context window, vision support, tool calling and paid access when Cloudflare reports them. These indicators describe the model. Studio keeps its existing permissions and tool restrictions.
- **Automatic** keeps the model’s supported reasoning default, such as High for Inkling 2 Small. If that default is off or unavailable, Studio selects the lowest supported active effort or uses the model’s on switch. Only an explicit **Off** selection requests disabled reasoning, and only when the model permits it. Models without a verified effort setting manage their own reasoning.
- Depending on the schema, **Advanced controls** can include temperature, top-p, top-k, seed, repetition, frequency and presence penalties, maximum tokens and reasoning effort. Studio intersects its supported control ranges with the model schema’s range. Only supported settings reach the model.
- Studio distinguishes named and direct JSON schemas, JSON object mode and prompted JSON. It validates every answer locally. The post-field sample must select required fields. An answer that selects all fields fails even if the JSON is valid.
- Reasoning and the final answer share the completion limit. Studio does not set per-task token budgets. When **Maximum tokens** is blank, Studio sends the model schema’s default if it declares one and otherwise omits the token field so Cloudflare applies the provider default. A configured value must fit the model schema’s range and is sent as the combined reasoning and answer limit. The confirmation dialog shows the limit the sample will send, or that the model default applies. Studio never retries automatically.
- The native adapter checks for schema support on the AI binding, then tries the public Cloudflare model page’s synchronous input schema for official catalog entries. A custom adapter can implement `schema(name)` using `GET /accounts/{account_id}/ai/models/schema?model=…`. If lookup fails, Studio hides unverified tuning and rejects stale settings. Legacy adapters without a schema method retain previously documented binding controls. An unverified text model needs a successful sample for each affected task.

### Private settings API

All paths below are relative to `/_emdash/api/plugins/model-studio`. Use EmDash’s `apiFetch` for session authentication and CSRF protection. These routes add no MCP tools.

| Request | Permission | Result |
| --- | --- | --- |
| `GET /ai/status` | `plugins:read` | Effective model names, enabled and connection flags, and whether to show Settings |
| `GET /settings/ai` | `plugins:manage` | Non-secret preferences, revision, descriptor default, connection source and recent caller checks |
| `GET /settings/ai/models` | `plugins:manage` | Normalized catalog, timestamp and discovery issues. Use `?refresh=1` for a new listing |
| `GET /settings/ai/model?name=…` | `plugins:manage` | Normalized output format, reasoning options, tuning controls and ranges for a selected model |
| `POST /settings/ai/test` | `plugins:manage` | Validate one `{ task, model, parameters, confirmed: true }` sample |
| `POST /settings/ai/save` | `plugins:manage` | Compare and save `{ revision, value }` as one native plugin setting |

EmDash stores the non-secret `workers-ai` value using `ctx.settings.getVersioned` and `compareAndSet`. Each request resolves the task override first, then the saved default, the site descriptor’s `model` and finally the package default. The plugin stores per-user rate limits and the latest check per task in its private KV. Checks are valid for 24 hours for the same user, adapter, model, task, parameters and detected request format. Tests have a three-second minimum interval per user and a 45-second timeout with no automatic retry. The catalog uses a one-hour in-memory cache per plugin instance. Stale catalog choices stay visible and cannot authorize a new assignment.

A custom server adapter can expose `models({ page, per_page })` and `schema(name)` alongside `run(model, input, options)`. The test route accepts a native HTTP response or a parsed result. It reports access, billing, rate-limit and request errors without exposing the provider’s response body. Credentials belong in server bindings or host secrets.

## Add media after text review

Use **Open saved draft** to continue in EmDash. In Lakefront, choose **Featured image** to select an existing library image or upload one. For an inline image, open the Portable Text block menu, choose **Image**, select a file and click **Insert image**. Select the block to review its alt text and caption. The [Media Library guide](https://docs.emdashcms.com/guides/media-library/) covers folders, provider support, edits and usage tracking.

To keep existing media in the body, leave that field unchecked or use **Append to body**. Even when you choose **Replace body**, Studio leaves separate media fields and library files alone.

**Open Media Library** opens EmDash in a separate tab. The example images exist only in development. Opening a result, viewing a preview or asking for placement leaves the draft unchanged.

## Read-only assistant

Lakefront’s development adapter connects an MCP SDK client to an in-memory mock server for each turn. The mock returns field definitions from the starter seed and two pages of fictional media. It never connects to the site MCP endpoint. The production adapter and standalone package have no connection by default. Missing credentials, denied access and invalid responses never trigger a fallback to example data.

The private routes under `/_emdash/api/plugins/model-studio` use the normal EmDash authentication and CSRF checks.

| Request | Permission | Purpose |
| --- | --- | --- |
| `GET /assistant` | `schema:read` | Report the configured source and AI control visibility |
| `POST /assistant/media` | `plugins:read` and `media:read` | Inspect example metadata using `recent`, `more` or `details` |
| `POST /assistant/ask` | `schema:read` | Interpret simple English field questions locally |
| `POST /assistant/ask-ai` | `plugins:manage` | Use Workers AI to interpret questions when the administrator opts in |
| `POST /assistant/site` | `plugins:read` (and `content:read` for live) | Run a bounded phrase, internal-link or consistency question with `{ question, source }` |

Both field-question routes accept a question up to 500 characters and an optional previous view (`all`, `required`, `optional` or `mapped`). The UI keeps the last ten exchanges in memory until you clear the chat or leave Model Studio, and a question on its way is still answered while you look at another page. AI interpretation is off again each time you open the page. Only the current question and previous view go to the plugin. With AI enabled, Cloudflare also receives the allowed tool’s description and input schema. This consumes inference quota. Never enter credentials or sensitive information. AI selects a view or declines the question. Studio renders field facts directly from the validated result. No post text, field results or authentication context goes to the model.

Following [EmDash Build’s discovery pattern](https://github.com/emdash-cms/emdash-build/blob/835bf00b8a05e159eb5d739363109543fe27bd17/src/worker/agent.ts#L5510-L5565), the plugin checks `tools/list` for one compatible `schema_get_collection` with a read-only annotation and EmDash 1.6’s string `slug` input. It uses the configured collection, regardless of the question. Field questions can only call that tool. The assistant exposes no MCP tools and needs no plugin tool consent. It cannot edit fields, save, publish or apply themes.

### Example library

Use **Recent images** for a fresh search or **Review blank alt text** for a local filter. Each page checks at most 12 ready images. **More images** requests one more page, up to five pages total. The example has 12 images on the first page and three on the second. Filename, caption and alt filters work on checked metadata in the browser. A new filter replaces the previous one unless you explicitly ask to narrow it. A blank value means null, empty or whitespace. Missing or unreadable alt text is unknown. Review the purpose of each placement before deciding whether alt text is necessary.

**Details** refreshes the item at its current position. **Preview** loads a bundled illustration for either lake example. The assistant never follows asset URLs from tool output. Media follow-ups and mixed requests stay local even with AI interpretation enabled. The current search is kept in memory while you move around Model Studio. Clear the chat, start a fresh search or leave Model Studio to remove it. The session is rechecked when the tab regains focus.

The optional development adapter has `source: "example"`, `connect(userId)` and an async `media()` lookup provider. The host supplies only a verified caller. Every media request requires EmDash session authorization and the CSRF header. A separate MCP grant must allow `media:read`. Discovery checks at most eight pages for a unique compatible read-only `media_list` or `media_get`. A missing detail tool leaves browsing available. Errors never trigger a REST fallback. No new plugin abilities or tool consent are involved.

The private route accepts only `{action:"recent"}`, `{action:"more",ref}` and `{action:"details",ref}`. The server constructs the tool arguments. Example references expire five minutes after issue and are scoped to origin, user, source and operation. These deterministic lookups are for fictional fixtures only. Real access would require separate approval, user-bound grants and authenticated references. Omit the optional media adapter to hide image controls while keeping field questions available. Live sources are always disabled for media.

### Checking fields through REST

For an independent check, the [EmDash REST API](https://docs.emdashcms.com/reference/rest-api/) accepts an authenticated editor session with `schema:read`. Use `GET /_emdash/api/schema/collections/{slug}/fields` and inspect `data.items`. In EmDash 1.6.0, getting the collection alone omits fields by default. In an admin module you can also use the existing helper to check the mapped collection.

```js
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";

const { collection } = await parseApiResponse(await apiFetch("/_emdash/api/plugins/model-studio/post-target"));
const fieldsPath = "/_emdash/api/schema/collections/" + encodeURIComponent(collection) + "/fields";
const { items } = await parseApiResponse(await apiFetch(fieldsPath));
```

A session can authorize this REST read independently of MCP. The assistant never retries missing or denied MCP access through REST.

### Where hooks fit

EmDash’s [hook reference](https://docs.emdashcms.com/reference/hooks/) covers events such as content saves and public page rendering. In 1.6.0, no hook authorizes an MCP client or discovers tools. Studio uses the authenticated private route’s `ctx.user` for the caller and MCP discovery for the tool. It subscribes only to [`page:fragments`](https://docs.emdashcms.com/reference/hooks/#pagefragments) for approved theme CSS in the public head. Asking a question never invokes a save, publish or theme action.

### Connecting after site-owner approval

For a future authorized integration, supply the optional `assistant` service to the runtime `createPlugin` wrapper. See [StudioAssistant](index.d.mts). Keep it out of serialized descriptor options.

1. Use `source: "site"`. The plugin passes only the host-authenticated `ctx.user.id` to `connect(userId)`. Resolve a previously verified grant for that user and this site from protected server storage. Return `null` when none exists. Never substitute a shared administrator token or forward a session cookie.
2. Create a request-scoped SDK client for the trusted site’s `/_emdash/api/mcp` endpoint using that user’s OAuth grant or personal access token with `schema:read`. EmDash 1.6 checks this scope and requires Editor or higher at tool execution. Listing a tool alone does not establish authorization.
3. Return `{ userId, client }` with the stored grant owner’s ID. Studio checks the match and closes the client after the turn. Never log tokens, headers or raw transport errors. The host must implement the grant flow and identity verification before enabling a live client. Live transport and inference have not been verified.

Run the package tests with `node --test tests/*.test.mjs`. In Lakefront, restart the dev server after native plugin changes and run `corepack pnpm test:browser tests/browser/model-studio.spec.ts` against the local example.

## Install in another Cloudflare Astro site

This trusted package runs in the host process. Use EmDash 1.6 or later in the 1.x series with React 18 or later. Run `npm pack` in the plugin directory. In the target site, install the archive with the same admin dependencies used by EmDash 1.6.0. The UI uses the host’s Kumo controls and Lingui context. [Match Kumo to the installed admin](https://docs.emdashcms.com/plugins/creating-native-plugins/distributing/#match-the-admins-kumo-version) before upgrading.

```sh
pnpm add /path/to/emdash-studio-0.1.0.tgz @cloudflare/kumo@2.19.0 @lingui/react@5.9.5 @phosphor-icons/react@2.1.10
```

Add the descriptor to the existing EmDash integration in `astro.config.mjs`.

```js
import { modelStudio } from "emdash-studio";

// Add studio to the plugins array in the existing emdash({ ... }) call.
const studio = modelStudio({
  collection: "posts",
  titleField: "title",
  excerptField: "excerpt",
  bodyField: "content",
  voice: "Write clear guides for small-business owners.",
});
```

1. Add `"ai": { "binding": "AI" }` to the site’s Wrangler configuration. Set the optional descriptor `model` to choose the initial [JSON mode](https://developers.cloudflare.com/workers-ai/features/json-mode/) default. Administrators can change it later in Settings. The Lakefront-only local REST adapter is separate from the package.
2. Match the collection's string title, text excerpt and Portable Text body fields. Set `excerptField: null` to omit it from the saved entry. Any other required fields must be satisfied by the site.
3. Render `<EmDashHead page={page} />` in the public layout using [EmDash's page context](https://docs.emdashcms.com/plugins/creating-native-plugins/page-fragments/). Map the `tokens` option to your CSS variable names and set `baseTheme` to match your original colors, typography, corners and spacing. See [theme.mjs](theme.mjs) for the complete mappings. Without matching variables the overrides have no visible effect. To unlock primary action button colors or dark/night section overrides on a site, opt in via `themePolicy: { allowActions: true, allowNight: true, nightSelector: '[data-theme="night"]' }` (both flags must be strict booleans and stay protected by default). You can also supply `previewPages: [{ path: "/", label: "Homepage" }, ...]` to pin specific public paths in the theme preview's page switcher alongside discovered site links.
4. Restart development or rebuild the host for the native entrypoints to load. If the site caches HTML, provide a runtime `purge` callback to invalidate affected pages after theme changes. Lakefront uses the `model-studio-theme` tag.

The default sidebar targets saved `posts` with `title`, `excerpt` and `content`. For another collection, use an admin entry module like the one below. Pass its module path as `modelStudio({ adminEntry })` to set both the descriptor and the runtime entry, and match its field mapping to the server options.

```jsx
import { createEditorPanels } from "emdash-studio/admin";
export { pages } from "emdash-studio/admin";

export const contentEditorPanels = createEditorPanels({
  collection: "articles", titleField: "title", excerptField: "summary", bodyField: "body"
});
```

To add the page sidebar, pass `page: { readContent }` to `createEditorPanels` in that module. The reader receives the local draft fields and returns `{ body, headingIssue?, notice? }`. Choose only the active layout’s visible copy for `body`, as a string or Portable Text array. Use an explicit list of supported fields and versions. See the [Lakefront admin entry](../../src/lib/model-studio-admin.ts) and [page reader](../../src/lib/model-studio-pages.ts).

The optional page mapping defaults to `collection: "pages"`, `titleField: "title"`, `summaryField: "summary"` and `keywordsField: "keywords"`. Set a search field to `null` to omit it. Only distinct text or string fields are eligible. No extra plugin capabilities, settings migration or search indexing changes are needed.

For the site checks, pass an optional runtime `siteIntelligence` service to the host’s `createPlugin` wrapper, alongside `registerAbilities`, `getAI` and `purge`. See [StudioSiteIntelligence](index.d.mts). Supply `scope`, `example`, `exampleLabel`, `readEntry` and optionally `connect`, `liveAvailable`, `liveLabel`, `links` (link collections, readers, paths and example) and `reference` (owner-approved rules and prohibited wording). Keep the service out of serialized descriptor options and never include tokens in returned entries. See the [Lakefront adapter](../../src/lib/model-studio-site-intelligence.ts) for the example readers, public paths, approved reference and env-gated live connection.

## Discover and run abilities

The private HTTP base is `/_emdash/api/plugins/model-studio`. Use an EmDash session with `X-EmDash-Request: 1` on every request, or a bearer token with the `admin` scope. The caller also needs the route permission.

| Operation | Permission | MCP eligible |
| --- | --- | --- |
| `studio/generate-post`, `studio/suggest-excerpt`, `studio/suggest-titles`, `studio/generate-theme` | `plugins:manage` | Yes, consumes quota |
| `studio/suggest-page-metadata` | `plugins:manage` | No, consumes quota |
| `studio/get-theme`, `studio/preview-theme` | `plugins:read` | Yes |
| `studio/apply-theme`, `studio/reset-theme` | `plugins:manage` | No |

With `plugins:read`, use `GET /categories`, `GET /categories/{slug}`, `GET /abilities`, `GET /abilities?category=appearance` or `GET /abilities/{namespace}/{slug}`. Discovery returns descriptions, annotations, permissions, route names and JSON Schemas. To run an ability, POST its input object directly to the returned route. For example, in a signed-in admin module, preview a palette without writing anything.

```js
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";

const base = "/_emdash/api/plugins/model-studio";
const ability = await parseApiResponse(await apiFetch(base + "/abilities/studio/preview-theme"));
const response = await apiFetch(base + "/" + ability.route, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    canvas: "#fffaf0", ink: "#162d26", link: "#225540",
    type: "editorial", space: "generous",
  }),
});
const outcome = await parseApiResponse(response);
console.log(outcome.result.problem ?? outcome.result.css);
```

EmDash rejects unauthorized requests and invalid route inputs. The registry validates the result before returning it. Execution errors use EmDash’s error response and are raised by `parseApiResponse`. An accepted preview can include a contrast warning in `result.problem`.

### Saving a reviewed draft

In the admin, a private `GET /post-target` returns only the configured collection and field names. **Save as draft** calls EmDash’s [content endpoint](https://docs.emdashcms.com/reference/rest-api/) directly with `POST /_emdash/api/content/{collection}`, `status: "draft"` and the reviewed data. EmDash checks `content:create` for the signed-in user, sets the author and validates the collection schema. Studio requests no plugin content-write capability. A denied request leaves the text available for review.

### MCP

EmDash provides the [site MCP server](https://docs.emdashcms.com/guides/ai-tools/). Use OAuth or a personal access token. An admin browser cookie alone does not authenticate MCP requests. Point a remote client at the deployed site URL. A local client can use the development server’s origin. For example, use the following commands in Codex with your own domain.

```sh
codex mcp add emdash-site --url https://example.com/_emdash/api/mcp
codex mcp login emdash-site
```

The [documentation MCP server](https://docs.emdashcms.com/docs-mcp/) at `https://docs.emdashcms.com/mcp` is a separate read-only search service. It requires no credentials and has no access to posts or settings.

In **Plugins**, review Model Studio’s tools and explicitly enable plugin MCP tools. Connect the client to `/_emdash/api/mcp` and grant the narrow token scope `mcp:tools:model-studio` plus the appropriate role permissions. Use the client’s tool list to verify consent. For example, the preview tool is `model-studio__studio__preview-theme`. Changes to tool definitions can require renewed consent. The two public theme mutations have no MCP tool.

Studio exposes six tools for post suggestions, draft excerpt and title suggestions, theme suggestions, reading the theme and previewing it. The plugin scope alone cannot save a draft. Clients that used `studio/create-draft` should switch to EmDash’s built-in `content_create` after review. That tool requires a separate `content:write` scope and the appropriate EmDash role. Request it only when you intend to allow content changes.

For Lakefront, use `schema_get_collection` to confirm the field names, then pass the reviewed title, excerpt and body to `content_create` with `collection: "posts"` and `status: "draft"`. Map the body to `data.content`. The core MCP tool accepts Markdown for Portable Text fields. Publishing requires separate approval.

Try asking “Propose a warm, high-contrast theme, check the result with preview-theme and give me a review link.” Resolve `result.reviewPath` against the site origin (pass an optional public `page` path to target a specific page via `&previewPage=`). Opening that link loads the validated theme values into the preview without writing to the site (legacy five-value review links still work too). The assistant can also supply those values directly when Workers AI is offline.

### Validation and approval

Briefs are limited to 3,000 characters. Suggestions accept plain text up to 160 characters for the title, 400 for the excerpt and 16,000 for the new body text. HTML is rejected. Studio converts paragraphs, headings and lists to Portable Text. It appends to the full original block array from the reviewed revision, regardless of preview length. An unreadable body format disables changes to that field. Studio has no publication ability.

Themes accept seven daylight hex colors (`canvas`, `surface`, `sunken`, `border`, `ink`, `muted`, `link`), a built-in font pairing, type scale, heading weight, corner radius preset and section spacing preset. Legacy five-field payloads (`canvas`, `ink`, `link`, `type`, `space`) remain accepted, and previously stored five-field overrides continue rendering on public pages under their original rules until replaced or restored. Sites may opt into primary action (`action`, `actionInk`) and dark/night section (`nightCanvas`, `nightSurface`, `nightInk`, `nightLink`) tokens through `themePolicy`; Lakefront leaves both protected so its coral actions and night-water sections stay consistent. Model output cannot supply CSS, scripts or font URLs. Applying a theme requires light daylight surfaces (`canvas` and `surface` relative luminance at least 0.8, `sunken` at least 0.7) and at least 4.5:1 contrast for `ink`, `muted` and `link` across all three daylight surfaces (plus 4.5:1 button-label contrast on rest and hover states and dark-surface contrast when opted in).

For an approved change, read `studio/get-theme` and send the returned `revision`, including an initial `null`, and `confirmed: true`. Applying also takes the reviewed `theme` object. If another session saved a change, read the new version and review again. The override lives in plugin KV. The public head hook emits screen-only styles while an override is active.

## Register a site ability

Use a trusted runtime adapter to pass callbacks. Keep the descriptor options serializable and free of credentials. In the site’s `astro.config.mjs`, point the descriptor’s `entrypoint` at the absolute path of the adapter, retaining the rest of `modelStudio()`. Install Zod 4 in the host if importing it directly. For example, add a read-only ability to the existing content category.

```js
import { createPlugin as studio } from "emdash-studio";
import { z } from "zod";

export function createPlugin(options) {
  return studio(options, {
    registerAbilities(registry) {
      registry.registerAbility({
        name: "site/count-words",
        category: "content",
        label: "Count words",
        description: "Counts the words in a draft.",
        permission: "plugins:read",
        annotations: { readonly: true, idempotent: true },
        mcp: false,
        input: z.strictObject({ text: z.string().max(16000) }),
        output: z.strictObject({ count: z.number().int().nonnegative() }),
        async execute(ctx, { text }) {
          return { count: text.match(/\S+/g)?.length ?? 0 };
        },
      });
    },
  });
}
```

This older registration has no Playground run modes, versioned contract or shared model. For new work, use `defineAbility` from `emdash-studio/sdk` and follow [the platform guide](./PLATFORM.md). An ability registered here is listed in the Playground with its contract. It doesn't get a page in Tools.

Use `registerCategory({ slug, label, description })` before adding abilities to a new category. Each ability needs a unique `namespace/slug` and a valid EmDash permission. Use `canExecute(ctx, input)` for an additional check. Setting `mcp: true` makes a tool eligible for administrator consent. Lakefront already supplies `getAI` and `purge` in its adapter, so add the registration callback alongside them.
