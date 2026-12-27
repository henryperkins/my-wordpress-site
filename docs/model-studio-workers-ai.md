# Workers AI settings in Model Studio

Sign in to EmDash as an administrator and open **Model Studio → Settings → Connection and models**. The page controls Studio’s use of Cloudflare Workers AI for this site. On an installation with a working AI binding, you can switch models without editing code or redeploying.

## Choose a model

1. Check the connection at the top of **AI for this site**. A Worker binding or local REST adapter means Studio has a way to contact Cloudflare. A successful sample confirms that a particular model handled the selected task at that time.
2. Click **Browse models**. Search by name, provider or tag and filter by task, author and compatibility. Studio shows the model’s full inference name, provider, task, description, tags, retirement date and price when available. The pricing link opens Cloudflare’s catalog.
3. Choose a **Default model**. Your plugins can share this one, and the built-in tools use it unless you choose another. Under **Models for Model Studio’s own tools**, click **Change** beside **Writing**, **Design** or **Post-field questions** to give one of them its own model. **Use the default model** removes that choice. **Use the site’s own default** returns the default to the one in the site code.
4. Expand **Advanced controls** on a task if available. Empty values use the model schema’s defaults or Cloudflare’s sampling defaults. Changing a task’s effective model clears its tuning.
5. Choose **Test model** to check one task. After reviewing the quota warning, click **Run test**. A successful check shows the validation result, time and elapsed milliseconds. No site text, credentials or live MCP connection are used in the sample.
6. Review **Unsaved changes** and click **Save settings**. The next request reads the saved value from EmDash. **Discard** returns to the last loaded settings. **Restore defaults** stages the enabled site default with no overrides or tuning. It takes effect only after saving.

### Share the model with your plugins

**Shared AI for your plugins**, on the same page, lets registered abilities, workflows and other plugins use the default model. Save any changes first.

1. Choose **Set up shared AI**. Studio shows the fixed test it will send, the model that gets it and that it may be billed. It contains none of your text.
2. **Send test** makes one attempt. If it passes, you have 24 hours to turn the model on. The pass belongs to the administrator who ran it.
3. **Turn on for this site** is a separate step and sends nothing.

Saving a different default model stops shared AI until the new one is tested and turned on. Turning AI off pauses shared AI, and turning it back on resumes it without a new test. Studio says so before you save. The built-in tools aren't affected by a change to shared AI.

### Task examples and limits

Reasoning and the final answer share the completion limit. Studio does not set per-task token budgets. When **Maximum tokens** is blank, Studio sends the model schema’s default if it declares one and otherwise leaves the token field out so Cloudflare applies the provider default. A configured value must fit the model schema’s range and is sent as the combined reasoning and answer limit.

| Task | What the sample checks |
| --- | --- |
| Post-field questions | Selects required fields from synthetic tool metadata |
| Writing | Returns a title, excerpt and body for a fictional library opening |
| Design | Returns colors, type and spacing with sufficient contrast |

