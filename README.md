# Lakefront Digital — EmDash theme (Cloudflare)

The Lakefront Digital marketing site as an [EmDash](https://docs.emdashcms.com/themes/overview/) theme: an Astro project, server-rendered on Cloudflare Workers with D1 and R2, built from the Lakefront Digital design system.

## What's included

- **Home, Services, Hosting, Growth and About** built from 11 Lakefront blocks that editors add, reorder and edit in the admin
- **Contact and Website Consultation** with enquiries saved in EmDash Forms and email alerts attempted through Cloudflare Email Sending
- **[Alex voice agent](docs/alex-intake.md)** for service questions, editable drafts, verified enquiries and live consultation scheduling
- **Terms and Conditions** and **Privacy Policy** on the legal layout: numbered sections, table of contents, print
- **Blog** with the copy book's four SEO guides: index with a featured post and category chips, category archives, articles with a help card and related posts, and an RSS feed
- **Search** (pages and posts): an AI search modal opened with Cmd/Ctrl+K (Cloudflare AI Search) and full-text search at `/search`, linked from the footer; and a **404** page
- Header and footer from CMS menus (the footer repeats the primary menu); logo, title and tagline from Site Settings (the tagline is the footer's line under the logo)
- Vector logo (SVG) in `public/brand/`, Manrope + Source Sans 3 (Astro fonts), Lucide icons, 13 bundled photos

See [Illustrated homepage](docs/illustration-motion.md) for the scroll effects, optional service covers, accessible fallbacks and local browser checks.

## Routes

| Page | Route | Source |
| --- | --- | --- |
| Home | `/` | the page with slug `home` (`/home` redirects here) |
| Pages | `/:slug` | `pages` collection; Layout = `blocks` or `legal` |
| Blog | `/blog`, `/blog/:slug` | `posts` collection; intro from the page with slug `blog` |
| Blog category | `/blog/category/:slug` | `category` taxonomy |
| RSS | `/rss.xml` | 20 newest posts |
| Search | `/search?q=` | full-text search over published pages and posts |
| Enquiry endpoint | `POST /api/enquiry` | `src/lib/enquiry.ts` |
| AI search endpoint | `POST /api/ai-search/search` | `aiSearch()` plugin from `@emdash-cms/cloudflare/plugins` |
| 404 | fallback | `src/pages/404.astro` |

## Page navigation

The header, mobile menu and footer use the same EmDash `primary` menu. Use page URLs without fragments. The theme leaves section shortcuts out of this menu and marks the current page without linking it. “Talk with Alex” opens the assistant on the current page.

On a populated site, publishing the theme does not install the sample pages. Check for existing entries or drafts first. With owner approval, publish the Growth and About entries from the [starter content](seed/seed.json) through EmDash and verify `/growth` and `/about` before changing their menu links. Set `header_cta` to “Request a consultation” at `/consultation`. Keep the `growth` section of Services, the `about` section of Home and the `enquiry` form anchors available for existing links.

## Replacing the blog template in this repository

1. Copy this folder over the repository root. It keeps the package name, versions and pnpm settings.
2. Delete the blog files the theme doesn't use: `src/pages/posts/`, `src/pages/pages/`, `src/pages/category/`, `src/pages/tag/`, `src/utils/`. The theme's own `PostCard.astro` and `rss.xml.ts` replace the repository's.
3. Keep `.agents/`, `.cursor/` and `.vscode/`. Run `pnpm wrangler types` to refresh `worker-configuration.d.ts` for the new email binding.
4. **Use a fresh database.** A seed is applied only to an empty database whose setup hasn't run, so a D1 database that already went through the blog setup keeps the blog schema. Point `d1_databases` in `wrangler.jsonc` at a new database (or clear `.wrangler/` locally) before first run.

## Local development

```bash
pnpm install
pnpm dev
```

Open http://localhost:4321/_emdash/admin and complete the setup wizard. The sample content includes Home, Services, Hosting, Contact, Website Consultation, Terms and Privacy Policy. The blog introduction and four article outlines start as drafts. Skip sample content to start with just the schema, menus and blocks.

## Model Studio

Model Studio makes AI a shared part of EmDash. Connect a provider once, approve one model, and every registered plugin can use it. It also comes with tools for writing, design and site checks. Examples and manual edits work without credentials, and only an explicit theme confirmation changes the public design.

| Tab | What it's for |
| --- | --- |
| **Overview** | Where to start, what's connected and anything waiting for you |
| **Tools** | Get something done with a built-in tool or one from another plugin |
| **Workflows** | Run several steps in order, starting with a test run that never uses AI |
| **Playground** | For developers. Try any ability or workflow, inspect its inputs, outputs and schemas, and copy code that calls it |
| **Runs** | What you've run this visit, and stored background runs |
| **Settings** | Connect AI, choose and approve models, turn on background runs, and see what's sent, kept and allowed |

The built-in tools are in **Tools**. The Overview links to the ones people use most.

**Write a post** turns a brief into a draft you can edit. **Save as draft** uses EmDash’s content API as the signed-in user, and EmDash handles revisions and publishing. For AI assistants, use EmDash’s built-in `content_create` with draft status after review. The six Studio MCP tools cover Workers AI suggestions and theme inspection and preview.

**Find a phrase**, **Find places to add links** and **Compare with approved wording** read the site without changing it or calling a model. **Try example** uses the starter pages. Each result shows the passage, its location and a link to the EmDash editor. Checks of published pages stay disconnected in Lakefront until `STUDIO_SITE_TOKEN` is set to a dedicated EmDash personal access token with only `content:read`; [see the adapter and recovery rules](plugins/emdash-studio/README.md#site-checks).

**Ask about your site** answers a fixed set of questions. In local development, ask “Which fields does a blog post have?” Then try “Which ones are required?” and “What about the others?” The [example MCP server](src/lib/model-studio-example.ts) runs in memory using the starter schema. Live site access is disconnected. The example works without tokens or inference. Admins with Workers AI configured can opt into AI interpretation of post-field questions.

**Recent images**, on the same page, opens a read-only example with 15 fictional records. Ask “Which have blank alt text?” and “Show landscape images about the lake from those 12.” Inspect the second match, then choose **Preview** for an optional local illustration. **More images** checks the remaining three. Searches use metadata only, with no AI requests or access to site media. [See the demo and its limits](docs/model-studio-workers-ai.md#review-example-images).

In the sidebar of a saved post, choose **Draft from brief** to [review changes](plugins/emdash-studio/README.md#review-a-saved-post) and add a section. Check **Content** and select **Append to body** to keep existing images, links and formatting. **Write an excerpt** and **Suggest titles** require approval before sending draft text to Workers AI.

On a saved page, open **Model Studio → Check page** for a [local pre-publish checklist](plugins/emdash-studio/README.md#check-a-saved-page). Review the text extracted from the active layout before approving a request for a summary and search keywords. **Try example** works offline. Only checked fields change. EmDash's separate SEO settings and the page blocks stay untouched.

Administrators connect AI under **Settings → Connection and models**. Browse the Workers AI catalog, choose a default model and, if you like, a different one for Writing, Design or Post-field questions. Both editor sidebars use the Writing model. **Test model** asks for confirmation before sending a synthetic sample to Cloudflare. **Save settings** uses versioned EmDash plugin settings and takes effect on the next request. **Set up shared AI**, on the same page, tests the saved default model and turns it on for registered plugins as two separate steps. See the [Workers AI dashboard guide](docs/model-studio-workers-ai.md) for setup, permissions and recovery.

The [native plugin](plugins/emdash-studio/README.md) is linked locally. The [Lakefront adapter](src/lib/model-studio.ts) uses the Worker’s `AI` binding in production. This site's own tools and workflow, **Draft FAQs**, **Count words** and **Draft FAQs from a page**, are defined in [one file](src/lib/model-studio-playground.ts), and **Playground → Build your own** shows how to add more. They show saved examples until an administrator turns on shared AI. For optional local discovery and inference, set `STUDIO_ACCOUNT_ID` and `STUDIO_AI_TOKEN` in the ignored `.dev.vars` file and restart the dev server. Inference sends the brief to Cloudflare and uses quota. Keep `remoteBindings: false` so local drafts stay out of production AI Search. To check published pages, create an EmDash personal access token with only `content:read` for the editor account and set `STUDIO_SITE_TOKEN` as a Worker secret or in `.dev.vars`; the token owner must match the signed-in user. The adapter verifies the token against D1 and uses only the same Worker’s MCP loopback. Never paste tokens into Studio.

## Database migrations in production

The production Worker checks for pending migrations at startup. Set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in the shell, build the site, and run `pnpm exec emdash migrate --status --wrangler-config wrangler.jsonc` to inspect the production D1 target. Follow the [upgrade work order](.emdash/UPGRADE.md) for backups and authorized migrations. Local development applies migrations automatically.

### Checked release

Pushing or merging to `main` releases the site. Workers Builds runs the deploy command, so don't run it by hand as well. [AGENTS.md](AGENTS.md#verification) lists the checks for each kind of change.

The Cloudflare release runs `astro build` and [the checked deployment script](scripts/deploy-checked.mjs). It uploads without traffic, checks six complete responses on the version preview URL, switches traffic and finally applies triggers. A successful build means all of that worked. If a build fails, check which Worker version is serving, because an error after the switch can leave the new one live. A Worker rollback leaves CMS content, D1, R2 and theme choices in place.

The read-only command `node scripts/deploy-checked.mjs --check http://127.0.0.1:4337` checks an already running local preview. It expects the current home, blog, search, legal and 404 templates, a published blog entry in the listing and feed, and at least one result for “hosting”. Review those expectations if the public content or template structure changes. Running the script without arguments can promote production. The static private-review package simulates deliveries and must stay separate from the CMS build.

Cloudflare branch previews share the sample D1 database `my-wordpress-site-preview`, the R2 bucket `my-wordpress-site-preview-media`, and a dedicated `SESSION` KV namespace. The bindings are configured under `previews` in `wrangler.jsonc`. After building an upgraded branch, inspect the preview target with `pnpm exec emdash migrate --status --d1 my-wordpress-site-preview`. Follow the [upgrade work order](.emdash/UPGRADE.md) for backups before applying pending migrations with `pnpm exec emdash migrate --d1 my-wordpress-site-preview`. Verify with `pnpm exec emdash migrate --check --d1 my-wordpress-site-preview` before testing.

## Enquiry email (Cloudflare Email Sending)

1. Onboard `lakefrontdigital.io` to Email Sending (dashboard: Email Service > Email Sending > Onboard Domain, or `pnpm wrangler email sending enable lakefrontdigital.io`). It adds DNS records on `cf-bounce.lakefrontdigital.io` plus DKIM, and leaves the domain's MX records alone. Don't enable Email Routing on the domain: it replaces the MX records, and the domain's mail is on Google Workspace.
2. In `wrangler.jsonc`: the `send_email` binding `ENQUIRY_EMAIL` sets `destination_address`; `ENQUIRY_FROM` must be an address on the domain; `ENQUIRY_TO` must match the destination.
3. `pnpm deploy`.

Locally, Wrangler simulates the binding and logs where it wrote the message. Missing email configuration logs a warning without form data in development and marks the saved notification as failed in production. The form works without JavaScript. A valid submission that fills the spam-check field goes into the form’s **Archived** inbox for review, with its email notification suppressed.

## Staged enquiry journey

The [rollout guide](docs/enquiry-journey.md) explains the cumulative stages. Unset build flags select the baseline. See the [published release](docs/alex-intake.md#published-release) for the production stage and mobile settings. Measurement has its own switch. `corepack pnpm dev:journey` prepares a local sample site. `corepack pnpm test:journey` exercises both browser engines with simulated calls and a separate text-only fixture. Existing CMS pages are never updated from a sample seed.

## Enquiry measurement

The [December preparation guide](docs/december-preparation.md) covers opt-in daily counts, the local verification suite and the proposed Alex retention schedule. Measurement is off by default. The existing hourly maintenance check skips a missing reporting table and expires daily totals outside the last 90 Chicago dates when the table exists. Direct Alex enquiries, notifications and bookings are excluded. Written forms and browser activity respect Global Privacy Control and Do Not Track. Run `corepack pnpm test:measurement` with Node 24 to check both inboxes and browser events in a disposable site.

## Enquiry inbox (Forms)

The native `@emdash-cms/plugin-forms` dependency supplies **Forms**, **Submissions**, CSV export and the **Recent Submissions** dashboard widget. On its first activation, the local adapter creates inbox definitions for **Project enquiries** and **Website Consultation**, preserving existing definitions on later activations.

Both public forms post to `/api/enquiry`. Enquiries are saved before confirmation. Once the inbox saves an enquiry, the visitor sees confirmation even if the email notification fails. A retry reuses the same record. Retries after a successful send return the saved record. Ordinary form failures retain entered values in a private, 30-minute KV draft. Result pages bypass page caches. Inbox details show **Email notification** as `Sending`, `Sent`, `Failed` or `Suppressed (spam check)`. `Sent` means Cloudflare accepted the message.

Public form fields, choices and copy still come from the Lakefront CMS page blocks. These Forms definitions manage the inbox; their editor does not change the public blocks. The adapter disables the stock public submit/definition routes and Portable Text form embeds, avoiding a second submission path. It does not enable extra notification emails, autoresponders, webhooks or automatic deletion. See [inbox operations and verification](docs/enquiry-inbox.md).

Alex uses the same inboxes through an authenticated webhook. A saved request can have an unconfirmed alert. Never retry an uncertain send by voice. See the [Alex reference](docs/alex-intake.md) for the current greeting, procedure and tool permissions, consent rules, handoff, [offline release check](docs/alex-intake.md#offline-release-check) and rollback.

## CMS email (native Cloudflare provider)

CMS login links, invitations and recovery mail use `cloudflareEmail()` from `@emdash-cms/cloudflare/plugins`, configured in `astro.config.mjs`. It sends through `CMS_EMAIL`, separately from the enquiry binding, using `welcome@webmail.lakefrontdigital.io` with replies to `hello@lakefrontdigital.io`. No Cloudflare API token is stored in EmDash.

1. Onboard `webmail.lakefrontdigital.io` as its own Email Sending domain, and verify its email DNS. Cloudflare confirmed it enabled with DNS status `ready` on 2026-10-07. `CMS_EMAIL` restricts the sender to `welcome@webmail.lakefrontdigital.io`; recipients must satisfy Cloudflare's account verification rules. The enquiry binding keeps its existing root-domain sender and fixed inbox.
2. Run the verification commands below and deploy. Activate `cloudflare-email` under **Plugins**, then select it under **Settings > Email**. It is automatically selected when it is the only active transport.
3. Send a test email to the CMS account's verified address through **Settings > Email**, and inspect Cloudflare Email Sending's delivery status.

The old registry **Cloudflare Email Sending** plugin is inactive, and its saved API token was removed on 2026-10-07. That credential also serves deployments, so it was not revoked. For another installation, revoke a retired plugin token only if it was dedicated to that plugin. Do not enable Email Routing or replace the existing Google Workspace MX records. For local-only authentication checks, use EmDash's development console email provider; no verification message should leave a local test instance.

The sending subdomain does not provide a webmail inbox. Each CMS user's email must be an existing address that can receive login and recovery messages. Email DNS can be ready without the subdomain serving a website.

## AI search (Cloudflare AI Search)

Cmd/Ctrl+K opens a search modal served by EmDash's first-party `aiSearch()` plugin through the `AI_SEARCH` namespace binding; the header has no search button, and `/search` is the linked fallback. No API token is involved.

1. Create the namespace named in `wrangler.jsonc` before deploying: `pnpm wrangler ai-search namespace create emdash`. The plugin creates its instance (`instanceName` in `astro.config.mjs`) on first use if it doesn't exist.
2. `pnpm deploy`, then open **Cloudflare AI Search** in the admin: select **Fix metadata** if it asks, keep Posts and Pages selected, and select **Sync Content**. After that, content is indexed when it's published and removed when it's unpublished or deleted.
3. Result links follow `urlTemplates` in `astro.config.mjs` (posts live under `/blog`).

Locally, search is off. AI Search bindings only exist remotely, and `astro.config.mjs` sets `remoteBindings: false`, so `pnpm dev` answers searches with "Search is temporarily unavailable". With remote bindings on, content saved in the local database would be indexed into the production instance.

Public results are checked against current published CMS content and deduplicated by destination. See [search behavior and index safeguards](docs/plugin-ai-search.md).

### UI regression checks

Use the pinned package manager (`corepack pnpm` also works when `pnpm` is not on your PATH). Run `pnpm test` with Node 24 for search publication and excerpt checks, then `pnpm typecheck` and `pnpm build`. `pnpm build` also writes the Spacefast Worker entry. `pnpm deploy` runs its own Astro build and publishes the Cloudflare Worker. Both keep database migrations on check.

Run the full browser suite in an isolated local site after `pnpm install`.

```bash
pnpm exec playwright install chromium webkit
pnpm test:browser:seeded
```

The command installs from the local pnpm store, starts Astro on a temporary loopback port, and sets up a separate EmDash database. It publishes two sample articles (`on-page-optimization` and `seo-content-strategy`) only in that copy. The tests intercept ordinary sends and exercise local form validation, spam handling and admin edits. The temporary site is removed after the run.

For a compiled CMS preview, use a disposable database with the two articles published. Model Studio tests depend on the development login helper. On the compiled site verify that this helper is denied and run the public suite with `PLAYWRIGHT_BASE_URL=http://127.0.0.1:4337 pnpm test:browser --grep-invert 'model-studio.spec.ts' --timeout=90000`. Run browser tests only against an isolated instance because some tests write synthetic enquiries.

For focused tests against an existing development database, run `pnpm dev --port 4332` and `pnpm test:browser` with a test file or grep filter. The admin tests require the development sign-in helper. To check a production build locally, run `pnpm preview --port 4333` and `node scripts/deploy-checked.mjs --check http://127.0.0.1:4333` against a prepared local database.

## Caching and photos

- **The Worker routes anonymous page reads through Cloudflare’s edge cache.** Known UTM parameters and ad click IDs share the ordinary page entry. Functional parameters such as `service`, `q` and `cursor` keep their own entries. A hit skips Astro and EmDash startup.
  - A page stays fresh for 5 minutes. After that it's served stale for up to a day while it refreshes in the background.
  - EmDash purges a page as soon as its content, a menu or the site settings change.
  - Search results and the 404 page are kept for a minute. Search results also carry collection tags so publishing invalidates them.
  - Each deployment starts with an empty cache.
- Requests with authorization or any cookie except Cloudflare's own (such as the bot check's `cf_clearance`), preview links, enquiry results and form submissions bypass the shared page cache.
- **Photos in `public/images` are resized at the edge** by Cloudflare Image Transformations.
  - `srcset` in `src/lib/photos.ts` points at `/cdn-cgi/image/...`, which serves AVIF or WebP.
  - Keep Transformations enabled for the zone. The bundled photos need about 70 of the free 5,000 unique transformations a month, and `onerror=redirect` falls back to the original file.
  - The local Cloudflare runtime resizes these images with the `IMAGES` binding. Development requests WebP to avoid slow local AVIF encoding. On hosts without a resizer, `src/pages/cdn-cgi/image/[...path].ts` redirects to the original.
- **Browser caching** (`public/_headers`): browsers keep photos and brand files for a week. Files under `/_astro/` are kept for a year, because their names change with their content.

## Editing pages

| Block | Use |
| --- | --- |
| Hero | Home introduction, with a "Built on" strip |
| Page intro | Page title, eyebrow, lead; night style and stats |
| Card grid | Icon cards; linked cards become clickable |
| Split feature | Copy beside a tall photo; night style adds a status card |
| Numbered steps | 3–5+ numbered steps with an optional button |
| Service tabs | Tabbed services; `/services#seo` opens the SEO tab |
| Specification tabs | Spec cards grouped into tabs by Group; `/hosting#e-commerce` |
| Offer card | Highlighted offer with a button |
| Call-to-action band | Photo band with headline and button |
| Service summary | Breadcrumb, photo, what's included, buttons |
| Enquiry form | Stores a written request in Forms. `?service=seo` pre-ticks a need |

- Text fields that take lists use one item per line, and `label | value` where two parts are needed.
- A photo you upload replaces the block's bundled photo.
- Blocks aren't indexed by either search, so fill in each page's **Summary** and **Search keywords**.
- The block that comes first provides the page's `h1` (Hero, Page intro, Split feature, managed hosting intro or Service summary).

## Blog

- The page with the slug `blog` sets the index's eyebrow, title and summary; any blocks on it (the sample has a call-to-action band) appear below the posts.
- The newest post with **Feature at the top of the blog** switched on leads the index; otherwise the newest post does.
- Posts use **Featured image**, or fall back to their **Bundled photo**. Numbered lists render as numbered tiles; bulleted lists get teal dashes.
- Articles show a help card with the header button (`header_cta` menu) and the site tagline.
- The four sample guides are short outlines from the copy book; replace them with full articles when you have them.

## Before launch

- Check the **Privacy Policy** against the site's actual providers. The sample covers Cloudflare Web Analytics and Worker logs, Google Tag Manager, ElevenLabs, Cal.com and the disabled enquiry counters. Update the EmDash policy and effective date before enabling measurement. Deploying the seed does not change an existing policy.
- Set both legal pages' **Effective date** when you publish.

## Customising

- Tokens: `src/styles/tokens.css` (from the design system). Override them in `src/styles/theme.css`.
- Component (`lf-`) and layout (`lfw-`) styles: `src/styles/components.css`, `src/styles/site.css`.
- Icons: add a Lucide SVG to `src/icons/`, then add its name to the icon options in `seed/seed.json`.
- Brand files: `public/brand/` — vector crest, wordmark, lockup and horizontal logos. Files ending `-reversed` are for navy grounds (the crest sits on a white disc there, because its foam and sky are transparent). The footer always uses the reversed artwork.

## Not included yet

Commerce/checkout, comments, tags, and a one-color mark or favicon made from the vector logo.
