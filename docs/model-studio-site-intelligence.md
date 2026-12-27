# Site intelligence for Model Studio

**Product proposal · 18 December 2026** · [Open the click-through design review](model-studio-site-intelligence.pdf)

> **Where these checks are now (27 December 2026).** They moved out of the **Site intelligence** tab and into **Tools** as **Find a phrase**, **Find places to add links** and **Compare with approved wording**. Assistant is now **Ask about your site**. Published pages are the default source once they're connected, and nothing is read until someone starts a check. The [plugin README](../plugins/emdash-studio/README.md#site-checks) describes the current screens. The proposal below keeps its original names.

An editor preparing to change a service should be able to answer three questions in one place. Where do we mention it? What will a reader find? Which entries, if any, need my attention?

Start with **Check a phrase** in a new **Site intelligence** tab alongside Assistant. Give the editor a comparison across published entries, a passage they can verify and a direct route back to EmDash. Keep a decision to leave the copy alone as easy as opening the editor. Build the conversational experience on the same evidence once the checks are reliable.

## A review that can end without an edit

Imagine the owner wants people searching for **backups** to find the right service. These counts come from the eight block-layout pages in the [starter content](../seed/seed.json), using the [Lakefront page reader](../src/lib/model-studio-pages.ts). They illustrate the experience. They say nothing about the current production database.

| Sample page | Mentions in extracted copy | Title | Summary | Search keywords |
| --- | ---: | --- | --- | --- |
| Home | 3 | Absent | Absent | Absent |
| Services | 2 | Absent | Absent | Absent |
| Hosting | 1 | Absent | Absent | Present |
| Growth, About, Contact, Website Consultation and Guides to getting found online | 0 each | Absent | Absent | Absent |

**Services** mentions backups for both existing and new WordPress sites. Only **Hosting** includes the term in its search keywords. Its “Daily backups” section explains what happens when a site needs to be restored. The owner might prefer to keep that detail in one place.

The example includes the draft `blog` entry, titled **Guides to getting found online** in EmDash. Internal links and Editorial consistency also check the four sample articles. All three checks exclude legal pages.

A link check should inspect the whole source page. The existing WordPress site card mentions backups and links to `/hosting#specs`. Two other cards link to `/hosting` and `/hosting#apps` without using the word “backups”. Show all three placements under one destination. Preserve the section names so the editor can judge which link helps a reader.

The first check establishes **where the words appear**. Search ranking, actual query results and visitor behavior each need different evidence. Avoid a site score or a warning for every missing term.

## The first session

1. **Choose the source.** Show **Try example** separately from **Published content**. Before connecting, explain which site, account, collection and fields will be read. A disconnected site stays disconnected until the owner enables access and the user grants it. Run only on request.
2. **Check a phrase.** Start with published block pages in one locale. Accept a word, short phrase or year. Show the scope, when the check started and a running count. Offer **Stop**. Keep the last completed check visibly separate from work in progress.
3. **Compare.** Show one row per matching entry, including matches found only in the search fields. Show the count in supported page copy and presence in each configured field. Default to copy-only matches first, then sort by title. Include checked, skipped and incomplete counts. Let users inspect the list of checked pages, including zero matches.
4. **Inspect.** Open a row to see the matching sentence with the term highlighted, block or section name, full search fields, source version and check time. Let the editor step through the other occurrences. Label a title and summary preview as an illustration. Keep the phrase and table position when they return.
5. **Decide.** **Keep as is** marks this entry reviewed for this check, with **Undo**. **Open in EmDash** opens the authorized entry in a separate tab. It may have a newer draft. No text is copied or applied. EmDash handles all edits, autosave and publication. **Check again** reads published content afresh. A draft edit alone leaves the public result unchanged.

On narrow screens, stack the field labels and values under each entry. Open evidence as a single view with a **Back to results** link that returns focus to the originating row. Use native EmDash controls, keyboard operation, visible focus, light and dark themes, text labels alongside color and announced progress. Keep the public site untouched.

## What counts as evidence

- **One check has one scope.** Bind it to the requester, site, locale, collection, phrase and read time. Use stable entry IDs for editor links. Tie evidence to the published revision or a fingerprint of the checked fields. Revalidate on return. A change invalidates the affected result and review decision.
- **Use a predictable match.** Normalize case and whitespace, then match whole words in order within one field or text passage. Keep word forms distinct. “Backups” and “backup” are separate checks. A year is a reference to inspect, never proof that a page is outdated.
- **Count only supported text.** Reuse the active-layout rules and preserve block, repeater and field locations before flattening the copy. Keep list and structured-field lines separate in evidence so editors can read each item. Count a summary used as the blog intro only in its own field. Exclude inactive variants, URLs, form settings, private notes and metadata outside the stated fields. Distinguish an empty field from an unavailable one.
- **Respect the host’s schema.** For Lakefront block pages, compare copy with title, summary and search keywords. Verify the running field mappings first. Legal bodies and article bodies have different search behavior. Give them separate rules before adding them. A field comparison makes no live search requests.

## Access and recovery

