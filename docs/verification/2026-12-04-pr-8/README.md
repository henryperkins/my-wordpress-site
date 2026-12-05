# PR #8 production verification

PR #8 restored the November enquiry-form audit fixes. The approved head was `3678e32`. Cloudflare sent 100% of production traffic to Worker `f5e6282f` at 7:04:48 p.m. CST on December 4, 2026. Cloudflare and Spacefast both built the merge commit. [Pull request](https://github.com/henryperkins/my-wordpress-site/pull/8) · [Merge commit](https://github.com/henryperkins/my-wordpress-site/commit/270e467e2f98bbb2b4b3001a2f7c4c5fd871f650)

## Production results

- Chrome address autofill populated the name and email fields on Contact and Website Consultation and left `lf_check` empty on both. During each blocked submission the button kept keyboard focus and the status announced “Sending your request…”. After the failure, the form retained its values and offered `hello@lakefrontdigital.io`. The test intercepted both POSTs in the browser. Mailbox delivery remains unverified. [Autofill checks](live-autofill-hosting.json) · [Form checks](production-forms.json)
- The public forms allowed same-origin microphone access. The admin login and enquiry API denied it. Tracking parameters shared a Hosting cache entry, and cookie requests bypassed the cache. Anonymous Spacefast requests to the home page, Contact and Services all returned 200. [Route checks](production-http.json) · [Cookie cache check](cookie-cache-control.json)
- Over the first 30 minutes, Cloudflare Analytics counted **223 invocations and zero errors**. The live log captured 183 events, including 30 scheduled runs. It recorded zero exceptions, warnings, error logs or HTTP 5xx responses. [Analytics](worker-analytics.json) · [Live log totals](monitor-summary.json)

## Screenshots

Each row links to full-page captures at desktop and mobile widths. The shared change is the ElevenLabs recording and transcription disclosure. Contact also gained two optional-field labels and a shorter timeline prompt. On Hosting, the selected tab gained an underline and the mobile offer button narrowed. At the new `65ch` limit, the desktop offer paragraph narrowed from 639 px to 549 px and still occupied four lines. [Public resource checks](public-resource-status.json)

| Page | Desktop · 1280 px | Mobile · 390 px |
| --- | --- | --- |
| `/` | [Before](before/1280-home.png) · [After](after/1280-home.png) | [Before](before/390-home.png) · [After](after/390-home.png) |
| `/services` | [Before](before/1280-services.png) · [After](after/1280-services.png) | [Before](before/390-services.png) · [After](after/390-services.png) |
| `/hosting` | [Before](before/1280-hosting.png) · [After](after/1280-hosting.png) | [Before](before/390-hosting.png) · [After](after/390-hosting.png) |
| `/contact` | [Before](before/1280-contact.png) · [After](after/1280-contact.png) | [Before](before/390-contact.png) · [After](after/390-contact.png) |
| `/consultation` | [Before](before/1280-consultation.png) · [After](after/1280-consultation.png) | [Before](before/390-consultation.png) · [After](after/390-consultation.png) |
| `/terms` | [Before](previous-version/1280-terms.png) · [After](live-verified/1280-terms.png) | [Before](previous-version/390-terms.png) · [After](live-verified/390-terms.png) |
| `/privacy` | [Before](previous-version/1280-privacy.png) · [After](live-verified/1280-privacy.png) | [Before](previous-version/390-privacy.png) · [After](live-verified/390-privacy.png) |
| `/search` | [Before](previous-version/1280-search.png) · [After](live-verified/1280-search.png) | [Before](previous-version/390-search.png) · [After](live-verified/390-search.png) |
| 404 page | [Before](before/1280-404.png) · [After](after/1280-404.png) | [Before](before/390-404.png) · [After](after/390-404.png) |

The original captures cover all nine routes on the public domain before and after deployment. For Search and both legal pages, the table uses additional captures taken from the top of the page. These avoid repeated mobile screenshot tiles and scroll-dependent section highlighting. The earlier side of those pairs uses the previous production Worker’s version URL. [Original before captures](before/) · [Original after captures](after/) · [Previous Worker recaptures](previous-version/) · [Live recaptures](live-verified/) · [Comparison sheets](comparisons/)

Open the HTML report from a local checkout to use its page and viewport selectors. [Interactive report](production-verification.html)
