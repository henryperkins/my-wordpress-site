# Enquiry copy for existing EmDash pages

This guide covers saved **Enquiry form** block fields. Existing pages keep their saved values when the renderer changes. The [published journey](enquiry-journey.md#what-changes-for-visitors) can adjust matching older wording for visitors. See [Alex voice agent](alex-intake.md#website-and-written-handoff) for the current actions and handoff.

## Contact

On the `contact` page, find the version 1 `lf_enquiry` block with anchor `enquiry`. The seed calls it `contact-form`.

| Field | Proposed value |
| --- | --- |
| Eyebrow (`eyebrow`) | Send a message |
| Lead (`lead`) | Henry will review your project and reply by email. |
| Notes label (`notes_label`) | What would you like your website or app to do? |
| Notes placeholder (`notes_placeholder`) | For example, let customers order online or book appointments. |
| Button label (`submit_label`) | Send message |

Older blocks can have **Start a project** as an eyebrow and **Tell us about your project** as a headline. The homepage button is **Send Henry a message** and points to `/contact#enquiry`. The published form heading can vary by selected service. Keep the existing `footnote` of “Only your name and email are required.” It appears once below the lead. An omitted `show_website` still offers the current website field inside the disclosure.

The **Needs** field accepts an optional fourth cell for the short description shown with a service link. The sample WordPress row reads

```text
wordpress | WordPress Design | Design · E-commerce · Maintenance | A new website or store
```

If the first three cells already contain different wording, preserve them and append only the fourth. A three-cell `wordpress` row uses “A new website or store” as the default link context. A trailing empty fourth cell suppresses that line. Other keys show just their configured label unless a fourth cell is supplied. Keep `hosting` neutral because both the site move and app links use it. Only the second cell is submitted.

Use **Request a consultation** for the item pointing to `/consultation#enquiry`. The [renderer](../src/lib/enquiry-content.ts) maps the older **Book a consultation** label on that matching item to the current wording at `problems`. Preserve the other contact items and image. The **Show the aside** setting controls this section.

## Website Consultation

On the `consultation` page, use its `lf_enquiry` block (`consultation-form` in the seed). The email form asks Henry to arrange a time and does not reserve a slot. The “Prefer to pick a time now?” invitation offers **Check availability with Alex**. It loads the controls. The visitor starts a call separately and can then [check times or book](alex-intake.md#scheduling).

| Field | Value |
| --- | --- |
| Lead (`lead`) | Henry will email you to arrange a time. Sending this form doesn’t reserve a slot. |
| Submit (`submit_label`) | Request a time by email |
| Notes placeholder (`notes_placeholder`) | For example, reaching more local customers. |

Keep **What would you like to cover?**, the same required-fields footnote, `show_phone: true` and `show_website: false`. Leave needs, platform and timeline empty. The request has its own confirmation and [Website Consultation inbox](enquiry-inbox.md).

The service summary says the first consultation is a free 30-minute conversation about the site and goals, then **After that, we can quote for:** above the four quoted items. The form heading is **Start with a conversation about your site.** The primary button and the form eyebrow say **Request a consultation**. The secondary button is **Ask about consulting** and opens the project form with consulting selected. Preparation tips follow the form under the heading **Preparation tips**, with no eyebrow. Each tip is one sentence. The audience tip reads **Name the people you want to reach.** On the consultation page, the Alex notice stops after the recording, microphone and call length. **Arrange a time by email** is the written way back to the form.

## Fallbacks and review

The renderer respects saved wording on both pages. An empty lead, footnote or placeholder stays absent. A missing notes label falls back to “Project notes”, and a missing button label to **Send message**, or **Send request** on the consultation page. On older installations the footnote field may still be labelled **Note beside the button**.

Preview both pages and the WordPress and hosting links at phone and desktop widths before publishing any editorial change. To undo an editorial change, restore the previous page revision in EmDash. Reverting the code leaves page revisions and saved enquiries intact.
