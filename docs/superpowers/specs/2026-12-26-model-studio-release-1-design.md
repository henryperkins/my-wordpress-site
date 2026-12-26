# Model Studio · Release 1

**Developer SDK, Playground and Cloudflare integrations**

Product and technical specification · 26 December 2026 · Second draft for review

**Cloudflare first, with a portable core.** Define a typed AI ability, test it in the EmDash Playground and use it from another plugin under the same model policy. Local examples work offline. Cloudflare adds model inference, Gateway controls and HTML conversion. This draft specifies the proposed Release 1 interfaces.

## 01 · The release promise

A developer with a running EmDash site can install one package, register a typed ability outside Studio, run it inside the admin and inspect a validated result in **ten minutes**. The first success requires no provider account, content collection, theme, MCP client or custom React code.

An **ability** is a named operation with a permission, an input schema, an output schema and one execution method. An **extension** groups abilities for installation. A **provider** supplies a service such as structured generation. Studio builds the form, enforces the contract and reports what happened.

### What success looks like

| Person | First useful outcome |
| --- | --- |
| Extension author | Count words in supplied text, change the schema, reload and see the new field in Playground. |
| Site administrator | See exactly what would leave the site, select an eligible model, run one approved test and understand a failure. |
| Integrator | Call the same operation over authenticated HTTP or an explicitly enabled MCP tool with the same input and result. |
| Maintainer | Install the packed artifact on both Node and Workers without a Lakefront checkout. Upgrade the existing site without changing its public output. |

### Three demonstrations define the release

1. **Count words** proves arbitrary namespaces, generated controls, local execution and the HTTP contract.
2. **Generate FAQs** proves typed model output, deterministic fixtures, live consent, Cloudflare transport selection and optional MCP discovery.
3. **Preview HTML as Markdown** shows how a separate Cloudflare service can share the same review experience and report its own capabilities.

The first two ship in a standalone example project that imports public exports only. The third ships as an optional Cloudflare extension. A blank installation registers none of these automatically.

### Reading guide

Sections 02–08 cover installation, the SDK and execution. Sections 09–12 cover Playground, debugging, the shared client and EmDash Actions. Sections 13–18 cover providers and data handling. Sections 19–22 define acceptance and release evidence.

## 02 · Scope and alternatives

**Chosen direction.** The SDK, Playground and Cloudflare integrations ship together. Cloudflare provides the first production adapters. Developers can replace them or omit them. The existing Lakefront installation remains a supported consumer.

| Approach | What it buys | What it costs |
| --- | --- | --- |
| Add the Playground to the current full plugin | Least disruption inside Lakefront. | Every host inherits assumptions about theme, posts, sidebar fields and other tools. |
| **One package with separate entrypoints** | One version, one registry, explicit host integrations and a clean minimum install. | Requires isolating imports and testing both configurations. Recommended for Release 1. |
| Independent core, admin and adapter packages | Independent release schedules. | More peer dependency and version combinations before the extension API stabilizes. |

### Required for Release 1

- A native npm package, public TypeScript contracts, registration helpers, explicit extension ownership, examples, a test harness and a portable provider interface.
- A typed admin client and independently packaged FAQ plugin using Studio’s approved provider through the same reviewed ability.
- A searchable ability catalog and an accessible Playground with generated controls, JSON input, examples, mock execution, live review, diagnostics and safe copying.
- Private HTTP execution, opt-in MCP tools, per-ability authorization and one validated result across supported transports.
- Workers AI binding and REST transports, optional named AI Gateway for binding inference, HTML conversion on both transports and a redacted observability hook.
- Clean installations, a Lakefront regression suite, distribution documentation and proof of the ten-minute onboarding target.

### Deliberate boundaries

This release is code-first. The previously discussed visual Ability Builder remains a future product decision. Changing form values in Playground never creates or installs an ability. No runtime JavaScript editor, marketplace, sandbox for extensions or database-defined tools.

No workflow engine, agent sessions, automatic retries, background scans, public execution, generic CMS mutations, media uploads, vector index, model comparison, spend dashboard or retained execution history. EmDash owns identity, revisions, content access and publication. Existing editorial and theme actions stay in their dedicated interfaces.

The implementation team can choose internal file layout, form widgets, test framework and build tooling. Entry points, trust boundaries, wire formats and release checks below define the externally visible contract.

## 03 · Installation and runtime boundaries

