# Model Studio · Release 3

**Extensions & Integrations** · Product and technical scope · 27 December 2026 · Draft 1 for review

**Connect AI once. Use it from the EmDash plugins where people already work.**

A site developer registers an extension that bundles abilities and workflows. A native plugin can offer an action inside the editor. A sandboxed plugin can supply data, receive an approved result and use it in its own code. The administrator chooses the actions editors can run. The host limits usage. Neither consumer needs a model key.

## 01 · Release decision

The release succeeds when **two independently packaged plugins use the same approved FAQ action**. The native example runs in an editor panel. The sandboxed example runs through a user interaction hosted by Studio. Both work with examples before an AI connection exists. Demonstrate both with real, reviewed generation on a separately authorized test site before recommending release.

| Person | What changes |
| --- | --- |
| Extension author | Describe abilities, workflows, examples and dependencies in one versioned export. Test the export outside Lakefront. |
| Plugin developer | Reuse a small typed client and a native React panel, or implement two private JSON routes in a sandboxed plugin. |
| Site developer | Install trusted code, declare the allowed operations and set a quota. Keep the existing EmDash and Cloudflare configuration. |
| Administrator | Inspect what contributed each feature, test it and enable or revoke particular reviewed actions for editors. |
| Editor | Review exactly what will go to the model, see the result and decide whether to share it with the named plugin. No connection management or background runs. |

**Decisions from the scope discussion.** Support both plugin formats in this release. Keep Cloudflare first and the core portable. Let administrators grant specific reviewed AI actions to editors within a host-set quota. Keep background execution and model management administrator-only. Use Cloudflare’s Agents SDK for future agent work.

**Design recommendations to review.** Studio hosts the sandbox interaction. Authorize one model attempt per confirmation, with an editor allowance shared across integrations, and a direct Workers AI binding for the first qualified live path. Require a real sandboxed bundle in both runners. The example returns suggestions for inspection and copying. Saving, patching and publishing content are outside this release.

## 02 · The example people can try

**Why support both formats?** A native plugin can add controls directly to a site’s editing experience. A sandboxed plugin lets a developer distribute a feature under EmDash’s isolation rules. In both cases the site controls the AI connection and the user controls the data sent. The second example proves an independently built plugin can use the generated answer while remaining isolated.

The museum opens at noon and admission is five dollars. An event plugin already has those details. Its author wants a visitor FAQ and can reuse the site’s model settings, consent flow and validation.

### In a native editor panel

1. A developer installs the native panel and registers the shared extension. The panel appears only on a configured collection. It can import a supported text field or accept manually entered text.
2. An editor opens a post. Opening the panel reads no unsaved text. **Use current text** copies only the mapped field into the visible input. The editor can also type text directly.
3. **Count words** runs locally for a permitted editor. An administrator can use **Try example** in either integration before connecting AI. It uses the bundled museum sample and a fixed reply. An editor needs an active action grant to try the model example or share its output. Label the example so a sample never appears to answer the current draft.
4. With an active grant, **Review request** shows the actual normalized input, destination and allowance. **Generate FAQs** authorizes one attempt. The editor can copy each answer. The draft stays unchanged.
5. An administrator can also test the entire conditional FAQ workflow from the same native package using the embedded workflow preview. Its stored runs remain in the existing Workflow Playground.

### With a sandboxed event plugin

1. Open **Model Studio → Extensions → Event guide → Draft visitor FAQs**. Studio explains that Event guide supplies the event details and can format the answers. Before any request to the plugin, Studio shows what EmDash will disclose about the signed-in user (section 10).
2. Choose **Load event details**. EmDash runs the event plugin in its sandbox. The plugin supplies plain text from a bundled fictional event. Studio displays it for inspection. There is no model request yet.
3. Choose the offline example or review a live generation. For the example, the input is `The museum opens at noon. Entry costs five dollars.` The result contains two question and answer pairs about time and price.
4. Studio displays the result first. **Share two FAQs with Event guide** previews the exact fields and recipient. **Keep in Studio** ends the interaction without returning any result to the sandbox.
5. On sharing, Studio adds the approved pairs to the event reference. The plugin formats a visitor handout and returns it for Studio to show. Its output must depend on the supplied answers. Changing an answer in a controlled test changes the handout. No extra copy is saved by either example.

The native and sandboxed paths share a single `writing/generate-faq` call. Administrators test the multi-step version separately. The sandboxed plugin **consumes** a result. It supplies no privileged handler, model instructions, React code or workflow definition. There is no background callback. Closing the page loses the transient exchange. An existing provider’s own processing or logging rules still apply.

```text
Draft visitor FAQs                              Event guide

From Event guide
The museum opens at noon. Entry costs five dollars.

Review request        Try example

After generation
2 FAQs ready          Not yet shared with Event guide
Keep in Studio        Share two FAQs with Event guide
```

## 03 · Approaches and tradeoffs

| Approach | Benefit | Cost and decision |
| --- | --- | --- |
| Only native npm packages | Smallest change. Native React can use the existing Studio clients. | Leaves registry-format developers without a working consumer. Insufficient for R3. |
| **Native extensions plus a Studio-hosted exchange** | Reuses two independently authenticated EmDash plugin routes and the existing browser session. Works with the stock sandbox. | Requires the user to open Studio for sandbox use. Recommended first release. |
| Start and finish in the sandbox’s Block Kit page | Keeps the user in the originating product. | Requires a supported handoff, ownership, expiry, recovery and cross-page coordination. Defer saved handoffs. |
| Direct service calls from sandbox code | Supports hooks, scheduled jobs and fully custom flows. | Requires a trusted caller identity, delegation and a supported service boundary absent from the installed sandbox context. Defer. |

