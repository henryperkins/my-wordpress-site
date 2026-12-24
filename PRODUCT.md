# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary: small-business owners anywhere in the US.** Chicago is Lakefront's home base and identity, not its market. No dominant industry has been named.
- **Three situations bring them to the site.** Lakefront takes on all three:
  - a new website to build;
  - a WordPress site someone else built, which needs a host that will look after it;
  - an app or a non-WordPress site that needs deploying and running.
- **Their job:** hand the technical running of their web presence to someone accountable. Many also want help growing it through SEO, content, analytics, social media and performance work.
- **There are no hosting clients yet.** Do not show a returning-client support action until a support destination exists.
- **The founder** is the site's owner and only editor, and works on pages and posts in the EmDash admin.

## Product Purpose

lakefrontdigital.io is the marketing site for Lakefront Digital (Lakefront Digital LLC), a founder-run web design, hosting and growth business.

- **The site's job:** explain what Lakefront does, then turn visitors into a conversation.
  - That conversation is a free first consultation or a project enquiry.
  - Henry handles replies. Forms saves written enquiries and confirmed voice requests in EmDash. Visitors can also book a time through Alex without sending a separate enquiry.
- **Success means enquiries that become long-term hosting and management clients.** Builds, migrations and growth work matter most as the way into that relationship.
- **The blog** is for plain-English guides to SEO and content for small businesses. The published site has two articles as of 14 December 2026. A listing in the main menu still requires an editorial decision.

## Positioning

- **Lakefront runs the sites it works on.** That's true whether Lakefront built the site, took it over, or is running an app on another platform.
- **Each site runs on infrastructure Lakefront manages.** The founder keeps it updated, backed up, monitored and supported.
- **The published WordPress stack:**
  - AWS
  - Cloudflare CDN and DDoS protection
  - NGINX caching
  - Let's Encrypt SSL
  - daily Jetpack backups
  - New Relic monitoring with 24/7 alerts
  - WP Rocket and ManageWP
- **The core offer is the ongoing hosting and management relationship.**
  - Consultations, builds, migrations and growth services all lead into it.
  - The contrast is with anyone who stops at launch: a freelancer who hands over the keys, a DIY site builder, or an agency that leaves hosting to the client.
- **The home page leads with the relationship:** "We build, host and look after your website." The owner retired the "one-stop solution" framing on 2026-10-11; hosting and management is the edge.
- **Open:** the site doesn't yet describe the stack and routine for apps and non-WordPress sites.

## Operating Context

- **Three ways to get in touch: two forms and an assistant.**
  - "Request a consultation" goes to `/consultation#enquiry`. The link appears in the desktop header and the mobile menu. "Request a time by email" asks Henry to arrange a time. Only Alex can confirm a booking after the calendar accepts it.
  - "Send Henry a message" opens `/contact#enquiry`. The homepage pairs it with "Talk with Alex" and a supporting "Request a free consultation with Henry" link. The closing band retains its own invitations.
  - Service links preselect an editable need at `/contact?service=<slug>#enquiry`. Stores use `service=wordpress&context=store` and apps use `service=hosting&context=app`. These hints distinguish the opening questions for shared service selections.
  - Long mobile pages offer "Message Henry" and "Talk with Alex" while reading away from other contact actions. See [the enquiry journey](docs/enquiry-journey.md).
  - The footer also lists the email address and phone number.
  - "Talk with Alex" opens an AI voice assistant, an ElevenLabs agent. The owner set its place, label and loading on 2026-11-23.
    - It is an outline button beside the coral button in the header on wide screens, an ordinary menu link at 1080px and below, and a band above the footer on every page.
    - Selecting an invitation loads the controls. "Start voice call" is a separate decision. The two forms remain available without JavaScript.
    - The band's sentence says Alex is Lakefront Digital's AI assistant. Keep that disclosure wherever the wording changes.
    - Questions and availability checks require no contact details. A visitor can ask for an editable form, authorize a specific message to Henry or confirm a live booking. Booking and sending a brief each require separate permission.
    - Alex identifies itself as Lakefront Digital’s AI assistant. The website discloses recording and transcription before the start control. Keep the spoken disclosure in the ElevenLabs greeting too.
    - A suggested question can help a visitor get started. Sharing the topic is optional for each call. A topic never authorizes an action. The visitor’s latest request and their edits to the form take precedence.
    - [Alex voice agent](docs/alex-intake.md) is the reference for the published configuration, greeting, procedures, permissions, intake and booking outcomes.
- **Main menu:** Services · Hosting · Growth · About (owner-approved 2026-11-05, from the home concept). Growth goes to `/services#growth`, the growth services section of /services (the live menu on 2026-11-23; it went to `/services#seo` when the menu was approved). About goes to the home page's accountability section (`/#about`) until an /about page exists.
- **The consultation form** asks for name, work email, an optional phone number and notes.
- **The project form** asks for:
  - current website
  - timeline
  - needs
  - whether the site is on WordPress (Yes, No, Not sure, No site yet)
  - notes
