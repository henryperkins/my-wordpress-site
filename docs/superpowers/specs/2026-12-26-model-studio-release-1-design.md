# Model Studio · Release 1

**Developer SDK, Playground, onboarding and Cloudflare integrations**

Product and technical specification · 26 December 2026 · Developer preview · R1 SDK baseline frozen

**Cloudflare first, with a portable core.** Start locally, connect an approved model once and reuse it across EmDash plugins. Studio detects the services the host exposes, guides the first live run and explains how to recover when a connection changes.

## 01 · The release promise

**Connect AI once. Build capabilities anywhere in EmDash.**

A developer with a running EmDash site can install one package, register a typed ability outside Studio, run it inside the admin and inspect a validated result in **ten minutes or less**. The first success requires no provider account, content collection, theme, MCP client or custom React code.

An **ability** is a named operation with a permission, an input schema, an output schema and one execution method. An **extension** groups abilities for installation. A **provider** supplies a service such as structured generation. Studio builds the form, enforces the contract and reports what happened.

### What success looks like

| Person | First useful outcome |
| --- | --- |
| Extension author | Count words in supplied text, change the schema, reload and see the new field in Playground. |
| Site administrator | On an existing Worker with Studio installed, connect Workers AI, approve a model and get a validated live result in **under five minutes**. |
| Integrator | Call the same operation over authenticated HTTP or an explicitly enabled MCP tool with the same input and result. |
| Maintainer | Install the packed artifact on both Node and Workers without a Lakefront checkout. Upgrade the existing site without changing its public output. |

### Two demonstrations define the release

1. **Count words** proves arbitrary namespaces, generated controls, local execution and the HTTP contract. It works with the network disabled.
2. **Generate FAQs** proves that an independent native plugin can use the site’s approved model. Its developer supplies the operation and review interface. Studio supplies credentials, structured generation, validation and diagnostics.

The standalone examples use public imports. A blank install registers neither. Optional MCP exposure requires a separate decision. Verify the shared service independently by timing a developer adding a **different AI feature to their own plugin in under 30 minutes**.

### Reading guide

Sections 02–06 cover installation, onboarding and connections. Sections 07–17 cover the SDK, Playground and integrations. Sections 18–25 specify provider, Cloudflare and data handling contracts. Sections 26–32 cover evidence and distribution. Sections 33–34 specify inspection and model lifecycle contracts.

## 02 · Scope and alternatives

**Chosen direction.** Ship the SDK, Playground, onboarding and connection management together. Cloudflare supplies the first replaceable production adapters.

| Approach | What it buys | What it costs |
| --- | --- | --- |
| Add the Playground to the current full plugin | Least disruption inside Lakefront. | Every host inherits assumptions about theme, posts, sidebar fields and other tools. |
| **One package with separate entrypoints** | One version, one registry, explicit host integrations and a clean minimum install. | Requires isolating imports and testing both configurations. Recommended for Release 1. |
| Independent core, admin and adapter packages | Independent release schedules. | More peer dependency and version combinations before the extension API stabilizes. |

### Required for Release 1

- Local, Cloudflare and Advanced setup, automatic service detection, guided testing and a permanent Connections page for administration and recovery.
- A native npm package, public TypeScript contracts, registration helpers, explicit extension ownership, examples, a test harness and a portable provider interface.
- A typed admin client and independently packaged FAQ plugin using Studio’s approved provider through the same reviewed ability.
- A searchable ability catalog and an accessible Playground with generated controls, JSON input, examples, mock execution, live review, diagnostics and safe copying.
- Private HTTP execution, opt-in MCP tools, per-ability authorization and one validated result across supported transports.
- Workers AI binding and REST transports, named AI Gateway support for binding inference, model approval, privacy controls and a redacted event hook. Gateway use is opt-in.
- Clean installs, Lakefront compatibility, provider conformance and three timed trials.

### Separate decisions

The portable converter contract ships with a fake. Ship Cloudflare HTML conversion only after both transports pass R1-09. EmDash Actions remains an optional experiment under R1-17. Neither delays the core release.

### Deliberate boundaries

This release is code-first. No visual Ability Builder, runtime JavaScript editor, marketplace, extension sandbox or database-defined tools. Editing a Playground form never installs an ability.

No workflow engine, agent sessions, automatic retries, background scans, public execution, generic CMS mutations, media uploads, vector index, model comparison, spend dashboard or retained execution history. EmDash owns identity, revisions, content access and publication. Existing editorial and theme actions stay in their dedicated interfaces.

## 03 · Installation and runtime boundaries

