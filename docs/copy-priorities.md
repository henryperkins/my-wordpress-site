# Visitor copy priorities

The row numbers refer to the 70-item copy audit. Start with cases where a visitor could lose work or misunderstand what happened. The [Alex loader](../src/components/AlexWidget.astro) timeout, retry and written alternative address a separate failure when widget settings never arrive.

## Simplified in the local preview

Rows 38–53 and 55–57 cover Services, the homepage and Hosting. The [starter pages](../seed/seed.json) and [journey copy](../seed/enquiry-journey.json) share the shorter wording. The Services summary describes the work without implying a booking. The existing CMS needs separate edits to those three pages. Check each field against its current revision and preserve unrelated edits. Never reseed a populated site.

The service tabs use one explanation and an example. The homepage lists what a quote can include. Hosting separates responsibilities from the tools used and keeps 99.9% as a target. Keep the support claim in row 54 out of the page until [support is available](../PRODUCT.md).

Rows 14–20, 23–27 and 58 are in the same local preview. The [form copy guide](enquiry-copy.md) explains the direct links, service prompts, shorter labels and optional preparation. The new topic wording preserves existing inbox values. The confirmation shows the typed address only in the enhanced form.

Rows 59–65 cover Search, Blog and error pages. [Search](plugin-ai-search.md) uses page titles for browsing and keeps summaries in results. The [Blog](../src/pages/blog/index.astro) shows both guides together, with a short excerpt for each. Apply the two revised post excerpts through EmDash. Keep the publication status of the Blog introduction and draft articles unchanged. Category descriptions take precedence over the metadata fallback.

A broken archive link offers the newest posts. The 404 keeps search, Home, Browse pages and the consultation link. On a search outage, page links remain available if the CMS responds. The [503 response](../src/lib/content-response.ts) works independently of the CMS and keeps RSS failures in plain text.

Rows 28–30 and 33–37 cover [Alex’s controls](../src/components/AlexWidget.astro) and the [draft handoff](../src/scripts/alex.ts). The local preview separates setup from starting a call, keeps the [disclosures](alex-intake.md) in view and offers a single written fallback on failure. “Review your message” opens an editable form. “Remove link” leaves open forms intact.

## Remaining terminology

For row 70, follow the [owner’s terminology](../PRODUCT.md). Use “message” on Contact and “inquiry” in formal copy. The revised Privacy Policy uses “inquiry”. Keep `enquiry` in routes, anchors, files, events and stored identifiers.

## Privacy Policy review

Rows 9 and 67–69 are in the [sample policy](../seed/seed.json) and the draft for the existing site. The [published policy](https://lakefrontdigital.io/privacy) dated December 18, 2026 discloses active counters. The sample keeps them off for new installs. Deploying the seed leaves the EmDash page unchanged.

The draft keeps the section headings, links, deadlines and limits on data use. It describes one code for the email address and form together. The submission reference comes from the retry token and submitted fields. Only daily totals have the 90-day reporting limit. The Cloudflare omission applies to new request addresses in Worker logs.

**Check before publishing** — The [spam record](enquiry-inbox.md#spam-guard-privacy-and-retention) has a 24-hour deletion commitment. The [hourly maintenance task](../src/worker.ts) checks for [records at least 24 hours old](../src/lib/enquiry-spam.ts). A record saved between runs can remain past 24 hours. The draft preserves the current promise. Review the timing, provider settings and effective date with the owner before publishing.

### Wording for active inquiry counters

The public page and sample differed in four paragraphs on December 26, 2026. Keep the [reporting settings](december-preparation.md#privacy-update-for-the-optional-counters) and the EmDash wording aligned. For the active site, the draft uses these paragraphs in place of the corresponding sample text.

**Cookies and Analytics**

**We count how often people use each contact option.** Separate totals cover contact link views and clicks, forms started and written inquiries saved. We also count when people open Alex, start or connect a call, or review a draft. Counting failed email alerts for saved forms helps us spot delivery problems.

One visitor can take several actions. We group daily totals by page type, position on the page, contact option and device type. The counters use no cookies, local storage or visitor IDs. Totals contain no names, email addresses, form answers, recordings, transcripts or conversation IDs.

**Data Retention**

We keep daily inquiry totals for up to 90 days, then automatically delete them from our reporting records. This limit applies only to totals. It doesn’t change how long we keep inquiries, calendar records or calls with Alex.

**Your Choices and Rights**

We skip these inquiry counts if your browser sends a Global Privacy Control (GPC) or Do Not Track (DNT) signal. You can still send an inquiry or book a consultation.

## Already addressed

The review confirmed rows **1–8, 11–13, 31–32 and 54** in public output or browser checks. Zendesk stays off the site until clients can use it. Rows **10, 21–22 and 66** are handled in code. The review did not force those failures on production.

Use the [EmDash editing workflow](enquiry-journey.md#prepare-existing-cms-pages) for saved copy. Deploying sample data does not update published revisions. Review the optional three-choice Contact page and [text pilot](alex-text-pilot.md) separately before enabling either.
