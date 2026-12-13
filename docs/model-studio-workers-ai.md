# Workers AI settings in Model Studio

Sign in to EmDash as an administrator and open **Model Studio → Settings**. The dashboard controls Studio’s use of Cloudflare Workers AI for this site. On an installation with a working AI binding, you can switch models without editing code or redeploying.

## Choose a model

1. Check **Connection**. A Worker binding or local REST adapter means Studio has a way to contact Cloudflare. A successful sample confirms that a particular model handled the selected task at that time.
2. Click **Browse models**. Search by name, provider or tag and filter by task, author and compatibility. Studio shows the model’s full inference name, provider, task, description, tags, retirement date and price when available. The pricing link opens Cloudflare’s catalog.
3. Choose a **Default model**. Each task marked **Inherited** follows the default. Click **Change** to choose another model for one task. **Use default** removes that override. **Use site default** returns the dashboard default to the one in the site code.
4. Expand **Advanced controls** on a task if available. Empty values use Studio’s token limit and Cloudflare’s sampling defaults. Changing a task’s effective model clears its tuning.
5. Choose **Test model** to check one task. After reviewing the quota warning, click **Run test**. A successful check shows the validation result, time and elapsed milliseconds. No site text, credentials or live MCP connection are used in the sample.
6. Review **Unsaved changes** and click **Save settings**. The next request reads the saved value from EmDash. **Discard** returns to the last loaded settings. **Restore defaults** stages the enabled site default with no overrides or tuning. It takes effect only after saving.

### Task examples and limits

| Task | Where the choice applies | Test validation | Maximum output tokens |
| --- | --- | --- | ---: |
| Assistant | Optional Workers AI interpretation of a field question | Recognizes a request for required fields using synthetic tool metadata | 48 |
| Post suggestions | Post draft, the saved-post editor sidebar and any already authorized post generation tool | Valid title, excerpt and body for a fictional library opening | 2,304 |
| Theme suggestions | Theme preview suggestions and any already authorized theme generation tool | Valid color, font and spacing tokens with adequate contrast | 256 |

Tests use at most 256 output tokens, or the task’s lower configured limit. One confirmed test makes a single inference attempt. It can use paid quota even if validation fails or the request times out. Studio waits up to 45 seconds and does not retry automatically. Leave three seconds between tests. The dashboard allows temperature from 0 to 1, top-p from 0.01 to 1 and integer token limits from 32 to the task maximum. A narrower model range takes precedence.

### Understanding compatibility

