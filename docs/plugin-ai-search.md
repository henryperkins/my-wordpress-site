# Public search results

The site uses the native `aiSearch()` plugin from `@emdash-cms/cloudflare` 1.2.0. Keep its `AI_SEARCH` binding, `emdash-ai-search` instance, and URL templates in `astro.config.mjs`. The public endpoint adds a publication check after the native plugin responds; it does not replace the plugin or its indexing hooks.

The September 2026 UI review found duplicate destinations and a draft article returning 404. Investigation found documents from a local development database in the same search instance as the production documents. Preserve `adapter: cloudflare({ remoteBindings: false })`: local seed content must not be indexed into the production namespace. Removing stale index items is a separate operational repair, and is insufficient by itself to protect later responses.

`src/lib/search-results.ts` checks successful responses before the modal receives them:

- Accept only supported local page and article destinations. Canonicalize `/home` to `/` and retain the highest-scoring hit for each destination.
- Query only candidate slugs in `pages` and `posts`, with `status: "published"`. Each collection query is limited to 50 entries, with at most three cursor pages. Missing, draft, archived, scheduled and future-published entries are excluded. A published entry with a scheduled future revision keeps its current live content.
- Replace the index title, description and ID with fields from the current published entry. Page descriptions use `summary`; article descriptions use `excerpt`. Index descriptions and images never cross this boundary.
- Treat query errors and incomplete or repeated pagination as unavailability, returning 503 without stale results. Preserve native request-validation, disabled-plugin and provider-error responses. Every POST response uses `Cache-Control: no-store`.

EmDash 1.2.0 overlays draft revisions in collection results during edit and preview requests, even with an explicit published filter. `withPublishedContent()` therefore runs publication checks and the search browse list in a fresh request context with `editMode: false` and no preview token. The fresh context isolates the per-request query cache from earlier draft reads while preserving locale, database sessions and instrumentation. The surrounding editor context remains unchanged. This contract was checked in the installed `src/query.ts`, `src/loader.ts`, `src/request-context.ts` and `src/request-cache.ts`, alongside the live [querying documentation](https://docs.emdashcms.com/guides/querying-content/) and [content lifecycle reference](https://docs.emdashcms.com/reference/content-lifecycle/). Recheck it before upgrading EmDash.

The destination parser follows this site's current flat page slugs and `/blog/{slug}` article routes. Extend it deliberately when introducing nested page slugs or translated route prefixes. It rejects external URLs, query strings, fragments, reserved routes and encoded path separators; it does not issue HTTP requests to candidate destinations.

The first Cmd/Ctrl+K loads the snippet and `src/scripts/ai-search-compat.ts`. That adapter for the installed
`@cloudflare/ai-search-snippet` 0.0.42 supplies a valid dialog name, combobox
and result-grid semantics (including favorite buttons), contains keyboard focus,
restores the background on close and cancels pending searches on dismissal.
Empty, loading and error states use status/alert semantics. Remove these
compatibility fixes only after the installed snippet passes these states and the
keyboard/reopen regressions in `tests/browser/accessibility.spec.ts` without them.
The ordinary `/search` link remains the fallback when JavaScript or the custom
element fails.

The same script makes the modal Lakefront's, and that part stays when the
compatibility fixes go:

- `src/styles/search-modal.css` is adopted into the snippet's shadow root, which
  page styles can't reach. `theme.css` maps the snippet's own CSS variables to the
  site tokens, so its colours hold even without the adopted sheet.
- The snippet's strings are replaced through its `translations` property, which
  re-renders it once while closed.
- `Header.astro` renders a close button, Lucide icons and the `search_popular`
  menu into `#lfw-ai-search-parts`; the script copies them into the modal. The
  layout loads `search_popular` with the other menus, so editing it purges cached
  pages. A popular search that links to `/search?q=…` runs in the modal instead.
- Failures name what happened (unavailable, offline, rate-limited) with Try again,
  and offer the `/search` page, which uses the site's own full-text index. A search
  still waiting after four seconds offers the same link. The snippet reports
  failures only as text ("HTTP error! status: 503", or the browser's fetch
  message), which the script reads; recheck that when upgrading the snippet.

`/search` uses the same publication check. Pages display the current summary to keep search keywords out of the description. Articles can display a matching passage, with the excerpt as a fallback. Omit text that repeats the title. Render matched text with Astro text nodes and `<mark>`. The dialog and the full results list omit paths.

The page directory uses published titles without clipping the summaries used elsewhere. A failed search can still display this directory when the page collection loads. Successful searches retain a one-minute edge lifetime and collection tags. Query failures return HTTP 503 with caching disabled.

Run the focused regression suite with Node 24:

```bash
node --test tests/search-results.test.ts tests/search-public.test.ts
```

It covers safe excerpts, canonical duplicates, publication states, current metadata, candidate restrictions, bounded work, pagination and error preservation. The local development server can verify full-text rendering and the native empty/invalid/unavailable request paths. Successful AI retrieval needs either controlled response fixtures or live verification because remote bindings are disabled locally. Build and typecheck remain required before release.