EmDash 1.8 provides a [native React extension surface](https://docs.emdashcms.com/plugins/creating-native-plugins/react-admin/) and [private plugin routes](https://docs.emdashcms.com/plugins/creating-plugins/api-routes/). Its sandbox context provides plugin-scoped services. The installed version exposes no supported private cross-plugin call on that context. [Block Kit](https://docs.emdashcms.com/plugins/creating-plugins/block-kit/) also scopes plugin-page navigation to the current plugin. The trusted Studio UI can use the normal browser route dispatcher for each participant.

**Scope limit.** The host-mediated option requires one registered integration and a person at the screen. It supports no general plugin-to-plugin RPC, bot access or arbitrary network destinations. A developer who needs unsupervised work still uses the R2 administrator-controlled workflow path.

## 04 · Reuse map

| Need | Existing mechanism to keep | R3 responsibility |
| --- | --- | --- |
| Native installation | [EmDash native npm packages](https://docs.emdashcms.com/plugins/creating-native-plugins/distributing/) and explicit site configuration | Recognize an explicitly imported Studio export. Report its dependencies and compatibility. |
| Sandboxed distribution | [EmDash plugin registry](https://docs.emdashcms.com/plugins/registry/), CLI bundles and the host’s configured sandbox loader | Publish an example contract and test an independently built, isolated consumer. |
| Isolation | [EmDash sandbox](https://docs.emdashcms.com/deployment/plugin-sandbox/) using Cloudflare [Dynamic Workers](https://developers.cloudflare.com/dynamic-workers/) or Node with workerd | Reuse the runner and bridge. No custom loader or direct AI binding inside a sandbox. |
| Admin placement | EmDash native pages, panels, `editorDraft` and Block Kit | Export a small accessible runner. Keep Studio’s full Playground, Connections and workflow history in Studio. |
| Authentication and storage | EmDash RBAC, CSRF, route metadata, `ctx.settings` and [versioned plugin storage](https://docs.emdashcms.com/plugins/creating-plugins/storage/) | Enforce narrower action grants, one-use confirmation and the host’s editor allowance. |
| AI | R1 [Connections](../../../plugins/emdash-studio/PLATFORM.md), Workers AI binding, REST and optional AI Gateway | Reuse the active selection, processing notice, structured validation and diagnostics. Qualify new paid actions on a direct binding first. |
| Durable execution | R2 [Cloudflare Workflows and D1](../../../plugins/emdash-studio/WORKFLOWS.md) | Compile extension workflows into the existing registry for HTTP, the Workflow entrypoint and maintenance. Preserve R2 authority. |
| Agents and tools | EmDash opt-in MCP, [Cloudflare Agents SDK](https://developers.cloudflare.com/agents/) and its [MCP client](https://developers.cloudflare.com/agents/tools/mcp/) | Verify a permitted local tool is reusable. Defer agent execution to a later release. |

A native extension runs with full host authority. An administrative switch controls Studio access to a feature. It cannot isolate or unload trusted dependency code. EmDash owns installation, activation and removal of actual plugins. Studio owns its bindings between them.

## 05 · Scope and exclusions

**Required together**

- One extension export, deterministic registration, compatibility diagnostics, explicit workflow trust and old-package regression coverage.
- An Extensions view with developer setup, dependency inspection, action grants and links into existing tools. Keep the three onboarding modes and both Studio installation modes.
- A browser client, a reusable native component, and a non-Lakefront editor panel. A separate sandboxed example must both supply inputs and process a returned result through a real runner.
- A quota-controlled reviewed action for editors, off by default. Include role loss, revocation, concurrent confirmation and ambiguous delivery tests.
- Copyable starter packages, offline test helpers, an independent developer trial per plugin format, Cloudflare qualification and a documented rollback.

**Deferred** — registry-wide automatic discovery, a Studio marketplace, installing code from the admin, sandbox-provided abilities, general service credentials, public endpoints, arbitrary remote callbacks, visual builders, parallel workflow features, scheduled editor tasks, editor model selection, CMS writes, a provider catalog expansion, new retrieval services and a separate Agents SDK. EmDash Actions interoperability and Markdown conversion remain independent of this release.

Do not introduce a required Durable Object, Queue, external database, payment service, custom runner, separate accounts system or second plugin installer. A blank installation and existing R1/R2 registrations must remain useful with none of the R3 integrations configured.

## 06 · Extension authoring and registration

All R3 names below are **proposed interfaces**. They describe the design to implement. The current [SDK](../../../plugins/emdash-studio/sdk.d.mts) groups abilities. The current [workflow compiler](../../../plugins/emdash-studio/workflows.mjs) receives a separate list of definitions and matches exact ability objects against host allowlists. Preserve that safety check.

### One package, one export

Extend `defineExtension` in `emdash-studio/sdk`. An R3 package opts into `integrationVersion: 1`. Keep `id`, `name`, `version` and `abilities`. Add optional `workflows` and `requires`. A workflow-only extension can supply an empty ability list. Keep `defineWorkflow`, `defineAbility` and `defineModelAbility`. The new optional `allowEditorReview: true` belongs only on model definitions. It declares that the author designed this action for possible delegation. The existing `permission: "plugins:manage"` remains mandatory on the definition.

```ts
// Proposed R3 edition of @example/writing-tools/studio
import { defineExtension } from "emdash-studio/sdk"
import { countWords, faq } from "./abilities"
import { faqBrief } from "./faq-brief"

export { countWords, faq, faqBrief }

export default defineExtension({
  integrationVersion: 1,
  id: "writing",
  name: "Writing tools",
  version: "1.1.0",
  abilities: [countWords, faq],
  workflows: [faqBrief]
})
```

The R3 sample keeps `writing/count-words` and `writing/generate-faq` contract 1. It adds the delegation marker to the latter and packages `writing/faq-brief`, version `1.0.0`. That workflow uses the same conditional pattern and fixture as the [R2 FAQ brief](../../../plugins/emdash-studio/examples/briefs/studio.mjs). Keep the original `briefs/faq-brief` identity available for compatibility tests. Never rename an existing workflow in place or transfer an existing run.

### What the site developer configures

```ts
// Proposed server configuration. Reuse this catalog in every entrypoint.
import writing, { countWords, faq } from "@example/writing-tools/studio"
import { createStudio, type StudioServices } from "emdash-studio/platform"

export const catalog = {
  extensions: [writing],
  workflows: { pure: [countWords], models: [faq] },
  integrations: {
    revision: "site-policy-1",
    actions: [{ id: "visitor-faq", ability: faq, editors: true }],
    consumers: [
      {
        pluginId: "event-guide", version: "1.0.0", action: "visitor-faq",
        sources: [{ ref: "museum", label: "Museum hours" }],
        shareFields: ["items"]
      }
    ],
    editorQuota: { callsPerEditorPerDay: 10, maxOutputTokensPerCall: 768 }
  }
} satisfies StudioServices

export function createPlugin() {
  return createStudio({}, catalog)
}
```

This example shows registration and local authoring. The sandbox exchange also needs the host’s read-only installation check. Live use requires the existing approved service and the trusted host checks in sections 11–13. The numbers are an illustrative host policy. There is no permissive default. Register the editor panel under `plugins` and the event bundle under `sandboxed` in EmDash’s configuration. The Studio export does not install either plugin. Neither the example nor installing a package grants an editor access.

**Register once, authorize separately.** The host lists each extension once. It no longer copies its workflow definitions into `workflows.definitions`. The `pure` and `models` references are deliberate trust decisions for workflow execution, independent of reviewing a single integration action. Never infer purity from `kind: "local"`. Preserve the R2 `durable` factory and independent unattended policy. A package cannot set quotas, declare itself trusted, provide the host resolver or grant itself access to another plugin.

## 07 · Resolution, compatibility and failure

**Portable phase.** A pure resolver takes the explicit extension list, legacy workflow options and host allowlists. It returns detached metadata, normalized workflow options and a validated integration index for the host. No file scanning, npm lookup, dynamic imports, networking, route registration, handler execution or Cloudflare globals. The existing [compiler](../../../plugins/emdash-studio/sdk-contracts.mjs) remains the authority for schemas, defaults, fixtures and names. Reuse its compiled snapshot per registry.

1. Validate the known integration version. Check extension IDs, reserved categories and unique namespaces. R3 names follow the existing workflow slug rules and belong to the contributing namespace. Enforce a single catalog name across R3 abilities and workflows. Reject collisions with legacy registrations, routes, tool aliases and the full plugin.
2. Optional `requires: [{ id: "writing", version: "1.1.0" }]` pins exact extension versions. npm handles package dependencies. The resolver checks missing, duplicate, self, conflicting or cyclic dependencies regardless of registration order. Require each external step’s owner as a direct declared dependency. No implicit installation or transitive authority.
3. Combine contributed workflows with optional legacy `workflows.definitions` into a new list. Reject duplicate identities even if a host passed the same object twice. Keep `WorkflowOptions` valid for old callers. Permit the list to be omitted on the new path. Preserve exact object identity for abilities throughout normalization, including cross-package imports. Fail with a useful peer-dependency diagnostic if two copies of a package produce different objects.
4. Match each step to its host-approved object and kind. Preserve the 12-step and three-model limits, conditional execution, guard checks, fixtures and R2 identity. An omitted allowlist never enables a contributed workflow. Fail invalid configuration at build or startup before routes are exposed. A deployment precheck reports the extension, dependency and corrective action without invoking an ability.
5. Validate action IDs and consumer mappings separately. Require an exact registered model object, a unique action ID and at most one host action per model ability. The R3 action contract can operate independently of `playground.enabled` and `mcp`. Never auto-expose an action through MCP or raw integration dispatch. No workflow, handler, action ID or mode comes from a sandbox response.
6. Use the same resolver before [HTTP route installation](../../../plugins/emdash-studio/sdk-routes.mjs), [workflow compilation](../../../plugins/emdash-studio/workflow-routes.mjs), [cold Worker execution and maintenance](../../../plugins/emdash-studio/cloudflare-workflows.mjs), and test harness setup. Compute each catalog once per instance. Compare normalized manifests and workflow identities across fresh instances without requiring object equality between processes.

**Version rules.** Keep ability protocol 1, positive integer ability contract versions and workflow protocol 1. Version the R3 interaction envelope separately. Increment the relevant contract for incompatible wire changes and the extension version for implementation, instructions, schema, guard or dependency changes. A workflow behavior change requires a new workflow version. Include an operator revision for changes that are invisible in metadata. Do not fingerprint executable source text.

**Compatibility.** Legacy calls to `createStudio`, the root plugin’s optional `sdk`, `bindAbility`, `bindWorkflow` and old extension objects retain their contracts and permissions. Empty installations stay empty. Old hosts might ignore extra object fields. The new package declares the supported Studio peer range, and new clients require an explicit version handshake. Missing or incompatible endpoints yield setup guidance. Never fall back to a more permissive route. No implicit migration of an existing grant, approval, workflow record or legacy MCP tool.

## 08 · Extensions in the admin

Add one **Extensions** destination to the existing Studio navigation. It works in the standalone platform and in the full plugin’s embedded Studio area. Link to existing Playground, Workflows, Connections and EmDash plugin management. Do not add a second connection wizard or duplicate EmDash’s activation controls.

```text
Extensions
Writing tools 1.1.0                Native extension
2 abilities · 1 workflow           Test in Playground

Draft visitor FAQs                Reviewed action
Editor access      Off            Review access
Quota              10 per editor each UTC day
AI                 Approved       View connection
Used by            Editor panel, Event guide

Event guide 1.0.0                  Sandboxed consumer
Uses Draft visitor FAQs           Open integration
```

| Condition | Display and recovery |
| --- | --- |
| No registrations | Show a minimal import, host setup steps and how to recheck after restarting. The examples are optional. |
| Available offline | Run local examples and model fixtures. Explain which step uses a fixed reply. |
| Missing plugin, route, binding or runner | Identify the missing host component and link to its owner. Keep unrelated local tools usable. |
| Wrong protocol, package or approval version | Show expected and installed versions to administrators. Require a compatible install or new access review. |
| Editor access off or revoked | Show administrators who can enable it. Remove the editor’s action and clear pending UI state. |
| Quota exhausted or outcome unknown | Show the next UTC reset or safe reconciliation advice. Never offer automatic retry. |

An administrator sees the extension, version, dependency graph as a short list, contributed items, declared permissions, authorized consumers, actual model destination, effective limits, processing notice and approval state. The grant screen names the data the integration can request and explains that anyone holding the approved editor permission can supply schema-valid input. Show a clear **Allow editors** or **Revoke editor access** confirmation with the affected action.

Editors see only eligible integrations and the details required to review them. Their views contain no global settings, other users’ usage or run history. Preserve the R1 schema catalog’s existing read behavior. Catalog visibility alone never confers execution permission. Display a link to an EmDash plugin only when it is actually installed and visible to that user.

**Recheck** reads local metadata. The first visit, refresh and deep links cannot prepare a draft, call a consumer, discover remote models, grant access, launch a workflow, write settings or invoke inference. Only stable, nonsensitive selectors may appear in links.

## 09 · Native integration and developer experience

Provide a browser-only typed binding in `emdash-studio/client` and an optional React entrypoint `emdash-studio/react`. Keep framework imports out of the core and headless client. Ship source declarations, styles, all transitive runtime files and examples in the packed artifacts. Use type-only imports for server definitions. No handler, binding, provider token or server-only prompt template should enter an admin bundle.

```ts
// Proposed interactive client. One instance per mounted action.
import { bindReviewedAction } from "emdash-studio/client"
import type { faq } from "@example/writing-tools/studio"

const draftFaqs = bindReviewedAction<typeof faq>("visitor-faq", {
  integrationVersion: 1,
  ability: "writing/generate-faq",
  contractVersion: 1
})

// Call only on Review request. The UI displays the returned review.
function reviewCurrent() {
  return draftFaqs.review({ content: readCurrentText() })
}

// Call only on a separate confirmation with the current form value.
async function confirm(review: Awaited<ReturnType<typeof reviewCurrent>>) {
  return draftFaqs.runReviewed(review, { content: readCurrentText() })
}
```

The client supports `describe`, `example`, `review`, `runReviewed` and `invalidate`. A successful live run returns validated typed `result` and sanitized `meta`. The component renders input or a host-supplied plain text value, example, review, status, result and copy controls. It uses the same binding as the headless example. Reuse the existing form and review logic. Provide a compact local/mock workflow preview based on `bindWorkflow.preview` for administrators, with a link to the full Playground for stored runs. No global navigation, setup state or connection controls inside an embed.

**Draft behavior.** The native sample uses [EmDash’s editor panel and draft API](https://docs.emdashcms.com/plugins/creating-native-plugins/react-admin/#content-editor-panels). Show the source field and character count. Require explicit selection before reading unsaved values. Read only the chosen field into the integration, reject unsupported types and oversized text, and never silently clip. If draft access is absent, offer manual input. No draft patch, save, publish, automatic clipboard access or model call on mount.

Capture the entry, collection, locale, field and opaque draft revision when importing. Check the current snapshot again before review, confirmation and accepting late results. Invalidate on a changed revision even if the text returned to its original value. Clear state on edits, entry switch, locale change, sign-out, role loss or unmount. Reject responses for a previous request generation even when abort is ignored. Signing out after dispatch cannot recall a sent request.

**Accessibility.** Use the host’s native controls and theme. Keep the form usable in a narrow editor sidebar, at 320 CSS pixels and at 200% zoom. Test keyboard-only use, focus return, text alternatives, announced pending and error states, forced colors, reduced motion and both admin color schemes. Do not render model or plugin output as executable HTML. With JavaScript disabled show an explanatory message where the host can render one. No action may fire.

## 10 · The sandboxed consumer contract

### Supported boundary

The site developer explicitly pairs a configured, version-pinned sandboxed plugin with a named Studio action. Require the example in EmDash’s normal `sandboxed` configuration, with its own CLI-built bundle, plugin ID, version and manifest. Verify actual isolation. A native imitation, a mock handler or a link to Studio cannot pass this requirement.

Use [EmDash’s installation checks](https://docs.emdashcms.com/plugins/installing/) and [CLI packaging](https://docs.emdashcms.com/plugins/creating-plugins/publishing/). A registry-format package and a public registry listing are separate outcomes. Support for an installation that can be replaced through the registry needs trustworthy resolution of the installed publisher, slug, runtime ID, version, access and enabled status. A registry runtime ID can differ from the slug. Never derive it by guessing a URL or accept an ID supplied by the sandbox. If the host cannot verify the pairing, block that exchange. The required path uses a pinned build-time bundle. A public listing and automatic registry pairing are outside R3.

The event plugin’s manifest declares only two private JSON POST routes, `studio-prepare` and `studio-format`, each requiring `plugins:read`. No public route, MCP tool, network, content, user directory, draft, email or model capability. The example uses a fictional event it owns. It needs no copy of the host’s Studio SDK at runtime. Each handler requires a bound `routeCtx.user`, uses its own strict input parser and enforces its own permission. Treat all received fields as caller-controlled, including data that looks like model output.

### What EmDash sends automatically

Before **Load event details**, explain that EmDash supplies the plugin with the signed-in person’s ID, email, name, role and account creation date on both calls. It may also provide IP address, browser information, referrer and approximate location. Show the recipient and a cancel option before either interaction. Use a no-referrer policy on the requests. An example notice follows.

> Event guide will receive your EmDash account details and may receive browser and location information when you load the event or share answers. Loading the event makes no AI request. You’ll decide separately whether to send the text to the model and whether to share the answers.

The [authenticated route context](https://docs.emdashcms.com/plugins/creating-plugins/api-routes/) is independent of the JSON body. This behavior was checked in EmDash 1.8’s `toRouteCallerInfo`, `handleSandboxedRoute` and `extractRequestMeta`. Credential stripping still applies. The example uses the authenticated context for access checks only. Never echo or store it, include it in the model input or use it in the handout. The sandbox needs no permission to list users. If the site cannot accept this disclosure, leave the pairing off and keep the native path available.

### Interaction protocol 1

| Step | Sender and receiver | Exact data and decision |
| --- | --- | --- |
| Select | User → Studio | Pick the fixed pair and load its current access descriptor. No consumer call on page load. |
| Prepare | Studio UI → event plugin | On explicit load, POST `{v:1, ref:"museum"}`. Response data is `{v:1, label:string, input:{content:string}}`. Show the plugin, text and any edits. |
| Review | Studio UI → Studio | Run the same named action used by the native panel. The sandbox may suggest input only. The user confirms the exact current input. |
| Receive | Studio → Studio UI | Validate and display `{items:[{question,answer},{question,answer}]}`. Keep the result private to the current interaction. |
| Share | User → event plugin via Studio UI | Preview the recipient and exact projection. On separate approval POST `{v:1, ref:"museum", data:{items:[…]}}`. Omit the original source, internal prompt, review, actor record and usage from the JSON body. |
| Format | Event plugin → Studio UI | Return `{v:1, heading:string, lines:string[]}`. The example renders two numbered question and answer pairs. Studio renders escaped text and labels the formatter. |

The table shows request bodies and the data inside EmDash’s JSON success envelope. For packet version `v:1` the route names and outer shapes are fixed. The host supplies a finite list of nonsensitive `sources` with unique slug references and labels. Select one before loading. Use that same `ref` on return. Never treat a reference as permission to retrieve a CMS record. Validate `input` against the named action and project `data` from the validated result using only `shareFields`, a nonempty list of unique, required, top-level output schema keys. Reject unknown keys, dotted paths, wildcard selectors and prototype keys at registration. The user sees all nested values of a selected field before sharing. The FAQ sample shares exactly `items`. Each consumer uses this protocol with its own sources and output fields. A sandbox cannot supply executable mapping code, a URL, arbitrary request fields, an operation name, model settings, HTML or follow-up commands.

**Browser mediation.** Use [EmDash’s private routes](https://docs.emdashcms.com/plugins/creating-plugins/api-routes/) and `apiFetch` from `emdash/plugin-utils`. Each request uses a fixed same-origin plugin path, cookie authentication, the EmDash CSRF header, no redirects and no caching. Allow only a validated single runtime ID segment plus the predeclared route name. Bind the interaction to its user, origin, integration revision, recipient, action and protocol. Revalidate this descriptor immediately before sharing. Disable sharing on a change, logout, lost access or stale response. Do not forward an authorization header, cookie, token or CSRF value into sandbox code. The host’s dispatcher handles its own session or configured external authentication on each call. The sandbox’s own routes retain ordinary EmDash auth and must remain harmless when called independently.

**When revocation takes effect.** After the user chooses to share, Studio rechecks access, the actor, recipient and grant generation, then submits the approved fields immediately. An observed change stops submission. EmDash independently authenticates the current user and authorizes the formatter at delivery. The formatter has no access to Studio’s grant. A revocation or session change after Studio’s last successful check can overlap an in-flight share. Do not promise atomic cancellation across two routes. Discard late responses after an observed change. Sites requiring atomic enforcement at the recipient must leave this interaction disabled.

**Authority.** Studio receives ordinary user input. The browser cannot attest that a sandbox generated it. A consumer name selects a preapproved mapping and never grants authority. Conversely, a user can call a sandbox’s private formatter with arbitrary schema-valid text. The formatter must be safe on that basis. It has no authority to save, publish, approve an AI request or assert authenticity. Studio cannot prevent an authorized person copying text, or control a third-party plugin after explicit disclosure. Explain the recipient’s relevant capabilities before sharing. Recheck EmDash’s enabled state and pinned build identity. A mutable install that can swap targets between check and use is ineligible until the host supplies a reliable delivery boundary.

**Limits and failures.** The example accepts a 1–120 character label, 20–16,000 character content, two nonempty pairs bounded by the existing FAQ schema, a 1–160 character heading and up to eight plain text lines of at most 1,024 characters each. Limit every prepare/format JSON body and decoded response envelope to 32,768 UTF-8 bytes, with a five-second deadline per leg. Enforce both per-field and whole-message limits. Count escaped characters. Bound reads before parsing, reject unknown fields and escape control text. No payload or error-body logging. Use the stricter bound if the host allows less.

Failure to prepare ends the exchange before review. Failure to format leaves the original FAQs available in Studio while access remains valid. Offer copying or a new explicit formatting action. Never repeat inference to repair formatting. The sandbox sample does no durable work. A closed tab has no pending delivery. Use malicious fixtures to test markup, altered mappings, oversized responses, redirects, mismatched versions and replaced recipients.

## 11 · Permission model

The route permission is a floor. All existing ability permissions, ownership checks and guards remain in effect on their original surfaces. A reviewed action is a **separate**, narrowly scoped permission path for a model definition whose author opted in. Do not replace `plugins:manage` on an existing route or relax the [model compiler](../../../plugins/emdash-studio/sdk-contracts.mjs).

| Operation | Administrator | Editor | Other roles or no bound user |
| --- | --- | --- | --- |
| Existing local ability | Its declared permission and guard | Same | Preserve existing R1 rules |
| R3 fixed example | Registered action and guard, including before AI setup | Current grant for that action | Deny |
| R3 live review and confirmation | Registered action and active, bounded connection | Current grant plus host quota | Deny |
| Share with sandbox | Current action access and verified pairing | Same, with a current grant | Deny |
| Original model API, model Playground and existing MCP tools | Original per-route authority and consent | No new authority | No new authority |
| Workflow catalog, previews, stored runs and background grants | Existing R2 checks, including each step and run ownership | Deny | Deny |
| Approve models, manage grants or change connections | `plugins:manage` and existing checks | Deny | Deny |
| Change the quota ceiling or trust new code | Host configuration | Deny | Deny |

### Three independent decisions for editor access

1. **Author.** The model ability explicitly supports reviewed use by editors and a fixed output schema. Its own `canExecute` receives the real actor and normalized input. A negative or failed guard always wins.
2. **Host.** A reviewed action binds an exact ability object and a narrow ID. The host permits editors on that action, supplies positive limits, a policy revision and a trusted fresh-access resolver. Missing prerequisites block delegation. No plugin can write its own grant.
3. **Administrator.** An administrator inspects action, version, model, provider, affected integrations, disclosure, recipient and quota, then opts in. Store a separate site-scoped grant with a fresh generation using `ctx.settings.getVersioned` and `compareAndSet`. Simultaneous changes return a conflict and require a fresh view. Grant and revoke through explicit private POST requests. Avoid broad role or plugin toggles.

For EmDash 1.8 require `plugins:read` and `content:edit_any` for delegated use. Check the actual [EmDash permission map](https://github.com/emdash-cms/emdash/blob/main/packages/auth/src/rbac.ts) against the installed package during qualification. Administrators use their existing `plugins:manage` authority. No role numbers in extension code, fabricated administrator actor, browser-provided role, client-side-only check or shared secret. The new Studio integration routes require an authenticated interactive user from the host’s session or external-auth middleware. Reject EmDash bearer/API credentials in trusted native code before handling the interaction. Use the authenticated request and origin, never a claim in the JSON body. EmDash’s ordinary private route permission alone can admit user-bound tokens. Prove that this distinction survives real middleware before enabling delegation.

The editor grant covers **the action on user-supplied text**, across the allowed experiences. It does not establish edit rights to any specific entry. Studio has no route that accepts an arbitrary entry ID and fetches a draft on the editor’s behalf. If a future feature needs record-specific authority, require verified record access in that host integration. R3 never grants CMS read or write access through the model.

### Effective identity and change

Bind a grant to the installation, action ID, extension and dependency versions, ability protocol and contract, compiled input/output schemas, instructions, author opt-in, host policy revision and limits, allowed recipients and projections, and the current approved service and model grant. Include configuration revision, destination, processing notice, profile and effective routing. Pin host-controlled implementation changes with the revision. A different candidate alone does not replace an active grant. A conservative new interactive review after a stored revision change is acceptable.

On revocation, changed effective identity, expired authority, retired model or disabled component, reject subsequent reviews, confirmations and pre-share checks under that grant. Re-enabling creates a new generation. A past receipt never revives. Reinstall and rollback must not silently restore editor permission. A disconnected integration does not change historical workflow ownership or the administrator’s existing ability API.

## 12 · Reviewed execution and quota

### Private interaction routes

Mount relative to `/_emdash/api/plugins/model-studio/`. These proposed routes use ordinary EmDash private JSON envelopes and independent per-route checks. Require `integrationVersion: 1` on mutations. Reject unknown properties, unexpected methods, wrong actor, CSRF failures, untrusted origin, unsupported protocol or mismatched operation. No public route, MCP registration or catch-all execution endpoint.

| Method and path | Purpose | Minimum EmDash permission |
| --- | --- | --- |
| `GET integrations` | Return only the caller’s eligible actions and sanitized status. | `plugins:read` |
| `GET integrations/actions/{id}` | Get one current action description, limits and verified recipient mappings. | `plugins:read` |
| `POST integrations/actions/{id}/example` | Accept a fixed example ID. Validate its input, guard and output. | `plugins:read` |
| `POST integrations/actions/{id}/review` | Normalize current input and issue a short-lived, actor-bound review. | `plugins:read` |
| `POST integrations/actions/{id}/confirm` | Compare the current input and consume one receipt before a single paid attempt. | `plugins:read` |
| `GET integrations/manage` | Show administrative configuration, grants, conflicts and remediation. | `plugins:manage` |
| `POST integrations/manage/{id}/grant` or `/revoke` | Change the specified editor grant using its expected revision. | `plugins:manage` |

Resolve IDs to fixed server registrations. Enforce the permission matrix beyond these minimums on every request, including examples. Return a generic unavailable result for an inaccessible or missing target. Keep actor and grant hints opaque. GET operations have no processing or authorization side effects.

### What a person reviews

Show the named action, exact normalized input with defaults, fixed instructions and output requirements, provider, model, route, processing notice, possible charges, requested output cap, quota remaining and UTC reset. Explain whether anything will go back to a plugin. A model confirmation alone never approves that return. Keep the full schema and technical identifiers available in an expandable details view. The server independently validates contract and input at both stages.

- The review includes an unpredictable receipt ID, expiry, action and contract versions, normalized request and safe disclosures. Issue server time. Expire after five minutes or at the next UTC day boundary, whichever comes first.
- The confirmation carries the same receipt ID, action identity, `confirmed: true` and **current original wire input**. No receipt or model choice in a URL. Keep the wire comparison distinct from the normalized comparison, including omitted fields and defaults.
- Carry a short-lived fingerprint of the canonical wire input, normalized request, actor, site, operation, service selection, quota policy, grant generation and relevant client versions in server state. Compare the entire reviewed identity. A caller-provided hash or timestamp alone cannot authorize a run.
- The client invalidates on any edit, including editing back, and discards late reviews and confirmations. Preserve one client per mounted interaction. The server can verify submitted values and current authority. It cannot observe an unsent browser edit.
- Use the [R2 envelope limits](../../../plugins/emdash-studio/workflow-values.mjs) on the new routes. Limit raw and canonical request to 98,304 bytes, input before and after defaults to 81,920 bytes, metadata to 16,384 bytes and validated output to 65,536 bytes. Reject oversized review data before issuing an unusable receipt. Sandbox legs also obey section 10.

### Allowance semantics

For delegated use the host sets positive safe integers for **calls per editor per UTC day** and **maximum requested output tokens per call**. Use one daily allowance per site and immutable EmDash actor ID shared across all delegated actions, tabs and consumers. The sample 10 calls at 768 tokens permits at most 7,680 requested output tokens per editor that day under those unchanged limits. It does not cap input tokens, prices, gateway charges or the whole site’s bill. Show reported usage separately, including zero and unavailable counts. Never infer actual usage from a reservation.

An administrator using the new surface still confirms once, passes any configured host quota hook and uses a bounded request. The host’s `maxOutputTokensPerCall` applies to all new live actions. An administrator can use the configured limit with all editor grants off. An administrator does not spend an editor’s personal allowance. R1 model settings, R2 workflow budgets and the administrator’s other existing usage remain independent. A site that needs a shared ceiling can apply its existing `services.quota` in addition. Preserve the R1 `playground` attribution for this interactive path. Record R3 action and origin as diagnostic dimensions, never as authorization.

A reduced daily ceiling applies against usage already recorded. A higher ceiling requires a fresh grant. Policy changes, role changes, renaming an action, switching consumer, reconnection and revocation never reset that day’s counter. Disable a grant to stop future use. No editor-defined limits, rolling client clocks, negative deltas or refunds after uncertain sends.

### Admission and failure accounting

Use EmDash’s plugin-scoped `ctx.kv.getVersioned` and `compareAndSet` over its configured database. This is the EmDash API backed by the site database. There is no Cloudflare Workers KV dependency. Cloudflare’s [Rate Limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/#accuracy) can help with traffic spikes. Its approximate, per-location counts can exceed the configured threshold, so the daily allowance uses a database conditional write. Model a portable store with a versioned read and conditional replace of **one actor record**. Require the same conditional semantics from an independent in-memory test adapter. Never implement check-then-increment with unrelated writes.

1. **Review.** Check the action, current actor, guard, active approval and usable limit. On the actor record store a pending receipt fingerprint, opaque ID and expiry. Keep one pending *live integration review* per actor. This limits unconfirmed receipts. Once a confirmation is admitted, a second distinct review may proceed while the first call is in flight. Each confirmation consumes its own allowance. There is no actor-wide mutex on network requests. Replacing it invalidates the previous one across tabs and actions. The UI explains this case. No quota debit or provider request on review. The existing R1 and R2 review stores are independent.
2. **Admit.** On confirm, reload the actor record and effective grant. Re-parse and compare the current request, guard, deadline, day and allowance. In a single conditional write consume the matching receipt and increment the editor counter. A competing confirmation can never reuse the same receipt. If a write result is ambiguous, fail closed. Do not infer ownership from a later read or send on retry.
3. **Authorize at dispatch.** Only the winning request runs the existing host quota hook, if configured, once with a stable invocation ID. Re-resolve the active actor and plugin, editor grant, policy, host master switch, account destination, model approval and retirement, deadline and abort signal after the hook and immediately before sending. Fail closed on changed state or missing authority. No new review in a different tab can revoke a send already admitted except through an actual policy or authority change.
4. **Send once.** Use the existing bounded request builder and direct target identity checks. Verify the outgoing token field and cap, keeping any stricter approved tuning. Reject unsupported combinations. Never mutate saved settings. Use one direct invocation and no fallback or automatic retry. An accepted attempt consumes its allowance even if a later veto or network failure prevents a usable answer. Explain this conservative rule before confirmation.
5. **Report.** Keep delivery separate from interpretation. A received refusal, incomplete response or invalid output may include usage. Preserve available counts. Lost responses, ambiguous writes or cancellation after dispatch may leave usage unknown. Instruct the user to check provider records before deciding whether to start a fresh review. Never return an old result to a different user or forward a failed response to the sandbox.

Use a stable actor key across policy revisions, server-calculated UTC epoch day and a monotonic day check. Reset only on a later day. Reject backwards time, overflow, invalid records and unsupported storage. On contention reload and reevaluate with a bounded retry **only before dispatch and only for a definite compare failure**. Concurrent creation also uses a null expected revision. No fresh ID minted by a confirming client. The admission is a right to one attempt. A reply lost after consumption cannot be recovered by redispatch.

One bounded record per participating actor contains a pseudonymous actor key, latest day, admitted count and at most one expiring pending reference. Expiry renders the reference unusable immediately. Clear it on consume or replace. Roll over lazily on the next interaction. No request body, result, credential, raw review or retained run in this store. Inactive metadata may remain until removed by the operator. Document a guarded cleanup for expired prior-day records, including uninstall. Never purge a current day’s counter while that authority could be used again. A restored database requires delegated access disabled until outstanding receipts expire and counters are reconciled or a new UTC day begins.

## 13 · Cloudflare-first implementation and portability

| Component | Portable or EmDash boundary | First Cloudflare qualification |
| --- | --- | --- |
| Catalog and execution | Pure TypeScript, schemas, semantics, explicit clock and versioned admission store | Same package imported on Worker and Node with matching manifests |
| Interactive authorization | EmDash user, fresh access resolver, versioned settings and plugin KV | Existing EmDash D1 site database. No new Studio run database for interactive reviews. |
| Reviewed generation | Approved model plus a bounded, single-attempt provider capability | Direct Workers AI binding with verified execution profile, no Gateway or retries |
| Sandbox | Standard EmDash private JSON handlers and CLI bundle | EmDash Worker Loader using `LOADER` and `PluginBridge`. Run the same artifact under Node/workerd. |
| Stored workflows | Existing R2 runner and store interfaces | Optional Cloudflare Workflows and isolated `STUDIO_RUNS` D1, operator provisioning, maintenance and recovery |
| Agent interoperability | Explicitly permitted local ability exposed through EmDash MCP | Validate discovery from a standard MCP client. Keep the Cloudflare Agents SDK outside the R3 core. |

### Required host checks

Add an EmDash adapter for resolving a fresh user and active Studio installation, modeled on [R2’s access resolver](../../../plugins/emdash-studio/cloudflare-workflows.mjs). It must work without a Workflow binding. Resolve current role and disabled state from trusted host facilities, match the session actor, and honor deletion or a disabled plugin. The proposed `integrations.resolveAccess` takes the authenticated actor ID and a host-selected action and optional recipient. It returns the current user ID, role, disabled flag, active Studio state, installation generation and, for a pairing, enabled sandbox identity and pinned version. Match those values against the registered host manifest. Never accept this result from the browser or sandbox. Read-only recipient inspection must also work before AI setup. A resolver failure, wrong principal, unknown installation or absence of an authoritative read disables paid integration dispatch and any affected sandbox exchange. No database handle or environment object reaches an extension callback. A grant revoked before the final authority check prevents dispatch. No system can recall an already submitted provider request.

Provide a small provider-neutral bounded generation capability to the internal dispatcher. Its inputs are the approved service selection, model request, maximum permitted requested tokens, signal and invocation ID. It returns validated data or a sanitized outcome with delivery and optional usage. Use the existing [bounded builder](../../../plugins/emdash-studio/workflow-generation.mjs) and [dispatch checks](../../../plugins/emdash-studio/workflow-dispatch.mjs) behind the Cloudflare adapter. Emit exactly one of `max_tokens` and `max_completion_tokens` using the approved profile. Apply the smallest of host, approved tuning and supported maximum. If below a model minimum, refuse before admission. Test with a separately implemented synthetic provider and no Worker imports.

Resolve bindings for the current request. [Cloudflare can reuse isolates after binding changes](https://developers.cloudflare.com/workers/runtime-apis/bindings/#making-changes-to-bindings). Keep approval, grant and metadata scoped to the actual destination, transport and revision. A changed binding, profile or policy requires rechecking. Keep REST and Gateway paths available to existing installations under their existing rules. New paid integrations require the bounded direct adapter in the initial qualification. [Gateway-level retries](https://developers.cloudflare.com/ai-gateway/configuration/manage-gateway/) can multiply upstream sends. Show an explicit incompatibility with a remedy. Never quietly bypass an operator’s Gateway.

Use strict offline fixtures. [Workers AI has no local inference simulator](https://developers.cloudflare.com/workers-ai/configuration/bindings/). No real account, inference or remote production binding is needed to author, test or render examples. Cloudflare’s sandbox deployment requires the Worker Loader prerequisites in the [EmDash guide](https://docs.emdashcms.com/deployment/plugin-sandbox/), including the supported plan. Keep local examples usable when the runner is absent. Always preserve the [site’s sandbox configuration](../../plugin-sandbox.md), `remoteBindings: false`, Worker exports, cron and prior connection approvals.

**Workflow invariants.** The new registration path cannot change admissions, model limits, review waits, single-send claims, expiry, cleanup or owner recovery. Authorize paid background work only through existing R2 policy and budgets. Preserve the [Workflows retry boundary](https://developers.cloudflare.com/workflows/build/rules-of-workflows/) and compare plan identities across deploys. Replacing a catalog never migrates in-flight paid steps automatically. Quiesce affected runs or retain a compatible executor until terminal or expired.

**Agent boundary.** Preserve EmDash’s explicit tool declaration, administrative consent, scopes and route checks. Use a synthetic local word-count tool in an isolated test. No automatic exposure of workflow, editor, review, sandbox or grant routes. Later, use the Cloudflare Agents SDK directly. [Pi extensions](https://developers.cloudflare.com/agents/harnesses/pi/extensions/) are one harness-specific tool format. They impose no dependency on Studio extension authors.

## 14 · Diagnostics, limits and recovery

Use structured errors through EmDash’s existing plugin envelope. Keep the user-facing message useful without including actor IDs, model credentials, private text, raw exceptions, approval fingerprints, headers or returned JSON.

| Situation | Result | What the user can do |
| --- | --- | --- |
| Package, client or contract mismatch | `CLIENT_INCOMPATIBLE` · 409 | Install matching versions. No fallback. |
| Pair missing, changed or unavailable | `INTEGRATION_UNAVAILABLE` · 409/503 | Check the installed plugin, permitted version and runner. |
| Permission denied or lost | `PERMISSION_DENIED` · 403, or a generic unavailable item | Clear drafts, stop polling and contact the administrator. |
| Review replaced, stale, expired or already spent | `REVIEW_CHANGED` · 409 | Check whether another tab already sent the request. Start a new review only when appropriate. |
| Input invalid or too large | `INVALID_INPUT` · 400 or `TOO_LARGE` · 413 | Identify the field and limit without echoing its contents. |
| Daily allowance used | `RATE_LIMITED` · 429 | Show remaining count, UTC reset and whether an attempt was admitted. |
| Unbounded route or unavailable authority | `LIMIT_UNSUPPORTED` or `PROVIDER_UNAVAILABLE` · 503 | Keep the connection intact. Ask the host to inspect support. |
| Delivery uncertain | `OUTCOME_UNKNOWN` · 502 or lost response | Explain possible charges. No generic retry or auto-share. |
| Invalid or refused output | Existing structured provider error | Keep the usage summary if provided. Do not pass the result onward. |

Use a separate optional integration event callback for origin, action and extension versions, opaque operation ID, phase, outcome, duration, admission, usage and delivery. Preserve the frozen R1 event and quota types. Distinguish browser-observed sharing from server-verified processing. Treat callback failure as a diagnostic failure only. Keep URLs, browser storage, telemetry, previews, server logs and copied diagnostics free of event text, draft content, question/answer pairs and approval data. Check operator-managed logging separately. No silent background upload.

## 15 · Distribution, documentation and migration

Deliver through the existing Studio package with additive exports. No standalone extension runtime or framework dependency for headless authors. Supply three independently installable examples and a minimal blank host.

| Artifact | What it proves |
| --- | --- |
| Writing tools R3 | The same typed export contributes two abilities, a named fixture and a conditional workflow. |
| Native visitor panel | An independent EmDash package imports only public browser exports and server types. The site developer provides the field mapping. |
| Event guide | An independently built EmDash sandbox bundle consumes the approved output with no Studio server import, AI credential or network permission. |

Provide copyable starter directories and tested packaging instructions using the existing package tooling and [EmDash plugin authoring flow](https://docs.emdashcms.com/plugins/creating-plugins/choosing-a-format/). Include a host preflight, integration conformance helper and negative fixtures for package mismatch, missing access, malformed responses and duplicate confirmation. Prefer the existing EmDash CLI over maintaining a second scaffolder. Do not require a new CLI, registry account or publication to complete the examples.

### Upgrade path

1. Run the old package examples against the new host before adopting R3. Check old import paths, schema defaults, private routes, MCP consent, workflow previews and both standalone and full installations.
2. Opt one package into the new version. Move workflow definitions into that export and remove only the corresponding duplicate registrations. Keep host allowlists. Pin any cross-package dependencies and compare generated plans.
3. Register reviewed actions and the paired consumer. Leave grants off. Inspect the compiled catalog and exercise local and mock modes with outbound traffic blocked.
4. Configure the trusted host checks, policy revision and limits. Verify the installed consumer and connection. Review access separately as an administrator. Rehearse revocation before enabling real use.
5. To roll back, disable delegation, invalidate pending reviews, disconnect the pair and stop new affected workflow admissions. Preserve current counters, compatible run recovery and the full plugin’s settings. Restore old explicit workflow registration and compatible package versions. Never dispatch a paid step from the rollback procedure. Re-enablement requires a new grant.

## 16 · Milestones and decision gates

| Milestone | Independently demonstrable outcome | Stop condition |
| --- | --- | --- |
| 1. Integration feasibility | Stock EmDash dispatches prepare and format in a real sandbox. A synthetic editor runs a reviewed action. Competing confirmations produce one admission on SQLite and D1. | No supported identity, conditional storage, private recipient or fresh-access check. Resolve before freezing any public contract. |
| 2. Catalog | One typed export populates both Playgrounds and both server entrypoints. Original packages pass unchanged. | Unsafe implicit trust, name collision, inconsistent plan or a portability failure. |
| 3. Native experience | A separately packed editor panel runs locally, previews as administrator and handles stale drafts, disclosure and role loss. | Server code in a browser bundle, writes on open, or one consumer can mutate another’s pending review. |
| 4. Access and sandbox | The same action runs from Studio with Event guide. An administrator exercises both offline paths before connecting AI and an editor cannot use the model example without an active grant. A grant, revocation and a recipient change are visible. Dry runs never call AI. | Missing real consumer round trip, hidden data sharing or authority inherited by another user. |
| 5. Cloudflare qualification | A separately authorized Worker with real sandbox and bounded Workers AI exercises both paths and the existing R2 compatibility checks. | Duplicate attempts, lost authority, unbounded request, unisolated resources or unsafe recovery. |
| 6. Distribution | Clean installs, typed examples, independent review, measured human trials, migration and rollback record. | Unresolved safety issue, incomplete evidence or an unqualified public artifact. |

Milestone 1 determines feasibility. Implementation, quota spending and provisioning remain separate decisions. If the stock runner cannot support the proposed exchange, report the gap and revise the interaction. Do not silently substitute a native plugin, weaken the sandbox or ship the example as a future promise.

## 17 · Acceptance matrix

All R3 checks below are proposed requirements. Record the artifact version, commit, environment and reproducible evidence for each. A controlled provider cannot establish live transport behavior. Passing prior tests cannot establish an R3 pass.

### Extension and compatibility

| ID | Required evidence |
| --- | --- |
| R3-01 | Pack Studio and the three examples independently. Install outside Lakefront on EmDash 1.8 with Node/SQLite and on the Cloudflare adapter. Blank setup registers no examples, requires no AI and changes no CMS data. |
| R3-02 | Import the portable resolver and harness with network, React, host and Cloudflare runtime imports blocked. Compare an independent memory adapter’s results with the EmDash adapter. Browser and sandbox bundles contain no server implementation, provider secret or host bindings. |
| R3-03 | Register Writing tools once. Both abilities and the workflow appear exactly once. The R2 museum fixture produces 9 source words, two FAQs and four answer words. Short input yields four, null and zero. A second package consumes a declared cross-extension dependency. |
| R3-04 | Negative cases cover wrong integration version, missing dependency, version drift, cycles, name and route collisions, duplicate workflow, shadow object, missing allowlist, wrong kind, bad fixture and unsupported schema. No handler or provider runs. |
| R3-05 | Compare schema input, output and wire defaults, omitted and nested values, false and zero, strict unknown-field handling, exact UTF-8 limits and one-byte overflow. Type-check the public examples and reject incompatible clients. |
| R3-06 | R1-only, R2-only with its R1 dependencies, mixed, empty, full Lakefront and standalone hosts work. HTTP and cold Workflow builds resolve the same plans. Old clients keep their exact authority. Existing full-plugin tabs and six legacy MCP tools retain behavior. |

### Human interaction and sandbox

| ID | Required evidence |
| --- | --- |
| R3-07 | Correct extension status and recovery on first open, disabled plugin, missing runner, missing provider, incompatible client and stale grant. Inspecting metadata performs zero inference, consumer calls or writes. |
| R3-08 | A separately packed native panel uses the public client, loads only the requested field, works without draft access via manual input and never writes content. Reject stale edits, edit-back, changed entry, locale, role and late responses. |
| R3-09 | Run the same sandbox artifact under Node/workerd and Cloudflare Worker Loader. Verify actual plugin identity, enabled state, permission, no privileged imports or credentials and no network permission. A second controlled input produces a corresponding formatted result. Verify the identity disclosure before the first request and absence of caller data from the JSON, logs and model input. |
| R3-10 | Trace the sandbox round trip. Load reveals only the selected event. Cancel before generation makes zero sends. Declining share makes zero formatting calls. The share body contains only the protocol, event reference and approved projection. Verify revocation before the final check and the documented in-flight race separately. Malformed output or formatter failure never restarts inference. |
| R3-11 | Reject untrusted paths, extra fields, changed recipient, version drift, stale selection, redirects, malformed and oversize data, forged actor, raw markup and commands. Test missing, disabled and replaced consumers. Never execute or render injected code. |
| R3-12 | Verify desktop, mobile, narrow editor, keyboard, screen reader, zoom, reduced motion, contrast and no-JavaScript behavior in a populated site. Check two panels in one tab and concurrent tabs. Diagnostics and URLs contain no private markers. |

### Authority, charging and recovery

| ID | Required evidence |
| --- | --- |
| R3-13 | Run authenticated Administrator, Editor, Author, anonymous, disabled and API-token scenarios through the real dispatcher. Verify CSRF, action eligibility, current access and sandbox handler checks. An editor grant cannot unlock raw model HTTP, MCP, model settings, stored workflow or unrelated integrations. |
| R3-14 | Remove each of author opt-in, host mapping, positive quota, current grant, guard and healthy connection independently. Test revoke and re-enable, new model, changed policy and retirement during a delayed quota hook. Assert zero provider sends for invalid authority. |
| R3-15 | Race duplicate confirmations over separate HTTP requests, simultaneous reviews in two tabs, two separately admitted calls in flight, final-slot contention across consumers, late responses, midnight rollover and ambiguous storage success. Prove at most one dispatch per receipt and accurate admitted counters on SQLite and real D1. |
| R3-16 | Test changed input, invalid server timestamps, expired review, changed defaults, role downgrade and recipient or version mismatch. Rejected pre-admission attempts use no allowance. A post-admission veto cannot trigger a retry. |
| R3-17 | Verify both supported outgoing token fields, a tighter existing cap, unsupported model minimum, rejection of an ineligible Gateway route, preserved tuning and refusal, incomplete, invalid, timeout and unknown outcomes. Count reported zero separately from missing usage. |
| R3-18 | On one isolated live deployment the same authorized editor runs one reviewed native action and one reviewed sandbox action against the same approved direct Workers AI model. Use a test ceiling of two calls. Verify outgoing bounds, one admission per attempt, reported usage when available and formatting. Deny a third action at the daily limit, then revoke the grant and check that access disappears. |
| R3-19 | Exercise an administrator’s registered workflow through mock, stored recovery and the R2 authorization checks. Test a cold start and a changed catalog. Demonstrate opt-in MCP discovery of one safe local tool with current scopes. No new integration route appears. |
| R3-20 | Rehearse an upgrade and rollback with pending reviews and an existing run, verify reset and cleanup behavior, run repository and packaged-site checks, and record all independent trials and public release decisions. |

## 18 · Qualification and success criteria

### Human trials

Use a fresh participant who did not build or rehearse the example. Give only the published guide and prepared prerequisites. Record elapsed time, hands-on time, deployment or service waiting, assistance, failures and measured outcomes. Count overlapping time once. The proposed targets still need measurement.

| Trial | Starting point and observable finish | Target |
| --- | --- | --- |
| First extension | Existing blank Studio site and packaged examples. Register Writing tools, run the offline workflow and inspect the result. | ≤10 minutes |
| Original native integration | Working plugin, grant-ready host and public guide. Add an original reviewed action or bind a different existing one to an editor panel. Demonstrate stale input protection and a typed answer. | <30 minutes |
| Original sandboxed consumer | Working runner, starter bundle, an available action and guide. Change the source and output projection, run the bundle, decline once and return a result once. | <30 minutes |
| Delegate and revoke | Configured host, approved model and a separate editor session. Inspect the notice, grant one action, demonstrate access and revoke it. Confirm other actions stay denied. | <5 minutes |

Time fresh runner setup separately. The human trials may use an explicitly labeled synthetic provider where the purpose is the interaction. Keep live transport qualification distinct. No authorization to incur costs follows from these targets.

### Test environment and release boundary

Use synthetic text, separate test data and identities, an isolated Worker, a real sandbox and its own database. Add separate Workflow and run-store resources only for durable qualification. Verify each binding and environment before any test. A [Worker Version URL](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/) can use the uploaded version’s production resources. It does not prove isolation.

For the live test propose a fresh, operator-approved call ledger. Budget the connection test separately from the two positive interactions. Cap each request, disable automatic retry and stop on ambiguity. Rejection and offline cases must produce zero extra provider calls. Record quota decisions, provider-reported usage and any available billing evidence separately. No previous trial allowance carries over.

Run the pinned repository checks on Node 24, plus the Studio package suite, clean packed-site tests, a populated browser suite and the relevant [R2 qualification harness](../../../scripts/model-studio-r2/qa/README.md). Verify release-candidate migrations and rollback separately. Preserve the [R1 release record](../plans/2026-12-26-model-studio-release-1-verification.md) and [R2 qualification record](../plans/2026-12-26-model-studio-release-2-qualification.md). Those records leave real provider checks, independent trials and public package decisions open. Reassess on the intended candidate. Neither prior automation nor a merge establishes readiness for publication.

### What remains for implementation

The builder can choose internal module names, component composition, placement within the existing responsive navigation, the exact starter directory layout and test tooling. Keep the two user journeys, explicit grants, one-use reviews, bounded direct inference, portable boundaries and real sandbox verification intact. Record any change to the public protocol or trust model in this design before freezing it.

**Status at drafting.** Reviewed the current repository at `500a24f`, installed EmDash 1.8.0 and official documentation. On Node 24.24.0, `node --test plugins/emdash-studio/tests/*.test.mjs` passed all 305 existing tests. The focused 45-test subset is included in that total. This establishes current behavior only. The R3 interfaces are proposals. No R3 implementation, live Cloudflare test, package publication or deployment is represented here.