- **The written forms require only a name and email.** Forms saves the enquiry before attempting an email alert to henry@lakefrontdigital.io. A failed alert can leave a saved enquiry. Henry normally replies by email. A callback requested through Alex also requires a phone number.
- **Support is not a live customer workflow yet.** Zendesk is part of the intended hosting offer, but no support destination is available. The site doesn't mention it until clients can use it (owner's decision, 2026-12-24).
- **Content is edited in EmDash.**
  - The founder works in the admin at `/_emdash/admin`.
  - Agents change content through the site's MCP server, and only with the owner's approval.
- **Search:**
  - The header has no search button, by the owner's choice (2026-11-05, from the home concept). Cmd/Ctrl+K still opens the AI search modal (Cloudflare AI Search).
  - `/search` is the full-text fallback, and it works without JavaScript. The footer links to it, and so does the 404 page.
  - Blocks aren't indexed, so each page's summary and keywords carry its search terms.
- **Menus link only to pages that exist,** by the owner's choice.
  - The following destinations are waiting on content.
    - /seo: its copy is in the design kit.
    - /work: needs a first case study.
  - The owner manages links in EmDash. Preserve the four primary destinations until the owner approves a menu change.

## Capabilities and Constraints

- **Services, as the live copy names them:**
  - Website Performance Optimization
  - Social Media Integration
  - Analytics Setup & Review (Google Analytics)
  - WordPress Website Design and Development, with e-commerce
  - SEO: keywords, link building and local SEO
  - Content Creation and Management
  - Tech Consulting
  - Small Business Hosting
  - Digital Marketing
- **The Website Consultation** covers website analysis, strategic business planning, personalized recommendations and a growth roadmap. It starts with a free first consultation, a conversation about the client's site and goals; the rest is quoted after that.
- **Client e-commerce** runs on WooCommerce, with PayPal and Stripe.
- **Hosting and management.** Lakefront takes on:
  - sites it builds;
  - existing WordPress sites that others built;
  - apps and non-WordPress sites.
- **Prices:**
  - Hosting and management plan prices may be published. The figures haven't been supplied, so ask when a page needs them.
  - Only the first consultation is free: a conversation about the client's site and goals.
  - Everything else is quoted, including the Website Consultation's analysis, planning, recommendations and roadmap. The owner decided this on 2026-10-11.
- **No checkout or online payment on this site.** Track enquiries and accepted consultations separately. A booking with a brief can represent one lead.
- **Content lives in EmDash, not in code.**
  - Pages are built from 11 Lakefront blocks: hero, page intro, card grid, split, steps, service tabs, spec tabs, offer, call-to-action band, service summary and enquiry form.
  - A new surface either reuses these blocks, or ships a renderer before its new block type is activated.
  - Menus, the site title, the tagline and page copy are never hard-coded.