- **JSON mode** identifies a supported model from Cloudflare’s [JSON Mode guide](https://developers.cloudflare.com/workers-ai/features/json-mode/) or catalog tags. A test is recommended. A listing alone cannot verify the account’s ability to run a model.
- **Needs test** identifies a possible structured-text model. Test each changed assignment with its current tuning. A successful check is valid for that administrator, source, model, task and parameters for 24 hours. Retesting replaces the prior result for that task. A failed sample blocks that changed assignment until a successful test or a different choice.
- **Paid access required** reflects the Cloudflare catalog. For example, [Inkling 2 Small](https://developers.cloudflare.com/workers-ai/models/inkling-2-small/) requires Workers Paid or prepaid AI Gateway credits. Studio uses a named JSON schema and turns off optional reasoning for Inkling. GPT-OSS always uses reasoning, so Studio requests low effort to leave room for the answer.
- **Other workflow** covers unsupported input formats and models for images, audio, embeddings or other tasks without a matching Studio action. **Retired** models cannot be newly assigned. Neither group consumes inference quota while browsing.

Studio discovers names from the provider. The compatibility profiles in [ai-compat.mjs](../plugins/emdash-studio/ai-compat.mjs) describe how to send structured output requests for known binding types. The native and chat completions response formats are both validated. Other text models can qualify through a task test using Workers AI’s message and JSON schema format. Only text is sent, including for multimodal models. Unsupported protocols may fail the test. Every new response is validated even after a successful test.

## Review example images

In local development, open **Model Studio → Assistant**. The **Example library** uses fictional metadata. It works with Workers AI offline. Turning on field interpretation does not send media questions, previous exchanges, metadata or image files to the model.

1. **Recent images** checks 12 images. **More images** is optional and adds three unique images.
2. Ask “Which have blank alt text?” Three values are blank and one is unknown. Neither tells you the intended use.
3. Ask “Show landscape images about the lake from those 12.” The caption matches on `shore.jpg` and the filename matches on `lake-walk.webp`. Landscape requires known width greater than height.
4. Ask “Show me the second one.” **Details** refreshes `lake-walk.webp` at 1600 × 1200. **Preview** loads a bundled illustration on request.
5. Ask “Use this as my featured image.” Studio explains the native picker without placing or changing an image.

The five steps use one `media_list` read and one `media_get` read. Search terms stay in the browser. The private plugin route checks the signed-in user, EmDash CSRF header, `plugins:read` and `media:read`. Tool discovery and MCP authorization are separate. A real library needs a separately approved pilot. The production adapter is disconnected. Remove the optional development `media` adapter to turn off the example with no settings or content changes.

Use **Open Media Library** for native search in a separate tab. Check crops on both the 21:9 Lakefront hero and 4:3 listing. A blank alt value may suit a decorative listing. Review meaningful alt text in context.

## Add media in the native editor

After **Save as draft**, use **Open saved draft**. Choose a featured image or insert an image block with the built-in [Media Library picker](https://docs.emdashcms.com/guides/media-library/#select-media-for-content). Check alt text and captions in EmDash. On a post with existing inline media, keep the body unchecked in Studio’s sidebar to preserve those blocks. No dashboard option grants a model access to media or uploads.

## Connect a site

**Production** uses the existing Worker binding named `AI`. Adding a missing binding requires a host configuration change outside the dashboard. The binding supplies `models({ page, per_page })` and `run(model, input, options)`. It works without a REST token. The separate `AI_SEARCH` namespace, Worker entry, sandbox runner and public page cache are unchanged.

**Local development** keeps `remoteBindings: false`. To opt into real access, set `STUDIO_ACCOUNT_ID` and `STUDIO_AI_TOKEN` in the site’s ignored `.dev.vars` and restart the local server. The [server adapter](../src/lib/model-studio.ts) contacts only Cloudflare’s account API. Catalog reads use `GET /ai/models/search`. For selected models without a verified profile, the adapter can read `GET /ai/models/schema?model=…` to find supported numeric controls. Inference uses `POST /ai/run/{model}`. Allow the required account-specific Workers AI permissions only. Never paste credentials into Studio.

**Offline** shows setup instructions and retains the saved choices. Examples and manual review work without inference. Turning off **Enable Workers AI** and saving blocks all Studio inference, including model tests. It preserves assignments. To test again, enable Workers AI and save. Local field questions continue to work when a read-only assistant source is configured. Lakefront uses an in-memory example MCP server in development. Live site MCP access is disconnected.

## Data and permissions

EmDash handles session authentication, CSRF checks, route permissions and versioned storage. The [private API table](../plugins/emdash-studio/README.md#private-settings-api) lists the exact endpoints. Only `plugins:manage` can view the settings dashboard, browse models, inspect metadata, test or save. The `plugins:read` status route reports effective model names and availability. No new MCP tools or plugin capabilities are registered.

- The plugin stores one non-secret `workers-ai` preference in native `ctx.settings`. It reads the revision with `getVersioned` and saves with `compareAndSet`. No record is needed until the first save. Studio resolves each override, dashboard default, site descriptor and package default in that order.
- The last check for each user and task and a rate-limit timestamp live in private plugin KV. Studio ignores checks older than 24 hours. No generated samples, raw provider errors, prompts or API tokens are stored in preferences or check records.
- Discovery requests pages of 100 models, deduplicates by full name and stops on repeated pages or after 32 pages. An incomplete result is labeled. A successful listing is cached in memory for up to one hour per plugin instance and source. A cold Worker may need to fetch it again sooner.
- Neither testing nor saving preferences writes posts or public theme tokens. Draft saves and editor field replacements still require review. Applying or restoring a public theme still requires separate confirmation.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| Settings is missing | Check the signed-in user’s `plugins:manage` permission and plugin status. |
| Catalog access denied | Check metadata read permissions. An already configured model may still work for inference. |
| Missing controls | The binding profile or input schema has not confirmed support. Try the model with its defaults. |
| Unavailable or cached model | Refresh the catalog. A failed refresh keeps cached choices visible when available. Stale rows cannot authorize a new assignment. Choose a replacement if the model is no longer offered. |
| Request rejected | Clear custom tuning and check the model’s support for structured output. |
| Paid access, permission or quota error | Check the Cloudflare plan, model access or rate limits indicated by the error. |
| Token limit reached | Clear a custom low cap. If the task still runs out of tokens, try a model that does not require reasoning. Studio keeps its sample token limits and never retries automatically. |
| Refusal or invalid task format | Try a JSON mode model such as the site default. Failed samples cannot approve a new model assignment. |
| Save conflict | Another session saved first. Note the changes you want, reload settings and review the latest choices before saving. |
| Return to the original model offline | Use **Restore defaults**, review that inference will be enabled and save. This leaves the public theme and content alone. |

## Verification

Use Node 24 and the pinned Corepack pnpm. Run `corepack pnpm typecheck`, `corepack pnpm test`, `corepack pnpm build` and `corepack pnpm test:browser tests/browser/model-studio.spec.ts` against a populated local site. The automated tests use controlled model responses. They never require live inference, publication, a public theme change or enabling site MCP consent.

See also the [plugin README](../plugins/emdash-studio/README.md), [Cloudflare catalog](https://developers.cloudflare.com/workers-ai/models/), [Cloudflare API](https://developers.cloudflare.com/api/resources/ai/) and [native plugin guide](https://docs.emdashcms.com/plugins/creating-native-plugins/your-first-native-plugin/).