The [current Assistant](../plugins/emdash-studio/README.md#read-only-assistant) has an example adapter in development. [Lakefront’s adapter](../src/lib/model-studio-site-intelligence.ts) keeps live checks disconnected unless `STUDIO_SITE_TOKEN` is configured with a dedicated EmDash personal access token containing only `content:read`. The adapter verifies the token hash, owner, scope, role and expiry against D1, then uses only the same Worker’s MCP loopback endpoint without forwarding the admin cookie or calling an external network. No live connection or inference is part of the default deployment.

| Situation | What the editor sees | Required behavior |
| --- | --- | --- |
| No connection | “Choose a source to start.” | Keep examples clearly labeled. Never switch sources after a failed read. |
| Permission lost | “Access changed. Reconnect to check again.” | Stop, clear results and links, discard late responses. Never reveal inaccessible titles or totals. |
| Interrupted check | “Partial check. 4 pages checked.” | Show confirmed observations with their scope. Suppress site-wide absence claims. Offer a fresh check. |
| Unsupported block or field | “Some text was skipped.” | Mark the affected entry incomplete. Show unknown for unreadable evidence. |
| Complete, no match | “No matches in the 8 block pages checked.” | Show the phrase and exclusions. Offer a new phrase. |
| Published version changed | “This page changed since the check.” | Invalidate the old comparison and offer **Check again**. |

For the live pilot, use an authenticated private route and a [user-scoped EmDash grant](https://docs.emdashcms.com/guides/ai-tools/#permissions) restricted to content reads. Verify the caller and grant owner, permit only compatible read-only tools and construct their arguments on the server. In installed EmDash 1.8, a single-item read can overlay a pending draft for an editor. Prove the published version before extracting or returning any evidence, including the public slug. Skip ambiguous entries. Test this with a published entry carrying an unpublished rewrite and a scheduled revision. Lakefront’s token-backed adapter implements this boundary behind the off-by-default `STUDIO_SITE_TOKEN` secret.

Bound pagination, detect repeated cursors and report truncation. Keep results in memory for the active review. Clear on exit or identity change. No shared admin credentials, external crawling, background scans, stored page text, prompts in logs or model calls in the first release. Preserve the [public search safeguards](plugin-ai-search.md).

## Proposed roadmap

These are sequencing proposals. Each release depends on evidence from the preceding one.

| Release | Editor outcome | Scope and decision to advance |
| --- | --- | --- |
| **0.2 · Phrase review** | “Where do we mention backups?” | Try the example, then run an authorized pilot. Ship when counts, source links, permissions, pending drafts and partial results pass the checks below. |
| **0.3 · Internal links** | “Which articles could point to Hosting?” | Add article text and a separate reader for actual links. Match relevant passages to a chosen published destination. Show source and target together. Suppress existing links, self-links and ambiguous cases. Test anchors, query strings, aliases, locales and unpublished targets. |
| **0.4 · Editorial consistency** | “Do our pages describe the same offer?” | Compare selected passages with an owner-approved reference. Highlight amounts, dates and qualifiers. Distinguish absent support from a contradiction. Add optional AI review only after the user sees the exact excerpts, provider and quota implications. Require citations for every conclusion. |
| **0.5 · Ask the site** | “What else needs attention before I change this offer?” | Let Assistant run a bounded set of the proven checks. Show its interpreted scope and source entries. Unsupported questions get a clear limit. Admit a new question type only when its answer can be reproduced through the corresponding check. |

Keep media access separate until placement context and media permissions are available. Defer automated rewrites, bulk changes, scheduled monitoring and model benchmarking. None is needed to test whether an editor values the evidence.

**Implementation status (18 December 2026):** Releases 0.3, 0.4 and 0.5 are implemented in Model Studio as deterministic, read-only reviews. Internal links reads published pages and articles through the host's link collections and suppresses existing links, self-links, aliases and ambiguous or unpublished entries. Editorial consistency compares passages with the owner-approved reference, distinguishes contradictions and missing qualifiers from absent support, and cites every finding. Assistant answers a bounded set of the same checks with interpreted scope and source entries; unsupported questions return a clear limit. No AI review, background scan, automated rewrite or new MCP tool is included. Expanding the live pilot still depends on the evidence and success criteria below.

## Pilot and success criteria

Run moderated sessions with the same tasks in ordinary EmDash and in the concept. Alternate the order. Record observations with consent, without storing page text or search phrases in analytics.

| Task | A successful review |
| --- | --- |
| Find the pages mentioning backups | The editor identifies all three matches, points to a passage and explains why only Hosting has the term in the checked search fields. |
| Decide whether Services needs a change | The editor can justify either choice, find the correct entry and tell whether anything was saved. |
| Repeat with an interrupted check and a newer draft | The editor identifies the incomplete scope and distinguishes published evidence from the draft. |
| Later, test editorial judgment | The [five-minute title](../plugins/emdash-studio/examples.mjs) is unsupported by the article. An uptime target must stay distinct from a guarantee. Only the first consultation is free under the [approved business facts](../PRODUCT.md). |

Measure **time to a correct, evidence-backed decision**. Track task accuracy, mistaken assumptions about coverage and unnecessary edits alongside time. Advance when editors reach correct decisions faster than with manual review, without losing accuracy. Any unauthorized disclosure, silent switch to example data or unintended write blocks the pilot. If editors struggle to choose a phrase, test guided prompts before investing in open-ended chat.