- **Server-rendered** with Astro and EmDash on Cloudflare Workers. The site itself isn't WordPress.
- **Privacy:**
  - The site runs Cloudflare Web Analytics, which is cookieless and injected by Cloudflare.
  - It sets no advertising cookies.
  - The live pages also load a Google Tag Manager container (GTM-W43HM55V). It isn't in this repo: it's added at Cloudflare's edge and served from the site's own domain under `/ex7s/`. On 2026-11-23 it defined no tags, set no cookies, wrote a `_gcl_ls` entry to the browser's local storage and contacted www.googletagmanager.com.
    - **Open:** whether it stays. It was left alone in the 2026-11-23 audit fixes, at the owner's direction.
  - ElevenLabs records and transcribes calls. As of 2026-12-20 automatic expiry is off. The [retention proposal](docs/alex-retention.review.json) is awaiting a decision. The written route stays available before a visitor chooses voice.
  - The [Privacy Policy](https://lakefrontdigital.io/privacy) effective December 18, 2026 describes what ElevenLabs processes and which details go to Cal.com after a visitor confirms a booking.
  - The December 15 policy update covers the Google Tag Manager request and local storage entry, Cal.com and the optional enquiry counters. Verify the published EmDash revision before enabling collection. The counters exclude direct Alex outcomes and retain up to 90 Chicago dates. Recording and transcript retention remains a separate decision.
  - Check what the site actually runs before writing any privacy or cookie claim.
- **Terminology:**
  - "Website Consultation" is the named offer, in title case.
  - "First consultation" is the free 30-minute conversation that starts it. Where the two meet, say "Everything after that is quoted", or "After that, we can quote for:" above a list.
  - "Request a consultation" is the consultation button.
  - "Send Henry a message" is the link to the contact form, wherever it appears.
  - "Message" is what visitors read for anything the contact form sends. Formal and policy copy uses the US spelling "inquiry". The owner chose both on 2026-12-24, and some published pages still say "enquiry". Keep "enquiry" in URLs, anchors, API routes, filenames, database fields, CMS slugs and event names.

## Brand Commitments

- **Name:** Lakefront Digital, legally Lakefront Digital LLC.
  - Site: lakefrontdigital.io.
  - Contact through henry@lakefrontdigital.io and (773) 231-8020.
  - Home base: Chicago, Illinois.
- **Tagline:** "Chicago · Serving small businesses across the US". The owner chose it on 2026-11-05 (it replaced "Empower Your Business Online"), and it's set in Site Settings. It's the footer's line under the logo, and articles' help cards and the RSS feed use it too.
- **Voice:**
  - "We" is the business voice. One founder does all the client work, so never claim a team, staff or colleagues.
  - Use "we" for descriptions and form messages; do not imply employees or a team.
  - Menus and interface labels use sentence case. Document titles such as "Terms and Conditions" keep title case.
  - Form messages are short and direct, such as "Enter your name."
  - The blog promises plain-English guides.
- **Chicago:** it's part of the brand's identity, in the name and the photography. It isn't a service boundary.
- **Logo:** vector crest, wordmark, lockup and horizontal lockup, in `public/brand/`.
  - The `-reversed` files are for navy backgrounds.
  - A favicon and a one-colour mark are still to come.
- **Design system:** the Lakefront Digital design system is the site's visual source, and it lives in a separate design-system project.
  - `src/styles/tokens.css` and `src/styles/site.css` are copies of it.
  - Fixes made in this repo go back to that project.

## Evidence on Hand

- **Live copy** for Home, Services, Hosting, Contact, Website Consultation, Terms and Conditions, and the Privacy Policy.
  - It lives in the CMS.
  - `seed/seed.json` supplies examples for new installs. Use the published revisions for verification, especially the privacy policy, SEO fields and articles.
- **The hosting stack and specs** published on /hosting.
  - They include a stated 99.9% uptime target. That's a target, not a measured record.
- **Client sites** that can be named and linked, with permission. None has been gathered yet, and /work needs the first case study.
- **Two finished white papers:** "Optimizing Your Website for Increased Conversions" and "Leveraging Digital Marketing for Business Growth".
  - The files aren't in the repo or the media library yet.
  - Keep resource cards off the consultation page until the actual files are available.
- **Four SEO guide outlines** in `seed/seed.json` start as drafts. EmDash publishes “On-page optimization” and “SEO and content strategy for small businesses” on the existing site.
- **SEO page copy** in the design kit (`ui_kits/website/SeoScreen.jsx`), outside this repo.
- **Assets:** 13 bundled photos in `public/images/`, and the brand files in `public/brand/`.
- **The founder, Henry Perkins, is named in the home page's accountability section**, "One person, accountable for your site" (owner-approved 2026-10-11, reworded in the 2026-11-05 home concept: Henry is the point of contact for planning, delivery and ongoing care). The section has no photo. Add a portrait only when the owner supplies a real one; never a stand-in.
- **Nothing on this list exists. Don't invent any of it:**
  - testimonials or reviews
  - client logos
  - team members, or a bio beyond what the owner supplies
  - years in business
  - counts of clients or hosted sites
  - measured uptime
  - client results or metrics
  - awards, certifications or partner badges
  - hosting plan figures, until the owner supplies them

## Product Principles

1. **Sell the relationship, not the launch.** Lakefront's core is the hosting and management it runs. Frame the work around what happens after a site goes live, and who keeps it running.
2. **Show the machinery in plain English.** The managed stack and the routine of looking after a site set Lakefront apart. Name the real tools and explain them simply, the way the CDN and reverse-proxy tips on /hosting do, rather than making vague promises.
3. **Claims match reality.**
   - One founder does the work, so don't imply a team.
   - Proof, numbers, prices and links appear only when they're real, cleared and live.
4. **Chicago roots, national reach.** Chicago gives the brand its character, and clients can be anywhere in the US.

## Accessibility & Inclusion

- **Required:** every page and form works without JavaScript.
  - Tabs stack.
  - The enquiry forms post normally.
  - The legal table-of-contents links work.
  - The assistant is the exception: it needs JavaScript, so without it the assistant isn't offered at all.
- **Keep what's already in place:**
  - a skip link
  - visible keyboard focus, never hidden under the pinned header
  - forced-colours (Windows high contrast) support, including the logo
  - reduced-motion handling
  - labelled form fields, with inline errors that match the server's
  - ARIA states on the menus, tabs and forms
  - print styles for the legal pages
- **Open:** no formal standard has been confirmed, such as WCAG 2.2 AA.
