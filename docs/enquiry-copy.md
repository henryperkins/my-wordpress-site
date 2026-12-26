# Enquiry copy for existing EmDash pages

This guide covers saved **Enquiry form** block fields. Existing pages keep their saved values when the renderer changes. The [published journey](enquiry-journey.md#what-changes-for-visitors) can adjust matching older wording for visitors. See [Alex voice agent](alex-intake.md#website-and-written-handoff) for the current actions and handoff.

The [visitor copy priorities](copy-priorities.md) group the remaining audit findings by impact and identify where to make each change.

## Contact and Website Consultation

Use the saved `lf_enquiry` block with anchor `enquiry` on each page. The [starter content](../seed/seed.json) and [preview fields](../seed/enquiry-journey.json) show the proposed values. Preview changes on the current revision in EmDash. Never reseed an existing site.

| Field | Contact | Website Consultation |
| --- | --- | --- |
| Heading | Send a message | Request a consultation |
| Lead | Henry will reply by email. | Henry will email you to arrange a time. Nothing is booked yet. |
| Message label | Message | What would you like to cover? |
| Submit | Send message | Request a time by email |
| Success title | Message sent | Request sent |
| Success text | Henry will reply to {email}. | Henry will email {email} to arrange a time. Nothing is booked yet. |

Clear the form eyebrow and message placeholder. Keep “Only your name and email are required.” above the fields. The form handles the character limit and the area code hint. The enhanced confirmation displays the typed address as text. Ordinary submissions substitute “you” for `{email}` and keep personal details out of the redirect.

## Contact

The optional `contact-options` block has three links. Keep the original destinations and the separate written alternative for Alex. Explain each choice in one sentence and retain the AI and recording disclosures. For the contact list under the form, use the business email and phone links from the [product guide](../PRODUCT.md). Leave the aside heading and item notes empty. A list of direct contact links omits the bundled photo. An uploaded image still takes precedence.

The **Needs** field keeps its existing four cells. The first two identify the service and the value sent to the inbox. Keep both stable. With no description in the third cell, the fourth cell supplies a shorter label for both the checkbox and the selection summary.

```text
wordpress | WordPress Design | | New website or store
```

Older rows with descriptions still show the saved label, description and any extra context for the linked service. Check the [topic prompts](../seed/enquiry-copy.json) on the WordPress, store, hosting, app, performance and SEO links and after clearing selections. The generic form starts with blank fields.

## Website Consultation

Show the optional phone field and leave website, topics, WordPress and timing off. The summary describes the free 30-minute first conversation and lists quoted work separately. Keep the main link to `#enquiry`. “Check availability with Alex” follows the written action and opens the call controls. The visitor starts a call separately and can then [check times or book](alex-intake.md#scheduling).

For “Before we talk (optional)”, use the split layout with title-only steps for the website address, the site’s goal and a question for Henry.

## Fallbacks and review

The renderer respects saved wording on both pages. An empty lead, footnote or placeholder stays absent. A missing notes label falls back to “Project notes”, and a missing button label to **Send message**, or **Send request** on the consultation page. On older installations the footnote field may still be labelled **Note beside the button**.

Preview both pages and the WordPress and hosting links at phone and desktop widths before publishing any editorial change. To undo an editorial change, restore the previous page revision in EmDash. Reverting the code leaves page revisions and saved enquiries intact.
