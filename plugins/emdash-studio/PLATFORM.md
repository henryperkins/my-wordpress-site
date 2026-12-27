# Model Studio platform guide

**Release 1 development preview** · Native EmDash plugins · Node 24

> **Connect AI once. Build capabilities anywhere in EmDash.**

Use one installation to register typed abilities, try local examples and connect an approved model to other plugins. Start locally. You can complete the first exercise without a Cloudflare account. Treat native extensions as trusted server code. The goal is that a developer who is new to Model Studio can integrate it in under 30 minutes.

For ordered steps, conditional results and durable runs, see [the Release 2 workflow guide](WORKFLOWS.md). A platform installation without workflow registrations continues to work independently.

## Install the local preview

Use a working Astro site with React and EmDash already configured. The Studio archive and both example packages are local builds. No package name in this guide implies a public registry release.

| Component | Versions used in the clean test sites |
| --- | --- |
| Runtime | Node 24.24.0, pnpm 11.9.0, Astro 7.4.14 and EmDash 1.8.0 |
| UI peers | React 19.2.4, Kumo 2.19.0, Lingui React 5.9.5 and Phosphor React 2.1.10 |
| Definition schema | Zod 4.6.7 |
| Server | Node adapter 11.1.1 with SQLite, or Astro Cloudflare 14.4.10 with local D1 and R2 |

From this repository, create the archives in one directory. Skip this block when you already have the three files.

```sh
mkdir -p preview
dest="$PWD/preview"
(cd plugins/emdash-studio && pnpm pack --pack-destination "$dest")
(cd plugins/emdash-studio/examples/writing-tools && pnpm pack --pack-destination "$dest")
(cd plugins/emdash-studio/examples/faq-plugin && pnpm pack --pack-destination "$dest")
```

Place the archives in `preview/` at your test site's root. Run these commands there. Keep the site's compatible pinned Astro packages and peers.

```sh
pnpm add ./preview/emdash-studio-0.1.0.tgz ./preview/example-writing-tools-1.0.0.tgz \
  ./preview/example-faq-plugin-1.0.0.tgz zod@4.6.7 \
  @cloudflare/kumo@2.19.0 @lingui/react@5.9.5 @phosphor-icons/react@2.1.10
```

The writing tools and FAQ plugin are optional. Omit their imports and registrations together for a blank platform. The writing extension provides Count words and Generate FAQs. The independent FAQ plugin consumes the latter.

### Register the extension

Create `src/studio/runtime.ts` in the test project.

```ts
import { createStudio, type PlatformOptions } from "emdash-studio/platform"
import writing from "@example/writing-tools/studio"

export function createPlugin(options: PlatformOptions) {
  return createStudio(options, { extensions: [writing] })
}
```

Add these imports and the two entries to your existing `astro.config.mjs`. Use a single Studio registration. Keep your existing database, storage, adapter and other plugins.

```js
import { fileURLToPath } from "node:url"
import { studioPlatform } from "emdash-studio/platform"
import { faqPlugin } from "@example/faq-plugin"

const studio = studioPlatform({
  entrypoint: fileURLToPath(new URL("./src/studio/runtime.ts", import.meta.url))
    .replaceAll("\\", "/")
})

// Inside emdash({ … }), include both entries in plugins.
// plugins: [studio, faqPlugin()]
```

Restart the site's development server with `pnpm dev`. Sign in to EmDash. Open **Model Studio** at `/_emdash/admin/plugins/model-studio/studio`. If the host has no extensions, **Playground → Build your own** has a first one to copy, and **Check again** there says how many are registered. A mistake in a registration stops the whole admin from opening, and EmDash may say it isn't configured. Look in the site's terminal, where the message starting with “Studio” or “Invalid workflow” names what to change.

### Local

1. Open **Playground → Count words**, then choose **Load example** and **Run locally**. “Hello from Model Studio” produces `{"words":4}`. Whitespace produces zero. No AI connection is needed.
2. Switch between Form and JSON, edit the text and choose **Validate input**. Local checks cover structure, required fields, types, enums and basic bounds. The server enforces all schemas, formats, guards and roles.
3. As an administrator, open **Generate FAQs** and choose **Run mock**. The museum answers come from a fixed fixture. A mock cannot test a model. **Example** shows the bundled result without invoking a handler. **Live** requires an active connection.