Use the [native EmDash package format](https://docs.emdashcms.com/plugins/creating-native-plugins/distributing/). Extensions execute with the host application's authority. A site developer reviews and installs each dependency as trusted server code. Permissions control invocation. They cannot isolate malicious native code.

| Public import | Responsibility |
| --- | --- |
| `emdash-studio` and `/admin` | Preserve the existing full plugin, exports, admin and saved-entry panels. |
| `emdash-studio/platform` | `studioPlatform` descriptor and `createStudio` runtime for a minimal installation. |
| `emdash-studio/platform/admin` | Playground, Abilities, Connections and Settings. No editor panels. |
| `emdash-studio/sdk` | Definition helpers and public types for abilities, extensions, metadata, providers, errors and run events. |
| `emdash-studio/client` | Browser-only `bindAbility` for reviewed execution in other native EmDash admin pages. |
| `emdash-studio/testing` | `createTestStudio`, fixtures and the offline provider conformance suite. |
| `emdash-studio/cloudflare` | Server-only binding and REST adapters. Markdown exports depend on R1-09. |

Platform and full installations use plugin ID `model-studio`. Register one per site. Platform mode omits built-in editorial and theme abilities, page fragments, starter content, sidebar hooks and default MCP tools. Full mode keeps its defaults. Its existing `createPlugin(options, services)` accepts an optional `services.sdk` using the same runtime services as `createStudio`.

### Loading an extension

1. Install the package and documented peers. Add the descriptor to the site's existing EmDash plugins array.
2. Supply a server entrypoint exporting `createPlugin(options)`. It imports extensions and passes services to `createStudio`. Only serializable, non-secret values belong in descriptor options.
3. Build the registry per instance, then compile routes and tools once. A registration change requires a restart or rebuild. Model selection takes effect on the next request.
4. Open **Model Studio** at `/_emdash/admin/plugins/model-studio/studio`. Offer setup to administrators. Keep Playground accessible even with no service or credentials.

The portable runtime uses web standards. Its import graph must resolve without `cloudflare:workers`, Node-only built-ins, site aliases or optional adapters. React stays in admin entrypoints. The host passes bindings or secrets at runtime. A fresh site needs no new database, cron, storage bucket or public markup.

## 04 · Onboarding and setup modes

Offer **Get started** on first open and **Connections** in the admin navigation thereafter. Use the same screen and server state for both. Setup is dismissible. Returning sites keep their existing landing page, selections and permissions. A failed connection never blocks offline work.

| Setup mode | When to choose it | First action |
| --- | --- | --- |
| **Local** | Default on a new installation. No account, keys or AI binding needed. | Run Count words or inspect an offline example. Show “No data sent to an AI service.” |
| **Cloudflare** | Use the site’s Workers AI connection with guided defaults. Prefer the binding on Workers. Offer the host-configured REST path elsewhere. | Show detected services, then guide model choice, testing, approval and a first live result. |
| **Advanced** | Inspect the required route, Gateway, provider, processing policy, host quotas and diagnostics. | Explain each active control, its owner and how to change it. Keep optional infrastructure out of the basic flow. |

### What a choice changes

Setup modes guide configuration. Platform and full describe the installed plugin. Example, Local, Mock and Live describe individual runs. Opening a setup mode never changes permissions, rewrites the installation, sends a model request or activates a service.

- A fresh site starts with SDK services off. **Continue locally** opens offline work. On an active site show “Live services remain active for this site.” To turn them all off, confirm **Disable SDK services**. Legacy services have their own controls.
- Cloudflare and Advanced edit the same configuration. Respect the host’s selected provider and any required Gateway on both paths. Switching views never changes the route or bypasses approval.
- Require `plugins:manage` to inspect or change connections. Editors can still use permitted local abilities and see how to contact an administrator. Never expose connection details through the catalog.

### First useful action

The quick starts explicitly register the writing examples. Offer a ready-to-run local sample before any infrastructure instructions. An empty install shows a copyable registration example and **Recheck abilities** after a host rebuild. Never silently install examples. Let the developer finish connecting even if no ability has registered yet.

## 05 · Automatic service detection

Check automatically on an administrator’s first open and each visit to Connections. **Recheck** repeats that local inspection. Provide a Worker starter that reads `env.AI` automatically and accepts an explicit alias. Resolve [current bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/#making-changes-to-bindings) per request. A binding change can reuse a Worker isolate.

| Capability | Evidence available without a provider call | What to show |
| --- | --- | --- |
| Workers AI binding | A host-supplied AI binding with a callable `run`. Check catalog and schema method presence separately. | **Detected** or instructions for adding the missing binding. Incompatible shapes need host attention. |
| Workers AI REST | The selected server adapter has an account ID and token. | **Configured, untested**. A partial pair needs setup. Never echo either value. |
| AI Gateway | Explicit, non-default route ID in the binding adapter. | **Configured, untested** until a test uses that route. A `gateway` method alone proves nothing. Block a required but missing route. |
| Markdown conversion | Only after R1-09, a registered converter and extension with binding `toMarkdown` or direct REST support. | Show availability and separate consent. Omit if deferred. |
| [AI Search](https://developers.cloudflare.com/ai-search/api/search/workers-binding/) | An optional host signal that an instance or namespace binding is present. | Presence only. Label “Outside Studio Release 1.” Never enumerate, query or index. |

### Detection is local

No environment scans, credential inspection in the browser, remote health checks, model or schema fetches, resource creation, inference, conversion or test traffic. The same rule applies on reload and deep links. Treat inaccessible bindings as unknown. Real [Workers AI calls during development](https://developers.cloudflare.com/workers-ai/configuration/bindings/) can incur charges.

The server-only adapter may supply `inspectConnection()` under section 33. Limit findings to **Detected**, **Missing**, **Incomplete**, **Unknown** or **Unsupported**. Treat conflicting transports as incomplete until the host selects one. The core combines findings with saved approval state. A missing or inconclusive required capability blocks the affected service only. The core receives no Worker environment.

## 06 · Managing connections

**Connections** shows each service, its effective route, status, last test time and next action. Put the active model and any proposed replacement side by side. Settings links here and uses the same record. Announce changes in text, support keyboard and mobile use, and keep a clear exit to Playground.

### First visit with a binding

```text
Connections                        Local   Cloudflare   Advanced
Workers AI      Detected · Disabled           Direct binding
Default model   None selected
Next step       Review processing details and find models.
[ Continue locally ]                 [ Connect and find models ]
```

### Connect Workers AI

1. **Check setup.** If the binding is missing, show the matching [Worker configuration](https://developers.cloudflare.com/workers-ai/configuration/bindings/) fragment, e.g. `"ai": { "binding": "AI" }`. Explain where to add it, deploy through the host’s workflow and recheck. For [REST](https://developers.cloudflare.com/workers-ai/get-started/rest-api/), show server-side setup instructions. No credential fields in Studio.
2. **Find models.** Show the processing notice first. Explicitly enable setup and request metadata. Suggest a compatible host default with a reason. If none is preferred, offer eligible choices with capability and cost notices. Never auto-approve or overwrite a saved choice.
3. **Test and approve.** Distinguish the metadata check from the potentially billable synthetic request. Review, run the test and explicitly **Activate model** under section 20. Show the site-wide effect and possible charges. A passed test alone leaves the candidate inactive.
4. **Try in Playground.** Link to an eligible ability. In the starter, load the fictional FAQ example, show the full review and confirm a separate live run. Label both inference attempts and validate the result. Never run on navigation.

### Return and recovery

Resume from server state after reload. For missing access, incompatible models, quota denial, stale approvals and failed tests, name the failed step and offer a specific remedy. Discard stale responses. Keep safe edits and offline work available.

A failed candidate test leaves a valid active model intact. **Retest** always needs review. **Disable** stops new dispatches and revokes that service’s approvals and pending reviews. **Disconnect** also clears Studio’s saved selection and test evidence for that service. Confirm scope and impact first. The host owns binding and secret removal. A disconnected binding may still show as detected. Never delete Cloudflare resources or change unrelated services.

## 07 · The first extension

These examples define the proposed documented path. The shipped quick start must include complete files, host peer versions and exact restart instructions, verified from a packed install.

### 1. Write `src/studio/writing.ts`

```ts
import { z } from "zod"
import { defineAbility, defineExtension } from "emdash-studio/sdk"

const countWords = defineAbility({
  name: "writing/count-words", contractVersion: 1,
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

## 08 · SDK contracts

### Registration

`defineExtension` groups a unique slug ID, name, semantic version and ordered abilities. Each SDK ability belongs to the extension's namespace. Both halves of `namespace/slug` match `^[a-z][a-z0-9-]*$`. Reserve `studio` for built-ins. Group abilities by extension ID and display the extension name.

Every definition requires a name, positive integer `contractVersion`, label, description, valid EmDash permission, strict input and output objects, and one implementation. Expose typed `AbilityInfo`, `AbilityDefinition`, `Extension`, `StudioProvider`, `RunEvent` and `StudioError`. Infer types with Zod 4. Preserve synchronous and asynchronous local handlers.

| Kind | Author supplies | Studio supplies |
| --- | --- | --- |
| `defineAbility` | `execute({ input, actor, signal })` for local computation. | Validated data, minimal actor ID and role, cancellation signal. |
| `defineModelAbility` | Static instructions, `model: "default"`, schemas and optional examples. | One structured call with the validated input as data, then output validation. |
| Conversion | A portable `StudioConverter` and fake. | Offline checks for consent, quota and output. Live integration depends on R1-09. |

`canExecute({ actor, input })` is optional and can deny a request after validation. It must be side-effect free. Denial, exceptions or an absent required identity stop execution. No SDK callback receives the whole Worker environment. The local declaration promises no external services, quota use or mutations. Native code must be reviewed for compliance.

### Discoverability and validation

- `playground.enabled` and `mcp` default to false independently. External abilities must declare `plugins:manage` for all modes. SDK local abilities may declare a different valid permission. Each has a private run route.
- Accept strict, finite, JSON-representable schemas convertible to draft-7. Support nested objects, arrays, primitive values, enums, optional inputs and literal defaults. Reject transforms, functions, recursive refs and schemas with lossy wire semantics. See section 09 for defaults.
- Reject duplicate identities, paths, tool names or example IDs, invalid examples, mixed implementations and unsupported contracts before serving requests. Report the extension, field and reason without printing data. No partial registration or last-write-wins behavior.

## 09 · Schema parity across surfaces

A form must accept exactly the wire values that a caller may submit. [Zod’s JSON Schema exporter](https://zod.dev/json-schema) defaults to the output view. The [legacy registry](../../../plugins/emdash-studio/registry.mjs) used that default for both directions. SDK registrations supply separate views. In the reproduced case the catalog required `html`, `selector` and `format`. MCP discovery and execution required only `html`.

### Two explicit representations

```ts
const inputSchema = z.toJSONSchema(input, {
  target: "draft-7", io: "input"
})
const outputSchema = z.toJSONSchema(output, {
  target: "draft-7", io: "output"
})
```

- **Before validation** the client takes `z.input<typeof input>`. Catalog, generated controls, JSON validation, HTTP and MCP use the input view. Defaulted fields remain optional. Show a default as a hint. Never fill an omitted field just by switching views.
- **At execution** the server parses the original input once per request. Guards, review and handlers see `z.output<typeof input>`. Preserve explicit false, zero and empty strings where allowed. Reject unknown keys at every depth. Capture each default as a private JSON literal at registration. Reject values that vary across reads or change during parsing. Derive wire, catalog and execution schemas from that snapshot. Give each request a fresh copy, including nested defaults. Never call the original getter after registration.
- **After execution** validate and return `z.output<typeof output>`. Publish its output view for clients and structured generation. Compare the schema under `result` when a transport wraps it. Normalize only transport wrappers and schema dialect markers in parity tests.

### EmDash and MCP

Check the consent schema separately from `tools/list`. Where a host serializes input as output, compile an equivalent strict wire validator with optional fields and default annotations recursively. For example, use `.optional().meta({ default: "auto" })` at the boundary and keep `.default("auto")` in the shared executor. Preserve omission until parsing there. Reject definitions that cannot keep these views equivalent.

Use a synthetic, local MCP-enabled ability for R1-20. It shares the selector example and adds nested objects and array items. The actual HTML converter remains outside MCP. Keep legacy full-mode contracts intact.

## 10 · Model abilities and tests

Add this definition to the `writing` extension alongside the local example. The same schema defines what the user sees, what the provider should produce and what the server accepts.

```ts
import { defineModelAbility } from "emdash-studio/sdk"

export const faq = defineModelAbility({
  name: "writing/generate-faq", contractVersion: 1,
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

`createTestStudio({ extensions, actor, permissions, fixtures })` returns an isolated registry with `list()`, `run(name, input)` and a record of simulated calls. Use the production input, authorization, execution and output pipeline. Require a bound actor, sufficient role and explicit test grants. Grants default to empty. Local handlers run for real. External results come only from fixtures. Missing fixtures fail explicitly.

Tests can inject malformed responses, refusals, timeouts and denials without weakening startup validation of bundled examples. The harness must not resolve live services, discover models or access environment credentials. Demonstrate both successful and failing tests in the quick start. Host tests separately prove real EmDash authentication and transport behavior.

## 11 · Execution, review and limits

Compile one handler per ability and surface. All use the same registry checks. No request chooses an arbitrary function, adapter, URL or secret.

1. EmDash authenticates and checks the route permission. Studio requires a bound user for SDK runs, enforces the underlying permission on every surface, validates the exact input, applies defaults and evaluates `canExecute`. Repeat these checks on execution even after a successful review.
2. Resolve the declared operation, extension version and execution mode. Local, example and fixture paths never contact a provider. A live request resolves current settings on the server. Fail closed on missing access, invalid preferences, disabled service or an unavailable operation.
3. Start a run ID and timer. Validate confirmation where required. Apply the quota policy in section 19 only for external attempts. Dispatch once with the approved snapshot. Forward cancellation and ignore late responses.
4. Validate the completed result and its encoded size before returning anything. Send a redacted completion event. A reporting failure cannot repeat or change the operation.

### What the developer approves

**Review live run** posts the input to the ability's private review route. Show the normalized data, instructions, schema, provider, effective model or converter, transport, Gateway status, logging policy and potential quota use. Use local configuration and cached metadata for review. No upstream requests. Only show a token estimate if a reliable count exists.

Return the normalized input, contract metadata, `reviewedAt` and `reviewKey`. Bind the comparison to site, actor, ability, contract, extension version, normalized input, instructions, schemas, time and section 21 configuration identity. Expire after five minutes. On **Run live**, recompute from the newly supplied input and current settings. A mismatch returns `409 REVIEW_CHANGED` before dispatch. Section 16 defines edit invalidation in both clients. The key cannot grant permission.

### Proposed operating limits

| Limit | Behavior |
| --- | --- |
| 98,304 bytes per JSON request | Includes the Playground envelope. Enforce at HTTP parsing and on equivalent decoded MCP inputs. No truncation. |
| 65,536 UTF-8 bytes of result JSON | Reject before display. Bound provider response reads and validate parsed values. Never show a partial success. |
| 45 seconds for one external operation | No automatic retry or provider fallback. Timeout or cancellation can still consume quota. |
| One active run per Playground panel | Disable duplicate submissions. A fresh deliberate run repeats live review. Concurrent API clients remain subject to host limits. |

## 12 · HTTP and MCP contracts

All paths are relative to `/_emdash/api/plugins/model-studio/`. Let `{name}` represent both registered path segments, for example `writing/count-words`. Preserve EmDash's private JSON route handling. Use `apiFetch` with `X-EmDash-Request: 1` for sessions. Bound HTTP tokens require `admin` scope. Enforce the route permission for both.

| Method and path | Contract |
| --- | --- |
| `GET connections` | `plugins:manage`. Return section 05 findings and section 20 state, sanitized remedies and settings revision. No remote requests or writes. |
| `GET abilities`, `GET abilities/{name}` | `plugins:read`. All readers see names, descriptions, schemas, contract metadata, effects, permission, route and surfaces, including locked abilities. Schema annotations must be safe to share. No instructions, examples, secrets or user content. |
| `POST abilities/{name}/run` | Strict ability input only. The registered permission and input guard apply. Return `{ok:true,result}` inside the normal HTTP wrapper. |
| `GET playground` | `plugins:read`. Return an opaque actor and role fingerprint, `canManage` and permitted Playground names for resetting drafts on access changes. |
| `GET playground/{name}` | Require opt-in, declared permission and a bound user. Return safe bundled examples, modes and configured availability. |
| `POST playground/{name}/review` | Metered ability only. Accept `{input, protocolVersion, contractVersion}`. Return the section 11 review. |
| `POST playground/{name}/run` | Accept a mode body from section 13. Return `{ok:true,result,meta}`, including mode, run ID, elapsed time, validation and available usage. |

Keep `POST connections/{operation}` private to `plugins:manage` outside MCP. Operations are `enable`, `discover`, `select`, `review`, `test`, `activate`, `disable` and `disconnect`. Check revisions. Prevent shared caching. Preserve EmDash's `{"success":true,"data":…}` HTTP envelope.

The regular run POST authorizes one invocation subject to section 20. Only interactive live runs require a separate confirmation. The regular endpoint accepts no approval flag or mock override.

### Agent exposure

Only a developer-declared `mcp: true` can make the regular route eligible. Keep conversion private to HTTP and Playground in Release 1. Use `model-studio__writing__generate-faq` as the discovery example after opting in. Verify the actual name via `tools/list`. Mark quota-consuming tools destructive and describe their external data use.

Require [EmDash tool consent and scope](https://docs.emdashcms.com/reference/mcp-server/#plugin-tools), the caller's role and the input guard. MCP tokens require `mcp:tools:model-studio` or `mcp:tools`. HTTP `admin` alone is insufficient. Changes may require renewed consent. The agent client handles per-call approval. MCP returns the validated inner object. Never expose Playground, mocks, settings, generic dispatch or write actions as new agent tools.

## 13 · Playground experience

A developer should be able to answer three questions before pressing Run. What will execute? What data will leave the site? What counts as success?

```text
Model Studio    Playground    Abilities    Connections    Settings
──────────────────────────────────────────────────────────────
Find an ability   Generate FAQs              Result
Writing tools     Form   JSON                Preview   JSON
  Count words     Content                    No run yet
› Generate FAQs   [ Museum hours …       ]
                  Load example               Inspect schema
                  Mode   [ Mock ▾ ]          Copy API example
                  [ Run mock ]
```

Search by label, name or description. Group by extension. Show required permission, local or external effect and MCP eligibility separately from actual consent. Render a useful registration example when empty. An unavailable provider disables live mode only. Distinguish missing configuration, disabled service, permission denial and failure. Link administrators to Connections and preserve the return path without draft data.

| Mode | Request to the registered Playground route | What it proves |
| --- | --- | --- |
| Example | `{mode:"example",exampleId}` | Display the validated bundled input and output. No handler or provider runs. |
| Local | `{mode:"local",input}` | Execute a declared local computation on edited data. |
| Mock | `{mode:"mock",exampleId}` | Use the named example's server-owned input and output through a fixture adapter. No model, schema discovery or conversion request. |
| Live | `{mode:"live", input, confirmed:true, reviewedAt, reviewKey, protocolVersion, contractVersion}` | Revalidate current input, versions, authorization and review before dispatch. |

Follow section 16 for edits and cancellation. Show only applicable modes. Example and Mock identify the fixture and use its fixed input. Keep edited input separately. Require an explicit **Load example** before replacing a nonempty edit. Mock results never count as live model checks.

### Form, result and recovery

Generate text, textarea, number, checkbox and enum controls, grouped nested objects and JSON fallback for arrays or unsupported layouts. Preserve false, zero, defaults and omitted optionals. Invalid JSON remains editable. Block switching to Form if it would lose data. Show field paths and focus the first problem.

Render untrusted output as text. Provide raw JSON, human-readable preview, copy controls, result metadata and a request example using synthetic input and placeholder credentials. Label stale results, clear on ability or identity change, reject late updates and preserve edits on recoverable errors. Stack panels on mobile. Support keyboard operation, visible focus, announced status, reduced motion and both EmDash themes.

## 14 · Debugging a single run

The test runner should answer **where execution stopped and what to fix**. The [Genkit Developer UI](https://genkit.dev/docs/js/devtools/) groups runners by registered component. Its [local observability tools](https://genkit.dev/docs/js/local-observability/) show step timings. Adapt those ideas to a single operation within the existing authenticated admin.

### Before execution

- **Validate input** checks JSON syntax and the locally available input schema without a request. Resolve nested paths such as `items[1].title`, mark invalid fields and preserve the draft. Label any server-only checks as pending. No validation action calls a provider, consumes quota or creates approval.
- Registry lookup, permissions, defaults, `canExecute` and schema checks still run on the server for each invocation. A browser pass is never proof of permission or model access.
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

## 15 · Shared AI for another plugin

**Release test.** A developer installs a separately packaged native FAQ plugin. Its own EmDash admin page can request FAQs using Studio's approved model. The developer supplies the ability and the review UI. Studio owns model configuration, credentials, validation and invocation policy. Changing the approved model in Studio changes the next reviewed run without rebuilding the FAQ plugin.

### Registration and use

1. Package the `writing` example from sections 07 and 10 as a standalone dependency with a server-only `/studio` export. The host registers that export in its existing Studio instance exactly once. A second package may consume the same named operation. Duplicate registration fails.
2. The FAQ plugin's [native admin page](https://docs.emdashcms.com/plugins/creating-native-plugins/react-admin/) imports a small `emdash-studio/client` entrypoint. Use a type-only reference to the server definition. No runtime import of the extension, provider, settings module or Cloudflare SDK enters the browser.
3. Use the same registered Playground review and live routes as Studio. This requires the ability's explicit Playground opt-in. Require a deliberate review and confirmation. Use returned text as a proposal. Never fall back to the immediately executable programmatic POST.

```ts
import { bindAbility } from "emdash-studio/client"
import type { faq } from "@example/writing-tools/studio"

const generate = bindAbility<typeof faq>("writing/generate-faq", {
  protocolVersion: 1, contractVersion: 1
})

// Request the review on one click and display the current response.
const review = await generate.review({ content: readContent() })

// A later click reads the field again, including unsaved edits.
async function confirmRun() {
  const content = readContent()
  const { result } = await generate.runReviewed(review, { content })
  return result.items
}
```

Wire every edit to `generate.invalidate()` and clear the visible review. The full example must implement section 16, including late responses. The client uses same-origin `apiFetch`. Neither a provider key nor MCP consent is needed.

### Trust boundary

EmDash authenticates the person. Plugin names cannot grant access. No shared token, generic prompt endpoint or cross-plugin settings read. Disabling the consumer UI may leave the ability registered. Remove its host registration and rebuild to withdraw it.

## 16 · Reviewed execution and access

### Version agreement

`bindAbility` creates one handle per form. Type-only imports disappear at runtime. Require an exact match on registered name, client `protocolVersion` and ability `contractVersion`. Publish these and `extensionVersion` in the catalog, review and live result metadata. Increment the contract version for incompatible input, result or execution semantics. Increment the protocol version for breaking review or envelope changes. A compatible extension update still invalidates pending reviews.

Check expectations at review and live submission on the server and at each response in the client. Reject missing or mismatched versions with `CLIENT_INCOMPATIBLE` (409 for a server conflict). Require a compatible client or extension. Never retry through the regular route.

### One review per draft

1. Capture a deep copy of the submitted wire input and start a new request generation. On **every** edit, new review, mode, ability or identity change, cancel or unmount, advance the generation, abort pending work and clear confirmation. Ignore earlier successes and errors, even after editing A to B and back to A.
2. Display only a current review. Keep its normalized preview separate from the immutable submitted input. Require `runReviewed(review, currentInput)`. Synchronously compare a fresh read with the submitted copy, including omissions and array order. Ignore object key order. Reject stale or foreign handles locally with `REVIEW_CHANGED`. UI edits are observable only by the client.
3. Consume the handle before awaiting anything. Submit that fresh copy with the review fields once. The server independently normalizes and checks it. Use the same approved configuration for the final check and dispatch. Require new review after any failure. Canceling after dispatch may still cost quota. A comparison key cannot prevent concurrent submissions from independent clients.

### Who can run it

With [EmDash 1.8 roles](https://github.com/emdash-cms/emdash/blob/main/packages/auth/src/rbac.ts), an Editor session can browse locked schemas and run **Count words** (`plugins:read`). Only Admins can open FAQ detail or use **Example, Mock, review or live** (`plugins:manage`), including from another plugin. Lower roles lack catalog access. Apply the same permission to direct and MCP calls. Keep discovery, offline use and live authorization separate internally so a future release can make them independently configurable.

## 17 · EmDash Actions interoperability

[EmDash Actions](https://github.com/bnomei/emdash-actions) already supplies field buttons and a dashboard widget. Its term *provider* means a plugin offering actions. Studio uses *provider* for model inference. Keep the two roles distinct.

**Experimental.** Document an optional adapter design and a compatibility test. Keep field triggers, inline action forms and feedback in Actions. Keep authoring, testing and managed execution in Studio. No Actions dependency, auto-discovery of installed plugins or Actions manifest in the default installation.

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

## 18 · Portable model providers

Register one structured generation provider per installation. Export these types from `emdash-studio/sdk`. The host supplies `extensions` and optional `provider`, `defaultModel`, `allowedModels`, `inspectConnection`, `quota` and `onRun`. Reserve `converter` for section 24. No Cloudflare type enters these contracts.

```ts
type Options = Readonly<Record<string, string | number | boolean>>
type ServiceIdentity = {
  id: string
  name: string
  configRevision: string
  processingNotice: string
  transport: string
  destinationId: string
  adapterVersion: string
  effectiveOptions: Options
}
type ModelInfo = {
  id: string
  label: string
  status: "available" | "unavailable" | "retired"
  structuredOutput: "json-schema" | "none"
  maxOutputTokens?: number
  reasoning?: readonly string[]
  tuning: Options
  executionProfile: ExecutionProfile
  retiresAt?: number
}
type ModelCatalog = {
  models: readonly ModelInfo[]
  completeness: "complete" | "partial" | "stale"
}
type Usage = { inputTokens?: number, outputTokens?: number }
type RequestContext = {
  signal: AbortSignal, runId: string, ability: string, extensionVersion?: string
}

interface StudioProvider extends ServiceIdentity {
  listModels(signal: AbortSignal, preferred?: readonly string[]): Promise<ModelCatalog>
  generateObject(request: RequestContext & {
    model: string
    tuning: Options
    executionProfile: ExecutionProfile
    retiresAt?: number
    instructions: string
    input: Record<string, unknown>
    schema: Record<string, unknown>
  }): Promise<{ value: unknown, usage?: Usage }>
}
```

Require unique IDs. Optional `preferred` IDs guide lookup order only. Static catalogs can be local. Use the exact approved tuning, profile and retirement timestamp from section 34. Omit unknown usage. Zero means measured zero.

### Eligibility

Filter available JSON Schema models by the host allowlist. Require an explicit default or saved choice. Validate tuning. Discovery cannot prove access. Missing or stale evidence cannot authorize a new selection. Partial results verify listed entries only. An unresolved, blocked or retired selection suspends generation. No implicit fallback. Use the same resolver for synthetic tests and production.

## 19 · Conversion, quotas and errors

```ts
type Conversion = { format: "markdown" | "text" }
interface StudioConverter extends ServiceIdentity {
  convert(request: RequestContext & Conversion & {
    html: string
    selector: "article" | "main" | "auto"
  }): Promise<Conversion & { content: string, tokens?: number }>
}

type QuotaRequest = Readonly<{
  runId: string, actorId: string, ability: string, signal: AbortSignal
  surface: "playground" | "http" | "mcp" | "settings"
  operation: "generate" | "convert" | "test"
  serviceId: string, destinationId: string, model?: string
}>
type QuotaPolicy = (request: QuotaRequest) => Promise<
  { allow: true } | { allow: false, retryAfterSeconds?: number }
>

type ProviderError =
  | { code: "RATE_LIMITED", retryAfterSeconds?: number }
  | { code: "REFUSED" | "TIMEOUT" | "ABORTED" | "POLICY_DENIED"
      | "PROVIDER_UNAVAILABLE" | "UNSUPPORTED" | "INCOMPLETE"
      | "INVALID_OUTPUT" | "PROVIDER_FAILED" | "MODEL_RETIRED" }
```

**Conversion.** Check the returned format matches the request. Validate section 24’s strict result and size limits. The portable type and fake are required even when the Cloudflare feature is deferred.

**Quota.** If configured, call once per external attempt after authorization, validation and review checks, immediately before dispatch. Include synthetic tests (`studio/model-test`), conversion and all live surfaces. Exclude discovery, review, local and fixture runs. Send no content. A host needing strict limits atomically counts an allowed attempt, including failed or canceled calls. A denial returns 429. Malformed decisions, throws and policy timeouts return 503. Send nothing upstream in these cases. Recheck cancellation, review expiry and configuration after waiting. Limit the hook to five seconds within the operation deadline. No automatic retry or refund.

**Errors.** Adapters reject with a `ProviderError`. Map to section 25 and copy only the code and a finite nonnegative integer retry delay when applicable. Map unknown failures to `PROVIDER_FAILED`. Never echo raw response bodies. Quotas limit Studio attempts, with no guarantee about upstream billing.

## 20 · Activation and first paid call

Manage SDK services in **Connections** with `plugins:manage`. Recompute status for each request. A detected service or a past test cannot grant spending authority.

| State | Allowed behavior |
| --- | --- |
| Missing, detected but disabled, or disconnected | Local work only. Block remote requests including discovery and tests. Show host setup or **Connect**. |
| Setup enabled | Allow deliberate metadata discovery and reviewed tests. New models cannot handle ordinary requests. |
| Test passed, awaiting activation | Offer **Activate model** to the testing administrator while evidence is valid. |
| Active | Use only the approved configuration under current permissions, guards, limits and consent. |
| Needs attention | Suspend the affected service on drift or missing prerequisites. Show how to repair it and renew approval. Never fall back. |

### Platform settings

1. Save explicit setup enablement first. A new identity starts disabled. A valid saved selection takes precedence over the host default. Evaluate the active model and candidate independently. A retired model cannot hide or revoke a valid tested replacement. A failed candidate cannot hide a valid active model. Status reads never write.
2. Show the exact synthetic input, instructions, schema, route and potential cost. Require explicit confirmation and the same freshness checks as a live run. Record only outcome, time, testing actor ID and candidate identity including model. A successful structured test proves only that sample. Evidence expires after **24 hours for saving**.
3. Only the testing administrator can activate that candidate with matching current identity. Save approval, non-secret preferences, capabilities, tuning, `executionProfile` and `retiresAt` per installation and service using compare-and-set. Reuse these after a cold start for review without remote discovery. On conflict keep the edit, reload and review. Approval is shared until changed, disabled or revoked. Disabling invalidates outstanding reviews, tests and approval even if re-enabled unchanged.
4. Conversion has separate approval, off by default. Disclose whole-document processing and direct routing. Approval permits authorized private API conversions. Playground still reviews each live run. No generation test is required for conversion.

### Full mode

Support Workers AI only. Preserve the `workers-ai` record, global veto, three task overrides, test and reasoning controls. Start SDK switches off. Test and approve the inherited global default or host default separately. A changed effective model suspends SDK generation. Never write legacy settings through Connections. Do not inherit post tuning or site writing guidance.

Gateway covers SDK model calls and tests only. Label legacy calls separately. A site requiring all inference through Gateway should use platform mode and disable any uncovered paths.

## 21 · Configuration identity and changes

### What Studio can compare

Build a stable, server-owned identity from each service’s declared identity, adapter contract version, transport, effective destination and Gateway options, selected model, capabilities, execution profile, retirement time, tuning, processing notice, `configRevision` and host policy. Adapters report effective Gateway options in `effectiveOptions`. Derive `destinationId` from a non-secret account reference for REST. Require a host alias for opaque bindings. Exclude credentials, transient usage, catalog order and labels. For conversion substitute its route, format support and image controls. Never expose raw account credentials.

- Bind synthetic evidence and saved approval to the candidate identity. Compare it again on save and on every live request. Bind per-run reviews to that identity **plus** the current settings revision and section 11 fields. Changes to unrelated abilities leave model approval intact.
- Detect changes visible in server configuration automatically. Missing identity or a blank notice disables that service. Preserve access to local work. Never substitute the previous approved identity after a failure.
- Pin the approved snapshot through dispatch. If the current revision differs after an asynchronous check, stop. An unchanged Gateway ID cannot attest to its remote configuration.

### What the operator must communicate

The host supplies two fields once for all consumers, a unique, non-secret `configRevision` per service and a plain-language `processingNotice` covering destination, retention, retries, exports and possible charges. Studio has no Cloudflare control-plane access. Changes to opaque binding targets, account, region, host quota policy, [Gateway retries](https://developers.cloudflare.com/ai-gateway/configuration/manage-gateway/), logging, retention, exports, billing, policy, routing or hidden adapter behavior require a **new revision**, even if the ID and wording are unchanged. Rotating a credential with identical destination, scope and processing needs no bump.

1. Pause affected SDK traffic across deployments and drain active requests before changing remote behavior. On unexpected drift suspend use immediately.
2. Change the external settings, advance the revision and correct the notice. Use a fresh revision even on rollback. Verify the remote state after propagation. [Gateway policy changes](https://developers.cloudflare.com/ai-gateway/features/policies/#limitations) can take up to 15 minutes.
3. Deploy the updated host settings everywhere. Re-enable for a reviewed synthetic test and fresh approval, or renew conversion consent. Resume calls only for the approved identity. Keep unsupported routes disabled.

## 22 · Workers AI transports

Cloudflare is the first production provider. A host explicitly chooses a binding or REST. A missing binding never authorizes an automatic switch to credentials, and a missing REST token never selects another environment.

| Concern | Worker host | Node or local host |
| --- | --- | --- |
| Connection | Resolve the host’s AI binding per request. Supply `destinationId` and section 21 declarations. | Supply `accountId`, `apiToken` and section 21 declarations server-side. No secrets in descriptors, admin or settings. |
| Inference | Invoke `AI.run` with the approved model and compatible request options. | POST to the fixed Cloudflare account API under `/ai/run/{model}`. Encode path segments, reject redirects and unwrap `success` and `result`. |
| Discovery | Use binding model search. If `schema` is absent, explicit discovery can fetch the public `sync-input.json` by slug without credentials or content. | Use the account model search and schema endpoints. Distinguish denied discovery from denied inference. |
| Gateway | Optional, explicitly named binding path in section 23. | Direct Workers AI in Release 1. Reject Gateway configuration here before sending input. |

### Structured generation

Follow section 34. Only explicit discovery or selection fetches metadata. Check at most 12 schemas, four at a time. Prioritize selected, active and pending models before host preferences. Label partial or stale results. Suspend an affected approval if refreshed evidence contradicts it. Allow only supported first-party Workers AI inference models for tests and runs. Reject retired entries, third-party destinations and `dynamic/` routes before dispatch, including after quota waits. Display paid-access notices when supplied. Never infer account access from a catalog listing.

Adapt schema format, reasoning parameters and token controls to the selected model. Use a provider-safe schema name. Do not invent a token cap. Reject requirements the adapter cannot express. Normalize original and chat-completion envelopes, including incomplete output, refusal, invalid JSON and valid JSON with the wrong structure.

[Workers AI JSON Mode](https://developers.cloudflare.com/workers-ai/features/json-mode/) can fail to meet a requested schema and currently lacks streaming support. Wait for a complete result. Keep the UI responsive with elapsed time and cancellation. Expose sanitized reasons and suggest a corrective action.

### Development isolation

Keep Lakefront's `remoteBindings: false`. Only explicit REST opt-in may use development variables. A local live request can consume quota. Offline examples must pass with networking disabled. Verify both [Worker bindings](https://developers.cloudflare.com/workers-ai/configuration/bindings/) and the [REST transport](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) independently.

## 23 · AI Gateway and observability

**Opt-in for Worker binding inference.** The host supplies an existing, non-default Gateway ID in the same account. No resource provisioning, provider-key administration or Cloudflare control-plane token is required in Studio. Direct mode omits the Gateway option entirely. When Gateway is selected, any routing failure stops the request. Never fall back to a direct call.

### Request policy

- Require an explicit, nonempty ID other than `default` to avoid accidental provisioning. Use the [binding's Gateway options](https://developers.cloudflare.com/ai-gateway/usage/worker-binding-methods/) with `skipCache: true` and `collectLog: false`. Keep caching and raw prompt capture out of the Playground.
- Require the host setup guide to cover [Gateway retries and billing](https://developers.cloudflare.com/ai-gateway/configuration/manage-gateway/). Recommend a dedicated gateway with automatic retries off. Show one Studio attempt. Never promise exactly one billable upstream attempt.
- A host can opt into sending flat, server-derived [custom metadata](https://developers.cloudflare.com/ai-gateway/observability/custom-metadata/) limited to extension ID, ability, version and environment. No user text, identifiers for individuals, site URLs or credentials. Authorization never relies on these tags.
- Explain [logging boundaries](https://developers.cloudflare.com/ai-gateway/observability/logging/) at setup. Gateway normally collects logs. Unified Billing and x402 retain metadata despite the request setting. Logpush is configured separately. Require the operator to check exports. No promise of zero upstream retention or per-ability analytics when logging is disabled.

Cloudflare administrators can apply [Gateway policies](https://developers.cloudflare.com/ai-gateway/features/policies/) for model access and estimated budgets. Map a policy rejection to a clear error. Studio never silently chooses a cheaper model. Concurrent requests can exceed budgets. Some policy evaluation failures allow traffic. Use the host quota policy for strict invocation limits.

### Diagnostics without prompt history

The host may supply `onRun(event)` to receive a redacted, request-scoped completion record. Allow only run ID, extension, ability, version, mode, provider ID, model ID, duration, outcome, stable error code and reported token counts. Never include bodies, headers, stack traces or arbitrary exception messages.

Expose the event to [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) only by explicit host configuration. Keep existing host observability intact. Studio maintains no execution database. Copying a result is a user action. No dashboard management, fallback chains or traffic splitting in Release 1.

## 24 · Conditional Markdown conversion

**Ship only after R1-09 passes on binding and REST.** Otherwise defer the entire Cloudflare extension. Omit its exports, live controls, routes and support claims. Keep the portable contract and offline tests.

If verified, register `documents/preview-html` via `markdownExtension` from `emdash-studio/cloudflare` with a separately configured converter. Require `plugins:manage`, conversion approval and a fresh Playground review for interactive use. The private POST explicitly requests conversion. Keep MCP disabled.

### Input and result

```json
{
  "html": "<main><article><h1>Museum hours</h1><p>Noon</p></article></main>",
  "selector": "article",
  "format": "markdown"
}
```

Accept 1–32,000 characters of nonblank pasted HTML within the byte limit. Selector is `article`, `main` or `auto` (default, omit the selector upstream). Format is `markdown` (default) or `text`. Return only `format`, `content` mapped from `data` and optionally `tokens` as a nonnegative integer estimate. Empty results should suggest a different selector. Never retry silently.

### Execution

1. Disclose in Playground and the API guide that Cloudflare receives the **whole document**. Its [HTML processing](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/how-it-works/) can read metadata, JSON-LD and `<base>` before filtering. Never promise selected text alone. Supply no base URL.
2. Submit one `text/html` Blob named `source.html` via [binding](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/usage/binding/) or [multipart REST](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/usage/rest-api/) at `/ai/tomarkdown`. Map selector and format per the [options reference](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/conversion-options/). Installed types also expose `html.images.convert` and `html.images.convertOGImage`. Require both false and verify the effect independently on each path.
3. Accept one binding result or exactly one REST item. Reject `format: "error"` even on HTTP 200. Offer text, JSON and Copy only. Never render links or images.

Conversion uses a direct route outside Gateway. Disable it on Gateway-only sites. No Studio URL fetch, upload UI, crawling, CMS writes, indexing or follow-on inference.

## 25 · Failure and data handling

| Condition | Public response or UI action |
| --- | --- |
| Malformed or invalid input | HTTP 400. Identify a safe field path, keep the edit, make no external call. |
| Authentication or permission lost | Host 401/403 or equivalent. Clear private data, examples and pending responses. Ask the user to sign in or check access. |
| Unknown operation or ineligible surface | 404. No generic dispatch fallback. |
| Stale review, incompatible client or settings conflict | 409. Show what changed, refresh and require a new decision. |
| `MODEL_RETIRED` | 410. Invalidate affected approval. Show the model and prompt for a replacement. Never retry automatically. |
| Request exceeds byte limit | 413. Explain the limit. Never truncate client data. |
| `RATE_LIMITED` or host quota denial | 429. Show a safe retry time when known. Retrying is deliberate. |
| `PROVIDER_FAILED`, `REFUSED`, `INCOMPLETE`, `INVALID_OUTPUT` | 502. Identify the failed stage. Show no partial payload. |
| `PROVIDER_UNAVAILABLE`, `UNSUPPORTED`, quota check failure | 503. Keep local tools available. Use 403 for `POLICY_DENIED` or explicit disablement. |
| `ABORTED` or `TIMEOUT` | 408 for an aborted run if still connected, 504 for timeout. Announce uncertain upstream completion and possible quota use. |
| Unexpected extension error | 500 with a generic message and run ID where available. |

Use stable Studio codes inside the host error envelope. Preserve host authentication, validation and transport codes. Parse error details before helpers discard them. Treat provider credentials rejected upstream as a setup issue, never as an expired EmDash login.

### Isolation rules

Catch provider and extension failures before the host logs unhandled exceptions. Keep raw responses, credentials and user input out of logs and error details. Report field paths and issue types without values. Do not place draft text in URLs, browser storage, shared caches, analytics tags or application settings.

Keep input, results and per-run review keys in memory only. Clear on exit, identity change or permission loss. Persist only non-secret settings, service approvals, bounded test records and existing host audit data. Example fixtures contain fictional public data. Settings writes require permission and revision checks.

The release adds no direct D1 tables or R2 objects. Use EmDash plugin settings and KV on both hosts. Leave existing Worker bindings, search indexing, content revisions, scheduled jobs and sandbox limits unchanged.

## 26 · Migration and verification

### Preserve the existing installation

The current [registry](../../../plugins/emdash-studio/registry.mjs) compiles private routes and optional tools at startup. Preserve `registerAbilities`, `createAbilityRegistry`, the full plugin's public exports, all nine built-in operations and its six default MCP definitions. No new tools are silently enabled. Gate the new Playground on explicit SDK registration in full mode.

Isolate the [existing admin](../../../plugins/emdash-studio/admin.jsx) theme, post and legacy catalog loading from onboarding. Resolve custom ability routes from registered metadata, never by prepending `studio/`. Keep the full [model settings](../../../plugins/emdash-studio/ai-preferences.mjs) and [Lakefront adapter](../../../src/lib/model-studio.ts) compatible. Preserve original AI controls, disabled state, site intelligence grants, editorial review and theme confirmations. Existing sites need no data migration.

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

## 27 · Integration evidence

| ID | Test and expected outcome |
| --- | --- |
| R1-07 | Run identical synthetic generation through controlled binding and REST transports. Cover direct and chat envelopes, tuning, abort, invalid JSON, truncation, 429, timeout and provider refusal. Verify one Studio attempt. Compare request bodies across cold starts with metadata disabled. Cover scheduled retirement, upstream 410/5028 and a late failure after changing models. |
| R1-08 | Inspect Gateway options and emitted metadata. Demonstrate no cache reuse, no direct fallback on denial, no secret exposure, and no prompt or response bodies in Studio diagnostics. Confirm unsupported Gateway plus REST configuration fails before transport. |
| R1-09 | **Conditional.** Verify both conversion transports with synthetic HTML and authorized live checks. Prove embedded and Open Graph image suppression, whole-document consent, direct routing, selector behavior, bad format, size limits and item failures. No follow-on requests or writes. Missing proof defers Markdown. |
| R1-10 | Upgrade and revert Lakefront against disposable data. Preserve saved settings, site-specific panels, plugin consent, existing route payloads and public rendering. Verify no unsolicited request on page load. |
| R1-11 | With an authorized test account, run synthetic binding and REST generation and a named Gateway policy check. Record capability, outcome, date and sanitized IDs. Mark unverified features explicitly. Mocks alone cannot substantiate live compatibility. |
| R1-12 | Verify installed credentials alone enable no paid call. Test SDK enablement, failed and expired synthetic checks, save conflicts, a changed model, revoked access, disablement and reapproval across two administrators. Old test evidence fails after re-enabling unchanged settings. |
| R1-13 | A reader sees locked schemas but no examples or review details. Use a fake converter to verify that direct calls require prior enablement and Playground requires whole-input review. Confirm names and destinations of legacy and SDK calls separately. |

### Example of a successful HTTP check

Send `{"text":"Hello from Model Studio"}` to `POST /_emdash/api/plugins/model-studio/abilities/writing/count-words/run` with `Content-Type: application/json` and the authorization described in section 12. Expect HTTP 200.

```json
{"success":true,"data":{"ok":true,"result":{"words":4}}}
```

Repeat with `{"text":3}` and expect HTTP 400 without calling the handler. A Playground call uses its own envelope. The copyable API example must always target the regular route.

## 28 · Independent developer checks

The priority is a shared AI service that works from another developer's plugin. The example runs first against controlled responses on both clean hosts. Sections 27 and 30 identify the trials that require separately authorized live connections.

| ID | Test and expected outcome |
| --- | --- |
| R1-14 | Install the separately packed FAQ admin plugin and writing extension. Review and run from the plugin with MCP disabled. Match the standalone Playground result using a controlled provider. Verify exactly one Studio provider call after confirmation and no credentials, provider code or server-side imports in the browser bundle. |
| R1-15 | Change the approved default or provider configuration revision between review and execution. Require fresh approval in both clients, even with an unchanged provider ID. Check missing Studio, disabled services, denied user and pre-dispatch cancellation without a paid call. Removing the host extension withdraws its routes. |
| R1-16 | Load a test link and validate nested JSON locally. Verify zero network activity from validation, distinct input, execution and output failures, no fabricated timings and no retained input on exit. A forced server rejection still wins after local validation succeeds. |
| R1-17 | In the optional Actions experiment, submit “Hello from Model Studio” from the dashboard. Expect “4 words” and the unchanged Studio response in section 27. Check malformed and unauthorized submissions, no other exposed abilities, no writes or outbound calls, and normal startup with Actions absent. |

R1-14 through R1-16 are required. A skipped or failed R1-17 precludes interoperability claims. The adapter stays experimental.

### How to describe the product

**Model Studio gives EmDash developers a shared way to build, test and expose AI capabilities.** Show a developer using the same ability from Playground and another plugin, under one approved model policy. Demonstrate both offline tests and a reviewed live call. Let EmDash supply [private routes and MCP access](https://docs.emdashcms.com/plugins/creating-plugins/api-routes/).

Keep comparisons specific to the documented behaviors and versions reviewed. Registry coverage is time-sensitive. An undocumented feature remains unknown. Avoid claims of exclusivity or tested compatibility without evidence.

## 29 · Contract and adoption checks

### Evidence for the public SDK

| ID | Test and expected outcome |
| --- | --- |
| R1-18 | In both clients review A, edit to B and confirm. Send neither document to the provider. Repeat with A → B → A, a late review, overlapping requests, in-place nested edits and cancellation. Bypass the UI and submit valid B with A’s key. Expect 409 and zero external attempts. Double-click a fresh confirmation of B. Expect one call. |
| R1-19 | Alter model, route or notice, then change only the operator revision with the same Gateway ID. Reject old synthetic evidence, saves, approvals and pending reviews. Repeat after rollback and while quota is pending. Change only the execution profile. Cross a scheduled retirement during the wait. Prove unchanged remote identifiers alone cannot detect a dashboard edit. |
| R1-20 | Compare input and output schemas, defaults, parsed values and results across the catalog, Form, JSON, test harness, HTTP, consent, MCP discovery and actual invocation. With only `html` supplied, expect `auto` and `markdown`. Exercise omissions, nested arrays, false, zero, output defaults and invalid unknown keys at every depth. Reject unstable defaults at registration. Change a captured value from 0 to 60 after registration and mutate a returned object. Confirm every existing surface keeps the original values. |
| R1-21 | An independent fake passes the provider suite offline without credentials. Verify optional inspection and sanitized diagnostics. Test a fake converter. Assert one content-free quota check per live attempt including tests, none for offline work. Denial returns 429, timeout or throw returns 503, all with zero dispatch. |
| R1-22 | Exercise Admin, Editor and Author sessions, HTTP token scopes, MCP consent and role changes. Confirm Editor local access and denial of all FAQ modes. Missing or incompatible client and ability versions cannot approve or dispatch. |
| R1-23 | Meet the independent under-30-minute integration target in section 31. Test a new feature separately from the packaged FAQ demonstration. |

### Provider conformance

Export `runProviderConformance(makeCase)` and the scenario types from `emdash-studio/testing`. For each published synthetic case the independent factory returns `{provider, calls}` with a fresh `StudioProvider` and an initially empty call recorder. Report failures by scenario and fail CI. Cover catalog eligibility, identity changes, successful structured output, absent usage, invalid values, each typed error, unknown failures and aborts. Require zero dispatch on blocked calls and one on permitted attempts.

Use only packed public exports. No Studio mock implementation or private fixtures. Keep `createTestStudio` fixture-only.

## 30 · Onboarding release checks

| ID | Test and expected outcome |
| --- | --- |
| R1-24 | Start fresh on Node and Workers. Exercise Local, Cloudflare and Advanced. Dismiss, reopen and change views. Verify no activation or provider traffic on page load, local work, recheck or navigation, even with credentials present. Prior sites retain their settings. |
| R1-25 | Detect absent, aliased, partial, changed and unusable bindings, incomplete REST credentials, Search alone, conditional conversion and a required Gateway. A method stub cannot count as a passing test. A missing required Gateway blocks activation and direct fallback. Replace A with B on the same transport. Neither cached rows, stale fallbacks, late results nor capability lookups may cross over. Repeat for each identity field. Verify redaction and no secret enumeration. |
| R1-26 | Resume before and after testing. Reuse a persisted profile after a cold start without discovery. Reject malformed profiles. Exercise expiry, failed replacement, concurrent edits and lost access. Retire A after testing B. Activate B on a cold start without another test. Repeat with B retired and A still usable. Refuse Editor access to Connections. Disable, disconnect and reconnect. Old reviews and test evidence must fail on every affected surface. Host resources and unrelated services remain intact. |
| R1-27 | An independent EmDash developer connects Workers AI, activates a model and completes a live generation in **under five minutes** using the protocol below. |

### R1-27 · First live result

**Starting point.** Use a running EmDash Worker with the published Studio starter and writing extension installed. Provide an Admin session, an authorized test account with quota, deployment access and the public guide. Start in Local with SDK services disabled. The host supplies its destination alias, policy revision and notice during installation. Begin without an AI binding, saved model, prior test, approval or prepared result.

**Clock.** Start at first opening Studio. Include adding the missing AI binding, deployment, detection, discovery, model selection, reviewed synthetic test, activation and a separately confirmed Playground run of **Generate FAQs**. Stop when two validated FAQs from the fictional example are visible. Require less than 300 elapsed seconds, including waits, corrections and retries. A mock, activation badge or synthetic test alone cannot pass.

**Evidence.** Report **total elapsed**, **active developer time** and **waiting time**. Partition elapsed time without double counting. Split waits into deployment, other infrastructure and inference. Count overlapping work as active. Only total elapsed determines pass. Record step timestamps, versions, outcomes and inference attempts (two on a clean pass). Keep failures. Report a separate prebound trial. Initial site provisioning and Studio installation precede both clocks.

## 31 · Release sequence and success

Each milestone ends in an independent demonstration. Use synthetic data throughout. Controlled providers prove the workflow. R1-11 and R1-27 require live evidence.

| Milestone | Demonstration |
| --- | --- |
| 1. Foundation | An external extension registers Count words against the portable SDK. Exercise schema parity, unknown keys, permissions and output validation through the test harness, private HTTP and opt-in MCP. |
| 2. Developer experience | Start locally, try the Playground, recover from a mock failure and reopen Connections. Demonstrate detection without provider traffic. |
| 3. Shared platform | Install the independent FAQ plugin. Reject stale approvals and confirm a fresh run. Open the internal SDK review. |
| 4. Cloudflare | Connect binding and REST hosts separately. Verify a named Gateway, Advanced controls, reapproval and disconnection. |
| 5. Distribution | Install the packed artifact on both clean hosts, rehearse Lakefront rollback and complete all three timed trials with the published guides. |
| 6. Optional integrations | Verify Markdown on both transports or defer it. Evaluate the local Actions adapter separately. Neither experiment holds up milestones 1–5. |

### SDK contract freeze

The milestone 3 review stayed open through the adapter tests, clean installs and final code review. The R1 baseline is [`8e62f43`](https://github.com/henryperkins/my-wordpress-site/tree/8e62f43bdbe583fa2dea3bd1d96d610222d9a403/plugins/emdash-studio). Preserve the packaged declarations, protocol 1 and the documented behavior of each entrypoint. Breaking changes reopen review. Live transport and onboarding results remain separate release requirements.

### Three independent clocks

**R1-02 · First local success, ≤10 minutes.** Start with an EmDash site already running, before installing Studio. Stop when Count words returns four in Playground. Include setup and restart time.

**R1-27 · First live result, <5 minutes.** Follow section 30 from a running Worker with Studio installed through the first validated live FAQ result.

**R1-23 · First original AI feature, <30 minutes.** Give an independent EmDash developer their own working native plugin, an Admin session and an installed Studio with an approved controlled provider. Start when they receive the public docs and a feature brief, such as extracting event details. They must define and register a new typed operation, add review and confirmation to their plugin, then display a validated result using the existing configuration. Stop at that result. Include builds and restarts. No prepared FAQ solution, new credentials or provider setup.

Record elapsed time, environment, versions, errors and assistance without capturing source text. Require an unassisted pass for each. Failed attempts guide documentation fixes and a fresh independent trial. Prepared examples cannot satisfy R1-23.

## 32 · Distribution and handoff

See the [platform guide](../../../plugins/emdash-studio/PLATFORM.md) for installation and recovery. Review the [verification record](../plans/2026-12-26-model-studio-release-1-verification.md) for outstanding release checks.

### Two installation checks

**Node.** Build a clean Astro and EmDash project with no Cloudflare package or environment variables supplied by the site. Install the artifact, register the writing extension and verify local and mock results. Confirm that enabling the REST adapter requires an explicit runtime change. Use controlled test responses before testing a real connection.

**Workers.** Use the same artifact. Ship an entrypoint that resolves the binding per request. Accept `undefined` before setup and keep Local functional. The operator provides the actual processing notice and revision once.

```ts
const cloudflare = createWorkersAI({
  binding: () => env.AI, destinationId: "primary-ai",
  configRevision: "2026-12-26.1",
  processingNotice: hostProcessingNotice
})
return createStudio(options, {
  extensions: [writing],
  provider: cloudflare.provider,
  inspectConnection: cloudflare.inspectConnection
})
```

Import the factory from `emdash-studio/cloudflare`. For a required Gateway add `gateway: { id }` and update the notice and revision. Reject empty IDs. REST takes `{accountId, apiToken, configRevision, processingNotice}` and rejects `gateway`. Conversion, if shipped, requires a separate direct converter declaration and notice.

### Distribution checklist

- Start with EmDash 1.8, Astro 7.4.14 and Node 24. Verify React, Lingui and Kumo peers. Publish a tested matrix.
- Audit [package exports and files](../../../plugins/emdash-studio/package.json). Include `site-intelligence-reviews.jsx` and all new modules, styles and declarations. Test the archive outside the workspace.
- Ship quick starts for all setup modes, connection troubleshooting, external examples, SDK and error reference, provider suite, privacy, policy, migration and rollback guides, changelog, package identity and approved license. Use semantic versioning.
- On Node 24 with pinned pnpm, run `pnpm typecheck`, `pnpm test`, `node --test plugins/emdash-studio/tests/*.test.mjs`, `pnpm build` and `pnpm test:browser` with populated local data. Check both clean admin builds.

**Release decision.** Require R1-01–08, R1-10–16 and R1-18–27. R1-09 gates Markdown alone. R1-17 gates only an Actions compatibility claim. Record every outcome or gap. Retain the previous package and configuration. This design authorizes no publication, push, deployment or credential changes.
## 33 · Connection inspection contract

Expose these types from `emdash-studio/sdk`. The host may pass an adapter’s synchronous, server-only `inspectConnection` to `createStudio`. This hook must never make a network request. The provider contract and all normal approval checks still apply.

```ts
type ConnectionStatus =
  | "detected" | "missing" | "incomplete" | "unknown" | "unsupported"

interface ConnectionInspection {
  transport: string
  services: readonly {
    id: string
    status: ConnectionStatus
    reason?: string
  }[]
}
type InspectConnection = () => ConnectionInspection
```

### Third-party adapters

Report one row with the configured provider ID and optional rows for declared capabilities. Use short, stable public identifiers. No raw environment, functions, account IDs, routes, tokens or exception messages enter the report. An omitted or `undefined` hook shows **Unknown** with **Inspection unavailable**. An administrator can still explicitly test a fully configured provider. Absence of the hook proves neither availability nor failure. An installation without a provider remains local.

### Safe results

- Trust only the host’s allowlisted transport and service IDs. Strip extra fields. Use a closed set of reason codes and map each to Studio-owned copy. Drop unknown reasons. Never interpolate a provider string into diagnostic text.
- Fail closed when a supplied hook is invalid, returns a promise, throws, omits its required service, returns duplicates, reports the wrong transport or produces invalid data. Mark the affected connection unknown. Contain rejected promises without logging their contents. Missing required capabilities prevent testing and dispatch. Keep optional services independent.
- Recheck prerequisites before dispatch. A changed binding may not be visible as a changed destination, so retain the operator revision requirement from section 21. No automatic model lookup, test, activation or fallback.

R1-21 and R1-25 must include a provider without inspection, one with a malformed report and an injected secret in a reason. The browser and run events must contain no secret.

## 34 · Catalog and model lifecycle

**Isolation.** Scope cached listings, failed refreshes, schema lookups and unlisted-model profiles to the plugin instance, current source, transport, destination, adapter version, configuration revision and route options. Replace the whole cache on identity change. An older request may finish only for its original caller. A late unlisted lookup cannot replace the current cache. A failed lookup for B must never reveal A’s records. Reuse across equivalent wrappers requires a trusted stable origin. [Worker isolates may survive a binding change](https://developers.cloudflare.com/workers/runtime-apis/bindings/#making-changes-to-bindings).

### Approved execution profile

```ts
type JsonValue = null | boolean | number | string |
  readonly JsonValue[] | { readonly [key: string]: JsonValue }
type ExecutionProfile = Readonly<Record<string, JsonValue>>
```

The adapter supplies a bounded, non-secret JSON object, possibly empty. Exclude functions, non-finite numbers, raw schemas, prompts and credentials. The core validates serialization and compares the canonical value with the approval. Adapters own the schema and validate their version before dispatch. Missing, corrupt or incompatible profiles require fresh testing.

Persist the exact tested profile with the model. Cloudflare keeps token field choice, JSON Schema wrapper, reasoning and toggle semantics, supported controls, ranges and defaults. A cold runtime must produce the same request for the same input with **zero discovery calls**. Store no binding or provider instance.

### Retirement

Preserve optional `retiresAt` as UTC epoch milliseconds. Re-evaluate [known dates](https://developers.cloudflare.com/changelog/post/2026-11-05-planned-model-deprecations/) on cached reads, review, test, activation and each live request, including after waits immediately before dispatch. If model search announces a cutoff while schema lookup fails, retain the date and mark the model unavailable even in a partial listing. At or beyond the cutoff return `MODEL_RETIRED` and invalidate matching approval and test evidence.

Map an authoritative [Workers AI 410 or error 5028](https://developers.cloudflare.com/workers-ai/platform/errors/) to the same outcome. Use the request’s own response. Follow the affected grants across promotion, preserving newer grants and unrelated replacements. Check approved and candidate models independently so a tested replacement remains usable. Persist the invalidation, stop retries and require deliberate selection, testing and approval of an eligible model. Ordinary timeouts, permission errors and 404s cannot establish retirement.
