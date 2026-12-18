# Enquiry copy for existing EmDash pages

These are proposed edits for the **Enquiry form** block on each page. The sample content in [the seed](../seed/seed.json) includes them for new installs. Existing pages keep their saved copy when the renderer changes. No migration or inbox change is needed.

## Contact

On the `contact` page, find the version 1 `lf_enquiry` block with anchor `enquiry`. The seed calls it `contact-form`.

| Field | Proposed value |
| --- | --- |
| Lead (`lead`) | Henry will review your project and reply by email. |
| Notes label (`notes_label`) | What would you like your website or app to do? |
| Notes placeholder (`notes_placeholder`) | For example, let customers order online or book appointments. |

Keep the **Start a project** eyebrow, **Tell us about your project** headline and **Send request** button. Keep the existing `footnote` of “Only your name and email are required.” It now appears once below the lead. An omitted `show_website` still offers the current website field inside the disclosure.

The **Needs** field accepts an optional fourth cell for the short description shown with a service link. The sample WordPress row reads

```text
wordpress | WordPress Design | Design · E-commerce · Maintenance | A new website or store
```

If the first three cells already contain different wording, preserve them and append only the fourth. A three-cell `wordpress` row uses “A new website or store” as the default link context. A trailing empty fourth cell suppresses that line. Other keys show just their configured label unless a fourth cell is supplied. Keep `hosting` neutral because both the site move and app links use it. Only the second cell is submitted.

Keep the **Book a consultation** item pointing to `/consultation#enquiry` and the other contact items. They appear below the form, followed by the existing image. The **Show the aside** setting still controls this section.

## Website Consultation

On the `consultation` page, use its `lf_enquiry` block (`consultation-form` in the seed). The email form asks Henry to arrange a time and does not reserve a slot. The Alex invitation under that form is a separate path: the visitor hears the open times for a [30-minute video consultation](alex-intake.md) and confirms before anything is booked.

| Field | Value |
| --- | --- |
| Lead (`lead`) | Henry will email you to arrange a time. Sending this form doesn’t reserve a slot. |
| Submit (`submit_label`) | Request a time by email |
| Notes placeholder (`notes_placeholder`) | For example, reaching more local customers. |

Keep **What would you like to cover?**, the same required-fields footnote, `show_phone: true` and `show_website: false`. Leave needs, platform and timeline empty. The request has its own confirmation and [Website Consultation inbox](enquiry-inbox.md).

The service summary says the first consultation is a free conversation about the site and goals, then names website analysis, business planning, recommendations and a growth roadmap as what is quoted. Keep the phrase **Everything after that is quoted**. The secondary button is **Ask about consulting** and opens the project form with consulting selected. Preparation tips follow the form. Their eyebrow is **What helps the conversation**, and each tip is one sentence about that free conversation.

On an existing site, the renderer upgrades the previous summary and button when the wording matches exactly. It upgrades the old tip block only when all five titles are unchanged and in the same order, with no descriptions. These rules do not write to EmDash. Adopt the wording there before removing them.

## Fallbacks and review

The renderer respects saved wording on both pages. An empty lead, footnote or placeholder stays absent. A missing notes label falls back to “Project notes”. On older installations the footnote field may still be labelled **Note beside the button**.

Preview both pages and the WordPress and hosting links at phone and desktop widths before publishing any editorial change. To undo an editorial change, restore the previous page revision in EmDash. Reverting the code leaves page revisions and saved enquiries intact.