Only the ability name and view belong in a test link, for example `?studioView=playground&ability=writing%2Fcount-words`. Drafts and reviews are discarded on exit. An existing live service stays enabled when someone opens Local.

## Connect Cloudflare

### Worker binding

Use an operator-supplied binding getter in the server entrypoint. Keep the descriptor free of credentials and binding objects. Bindings may change without recreating the Worker isolate. See [Workers AI bindings](https://developers.cloudflare.com/workers-ai/configuration/bindings/) and [binding changes](https://developers.cloudflare.com/workers/runtime-apis/bindings/#making-changes-to-bindings).

Include the following property in the correct Wrangler environment, using the host's deployment workflow. A site administrator cannot provision the binding from Studio.

```json
{ "ai": { "binding": "AI" } }
```

After changing Worker bindings, run `pnpm wrangler types` in a Wrangler project. A starter that must compile before the binding exists can use a typed optional binding on its environment. Set the revision, alias and notice to match the actual deployment. Replace the sample notice with an operator-approved description of processing, logging, retention, retries, exports and charges before enabling any external operation.

```ts
import { env } from "cloudflare:workers"
import { createStudio, type PlatformOptions } from "emdash-studio/platform"
import { createWorkersAI } from "emdash-studio/cloudflare"
import writing from "@example/writing-tools/studio"

export function createPlugin(options: PlatformOptions) {
  const connection = createWorkersAI({
    binding: () => env.AI,
    destinationId: "primary-ai",
    configRevision: "2026-12-26.1",
    processingNotice: "Cloudflare Workers AI processes this input. Usage may be billed."
  })
  return createStudio(options, { extensions: [writing], ...connection })
}
```

A different binding name needs only a different getter. For optional AI Search presence, supply `aiSearch: () => env.AI_SEARCH`. Studio does not query, enumerate or index it. Keep remote development bindings disabled on Lakefront. Real Workers AI calls during development can consume quota.

### REST on another host

Replace the binding connection above with the following server-only configuration. Omit Cloudflare runtime imports on Node. Supply the account ID and an account-scoped token using the host's secret mechanism. Use Cloudflare's [REST setup guide](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) and verify model listing, input schema access and inference permissions separately.

```ts
const connection = createWorkersAI({
  accountId: process.env.STUDIO_ACCOUNT_ID ?? "",
  apiToken: process.env.STUDIO_AI_TOKEN ?? "",
  configRevision: "2026-12-26.1",
  processingNotice: "Cloudflare Workers AI processes this input. Usage may be billed."
})
```

In Release 1 the REST adapter targets the Cloudflare account API directly. The [Cloudflare Gateway REST API](https://developers.cloudflare.com/ai-gateway/usage/rest-api/) supports other routes independently. Use a Worker binding for Gateway in Studio. Studio never switches from a binding to REST automatically. A Gateway on REST, two transports or an invalid Gateway ID block the connection. Never pass the full environment to Studio.

### Find, test and activate

1. An administrator opens **Settings → Connection and models**. It names your provider and shows its processing notice. Opening the page sends none of your text. A full install also asks Cloudflare for its model list.
2. Choose the model. With a `defaultModel`, press **Set up shared AI**, or **Choose another model**. Without one, press **Find models** and pick from the list. This requests metadata only. Workers may use public Cloudflare input schemas when the binding lacks a schema method. Only the model slug is used in that public URL. REST discovery uses the account API.
3. Studio shows the fixed test request and its model. **Send test** makes a potentially billable attempt. Only the administrator who ran the test can turn that model on, within 24 hours.
4. **Turn on for this site** is a separate decision and sends nothing. The model is then available to every registered ability, workflow and plugin. A proposed change keeps the current model until the new one is turned on, unless refreshed metadata invalidates it.
5. In **Playground**, open **Generate FAQs**, choose **Live**, load the fictional museum example, review the exact normalized request and confirm **Run live**. This is a second potentially billable attempt. Check the two answers against the source.
6. Open **FAQ drafts** at `/_emdash/admin/plugins/writing-faq/faq`. It uses the same approval and requires its own review. It never writes the result to a post. A model change affects its next reviewed request without a rebuild.

### Advanced controls

**Advanced connection controls**, on the same page, has the step-by-step version with every detail: detected services, transport and Gateway, **Recheck**, model metadata, and separate buttons to connect, select, test, activate, disable and disconnect. It opens by itself when something is missing. **Detected** means the expected capability is present. An incomplete configuration needs host attention.

- The host can set `defaultModel` and `allowedModels` on `createStudio`. Set `preferredModels` on the Cloudflare adapter to prioritize up to eight specific IDs for inspection. Only supported first-party models with JSON Schema output are eligible. Discovery verifies up to 12 candidate schemas in batches of four. Studio prioritizes the current choice, pending replacement and host preferences. Partial results never prove a missing model is retired.
- Set `tuning` in `createWorkersAI` for explicit numeric parameters or `reasoning_effort`. Use `max_tokens` as the normalized input. The selected model determines its wire name, ranges, defaults, schema wrapper and reasoning controls. Changes require a fresh test. Without a known default or explicit token limit, Studio sends no invented cap.
- For an existing, named Worker Gateway, add `gateway: { id: "studio-preview" }`. Replace the example with an existing ID. Studio rejects `default` because [Cloudflare can create that Gateway automatically](https://developers.cloudflare.com/ai-gateway/changelog/). The adapter requests `skipCache: true` and `collectLog: false`. Optional `metadata: { environment: "preview" }` inside `gateway` adds only the extension, ability, version and environment. Check [Gateway logs](https://developers.cloudflare.com/ai-gateway/observability/logging/), Logpush, billing metadata and [retry settings](https://developers.cloudflare.com/ai-gateway/configuration/manage-gateway/). Prefer a dedicated Gateway with retries off. Upstream billing can exceed one attempt.
- Pause and drain SDK traffic before changing routing, opaque destinations, retries, region, policy, retention, billing, exports or host quota behavior. Update the notice and use a fresh `configRevision` even on rollback. A changed dashboard policy behind the same ID is invisible to Studio. Resume after propagation, recheck, test and activate again.
- **Disable SDK services** revokes approval. **Disconnect** clears the selection and test evidence too. The operator removes credentials or bindings separately. Neither operation deletes a Cloudflare resource. A disconnected binding can still appear as detected.

## Extend another plugin

An extension is a server-side dependency. Use `defineAbility` for a local calculation or `defineModelAbility` for a single structured generation. Use `defineExtension` once to group operations. Names have the form `namespace/slug`. Use lowercase letters, digits and hyphens. The namespace must equal the extension ID. The `studio` namespace is reserved.

```ts
import { z } from "zod"
import { defineExtension, defineModelAbility } from "emdash-studio/sdk"

export const extract = defineModelAbility({
  name: "events/extract-title",
  label: "Extract event title",
  description: "Suggests one title from your event notes. Uses AI, which may be billed.",
  contractVersion: 1,
  permission: "plugins:manage",
  model: "default",
  instructions: "Return the event title supported by the supplied notes.",
  input: z.strictObject({ notes: z.string().min(1).max(2000) }),
  output: z.strictObject({ title: z.string().min(1).max(150) }),
  playground: { enabled: true }
})
export const events = defineExtension({
  id: "events", name: "Events", version: "1.0.0", abilities: [extract]
})
```

Add `events` to the host runtime's `extensions` array and restart. Use strict objects at every level. The wire schema preserves omitted fields. Use JSON literals for defaults. Registration rejects values that vary between reads or change when parsed. Studio takes a private snapshot at registration and gives each execution a fresh copy. Changing a captured variable or mutating a returned object never updates the registered contract. Re-register and restart to change the default. Unsupported transforms, invalid examples, duplicate IDs and mismatched namespaces fail registration. An optional `canExecute({actor,input})` can further restrict the declared permission.

In your admin component create one handle per mounted form. Import the definition with `import type`. The example here assumes the definition is exported from a sibling `events.ts`.

```ts
import { bindAbility } from "emdash-studio/client"
import type { extract } from "./events"

const title = bindAbility<typeof extract>("events/extract-title", {
  protocolVersion: 1, contractVersion: 1
})
// On the review click, display the returned input, instructions, schema,
// model, processing notice, effective route and potential cost.
const review = await title.review({ notes: readNotes() })
// On a separate confirmation click, read the current field again.
async function confirmTitle() {
  return (await title.runReviewed(review, { notes: readNotes() })).result.title
}
```

On **every** edit, cancel, replacement review, account change and unmount, call `title.invalidate()` and clear the visible confirmation. Ignore late successes and failures. Require a fresh review after any failed submission. A submitted call may still consume quota if canceled. The complete implementation is in the FAQ package's `admin.tsx`. Never retry with the immediate HTTP endpoint. Increment `contractVersion` when input, output or execution semantics change incompatibly.

### Test without inference

```ts
import { createTestStudio } from "emdash-studio/testing"
import writing, { faq } from "@example/writing-tools/studio"

const test = createTestStudio({
  extensions: [writing], actor: { id: "example", role: 50 },
  permissions: ["plugins:read", "plugins:manage"],
  fixtures: { [faq.name]: faq.playground!.examples![0].output }
})
await test.run("writing/count-words", { text: "Hello from Model Studio" })
await test.run(faq.name, { content: "The museum opens at noon. Entry costs five dollars." })
// Reject an invalid request without invoking a fixture.
await test.run(faq.name, { content: "" }).catch(error => {
  if (error.code !== "INVALID_INPUT") throw error
})
```

The fixture harness never resolves a live service. The separate `runProviderConformance(makeCase)` export tests an independently authored provider. Each case supplies `{provider,calls}` with an empty array recording one item per invocation. `examples/independent-provider.mjs`, in the package, is a small provider with no private imports. Copy it to start your own.

| Scenario | Provider behavior |
| --- | --- |
| `success` | Return `{value:{ok:true},usage:{inputTokens:0,outputTokens:1}}`. |
| `no-usage` | Return the same value with no usage field. |
| `invalid-output`, `unknown-error` | Return `{value:{ok:"yes"}}` or throw an untyped error. |
| Each `ProviderError` code | Reject with that code. Set `retryAfterSeconds:15` for `RATE_LIMITED`. |
| `wrong-profile`, `wrong-revision`, `retired`, `cancelled` | The core must stop the operation with zero provider calls. |

A provider lists eligible models with serializable `executionProfile` data and optional `retiresAt` in UTC epoch milliseconds. Exclude credentials, raw schemas, non-finite values and content. Implement `generateObject` using only the approved profile. Include a stable, non-secret destination alias and adapter version. Optional synchronous `inspectConnection()` returns a transport and public status rows, including a row matching the provider ID. No hook means inspection is unavailable. Invalid reports block the connection. No inspection hook may call a remote service.

The portable `StudioConverter` type and companion `examples/independent-converter.mjs` fixture support offline contract testing. The fixture always returns the same text. Setting `converter` in this preview registers no production action. Whole-document review and a separate grant are required before any future conversion integration.

## How your work appears

Registering an ability or workflow is enough to put it in front of people. Studio builds every screen from the registration, so write it for the person who will use it.

| What you register | Where it shows |
| --- | --- |
| `label` and `description` | The name and one-line purpose in Tools, Workflows and the Playground |
| Extension `name` and `version` | Who provides it, on every page and in the **Provided by** filter. If two extensions share a name, their `id` shows too |
| `permission` | **Administrators**, or **Editors and administrators**. People without it see why, not an error |
| `kind` | **Uses shared AI** on anything that calls a model |
| `input` | A form for text, numbers, choices, yes or no, and groups of those. Anything else, such as a list, uses JSON in the Playground |
| `.meta({ title })` on a field | That field's label in the form and in the answer. Without it, Studio uses the field's name |
| `output` | A readable, copyable answer. JSON stays in the Playground, and under **Diagnostics** in Runs |
| `playground.enabled` | A page in Tools, run modes in the Playground, and `bindAbility` for reviewed calls. Without it the ability runs only through its address, other plugins can't use the reviewed client, and the Playground says so |
| `playground.examples` | **Use example text**, **See an example answer** and Mock. Mock always uses these fixed values, never the person's own text |

**Use it in your plugin**, beside every ability and workflow in the Playground, has code that matches what that item supports. Abilities with the Playground turned on and a shared model get the reviewed client. Everything else gets a direct call to its address. **Playground → Build your own** has a complete, tested path from a first ability to a workflow.

Tools and Workflows never need a schema, an address or a run mode. The Playground always shows them. Run history for this visit lives in the browser tab's memory: 20 entries at most, cleared when the person leaves Model Studio, changes account or loses access. Background runs appear by reference, and Studio reads their content from the server each time.

## Access, privacy and troubleshooting

Editors with `plugins:read` can inspect schemas and use permitted local operations. Model abilities, their examples, workflows and shared AI settings require `plugins:manage`. The tabs are the same for everyone, and pages that need an administrator say so. On EmDash 1.8 this normally means an administrator. Private routes live under `/_emdash/api/plugins/model-studio/`. Use `apiFetch` from `emdash/plugin-utils` in a same-origin session or an authorized user-bound token with `admin` scope.

| Route | Purpose |
| --- | --- |
| `GET abilities` and `GET abilities/{name}` | Discover metadata and schemas. |
| `GET playground` and `GET playground/{name}` | Read permitted names or a specific authorized definition's fixtures and modes. |
| `POST playground/{name}/review` and `POST playground/{name}/run` | Review and confirm using the client. |
| `POST abilities/{name}/run` | Immediate programmatic execution with strict ability input. External calls consume quota. |

These routes use the standard EmDash response envelope. MCP exposure requires `mcp: true`, user-bound access, the relevant plugin tool scope and EmDash consent. Playground and settings routes stay private to HTTP. Avoid adding a tool unless it is required. Tool exposure can require renewed consent.

The default limits are 98,304 bytes per request, 65,536 bytes per result and 45 seconds per external operation. Host `quota` receives a content-free record per external attempt and has five seconds to allow it. Optional `onRun` receives redacted completion events. Do not attach request bodies, exceptions or secrets to logs.

| Symptom | Recovery |
| --- | --- |
| Missing or incomplete | Check the selected server transport, binding alias, account, token scope and Gateway. Recheck after restart. |
| Unavailable, stale or partial catalog | Check metadata permissions and model eligibility. Retry discovery deliberately. |
| 401 or 403 | Check the signed-in user's access. A provider policy refusal requires a host policy check. |
| 409 | Review current input again. Reload on a settings conflict. Match the protocol and ability contract versions. |
| 410 or provider code 5028 | Activate a valid replacement that you already tested, or choose and test a new one. A known retirement date blocks dispatch immediately. Losing a candidate leaves a valid active model available. |
| 413 or 429 | Reduce input size or wait for quota. |
| Timeout or cancellation | Confirm delivery status before retrying. A request may have reached the provider. |
| Invalid or incomplete output | Check compatibility and try a fresh review. The partial response stays hidden. |

### Existing sites and rollback

The root export and `/admin` retain the full editing plugin. Pass `sdk` among the full plugin's server services to opt in. Both installations use the same screens. The full one adds writing, design and site-check tools, shortcuts to them on the Overview, and an AI switch and models for those tools in Settings. Shared AI there always uses the saved default model, so changing it stops shared AI until the new model is tested and turned on. Turning AI off there pauses shared AI, and turning it back on resumes it without a new test. Existing editorial requests have their own routing. A Gateway set on the SDK does not cover them.

Addresses from earlier versions still open. `?studioView=connections` leads to Settings, and `?studioView=playground&ability=…` or `&workflow=…` to the same item.

Keep the old artifact and a configuration backup. Disable and disconnect the SDK connection before removing optional registrations or rolling back. Rebuild with the previous descriptor and package. Check prior settings, the nine built-in operations, six default tools, permissions and editor panels. The platform uses the separate `sdk-model-v1` plugin settings key. No site content migration is required.

**Release boundary.** Live Cloudflare qualification and independent timed trials remain separate from these local checks. HTML conversion and EmDash Actions are deferred. The package ID, publication version and license require release-owner confirmation.