The **Writing** model also applies to the saved-post editor and [page summaries and keywords](../plugins/emdash-studio/README.md#check-a-saved-page). **Check page** and **Try example** run locally. **Generate suggestions** sends the approved title and page text, optional instructions and site writing guidance to Workers AI.

The confirmation dialog shows the token limit the sample will send, or notes when the model default applies. Each confirmed test makes one inference attempt and may use paid quota even if validation fails. Studio waits up to 45 seconds and does not retry automatically. Leave three seconds between tests.

### Reasoning and tuning

Under **Advanced controls**, **Automatic** uses the model’s active reasoning default. If the default is off or unknown, Studio chooses the lowest supported active level or enables thinking when a switch is available. Only an explicit **Off** selection requests disabled reasoning. Models without an adjustable setting manage their own reasoning.

To use maximum effort, choose **Reasoning effort → Maximum** on each applicable task and test it again before saving. This setting changes the effort requested from the model. **Maximum tokens** separately caps the combined reasoning and answer. For example, DeepSeek V4.1 Flash supports Off, Low, High and Maximum. Automatic selects High.

When supported, the dashboard allows temperature from 0 to 1, top-p from 0.01 to 1 and integer token limits from 1 up to the model schema’s maximum. A narrower model range takes precedence.

### Understanding compatibility

- **JSON mode** identifies a supported model from Cloudflare’s [JSON Mode guide](https://developers.cloudflare.com/workers-ai/features/json-mode/) or catalog tags. A test is recommended. A listing alone cannot verify the account’s ability to run a model.
- **Needs test** identifies a possible structured-text model. Test each changed assignment with its current tuning. A successful check is valid for that administrator, source, model, task and parameters for 24 hours. Retesting replaces the prior result for that task. A failed sample blocks that changed assignment until a successful test or a different choice.
- **Paid access required** reflects the Cloudflare catalog. For example, [Inkling 2 Small](https://developers.cloudflare.com/workers-ai/models/inkling-2-small/) requires Workers Paid or prepaid AI Gateway credits.
- **Other workflow** covers unsupported input formats and models for images, audio, embeddings or other tasks without a matching Studio action. **Retired** models cannot be newly assigned. Neither group consumes inference quota while browsing.

Studio checks the [selected model’s input schema](../plugins/emdash-studio/ai-capabilities.mjs) against Cloudflare’s catalog. When both list reasoning levels, Studio offers only those they share. **Refresh catalog** reloads the available models and clears cached schemas. The [compatibility profiles](../plugins/emdash-studio/ai-compat.mjs) provide a fallback when discovery is unavailable. Studio sends only text, including for multimodal models, and validates every answer.

## Review example images

In local development, open **Model Studio → Tools → Ask about your site**. The **Example library** uses fictional metadata. It works with Workers AI offline. Turning on field interpretation does not send media questions, previous exchanges, metadata or image files to the model.

1. **Recent images** checks 12 images. **More images** is optional and adds three unique images.
2. Ask “Which have blank alt text?” Three values are blank and one is unknown. Neither tells you the intended use.
3. Ask “Show landscape images about the lake from those 12.” The caption matches on `shore.jpg` and the filename matches on `lake-walk.webp`. Landscape requires known width greater than height.
4. Ask “Show me the second one.” **Details** refreshes `lake-walk.webp` at 1600 × 1200. **Preview** loads a bundled illustration on request.
5. Ask “Use this as my featured image.” Studio explains the native picker without placing or changing an image.

The five steps use one `media_list` read and one `media_get` read. Search terms stay in the browser. The private plugin route checks the signed-in user, EmDash CSRF header, `plugins:read` and `media:read`. Tool discovery and MCP authorization are separate. A real library needs a separately approved pilot. The production adapter is disconnected. Remove the optional development `media` adapter to turn off the example with no settings or content changes.

Use **Open Media Library** for native search in a separate tab. Check crops on both the 21:9 Lakefront hero and 4:3 listing. A blank alt value may suit a decorative listing. Review meaningful alt text in context.

## Add media in the native editor

After **Save as draft**, use **Open saved draft**. Choose a featured image or insert an image block with the built-in [Media Library picker](https://docs.emdashcms.com/guides/media-library/#select-media-for-content). Check alt text and captions in EmDash. No dashboard option grants a model access to media or uploads.

On a saved post, choose **Draft from brief** to add a section. Check **Content** and keep **Append to body** selected to preserve existing text, links, images and custom blocks. **Replace body** removes them from the draft. Leave **Content** unchecked to change only the title or excerpt. [Review the sidebar workflow](../plugins/emdash-studio/README.md#review-a-saved-post).

## Connect a site

**Production** uses the existing Worker binding named `AI`. Adding a missing binding requires a host configuration change outside the dashboard. The binding supplies `models({ page, per_page })` and `run(model, input, options)`. It works without a REST token. The separate `AI_SEARCH` namespace, Worker entry, sandbox runner and public page cache are unchanged.

**Local development** keeps `remoteBindings: false`. To opt into real access, set `STUDIO_ACCOUNT_ID` and `STUDIO_AI_TOKEN` in the site’s ignored `.dev.vars` and restart the local server. The [server adapter](../src/lib/model-studio.ts) contacts only Cloudflare’s account API. Catalog reads use `GET /ai/models/search`. For selected models without a verified profile, the adapter can read `GET /ai/models/schema?model=…` to find supported numeric controls. Inference uses `POST /ai/run/{model}`. Allow the required account-specific Workers AI permissions only. Never paste credentials into Studio.

**Offline** shows setup instructions and retains the saved choices. Examples and manual review work without inference. Turning off **Enable Workers AI** and saving blocks all Studio inference, including model tests. It preserves assignments. To test again, enable Workers AI and save; model assignments and advanced controls can be edited once it is enabled. Local field questions continue to work when a read-only assistant source is configured. Lakefront uses an in-memory example MCP server in development. Live site MCP access is disconnected.

## Data and permissions

EmDash handles session authentication, CSRF checks, route permissions and versioned storage. The [private API table](../plugins/emdash-studio/README.md#private-settings-api) lists the exact endpoints. Only `plugins:manage` can view the settings dashboard, browse models, inspect metadata, test or save. The `plugins:read` status route reports effective model names and availability. No new MCP tools or plugin capabilities are registered.

- The plugin stores one non-secret `workers-ai` preference in native `ctx.settings`. It reads the revision with `getVersioned` and saves with `compareAndSet`. No record is needed until the first save. Studio resolves each override, dashboard default, site descriptor and package default in that order.
- The last check for each user and task and a rate-limit timestamp live in private plugin KV. Studio ignores checks older than 24 hours. No generated samples, raw provider errors, prompts or API tokens are stored in preferences or check records.
- Discovery requests pages of 100 models, deduplicates by full name and stops on repeated pages or after 32 pages. An incomplete result is labeled. A successful listing is cached in memory for up to one hour per plugin instance and source. A cold Worker may need to fetch it again sooner.
- Neither testing nor saving preferences writes posts or public theme tokens. Draft saves and editor field replacements still require review. Applying or restoring a public theme still requires separate confirmation.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| **Connection and models** is missing from Settings | Check the signed-in user’s `plugins:manage` permission. Settings says when a page is for administrators only. |
| Shared AI turned itself off | The default model, its connection settings or the AI switch changed. Test the current default model and turn it on again. |
| Catalog access denied | Check metadata read permissions. An already configured model may still work for inference. |
| Missing controls | The binding profile or input schema has not confirmed support. Try the model with its defaults. |
| Unavailable or cached model | Refresh the catalog. A failed refresh keeps cached choices visible when available. Stale rows cannot authorize a new assignment. Choose a replacement if the model is no longer offered. |
| Request rejected | Clear custom tuning and check the model’s support for structured output. |
| Paid access, permission or quota error | Check the Cloudflare plan, model access or rate limits indicated by the error. |
| Token limit reached | Raise or clear **Maximum tokens**, check the limit or model default in the confirmation dialog, or choose a model whose schema allows a higher completion limit. |
| Refusal or invalid task format | Try a JSON mode model such as the site default. Failed samples cannot approve a new model assignment. |
| Save conflict | Another session saved first. Note the changes you want, reload settings and review the latest choices before saving. |
| Return to the original model offline | Use **Restore defaults**, review that inference will be enabled and save. This leaves the public theme and content alone. |

## Verification

The [13 December 2026 live checks](verification/2026-12-13-model-studio/README.md) cover Inkling 2 Small at High and DeepSeek V4.1 Flash at High and Maximum across all three tasks.

Use Node 24 and the pinned Corepack pnpm. Run `corepack pnpm typecheck`, `corepack pnpm test`, `corepack pnpm build` and `corepack pnpm test:browser tests/browser/model-studio.spec.ts` against a populated local site. The automated tests use controlled model responses. They never require live inference, publication, a public theme change or enabling site MCP consent.

See also the [plugin README](../plugins/emdash-studio/README.md), [Cloudflare catalog](https://developers.cloudflare.com/workers-ai/models/), [Cloudflare API](https://developers.cloudflare.com/api/resources/ai/) and [native plugin guide](https://docs.emdashcms.com/plugins/creating-native-plugins/your-first-native-plugin/).