Use the [native EmDash package format](https://docs.emdashcms.com/plugins/creating-native-plugins/distributing/). Extensions execute with the host application's authority. A site developer reviews and installs each dependency as trusted server code. Permissions control invocation. They cannot isolate malicious native code.

| Public import | Responsibility |
| --- | --- |
| `emdash-studio` and `/admin` | Preserve the existing full plugin, exports, admin and saved-entry panels. |
| `emdash-studio/platform` | `studioPlatform` descriptor and `createStudio` runtime for a minimal installation. |
| `emdash-studio/platform/admin` | EmDash admin page with Playground, Abilities and Settings. No editor panels. |
| `emdash-studio/sdk` | Definition helpers and public types for abilities, extensions, metadata, providers, errors and run events. |
| `emdash-studio/client` | Browser-only `bindAbility` for reviewed execution in other native EmDash admin pages. |
| `emdash-studio/testing` | `createTestStudio`, fixtures and assertions. No live transport. |
| `emdash-studio/cloudflare` | Optional server-only binding and REST adapters and Markdown extension. |

Both modes use plugin ID `model-studio`. Register one per site. Platform mode omits built-in editorial and theme abilities, page fragments, starter content, sidebar hooks and default MCP tools. Full mode keeps its defaults. Its existing `createPlugin(options, services)` accepts an optional `services.sdk` using the same runtime services as `createStudio`.

### Loading an extension

1. Install the package and documented peers. Add the descriptor to the site's existing EmDash plugins array.
2. Supply a server entrypoint exporting `createPlugin(options)`. It imports extensions and passes services to `createStudio`. Only serializable, non-secret values belong in descriptor options.
3. Build the registry per instance, then compile routes and tools once. A registration change requires a restart or rebuild. Model selection takes effect on the next request.
4. Open **Model Studio → Playground** at `/_emdash/admin/plugins/model-studio/studio`. Load the catalog independently of any generation service.

The portable runtime uses web standards. Its import graph must resolve without `cloudflare:workers`, Node-only built-ins, site aliases or optional adapters. React stays in admin entrypoints. The host passes bindings or secrets at runtime. A fresh site needs no new database, cron, storage bucket or public markup.

## 04 · The first extension

These examples define the proposed documented path. The shipped quick start must include complete files, host peer versions and exact restart instructions, verified from a packed install.

### 1. Write `src/studio/writing.ts`

```ts
import { z } from "zod"
import { defineAbility, defineExtension } from "emdash-studio/sdk"

const countWords = defineAbility({
  name: "writing/count-words",
  label: "Count words",
  description: "Count whitespace-separated words in supplied text.",
  permission: "plugins:read",
  input: z.strictObject({ text: z.string().max(20000) }),
  output: z.strictObject({ words: z.number().int().nonnegative() }),
  playground: {
    enabled: true,
    examples: [{
      id: "short", label: "Short sentence",
      input: { text: "Hello from Model Studio" },
      output: { words: 4 }
    }]
  },
  execute: ({ input }) => ({ words: input.text.match(/\S+/gu)?.length ?? 0 })
})

export default defineExtension({
  id: "writing", name: "Writing tools", version: "1.0.0",
  abilities: [countWords]
})
```

### 2. Register `src/studio/runtime.ts`

```ts
import { createStudio } from "emdash-studio/platform"
import type { PlatformOptions } from "emdash-studio/platform"
import writing from "./writing"

export function createPlugin(options: PlatformOptions) {
  return createStudio(options, { extensions: [writing] })
}
```

### 3. Add the descriptor in `astro.config.mjs`

Import `studioPlatform` from `emdash-studio/platform` and `fileURLToPath` from `node:url` in this build-time file. Add this expression to the existing plugins array.

```js
studioPlatform({
  entrypoint: fileURLToPath(new URL("./src/studio/runtime.ts", import.meta.url))
    .replaceAll("\\", "/")
})
```

Restart, select **Count words**, load **Short sentence** and run locally. Expect `{"words":4}`. Replace the input with whitespace and expect zero. No sample page, database read of site content or inference is involved.

## 05 · SDK contracts

### Registration

`defineExtension` groups a unique slug ID, name, semantic version and ordered abilities. Each SDK ability belongs to the extension's namespace. Both halves of `namespace/slug` match `^[a-z][a-z0-9-]*$`. Reserve `studio` for built-ins. Use the extension name as the default catalog group. Optionally supply a display category within that group.

Every definition requires a name, label, description, valid EmDash permission, strict input and output objects, and one implementation. Expose typed `AbilityInfo`, `AbilityDefinition`, `Extension`, `StudioProvider`, `RunEvent` and `StudioError`. Infer input after defaults and output from Zod 4. Preserve synchronous and asynchronous local handlers.

| Kind | Author supplies | Studio supplies |
| --- | --- | --- |
| `defineAbility` | `execute({ input, actor, signal })` for local computation. | Validated data, minimal actor ID and role, cancellation signal. |
| `defineModelAbility` | Static instructions, `model: "default"`, schemas and optional examples. | One structured call with the validated input as data, then output validation. |
| Markdown extension | A registered converter from the optional adapter. | The same permission, preview, limits and result handling for a conversion. |

`canExecute({ actor, input })` is optional and can deny a request after validation. It must be side-effect free. Denial, exceptions or an absent required identity stop execution. No SDK callback receives the whole Worker environment. The local declaration promises no external services, quota use or mutations. Native code must be reviewed for compliance.

### Discoverability and validation

- Playground and MCP are independent booleans, both off by default. Live external calls require `plugins:manage`. SDK local abilities may declare a different valid permission. Every operation has a private run route.
- Accept strict, finite, JSON-representable schemas convertible to draft-7. Support nested objects, arrays, primitive values, enums, optional inputs and literal defaults. Reject transforms, functions, recursive refs and schemas with lossy wire semantics. Preserve omission versus an explicit value.
- Reject duplicate identities, paths, tool names or example IDs, invalid examples, mixed implementations and unsupported contracts before serving requests. Report the extension, field and reason without printing data. No partial registration or last-write-wins behavior.

## 06 · Model abilities and tests

Add this definition to the `writing` extension alongside the local example. The same schema defines what the user sees, what the provider should produce and what the server accepts.

```ts
import { defineModelAbility } from "emdash-studio/sdk"

export const faq = defineModelAbility({
  name: "writing/generate-faq",
  label: "Generate FAQs",
  description: "Draft two FAQs from supplied text. Uses inference quota.",
  permission: "plugins:manage",
  input: z.strictObject({ content: z.string().min(20).max(16000) }),
  output: z.strictObject({
    items: z.array(z.strictObject({
      question: z.string().min(1).max(160),
      answer: z.string().min(1).max(500)
    })).length(2)
  }),
  model: "default",
  instructions: "Write two FAQs supported by the supplied content.",
  playground: { enabled: true, examples: [{
    id: "museum", label: "Museum hours",
    input: { content: "The museum opens at noon. Entry costs five dollars." },
    output: { items: [
      { question: "When does it open?", answer: "At noon." },
      { question: "What does entry cost?", answer: "Five dollars." }
    ] }
  }] }
})
```

### One controlled model operation

The server sends fixed instructions, a clear instruction to treat source fields as data, the validated input as JSON and the output schema. No implicit page reads, conversation history, site voice, tools or arbitrary prompts from the execution envelope. Validate every response even if the provider reports schema support. A validated shape cannot establish factual accuracy. Keep the source visible beside the result.

### Test harness

`createTestStudio({ extensions, actor, permissions, fixtures })` returns an isolated registry with `list()`, `run(name, input)` and a record of simulated calls. Use the production input, authorization, execution and output pipeline. Default permissions are empty. Local handlers run for real. Model and conversion results come only from injected fixtures. Missing fixtures fail explicitly.

Tests can inject malformed responses, refusals, timeouts and denials without weakening startup validation of bundled examples. The harness must not resolve live services, discover models or access environment credentials. Demonstrate both successful and failing tests in the quick start. Host tests separately prove real EmDash authentication and transport behavior.

## 07 · Execution, review and limits

Compile one handler per ability and surface. All use the same registry checks. No request chooses an arbitrary function, adapter, URL or secret.

1. EmDash authenticates and checks the route permission. Studio requires a bound user for SDK runs, enforces the underlying permission on every surface, validates the exact input, applies defaults and evaluates `canExecute`. Repeat these checks on execution even after a successful review.
2. Resolve the declared operation, extension version and execution mode. Local, example and fixture paths never contact a provider. A live request resolves current settings on the server. Fail closed on missing access, invalid preferences, disabled service or an unavailable operation.
3. Create a run ID and start the elapsed timer. Apply the host quota policy if supplied. Execute once. Propagate an abort signal where supported. Discard late responses.
4. Validate the completed result and its encoded size before returning anything. Send a redacted completion event. A reporting failure cannot repeat or change the operation.

### What the developer approves

**Review live run** posts the input to the ability's private review route. Show the normalized data, instructions, schema, provider, effective model or converter, transport, Gateway status, logging policy and potential quota use. Review does no inference or conversion. Only show a token estimate if a reliable count exists.

Return a comparison key over the normalized input and material configuration, including site, actor, operation, extension version, instructions, schema, provider, model, policy and settings revision. Bind the displayed review time to the comparison and expire after five minutes. At **Run live**, recompute against current state. A mismatch returns `REVIEW_CHANGED` and requires a fresh review. Changing input, operation or mode immediately clears approval. The key detects stale previews. Authentication and authorization remain independent.

### Proposed operating limits

| Limit | Behavior |
| --- | --- |
| 98,304 bytes per JSON request | Includes the Playground envelope. Enforce at HTTP parsing and on equivalent decoded MCP inputs. No truncation. |
| 65,536 UTF-8 bytes of result JSON | Reject before display. Bound provider response reads and validate parsed values. Never show a partial success. |
| 45 seconds for one external operation | No automatic retry or provider fallback. Timeout or cancellation can still consume quota. |
| One active run per Playground panel | Disable duplicate submissions. A fresh deliberate run repeats live review. Concurrent API clients remain subject to host limits. |

## 08 · HTTP and MCP contracts

All paths are relative to `/_emdash/api/plugins/model-studio/`. Let `{name}` represent both registered path segments, for example `writing/count-words`. Preserve EmDash's private JSON route handling. Use `apiFetch` for session requests with `X-EmDash-Request: 1` or a bound bearer token with the required HTTP `admin` scope. Apply the route permission in either case.

| Method and path | Contract |
| --- | --- |
| `GET abilities`, `GET abilities/{name}` | `plugins:read`. All readers see names, descriptions, schemas, effects, permission, route and eligible surfaces, including locked abilities. Schema annotations must be safe to share. No instructions, examples, secrets or user content. |
| `POST abilities/{name}/run` | Strict ability input only. The registered permission and input guard apply. Return `{ok:true,result}` inside the normal HTTP wrapper. |
| `GET playground/{name}` | Only when enabled. Require the declared permission and a bound user. Return safe bundled examples, modes and configured availability. |
| `POST playground/{name}/review` | Metered ability only. Accept `{input}`. Return the review from section 07, including `reviewedAt` and `reviewKey`. |
| `POST playground/{name}/run` | Accept one of the mode bodies below. Return `{ok:true,result,meta}`, including mode, run ID, elapsed time, validation and available usage. |

Keep locked catalog entries visible with the required permission. Only authorized users can open the matching Playground detail or run examples. Result and review responses must stay out of shared caches. Preserve EmDash's outer `{"success":true,"data":…}` HTTP envelope.

A regular authenticated POST explicitly authorizes that invocation, including HTML conversion, subject to section 14. This endpoint accepts no approval flag or mock override. Playground live confirmation is a separate interactive safeguard. Make the difference clear before enabling external calls.

### Agent exposure

Only a developer-declared `mcp: true` can make the regular route eligible. Keep conversion private to HTTP and Playground in Release 1. Use `model-studio__writing__generate-faq` as the discovery example after opting in. Verify the actual name via `tools/list`. Mark quota-consuming tools destructive and describe their external data use.

Require [EmDash tool consent and scope](https://docs.emdashcms.com/reference/mcp-server/#plugin-tools), the caller's role and the input guard. Changed tools can require renewed plugin-wide consent. The agent client handles per-call approval. MCP returns the validated inner object. Never expose Playground, mocks, settings, generic dispatch or write actions as new agent tools.

## 09 · Playground experience

A developer should be able to answer three questions before pressing Run. What will execute? What data will leave the site? What counts as success?

```text
Model Studio      Playground     Abilities     Settings
──────────────────────────────────────────────────────────────
Find an ability   Generate FAQs              Result
Writing tools     Form   JSON                Preview   JSON
  Count words     Content                    No run yet
› Generate FAQs   [ Museum hours …       ]
                  Load example               Inspect schema
                  Mode   [ Mock ▾ ]          Copy API example
                  [ Run mock ]
```

Search by label, name or description. Group by extension. Show required permission, local or external effect and MCP eligibility separately from actual consent. Render a useful registration example when empty. An unavailable provider disables live mode only. Distinguish missing configuration, disabled service, permission denial and failure. Link eligible administrators to Settings.

| Mode | Request to the registered Playground route | What it proves |
| --- | --- | --- |
| Example | `{mode:"example",exampleId}` | Display the validated bundled input and output. No handler or provider runs. |
| Local | `{mode:"local",input}` | Execute a declared local computation on edited data. |
| Mock | `{mode:"mock",exampleId}` | Use the named example's server-owned input and output through a fixture adapter. No model, schema discovery or conversion request. |
| Live | `{mode:"live",input,confirmed:true,reviewedAt,reviewKey}` | Execute exactly the reviewed external operation under current authorization. |

Show only applicable modes. Example and Mock identify the fixture and use its fixed input. Keep edited input separately. Require an explicit **Load example** before replacing a nonempty edit. Mock results never count as live model checks.

### Form, result and recovery

Generate text, textarea, number, checkbox and enum controls, grouped nested objects and JSON fallback for arrays or unsupported layouts. Preserve false, zero, defaults and omitted optionals. Invalid JSON remains editable. Block switching to Form if it would lose data. Show field paths and focus the first problem.

Render untrusted output as text. Provide raw JSON, human-readable preview, copy controls, result metadata and a request example using synthetic input and placeholder credentials. Label stale results, clear on ability or identity change, reject late updates and preserve edits on recoverable errors. Stack panels on mobile. Support keyboard operation, visible focus, announced status, reduced motion and both EmDash themes.

## 10 · Debugging a single run

The test runner should answer **where execution stopped and what to fix**. The [Genkit Developer UI](https://genkit.dev/docs/js/devtools/) groups runners by registered component. Its [local observability tools](https://genkit.dev/docs/js/local-observability/) show step timings. Adapt those ideas to a single operation within the existing authenticated admin.

### Before execution

- **Validate input** checks JSON syntax and the locally available input schema without a request. Resolve nested paths such as `items[1].title`, mark invalid fields and preserve the draft. Label any server-only checks as pending. No validation action calls a provider, consumes quota or creates approval.
- Discovery, permissions, defaults, `canExecute` and schema checks still run on the server for each invocation. A browser pass is never proof of permission or model access.
- Allow a stable link to the active test, using only a validated registered name and view. Opening the link rechecks access. Keep values, tokens, approvals and run IDs out of the URL. Never invoke a tool on load.

### After execution

Show **Run details** beside the result. Report input validation, execution and output validation in order, including status, elapsed milliseconds when measured and the first safe failure reason. Identify the actual mode and transport, or show “No external request” when known. Use “Unknown” for uncertain delivery.

| Example failure | Explain it in place |
| --- | --- |
| Invalid input | Link to the offending field. Execution and output validation were skipped. |
| Provider timeout | Show the failed external step and possible quota use. Output validation was skipped. |
| Invalid mock result | Identify the bad output path and the fixture. The provider was never called. |
| Rejected before dispatch | Show the permission or transport error. Do not invent server timings. |

Use optional `meta.stages` on successful Playground runs and safe error details on failures where EmDash preserves them. Keep traces in the active panel only. No trace server, payload capture, raw exceptions or persistent log viewer. Keep the regular HTTP and MCP result contracts unchanged.

The [independent WordPress explorer](https://github.com/stoph/abilities-explorer) illustrates schema discovery and REST execution. The [WordPress AI experiment](https://github.com/WordPress/ai/blob/develop/docs/experiments/abilities-explorer.md) separately documents local input validation and links to a test. Neither is a dependency.

## 11 · Shared AI for another plugin

**Release test.** A developer installs a separately packaged native FAQ plugin. Its own EmDash admin page can request FAQs using Studio's approved model. The developer supplies the ability and the review UI. Studio owns model configuration, credentials, validation and invocation policy. Changing the approved model in Studio changes the next reviewed run without rebuilding the FAQ plugin.

### Registration and use

1. Package the `writing` example from sections 04 and 06 as a standalone dependency with a server-only `/studio` export. The host registers that export in its existing Studio instance exactly once. A second package may consume the same named operation. Duplicate registration fails.
2. The FAQ plugin's [native admin page](https://docs.emdashcms.com/plugins/creating-native-plugins/react-admin/) imports a small `emdash-studio/client` entrypoint. Use a type-only reference to the server definition. No runtime import of the extension, provider, settings module or Cloudflare SDK enters the browser.
3. Use the same registered Playground review and live routes as Studio. This requires the ability's explicit Playground opt-in. Require a deliberate review and confirmation. Use returned text as a proposal. Never fall back to the immediately executable programmatic POST.

```ts
import { bindAbility } from "emdash-studio/client"
import type { faq } from "@example/writing-tools/studio"

const generate = bindAbility<typeof faq>("writing/generate-faq")
const review = await generate.review({ content })

// A separate click after showing the review calls this function.
async function confirmRun() {
  const { result } = await generate.runReviewed(review)
  return result.items
}
```

The client uses same-origin `apiFetch` under the fixed Studio path. Bind typed input, result and a short-lived review to the registered name. Reject a changed input or stale configuration. Clear approval on edits, cancellation, navigation or loss of access. The example needs no MCP consent or plugin-managed provider key.

### Trust boundary

EmDash authenticates the human caller. The calling plugin's name cannot prove authority. No generic prompt endpoint, shared administrator token, cross-plugin settings reads or raw runtime dispatch. This path covers native admin consumers only. Disabling the consumer UI alone may leave the separately registered ability available. Remove its host registration and rebuild to withdraw it.

## 12 · EmDash Actions interoperability

[EmDash Actions](https://github.com/bnomei/emdash-actions) already supplies field buttons and a dashboard widget. Its term *provider* means a plugin offering actions. Studio uses *provider* for model inference. Keep the two roles distinct.

**Release 1 decision.** Document an optional adapter design and a compatibility test. Keep field triggers, inline action forms and feedback in Actions. Keep authoring, testing and managed execution in Studio. No Actions dependency, auto-discovery of installed plugins or Actions manifest in the default installation.

### A small compatibility experiment

Target the [0.5.0 source snapshot](https://github.com/bnomei/emdash-actions/blob/c675b156e6e98a87a79365e00ec90d52bc2204b4/package.json) in a disposable EmDash host. Register `model-studio` in [Actions discovery](https://github.com/bnomei/emdash-actions/blob/c675b156e6e98a87a79365e00ec90d52bc2204b4/src/index.ts) only on that host. The optional integration contributes two private Studio routes.

| Method and path | Required behavior |
| --- | --- |
| `GET actions` | Require `plugins:read`. Return one dashboard descriptor for `writing.count-words`, with an inline scalar `text` field and direct POST route `actions/count-words`. |
| `POST actions/count-words` | Accept only `{text}`. Require the registered permission and actor. Invoke the shared local executor for `writing/count-words` with the same input checks, guard and output schema. |

Actions [direct requests](https://github.com/bnomei/emdash-actions/blob/c675b156e6e98a87a79365e00ec90d52bc2204b4/src/admin-invocation.ts) carry a flat body. Runner requests carry action and target metadata. Use direct mode without context merging. Read EmDash's parsed `ctx.input` once. Reject the runner envelope, unexpected fields and attempts to select another ability.

Map the validated count into a fixed [feedback message](https://github.com/bnomei/emdash-actions/blob/c675b156e6e98a87a79365e00ec90d52bc2204b4/src/admin.tsx), for example `{"ok":true,"message":"4 words"}`. Never spread an ability result into action effects, URLs, clipboard operations or field patches. The regular Studio endpoint retains `{ok:true,result}`.

### Claim boundary

No metered actions, automatic write-back, unsaved sibling fields, model-generated effects or sandbox bridges in the experiment. A passing dashboard test would establish only this local action on the tested versions. The source review establishes feasibility, pending a real installation.

## 13 · Models and provider interface

### A small portable contract

A host registers one structured generation provider for the installation and may supply a separate converter. The SDK never assumes that a provider speaks Cloudflare's wire protocol. The public TypeScript package must include these semantics.

```ts
type Usage = { inputTokens?: number, outputTokens?: number }

interface StudioProvider {
  id: string
  name: string
  configRevision: string
  processingNotice: string
  generateObject(request: {
    model: string
    instructions: string
    input: Record<string, unknown>
    schema: Record<string, unknown>
    signal: AbortSignal
    runId: string
    ability: string
  }): Promise<{ value: unknown, usage?: Usage }>
}
```

Runtime services take `extensions` and optional `provider`, `defaultModel`, `allowedModels`, `converter` and `onRun`. A provider may offer `listModels()` returning safe IDs and capability metadata. A static provider requires a host allowlist. Document processing, retention and upstream retries. The adapter normalizes envelopes and maps errors. Studio validates the result. Omit unknown usage. Zero means measured zero.

### Settings and selection

- **Platform mode.** Settings requires `plugins:manage`. Show connection, provider, effective default model, enable switch, available services and a synthetic test. Persist a versioned, non-secret preference in EmDash plugin settings scoped to the configured provider. Save by compare-and-set. On conflict keep the edit, reload current values and require review.
- **Full mode.** Keep the existing `workers-ai` record, enabled flag and three task overrides. New SDK model abilities use the saved global default or the host default. An ability name is never a settings task. Do not inherit Post tuning or Lakefront's writing guidance.
- **Both modes.** Resolve provider and settings on every live run. The site controls which models are eligible. Browser, HTTP and MCP inputs cannot select a model. A saved selection has precedence over the host default only while still valid. Invalid settings or an ineligible model block live generation. Never silently switch models.
- **Testing.** An administrator can test one synthetic request after reviewing what will be sent. Record only pass/fail, time, model and configuration identity. A test confirms that sample only. Mark unverified models as needing a test. Preserve the existing full-mode test and reasoning controls.

With no configured service, local abilities and fixtures still work. Disabling external services blocks generation and Markdown conversion for SDK extensions. A converter must additionally be enabled by the host.

## 14 · Activation and first paid call

**Connecting a provider grants no permission to spend.** An administrator with `plugins:manage` enables SDK services in Settings. State is per installation and provider, shared across authorized users. The host can remove a service at any time. The more restrictive setting always wins.

| State | Allowed behavior |
| --- | --- |
| Unconfigured or disabled | Discovery, local execution and fixtures work. All outgoing SDK operations including tests are blocked. |
| Enabled without an approved model | An administrator can explicitly confirm a synthetic test. Normal model calls remain blocked. Markdown has its own opt-in below. |
| Approved model | All three surfaces may invoke the approved configuration, subject to permissions, execution guards and surface-specific consent. |
| Changed or invalid | A new provider identity starts disabled. Changing model, endpoint class, Gateway, material parameters or adapter contract invalidates the corresponding approval. No fallback. |

### Approval rules

Each provider and converter declares a non-secret `configRevision` and a user-facing `processingNotice` describing destination, retention and retries. Change the revision when these or the execution contract change, even if the ID stays the same. Include both in review and approval comparisons. A mismatch suspends that service until fresh approval. Adapters must report external policy changes through their host configuration.

In platform mode, save enablement first. Show the exact synthetic data and destination before each test. Require a successful structured test for a new selection before activation. Test evidence expires after 24 hours **for saving** and is bound to the testing administrator and candidate configuration. An untested edit never replaces the active model. On save, persist the approved configuration identity with its revision. Authorized users can use it until a material change, disablement or revocation. Re-enabling requires fresh approval.

Conversion is separately off by default. An administrator enables it after reviewing the whole-document disclosure and direct route. That authorizes permitted programmatic conversions without requiring a generation test. Playground still reviews every external run.

### Full-mode coexistence

Full mode offers the SDK integration only for Workers AI. Keep the legacy global setting as an additional veto. Start the SDK switches off even on a site already using AI. Test and approve the inherited default for SDK use independently. A changed legacy default suspends SDK generation pending a new test. Never change legacy preferences through SDK Settings.

The optional Gateway covers **SDK model calls and SDK model tests** on a Worker. Existing editorial, Assistant, theme and legacy test paths keep their current transport. Clearly label those paths separately in Settings. A site requiring universal Gateway coverage must leave any uncovered external paths disabled.

## 15 · Workers AI transports

Cloudflare is the first production provider. A host explicitly chooses a binding or REST. A missing binding never authorizes an automatic switch to credentials, and a missing REST token never selects another environment.

| Concern | Worker host | Node or local host |
| --- | --- | --- |
| Connection | Inject `env.AI` into `createWorkersAI({binding})` in the server entrypoint. | Pass `createWorkersAI({accountId, apiToken})` server-side. Keep credentials out of the descriptor, admin bundle, settings and examples. |
| Inference | Invoke `AI.run` with the approved model and compatible request options. | POST to the fixed Cloudflare account API under `/ai/run/{model}`. Encode path segments, reject redirects and unwrap `success` and `result`. |
| Discovery | Use binding model search and schema access where available. | Use the account model search and schema endpoints. Distinguish denied discovery from denied inference. |
| Gateway | Optional, explicitly named binding path in section 16. | Direct Workers AI in Release 1. Reject Gateway configuration here before sending input. |

### Structured generation

Reuse the current model catalog and compatibility logic. Bound discovery, identify partial or stale results and allow a deliberate refresh. Retired entries are ineligible. Keep unsupported tasks out of model selection. Display paid-access notices when supplied. Never infer account access from a catalog listing.

Adapt schema format, reasoning parameters and token controls to the selected model. Use a provider-safe schema name independent of the slash in the ability ID. Do not invent a token cap. Reject requirements the adapter cannot express. Normalize original and chat-completion envelopes, including incomplete output, refusal, invalid JSON and valid JSON with the wrong structure.

[Workers AI JSON Mode](https://developers.cloudflare.com/workers-ai/features/json-mode/) can fail to meet a requested schema and currently lacks streaming support. Wait for a complete result. Keep the UI responsive with elapsed time and cancellation. Expose sanitized reasons and suggest a corrective action.

### Development isolation

Keep Lakefront's `remoteBindings: false`. An explicit server-side REST opt-in may use its existing development variables. A local live request can consume quota. Offline examples must pass with networking disabled. Verify both [Worker bindings](https://developers.cloudflare.com/workers-ai/configuration/bindings/) and the [REST transport](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) independently.

## 16 · AI Gateway and observability

**Opt-in for Worker binding inference.** The host supplies an existing, non-default Gateway ID in the same account. No resource provisioning, provider-key administration or Cloudflare control-plane token is required in Studio. Direct mode omits the Gateway option entirely. When Gateway is selected, any routing failure stops the request. Never fall back to a direct call.

### Request policy

- Require an explicit, nonempty ID other than `default` to avoid accidental provisioning. Use the [binding's Gateway options](https://developers.cloudflare.com/ai-gateway/usage/worker-binding-methods/) with `skipCache: true` and `collectLog: false`. Keep caching and raw prompt capture out of the Playground.
- Require the host setup guide to cover [Gateway retries and billing](https://developers.cloudflare.com/ai-gateway/configuration/manage-gateway/). Recommend a dedicated gateway with automatic retries off. Show one Studio attempt. Never promise exactly one billable upstream attempt.
- A host can opt into sending flat, server-derived [custom metadata](https://developers.cloudflare.com/ai-gateway/observability/custom-metadata/) limited to extension ID, ability, version and environment. No user text, identifiers for individuals, site URLs or credentials. Authorization never relies on these tags.
- Explain [logging boundaries](https://developers.cloudflare.com/ai-gateway/observability/logging/) at setup. Gateway normally collects logs. Unified Billing can retain billing metadata despite the request setting. Logpush is configured separately. Require the operator to check exports. No promise of zero upstream retention or per-ability analytics when logging is disabled.

Cloudflare administrators can apply [Gateway policies](https://developers.cloudflare.com/ai-gateway/features/policies/) for model access and estimated budgets. Map a policy rejection to a clear error. Studio never silently chooses a cheaper model. Budgets can overshoot with concurrent calls and exclude models without known pricing. No spend guarantees.

### Diagnostics without prompt history

The host may supply `onRun(event)` to receive a redacted, request-scoped completion record. Allow only run ID, extension, ability, version, mode, provider ID, model ID, duration, outcome, stable error code and reported token counts. Never include bodies, headers, stack traces or arbitrary exception messages.

Expose the event to [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) only by explicit host configuration. Keep existing host observability intact. Studio maintains no execution database. Copying a result is a user action. Gateway dashboard management, payload inspection, third-party credentials, fallback chains and traffic splitting remain outside Release 1.

## 17 · Markdown conversion

**Ability** — `documents/preview-html`. Register `markdownExtension` from `emdash-studio/cloudflare` with the adapter's converter. Require `plugins:manage` and conversion enablement for live processing. Playground requires live review. The regular private POST is an explicit conversion request. Keep MCP disabled.

### Input and result

```json
{
  "html": "<main><article><h1>Museum hours</h1><p>Noon</p></article></main>",
  "selector": "article",
  "format": "markdown"
}
```

Accept 1–32,000 characters of nonblank pasted HTML within the request byte ceiling. Selector is `article`, `main` or `auto`. Format is `markdown` or `text`. Default to `auto` and `markdown`. Map auto to no selector. Supply no base URL. Treat the output as extracted text, never as sanitized HTML.

Return a strict object with `format`, `content` and optional nonnegative integer `tokens` from the converter. A representative result is `{"format":"markdown","content":"# Museum hours\n\nNoon"}`. Formatting can vary. Surface an empty extraction as “No text found. Try another selector.” Never retry with the full document silently.

### Execution contract

1. Disclose in Playground and the HTTP reference that Cloudflare receives the **whole HTML document**, including text outside a selected element. The selector filters the converted output only.
2. Build one server-side `text/html` Blob named `source.html`. Use [`AI.toMarkdown`](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/usage/binding/) or send [multipart REST](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/usage/rest-api/) to `/ai/tomarkdown`. Map the allowlisted selector and format into [conversion options](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/conversion-options/). Disable embedded and Open Graph image conversion. Verify those controls on both transports before enabling live HTML.
3. Normalize the single binding result or exactly one REST array item. Reject a per-item `format: "error"` even on HTTP 200. Show a text preview, raw JSON and **Copy**. Never render links or images from a response.

This operation uses Cloudflare's conversion service directly, outside the inference Gateway. Disclose that route. Disable the extension on sites requiring all external processing through Gateway. No URL fetch by Studio, file uploads, crawling, CMS import, automatic follow-on generation or indexing. A converter can be unavailable while generation remains healthy.

## 18 · Failure and data handling

| Condition | Public response or UI action |
| --- | --- |
| Malformed or invalid input | HTTP 400. Identify a safe field path, keep the edit, make no external call. |
| Authentication or permission lost | Host 401/403 or equivalent. Clear private data, examples and pending responses. Ask the user to sign in or check access. |
| Unknown operation or ineligible surface | 404. No generic dispatch fallback. |
| Stale review or settings conflict | 409. Show what changed, refresh and require a new decision. |
| Request exceeds byte limit | 413. Explain the limit. Never truncate client data. |
| Rate limit | 429. Show a safe retry time when known. Retrying is deliberate. |
| Provider failure, refusal, incomplete or invalid result | 502. Distinguish provider rejection, incomplete generation and schema mismatch. Show no partial payload. |
| Disconnected, disabled or misconfigured | 503 for unavailable services. Use 403 for policy or explicit disablement. Keep local tools available. |
| Time limit reached | 504. Announce uncertain upstream completion and possible quota use. |
| Unexpected extension error | 500 with a generic message and run ID where available. |

Use stable Studio codes such as `REVIEW_CHANGED`, `PROVIDER_UNAVAILABLE`, `POLICY_DENIED`, `INVALID_OUTPUT` and `TIMEOUT` inside the host error envelope. Preserve host authentication, validation and transport codes. Parse error details before helpers discard them. Treat provider credentials rejected upstream as a setup issue, never as an expired EmDash login.

### Isolation rules

Catch provider and extension failures before the host logs unhandled exceptions. Keep raw responses, credentials and user input out of logs and error details. Report field paths and issue types without values. Do not place draft text in URLs, browser storage, shared caches, analytics tags or application settings.

Keep input, result and approval only in the active review. Clear on exit, identity change or permission loss. Server-side storage is limited to non-secret preferences, existing bounded test records and existing host audit data. Example fixtures contain fictional public data. Settings writes require permission and revision checks.

The release adds no direct D1 tables or R2 objects. Use EmDash plugin settings and KV on both hosts. Leave existing Worker bindings, search indexing, content revisions, scheduled jobs and sandbox limits unchanged.

## 19 · Migration and verification

### Preserve the existing installation

The current [registry](../../../plugins/emdash-studio/registry.mjs) compiles private routes and optional tools at startup. Preserve `registerAbilities`, `createAbilityRegistry`, the full plugin's public exports, all nine built-in operations and its six default MCP definitions. No new tools are silently enabled. Gate the new Playground on explicit SDK registration in full mode.

Isolate the [existing admin](../../../plugins/emdash-studio/admin.jsx) dependency on theme and post initialization. Resolve custom ability routes from registered metadata, never by prepending `studio/`. Keep the full [model settings](../../../plugins/emdash-studio/ai-preferences.mjs) and [Lakefront adapter](../../../src/lib/model-studio.ts) compatible. Preserve original AI controls, disabled state, site intelligence grants, editorial review and theme confirmations. Existing sites need no data migration.

Rollback removes the optional SDK registration and restores the prior package. Keep new preferences under a distinct plugin key so the old runtime can ignore them. Recheck tool consent after any surface change. Do not delete CMS entries, original preferences or theme overrides.

### Required acceptance evidence

| ID | Test and expected outcome |
| --- | --- |
| R1-01 | Install one tarball in a clean Node site without Cloudflare and a clean Workers site. Build both, load the compiled admin, import types and run the standalone extension. No unresolved modules or site-relative imports. |
| R1-02 | Time an independent developer from an existing working site to the first four-word result using only the guide. Target ≤10 minutes. Record time, environment and any intervention. |
| R1-03 | Show invalid and duplicate definitions fail startup. Wrong inputs and denied guards make zero calls. Wrong results never reach the client. A second site instance has an independent registry. |
| R1-04 | Exercise every Playground mode, JSON round trips, narrow layout, dark mode, keyboard-only recovery, invalid JSON, stale approval, canceled request and late response. Verify no retained text after exit. |
| R1-05 | Compare local, HTTP and MCP results. Exercise missing CSRF, wrong token scope, missing actor, insufficient role and revoked MCP consent. Verify the Playground never becomes an MCP tool. |
| R1-06 | Assert zero provider, discovery and schema requests for fixtures even with live credentials configured. Test bad fixtures, custom fake provider, disabled settings, stale saves and no silent fallback. |

## 20 · Integration evidence

| ID | Test and expected outcome |
| --- | --- |
| R1-07 | Run identical synthetic generation through controlled binding and REST transports. Cover direct and chat envelopes, tuning, abort, invalid JSON, truncation, 429, timeout and provider refusal. Verify one Studio attempt. |
| R1-08 | Inspect Gateway options and emitted metadata. Demonstrate no cache reuse, no direct fallback on denial, no secret exposure, and no prompt or response bodies in Studio diagnostics. Confirm unsupported Gateway plus REST configuration fails before transport. |
| R1-09 | Test both conversion transports with a selected article, unmatched selector, invalid format, image markup, oversized input and per-item failure. No automatic inference, network navigation by Studio or content writes. |
| R1-10 | Upgrade and revert Lakefront against disposable data. Preserve saved settings, site-specific panels, plugin consent, existing route payloads and public rendering. Verify no unsolicited request on page load. |
| R1-11 | With an authorized test account, run synthetic binding and REST calls, a named Gateway policy check and a conversion on each supported path. Record capability, outcome, date and sanitized IDs. Mark unverified features explicitly. Mocks alone cannot substantiate live compatibility. |
| R1-12 | Verify installed credentials alone enable no paid call. Test SDK enablement, failed and expired synthetic checks, save conflicts, a changed model, disablement, revoked access and reapproval across two administrators. |
| R1-13 | A reader sees locked schemas but no examples or review details. A permitted direct conversion requires prior enablement. The same Playground operation requires review of the whole input. Confirm names and destinations of legacy and SDK calls separately. |

### Example of a successful HTTP check

Send `{"text":"Hello from Model Studio"}` to `POST /_emdash/api/plugins/model-studio/abilities/writing/count-words/run` with `Content-Type: application/json` and the authorization described in section 08. Expect HTTP 200.

```json
{"success":true,"data":{"ok":true,"result":{"words":4}}}
```

Repeat with `{"text":3}` and expect HTTP 400 without calling the handler. A Playground call uses its own envelope. The copyable API example must always target the regular route.

## 21 · Independent developer checks

The priority is a shared AI service that works from another developer's plugin. The example runs first against controlled responses on both clean hosts. Only the synthetic cases in section 20 require a separately authorized live connection.

| ID | Test and expected outcome |
| --- | --- |
| R1-14 | Install the separately packed FAQ admin plugin and writing extension. Review and run from the plugin with MCP disabled. Match the standalone Playground result using a controlled provider. Verify exactly one Studio provider call after confirmation and no credentials, provider code or server-side imports in the browser bundle. |
| R1-15 | Change the approved default or provider configuration revision between review and execution. Require fresh approval in both clients, even with an unchanged provider ID. Check missing Studio, disabled services, denied user and cancellation without a paid call. Removing the host extension withdraws its routes. |
| R1-16 | Load a test link and validate nested JSON locally. Verify zero network activity from validation, distinct input, execution and output failures, no fabricated timings and no retained input on exit. A forced server rejection still wins after local validation succeeds. |
| R1-17 | In the optional Actions experiment, submit “Hello from Model Studio” from the dashboard. Expect “4 words” and the unchanged Studio response in section 20. Check malformed and unauthorized submissions, no other exposed abilities, no writes or outbound calls, and normal startup with Actions absent. |

R1-14 through R1-16 are required. Record versions and the result of R1-17 before claiming interoperability. A skipped or failed R1-17 leaves the adapter experimental and does not prevent the standalone release.

### How to describe the product

**Model Studio gives EmDash developers a shared way to build, test and expose AI capabilities.** Show a developer using the same ability from Playground and another plugin, under one approved model policy. Demonstrate both offline tests and a reviewed live call. Let EmDash supply [private routes and MCP access](https://docs.emdashcms.com/plugins/creating-plugins/api-routes/).

Keep comparisons specific to the documented behaviors and versions reviewed. Registry coverage is time-sensitive. An undocumented feature remains unknown. Avoid claims of exclusivity or tested compatibility without evidence.

## 22 · Distribution and handoff

### Two installation checks

**Node.** Build a clean Astro and EmDash project with no Cloudflare package or environment variables supplied by the site. Install the artifact, register the writing extension and verify local and mock results. Confirm that enabling the REST adapter requires an explicit runtime change. Use controlled test responses before testing a real connection.

**Workers.** Build a second site from the same artifact. Inject the binding from the host's server entrypoint. The proposed adapter exposes generation and an optional converter through separate fields. A minimal service configuration inside `createPlugin` looks like this, where `env` belongs to the host.

```ts
const cloudflare = createWorkersAI({ binding: env.AI })
return createStudio(options, {
  extensions: [writing, markdownExtension],
  provider: cloudflare.provider,
  converter: cloudflare.converter
})
```

Omit the conversion extension and converter for inference alone. A named Gateway is supplied as `gateway: { id }` alongside `binding`. The REST factory accepts `accountId` and `apiToken` instead of `binding` and rejects `gateway`. Import the factory and extension from the Cloudflare subpath. Neither installation requires an active model before opening Playground.

### Distribution checklist

- Start with EmDash 1.8, Astro 7.4.14 and Node 24. Verify host React, Lingui and exact Kumo peer versions. Publish a tested compatibility matrix. Retain existing supported installs or document a deliberate breaking-version decision.
- Audit [package exports and files](../../../plugins/emdash-studio/package.json). Include `site-intelligence-reviews.jsx`, missing from the current dry run, and all new modules, styles and declarations. Separate repository-only tests from consumable examples. Test the packed archive, since a workspace link can mask missing files.
- Supply the quick start, complete external example, SDK and error reference, host setup guides, privacy notes, provider guide, migration and rollback instructions, changelog, verified package identity and approved license. Version public API changes under semantic versioning.
- On Node 24 with the pinned pnpm, run `pnpm typecheck`, `pnpm test`, `node --test plugins/emdash-studio/tests/*.test.mjs`, `pnpm build` and `pnpm test:browser` against populated local data. Include compiled admin checks for the clean hosts.

**Ready for review** means every check has evidence or an explicit gap. Public release requires R1-01 through R1-16 to pass. Retain the prior package and host configuration for rollback. No package publication, push, production credential change or deployment is authorized by this specification.
