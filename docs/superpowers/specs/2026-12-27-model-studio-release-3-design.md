# Model Studio · Release 3

**Extensions & Integrations** · Product and technical scope · 27 December 2026 · Draft 3 for review

**Connect AI once. Build, distribute and operate intelligent features across EmDash.**

A compatible registry plugin can use the site’s approved AI without new credentials, site code changes or another deployment. Compatible means Studio already has the named capability, matching contract, permitted input and output fields and a connection that can enforce the requested limits. An administrator chooses which features to enable.

## 01 · Release brief

An editor opens **Draft visitor FAQs** in Event Guide, checks exactly what Studio will send, generates an answer and chooses whether to share the FAQs with Event Guide. The plugin formats the visitor handout. A second plugin, Analytics Insights, uses the same infrastructure to explain traffic changes. Both continue working without Studio.

| Audience | What Release 3 delivers |
| --- | --- |
| Extension authors | One portable TypeScript export for trusted abilities, workflows, example data and dependencies. Existing R1 and R2 packages keep working. |
| Plugin developers | A small declarative contract for sandboxed plugins and a typed client with optional React components for native plugins. The site provides the model and credentials. |
| Administrators | One place under **Settings → Integrations** to review requests, grant access by action, check usage and disconnect a plugin. Compatible updates and model changes keep their grants. |
| Editors | Reviewed actions in existing tools, an allowance shared across plugins, a per-plugin breakdown and control over each disclosure. Model administration and background runs remain administrator-only. |

### Decisions for this draft

- **Use ordinary EmDash routes.** The signed-in person moves data between a plugin and Studio. Check current access before dispatch and before sharing. A share already in flight may arrive after revocation or a compatible update. Section 10 defines that boundary.
- **Prove the exchange locally first.** Keep the examples private. Merge readiness depends on the local admin, real sandbox dispatch, controlled providers and regression evidence. Public release also requires normal registry installation, isolated live Cloudflare qualification and independent human trials.
- **Preserve the current admin.** Keep Overview, Tools, Workflows, Playground, Runs and Settings. Tools and Playground identify extensions. Put approvals in Settings.
- **Reuse the approved connection.** Support the Workers AI binding, Node REST and supported binding-based AI Gateway configurations for reviewed use. Always enforce the effective output limit. A Studio confirmation authorizes at most one Studio dispatch. Gateway retries have separate implications for charges.
- **Measure the editor’s outcome.** Aim for four deliberate actions. A successful integrated task must beat copy and paste in the paired trial without reducing correctness or control.

**Status.** This is a proposed specification based on `main` at `ea19d7c`. The examples, SDK additions, screens and acceptance checks describe future work. No R3 implementation or public listing is approved here.

## 02 · The experience to prove

### One-time site setup

The developer installs Studio, configures [EmDash’s sandbox](https://docs.emdashcms.com/deployment/plugin-sandbox/) and registers the trusted capabilities the site offers. They set host permissions, positive limits and access to current installation state. An administrator approves the shared model for live use. Fixtures remain available without a model.

After that setup a compatible consumer travels as a normal [EmDash registry plugin](https://docs.emdashcms.com/plugins/registry/). The administrator installs it, opens **Settings → Integrations**, inspects what it wants and enables selected actions. No per-consumer source mapping, model key, native companion, binding or deployment. Adding a capability the site does not offer is a separate developer task. State the missing name and contract before asking for access.

### Four actions from Event Guide

| Action | What the editor sees | What happens |
| --- | --- | --- |
| 1. Open **Draft visitor FAQs** | A Studio view naming Event Guide, the action and what loading the source will disclose. | A same-site link carries only non-authorizing selectors. No source retrieval, inference or preapproval on open. |
| 2. **Load and review** | The selected event text, exact model request, destination, possible charges, limits and remaining allowance. | One user action loads from Event Guide and prepares the review in Studio. No model call. |
| 3. **Generate FAQs** | Two validated question and answer pairs, visible privately in Studio. | Confirm the current input once. The result view already previews the exact fields and named recipient. |
| 4. **Share two FAQs with Event Guide** | A visitor handout in the plugin, or a clear explanation if delivery failed. | Recheck access, send only the approved fields to the plugin’s private route and return to its own page. **Keep in Studio** sends nothing. |

The museum fixture reads “The museum opens at noon. Entry costs five dollars.” A controlled change to one answer must change the handout. **Try example** uses the named fixture and fixed reply at zero cost. Never imply that a fixture answered a different draft.

Count all real interactions, including an extra tab switch, refresh or navigation required to see the result. A successful POST alone does not finish the task. Section 18 defines the trial.

### Analytics Insights and the native panel

Analytics Insights owns a synthetic report with organic visits up 18%, consultation visits down 12%, mobile bounce rate 64% and landing path `/hosting`. It supplies typed metrics to `insights/analyze-traffic` contract 1. Studio validates `summary`, `observations`, `recommendations` and `confidenceNotes`. The user can share only `summary` and `recommendations` for display beside the report. No raw visits or customer records. To exercise independent revocation, the plugin can also request **Draft report FAQs** using the same FAQ capability as Event Guide. Leave that action off by default.

The independent native visitor panel lets an editor select a supported text field or enter text, count words locally, review the FAQ request and copy approved answers. It never patches or publishes a draft. The site’s existing editorial tools remain available.

### When Studio is unavailable

With Studio absent, disabled, incompatible, disconnected or out of allowance, events, reporting and native editing still work. Suppress unavailable AI controls when their status is known. Otherwise show a graceful availability check with a return path. A sandbox author must ship a usable ordinary page even if the Studio link cannot be resolved. No polling, broken mandatory dependency or silent fallback to a plugin-owned provider.

## 03 · Two separate proofs

The [recommended EmDash plugin format](https://docs.emdashcms.com/plugins/creating-plugins/choosing-a-format/) makes sandboxed consumption a core product requirement. Registry review and indexing are external dependencies. Separate those from the engineering proof.

| Question | Local feasibility and merge | Public qualification |
| --- | --- | --- |
| How does the plugin arrive? | Private CLI-built artifacts loaded in a disposable, configured sandbox. Include representative registry metadata in controlled tests. | Real approved listings installed through EmDash’s ordinary Registry screen on an otherwise prepared site. |
| What runs? | Real EmDash hooks and private routes, actual Studio screens and a deterministic provider. No remote inference. | The distributable packages, a real sandbox, approved Cloudflare transports, synthetic data and independent participants. |
| What does success establish? | The user journey, permission boundaries, output projection, accounting, recovery and compatibility work locally. | A new compatible consumer actually installs and works with zero site edits, credentials or redeployments. |

### Milestone 1 exit

1. Use [EmDash’s plugin test tools](https://docs.emdashcms.com/plugins/creating-plugins/testing/) for transport and route cases. Use `createPluginRuntimeTestHost` for host activation, user and disablement behavior. Then exercise a populated local admin with the actual Studio UI, one administrator and a different editor.
2. Register an existing action once. Identify the configured consumer and prove the current state check in section 5. Demonstrate inspection, grant, four-action exchange, a declined share and a changed source. Inspect the actual receive body and the plugin’s rendered output.
3. Disable or revoke before confirmation and before share. Confirm zero subsequent Studio sends at the relevant boundary. Exercise an in-flight share separately. Verify that ordinary plugin settings remain restricted and ordinary functionality survives Studio’s absence.
4. Race confirmations in local SQLite and local D1. Demonstrate one admission, a correctly capped synthetic request and one attributed count. Run with remote bindings off.

The reviewer’s EmDash 1.8 test demonstrated a sample exchange and a disabled recipient. These checks extend that evidence to the Studio UI and shared service. If current identity, the plugin’s own record checks, request limits or projection cannot be enforced, isolate the failing operation and revise the contract before freezing it. Waiting on a listing is no reason to postpone this proof.

### Publication is a separate decision

Keep Event Guide and Analytics Insights private throughout development. No account, public name, release upload or publication is authorized. Recommend a dedicated, maintainer-controlled Model Studio Atmosphere identity if the owner chooses public distribution. Confirm the account, publisher, maintainers, slugs, licensing and exact artifacts before publishing anything. Follow [EmDash’s publishing flow](https://docs.emdashcms.com/plugins/creating-plugins/publishing/). Until the approved releases are visible, record registry qualification as pending. Report moderation, indexing and service waits separately. A local fixture cannot pass the public installation check.

## 04 · Architecture and scope

| Boundary | Reuse | Release 3 adds |
| --- | --- | --- |
| Trusted extension | [R1 SDK](../../../plugins/emdash-studio/sdk.d.mts) and [R2 workflows](../../../plugins/emdash-studio/WORKFLOWS.md) | One versioned export, direct contract dependencies and deterministic registration. Only explicitly imported code runs with host privileges. |
| Portable core | Existing schemas, fixtures and provider contracts | Pure resolution, compatibility, projection and access decisions with explicit identity, clock, storage and provider inputs. No EmDash, Cloudflare or React imports. |
| EmDash | Registry, plugin activation, authentication, permissions, Block Kit, private routes, native panels and [versioned plugin storage](https://docs.emdashcms.com/plugins/creating-plugins/storage/) | One Studio-owned approval policy and shared accounting. The signed-in browser uses ordinary routes for each participant. |
| Cloudflare | Worker Loader, `PluginBridge`, EmDash’s D1 and R2, Workers AI, Gateway and existing Cloudflare Workflows | Qualify the same contract on real infrastructure. Keep the new interactive path independent of workflow provisioning and maintenance. |

An **ability** performs one operation. A **workflow** composes abilities. An **extension** contributes trusted definitions. A host **action** permits a particular capability within set limits. An **integration** requests use of that action. A **grant** records the administrator’s lasting decision. A **review** covers one person’s current request.

**Core scope.** Support native and sandboxed consumers, the shared service, both demonstrations, usage attribution, administration, revocation, diagnostics, independent installation and the existing R1/R2 surfaces. Optional enhancements include declarative field mappings beyond the example and an administrator-only local/mock workflow preview inside a native panel.

**Out of scope.** No second marketplace, custom sandbox runner or delivery adapter, installation ledger, Studio return database, arbitrary cross-plugin RPC, sandbox-provided executable abilities, new AI provider, visual builder, automatic CMS changes, autonomous jobs for editors, Queues or Durable Objects. Future agent features use the [Cloudflare Agents SDK](https://developers.cloudflare.com/agents/) directly. Existing opt-in MCP tools keep their scopes. Never auto-expose integrations or review, management and sharing routes through MCP.

## 05 · Discover installed plugins and keep access current

### Inventory before inspection

1. **Read local state.** Populate Settings from the authenticated EmDash plugin list and existing native registrations. Use installation source, verified publisher DID and slug, actual runtime ID, version and enabled state. Never guess the runtime ID from a package name. A disabled or missing plugin is unavailable. Navigation, refresh and deep links make no plugin calls, model requests or permission changes.
2. **Identify candidates honestly.** EmDash 1.8’s `GET /_emdash/api/admin/plugins` and individual plugin endpoint expose installation details. Their runtime-installed summaries do not reliably enumerate private routes or all capabilities. A verified local manifest can identify a `studio-integration-v1` marker when available. Otherwise show uninspected installed candidates with **Check compatibility** and let the originating plugin link to its own Settings entry. An inventory row or fallback route response alone cannot establish compatibility.
3. **Inspect explicitly.** Show the installed publisher and what calling the plugin discloses. After the administrator chooses to inspect, request the fixed private descriptor in section 10. Never probe every plugin. Validate the untrusted response against Studio’s trusted capability catalog. Display requests, compatibility, field projection, storage behavior and any known access changes. Unsupported consumers retain their ordinary functionality.
4. **Use current evidence.** A compatible request must match at use. A changed declaration cannot widen a grant. Resolve the approved action, audience, quota and allowed projection from Studio records even if a caller supplies other values. After an update, require a fresh **Load and review** with the current action declaration. Check the release and available permission metadata against EmDash independently. The submitted declaration can narrow the request but cannot prove what code supplied it. Do not call an administrator-only descriptor route as an editor.

In installed EmDash 1.8.0 see `src/api/handlers/plugins.ts`, `src/plugins/state.ts`, `src/plugins/manifest-schema.ts` and `src/emdash-runtime.ts`. The manifest parser strips a custom top-level `studio` key. `getPluginRouteMeta` can return fallback metadata for an unknown route. Verify the private route marker through actual packaging. Treat unavailable metadata as unknown, never as an assurance that a plugin lacks network or storage permissions.

### Minimum trusted check

The browser inventory helps the administrator select a plugin. The server independently checks the active user, Studio, installed plugin, grant and current connection when authorizing a paid request or preparing to share. Reuse the read-only pattern in [R2’s EmDash access check](../../../plugins/emdash-studio/cloudflare-workflows.mjs) without requiring a Workflow binding. Keep any version-dependent access to `_plugin_state` inside Studio’s EmDash integration. Use the site database and current request, with no custom delivery service, installation observer or per-consumer configuration.

For registry consumers check site, source, stable publisher DID, slug, runtime ID and current status. For local configured bundles check the actual configured entry and enabled state under a distinct local identity. Native integrations bind a host-registered identity. Never promote a local or simulated grant to a registry grant. Prove the supported lookup path on Node and Cloudflare. If a required fact cannot be verified, block the affected sensitive action and identify that fact. Other tools continue to work.

### Standing access and pending work

| Event | Standing grant | Pending work |
| --- | --- | --- |
| Compatible update, same publisher, request and data permissions | Retain access. Resolve the current version without asking for the same approval again. | Discard reviews and unsent shares tied to an older release. Reload the current source. |
| New compatible site model within approved policy | Follow the active model automatically. Candidate testing has no effect. | Re-review changed model, destination or processing terms before sending. |
| Disabled then enabled | Suspend while disabled. Resume if the request, current authority and grant still match. | Cancel affected interactions on observed disablement. Never replay them on re-enable. |
| New action, broader inputs, additional return fields, changed recipient permissions, higher ceiling or wider audience | Leave new rights off. Require review of the affected change only. Apply stricter host limits immediately. | Reject superseded reviews. Unchanged actions continue. |
| New publisher, incompatible contract, changed handling outside policy or untrusted status | Block affected access until compatible and approved. | Invalidate affected work. |
| Uninstall confirmed during a protected operation, explicit revoke or disconnect | Clear affected grants or advance their revocation generation. Disconnect covers all the plugin’s actions. Preserve admitted usage. | Block the next check. An in-flight request or disclosure may finish. |

**When removal takes effect.** A read-only status or Settings check that finds the plugin missing reports it unavailable and cancels the current interaction in the browser. It never writes a revocation. When an authorized Studio mutation such as `review`, `confirm` or `share-check` finds a definitive uninstall in trusted site state, invalidate the affected grant generation and reject the operation. A failed lookup blocks use without erasing access. A changed installation timestamp requires fresh approval.

If a plugin returns before a durable change and the host cannot distinguish that reinstall, a matching grant may resume, even if a page showed the plugin missing. Recommend **Disconnect** before removal for durable revocation. Retained data, rollback and reactivation cannot reverse a disconnect. Only a fresh explicit grant can restore access. Leave unrelated grants intact.

## 06 · Extension authoring and site setup

All new API names and TypeScript examples in this document are proposed contracts. Extend `defineExtension` in `emdash-studio/sdk`. Keep existing fields. Opt into `integrationVersion: 1` with optional `workflows` and `requires`. A workflow-only extension can supply an empty ability list.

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

Plan a reusable Writing Tools distribution with stable `writing/count-words` and `writing/generate-faq` contract 1. The FAQ definition retains `permission: "plugins:manage"` on existing surfaces and explicitly opts into editor review with `allowEditorReview: true`. Its `canExecute` guard remains optional. The new `writing/faq-brief` workflow has its own identity. Keep `briefs/faq-brief` available for compatibility checks. Never move existing runs between these names.

### Register once and set a ceiling

```ts
// Registration example. The qualification host also provides current site access and AI.
import writing, { countWords, faq } from "@example/writing-tools/studio"
import { createStudio, type StudioServices } from "emdash-studio/platform"

export const catalog = {
  extensions: [writing],
  workflows: { pure: [countWords], models: [faq] },
  integrations: {
    revision: "site-policy-1",
    actions: [{
      id: "visitor-faq",
      ability: faq,
      editors: true,
      returnFields: ["items"]
    }],
    maxOutputTokensPerCall: 768,
    editorQuota: { callsPerEditorPerDay: 10 }
  }
} satisfies StudioServices

export function createPlugin() {
  return createStudio({}, catalog)
}
```

The example lists a capability, maximum projection and illustrative limits. No consumer list, version pins for individual plugins, hard-coded sources or per-plugin credentials. The qualification host also registers the analytics extension and action before testing. Do not copy contributed workflows into `workflows.definitions`. Host `pure` and `models` allowlists remain separate trust decisions. Local execution alone cannot establish purity. Retain R2’s durable factory and unattended policy.

## 07 · Contract resolution and compatibility

### Match the capability, preserve the execution plan

- **Integration contract.** Match the exact ability name, ability protocol and positive contract version. Compare required input and output shapes, default behavior and the permitted projection. A request for `writing/generate-faq` contract 1 uses `{ content }` and returns `{ items }`. A matching display label or installed npm version is insufficient. A missing capability affects its consumers only. Where names collide, display the extension ID and qualified capability name.
- **Extension dependency.** Declare each cross-extension capability directly, for example `requires: [{ ability: "writing/generate-faq", protocolVersion: 1, contractVersion: 1 }]`. A workflow using word count also declares `writing/count-words`. Match by contract. Use tested package peer ranges to share a single implementation. A compatible patch must not force a rebuild of every dependent package. Breaking input, output or semantic changes need a new contract. Mark changes to disclosure or delegation policy explicitly.
- **Execution identity.** Match workflow steps against the exact registered ability objects and host allowlists. Preserve resolved package versions, guard presence, instructions, examples and manifest fields in the existing [workflow compiler](../../../plugins/emdash-studio/workflows.mjs). Identical wire contracts do not entitle a new plan to resume a stored run. Section 15 covers the upgrade path.

### Deterministic resolution

1. Compile trusted declarations with the existing [schema compiler](../../../plugins/emdash-studio/sdk-contracts.mjs). Preserve input, output and wire representations, strict parsing, examples and defaults. Work without network access, package scanning, hidden imports, runtime globals or handler execution.
2. Reject unknown protocol versions, invalid slugs, conflicting namespaces, reserved names, route and tool collisions, duplicate or cyclic requirements, self-dependencies, incompatible contracts and undeclared external steps. Errors identify the responsible package and corrective action.
3. Combine contributed workflows with legacy definitions exactly once. Reject shadow copies of an ability, duplicate registrations, missing allowlists, incorrect kinds and bad fixtures. Preserve conditional steps and the R2 limits of 12 steps and three model invocations.
4. Require a unique host action for each exposed model capability. Match an exact trusted definition. An installed descriptor cannot add code, a model, a prompt or permissions. A malformed trusted host configuration fails preflight. An incompatible installed consumer cannot stop the site starting.
5. Compare normalized results from the [HTTP registration](../../../plugins/emdash-studio/sdk-routes.mjs), [workflow routes](../../../plugins/emdash-studio/workflow-routes.mjs), cold Worker, maintenance and test harness. Use the same resolver and compare identities across processes.

Preserve old extension objects, `createStudio`, the full plugin’s optional `sdk`, `bindAbility`, `bindWorkflow` and blank installations. Require an explicit version handshake on the new path. No fallback to a more permissive raw endpoint.

## 08 · Settings and everyday use

Build on the [approved admin design](2026-12-27-model-studio-admin-ux-design.md), [shared shell](../../../plugins/emdash-studio/studio-app.jsx) and [Settings hub](../../../plugins/emdash-studio/studio-settings.jsx) in both the platform and full installations. Keep all six tabs. Add an administrator-only **Integrations** page under Settings alongside Shared AI, Background runs and Data, limits and access. Open an editor’s interactive review in Tools. Preserve [existing addresses and redirects](../../../plugins/emdash-studio/studio-location.mjs), browser navigation, unsaved input warnings and focus return.

| Place | Responsibility |
| --- | --- |
| Overview | Link an administrator to requests that need attention without calling plugins on page load. |
| Tools and Playground | Keep [extension attribution](../../../plugins/emdash-studio/tools.jsx), search, examples and the [developer catalog](../../../plugins/emdash-studio/playground.jsx). Show contract and dependency details where they help. No separate Extensions tab. |
| Settings → Integrations | Group connected, available and attention-needed plugins. Inspect requests, compare changes, approve selected actions, reduce limits, revoke one action or disconnect a plugin. Link to EmDash for installation and removal. |
| Settings → Shared AI | Keep [one shared model decision](../../../plugins/emdash-studio/shared-ai.jsx), connection tests, processing notice and advanced controls. Explain which integrations will follow an activation and which become incompatible. |
| Workflows and Runs | Preserve current ownership, permissions and recovery. No stored workflow or persistent Studio history for an integration handoff. |

An administrator sees the installed publisher, source, version, capability owner, requested inputs and returned fields, declared saving behavior, audience, current model, destination, limits, usage and any changes. Explain that the grant lets the person submit any input within the approved action’s schema and limits. Studio cannot verify which record supplied it. Display the selected actions in one review. Allow changes without revisiting unchanged actions. Default new access to off. Show a clear conflict if another administrator changes access while the screen is open. Revocation must still work with a disconnected provider or unavailable consumer.

An editor sees only eligible actions and their own usage. For example, **3 of 10 attempts used today** expands to **Event Guide 2 · Analytics Insights 1** and the UTC reset. Show the per-call output limit separately. Keep the existing administrator-only features inaccessible by direct link or request. Distinguish an unavailable capability, revoked approval, exhausted allowance and a lost response.

**Native trust notice.** “Turning off this integration stops its Studio access. The installed native plugin still runs with site privileges. Other enabled integrations may offer the same action.” A switch cannot identify a particular piece of browser code or prevent trusted code from exercising other rights.

## 09 · Native client and editor panel

Add a typed browser binding to `emdash-studio/client` and optional components in `emdash-studio/react`. Native packages register their own integration declaration with the host. Share the headless review client with the React component. Use only public entrypoints and type-only imports for server definitions.

```ts
// Proposed interactive client. One instance per mounted action.
import { bindReviewedAction } from "emdash-studio/client"
import type { faq } from "@example/writing-tools/studio"

const draftFaqs = bindReviewedAction<typeof faq, "items">("visitor-faq", {
  integrationVersion: 1,
  integrationId: "visitor-panel",
  ability: "writing/generate-faq",
  contractVersion: 1,
  returnFields: ["items"] as const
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

Support `describe`, `example`, `review`, `runReviewed` and `invalidate`. The review names the destination panel and the permitted fields. Explicit **Generate and return FAQ pairs** approves the single request and its named native return. The server validates the entire result and sends only the approved fields plus sanitized metadata. The typed result is `Pick<z.output<typeof faq.output>, K>` for the declared key union `K` in this example. Reject a field mismatch even when a client asks for more than it renders.

**Authority.** The actor can use that approved capability with schema-valid input. Neither an integration ID nor a browser request proves which panel initiated it. Record the authorized integration used for the request. A native grant conveys no sandbox grant, arbitrary CMS read access, publication permission or background authority.

### Unsaved content

Use [EmDash’s native editor API](https://docs.emdashcms.com/plugins/creating-native-plugins/react-admin/#content-editor-panels). Only **Use current text** imports a draft. Read `editorDraft.get()`, take the single selected text field and necessary selection metadata, and discard the rest of the snapshot. Show the field and character count. Reject unsupported values and oversized text without clipping. Offer manual entry when draft access is absent.

- Every observed edit in a Studio-controlled field invalidates review, even an edit back to the original value.
- For an imported draft re-read before review, confirmation and accepting a late result. Compare entry, collection, locale, field, value and observed revision. Invalidate on any difference. An edit and restoration between reads may be invisible on EmDash 1.8. Promise only what the API can observe.
- Use independent interaction generations. Drop late responses, clear stale approvals on navigation, identity change, sign-out or unmount and respect the [shared access check](../../../plugins/emdash-studio/access-hold.mjs). A failed check permanently cancels previously authorized unsent work. Returning to the page must never send it.

Keep the panel usable at 320 CSS pixels and 200% zoom, with keyboard and screen reader access, announced errors and progress, visible focus, reduced motion, forced colors and both admin themes. Exercise the running JavaScript admin. No automatic draft reading, clipboard access, writes or model requests on mount.

## 10 · Sandbox protocol and trust boundary

Use EmDash’s [private plugin routes](https://docs.emdashcms.com/plugins/creating-plugins/api-routes/) and [Block Kit](https://docs.emdashcms.com/plugins/creating-plugins/block-kit/). The browser handles each authenticated request. The sandbox does not privately invoke Studio or receive infrastructure access. The SDK supplies data validation and typed helpers that travel in the consumer bundle. It must load on a site without Studio.

### The consumer’s request

```ts
// Proposed bundle-safe helper in the consumer package
import { defineStudioIntegration } from "emdash-studio/integrations"

export const integration = defineStudioIntegration({
  integrationVersion: 1,
  id: "event-guide",
  actions: [{
    id: "visitor-faq",
    label: "Draft visitor FAQs",
    target: {
      kind: "ability",
      name: "writing/generate-faq",
      protocolVersion: 1,
      contractVersion: 1
    },
    source: "Selected event text",
    returnFields: ["items"],
    representation: "json",
    handling: "private-until-cleared-or-replaced"
  }]
})
```

The descriptor requests access and supplies no authority. Match the target by name, protocol and contract. Local action IDs are scoped to the installed integration. The example uses the host’s action ID for convenience. Neither that ID nor a display label determines the host action. Accept a strict descriptor with 1–16 unique action IDs and plain labels. Version the interaction independently of the ability protocol. Reject unknown versions, duplicate or malformed entries, unsupported representations, unknown fields and unapproved targets. Show the remedy for the affected action.

Require a plain-language source description and a declared result policy of `display-only` or `private-until-cleared-or-replaced`. Show both as statements by the publisher and include them in the grant. For version 1 use validated JSON objects with nested plain data. Text and list presentation belongs to the consumer. Use type-only contracts or generated wire types. Reserve an exact workflow reference `{ kind: "workflow", name, workflowProtocol: 1, version }` for compatibility reporting. A sandbox cannot start, inspect, approve or receive a durable run. Return a clear unsupported state for a workflow request.

### Private operations

The following are proposed conventional route names. Use private JSON POST routes with explicit permissions and no MCP or public registration. The example bundles need no network, AI, user directory, email, CMS content or draft capability.

| Route on the consumer | Caller and input | Response and checks |
| --- | --- | --- |
| `admin` | Block Kit admin interactions | Render the plugin’s page and action link. Require a bound user. Check the specific operation and record each time. Sensitive settings reads and mutations require administrator rights even when the shared route allows editors. |
| `studio-integration-v1` | Administrator explicitly inspecting `{ v: 1 }` | Return the data-only declaration. No records or model calls. Enforce `plugins:manage`. |
| `studio-prepare-v1` | Authorized user loading `{ v: 1, action, ref }` | Recheck access to the source. Return `{ v: 1, action, ref, revision, declaration, label, input }`. Include only the selected action and source. |
| `studio-receive-v1` | Authorized user sharing `{ v: 1, action, ref, revision, data }` | Check the user, action, source access, revision and exact projected schema again. Apply the disclosed behavior and return a bounded success or error. Never trigger AI or publish content. |

Require `plugins:read` and a bound authorized principal for editor operations. The consumer must enforce its own checks on direct requests. A shared `admin` permission covers all pages using that route. Hiding a settings button cannot protect its handler. Test direct reads and submissions as an editor.

EmDash 1.8 can authorize a suitably scoped, user-bound token on a private consumer route. The sandbox receives `ctx.user` and filtered headers. It cannot reliably distinguish that credential from a browser session. Reject unbound callers and enforce the same record and role checks for every bound user. These routes can neither authorize Studio actions nor spend its allowance. Section 11 specifies the stricter check on Studio itself.

### Launch, review and return

1. The plugin may generate a same-site HTTPS link with EmDash’s URL helper. Block Kit internal page links are scoped to the current plugin. An external link can open a new tab without an opener. Prove site base paths, both admin shells and session continuity. Use only nonsensitive action and plugin selectors plus an opaque, non-authorizing source reference, preferably in a removable fragment. Never expose a record identifier, source, approval, output or session value in a URL.
2. Resolve the selectors against the current site and grant. Before an administrator inspects or a user loads, explain that EmDash can give the plugin account ID, name, email, role and creation date and may include browser, IP, referrer or location information. Repeat the disclosure before sharing. Suppress referrers where supported. Keep account and request details out of model input, diagnostics and consumer payloads. Ordinary plugin use already has its own EmDash context.
3. **Load and review** makes one explicit prepare request, checks the declaration against the approved contract and submits the displayed source to Studio for a review. Treat plugin data and browser claims as untrusted. The example keeps that selection read-only. A new selection requires a fresh review. Include no other draft, retrieved private context, hidden tool output or consumer-supplied prompt.
4. After confirmation Studio validates the full result and displays it in the trusted review. Build a fresh projection from approved top-level keys only. Show all nested values, the exact recipient and any saving behavior beside **Share**. Declining makes no receive call. Nothing leaves Studio automatically.
5. On **Share**, recheck user, action, grant, installation, reviewed selection and the unchanged projected data. Use a short-lived server check bound to the successful result and permitted projection. Submit the strictly projected body immediately via the browser to the fixed consumer route. Do not debit quota, invoke inference or rerun an input-dependent guard just to share. The last admitted answer remains shareable when the allowance reaches zero.
6. The consumer formats the handout or displays the recommendations beside its report. For the examples, disclose that the plugin saves the approved handout or insights privately for the user and selected record until cleared or replaced. Keep at most one current approved presentation per user and source and provide **Clear**. Never save unshared fields. Return to the plugin’s own known page after success. Test the real navigation. No Studio mailbox, collection step, persistent result or automatic redelivery.

### The deliberate tradeoff

**Who may submit what.** The grant authorizes the person to submit any schema-valid input within the approved action’s limits. Studio’s interface uses just the selected snapshot. The browser relays the declaration, reference, revision and input. Studio checks them against the grant and rejects changes after review. It cannot prove the original source of those values or continuously verify access to the plugin’s record. The consumer enforces record access at prepare and receive. Exclude actions that need independent proof of origin or continued record access at dispatch.

**Who receives the answer.** Trust the installed publisher and package for compatible updates. The final Studio check and the plugin POST are separate operations. A release can change in between. An in-flight share can arrive after revocation. An observed change before sending blocks the action. Studio cannot recall data already sent or govern a third-party plugin after explicit disclosure. Sites that require atomic delivery to a particular executable should leave sandbox sharing off.

An authorized person can directly submit other schema-valid data to a consumer. The private route must treat that as user input. It cannot attest model provenance, identify the calling panel, confer permission to change CMS content or act as a general service endpoint. No credential forwarding, external callbacks, arbitrary URLs, cross-origin requests or raw HTML.

### Projection and transfer limits

The requested return fields must be a nonempty, unique subset of required top-level keys allowed by the host. Approve the complete requested set for an action or leave it off. A user shares that exact preview or declines. Reject prototype names, dotted paths, wildcards, optional and unknown fields. Validate the full output, construct a new object with exactly the approved keys and validate that object separately. Enforce the same boundary on native returns, fixtures and live data.

Bound each protocol message and decoded consumer response to 32,768 UTF-8 bytes, with five seconds per consumer operation or stricter host limits. Require 1–64 slug characters per ID, 1–120 characters per label or source description and 1–128 bytes per opaque reference or revision. Bound reads before parsing. Check actual serialized input before review. Before offering a paid sandbox action prove a conservative maximum for the return, including JSON escaping, nested lists, property names, separators and all envelope metadata. Refuse an unbounded or oversized projection. Recheck actual bytes at share time. Never truncate or split a paid request.

Use the existing FAQ field bounds. Bound the analytics summary to 320 characters and recommendations to four strings of 240 characters each. Keep these example-specific rules outside the protocol. Treat unexpected oversized output or a failed receive as a delivery problem. Keep the private answer available for copying while authorized. Never rerun the model to repair formatting.

## 11 · Access, grants and revocation

The extension author declares eligibility. The host chooses exact actions and maximum authority. The administrator approves installed integrations within those limits. The person using a tool still controls each live request and each sandbox disclosure.

| Operation | Administrator | Eligible editor | Other principal |
| --- | --- | --- | --- |
| Existing abilities, private HTTP and MCP | Existing R1 rules | Existing R1 rules | Existing R1 rules |
| Inspect requests, change access or manage models | Current `plugins:manage` authority | Deny | Deny |
| Fixed integration fixture | Example or live grant | Same with editor audience and eligibility | Deny |
| Reviewed live action | Live grant, approved model and bounded request | Same plus host permission and shared allowance | Deny |
| Sandbox share | Valid result and current recipient access | Same within editor grant | Deny |
| Workflow preview, stored runs, background approvals | Existing R2 authority and ownership | Deny | Deny |

On every new Studio `integrations/*` route require an interactive session or host-verified equivalent for external auth. Check the original native request and trusted authentication context. Reject bearer and machine credentials even when user-bound. Deny if the authentication method cannot be established. This requirement applies at Studio’s boundary. Consumer routes follow section 10.

Require `plugins:read` and `content:edit_any` for delegated use under the installed [EmDash permission map](https://github.com/emdash-cms/emdash/blob/main/packages/auth/src/rbac.ts). Administrators use `plugins:manage`. Recheck the enabled user, session, role and active Studio. No browser-provided identity, fabricated administrator, role numbers in extensions or broad delegation through a plugin toggle.

**Guards stay optional.** Keep R1’s [existing preparation behavior](../../../plugins/emdash-studio/sdk-runtime.mjs). Share schema validation and guard evaluation with a separate internal reviewed path. Explicit author opt-in is mandatory for editors even with a guard. When `canExecute` is present, pass the real actor and detached normalized input. Require literal `true`, fail closed on errors or timeouts and recheck after a delayed quota operation immediately before dispatch. A missing optional guard alone cannot cause denial. Never require a placeholder guard that always passes.

### What stays approved

Key the grant by site, installation source, publisher DID and package slug or registered native identity, and local action ID. Bind its scope to the exact capability contract, declared source and input limits, effective output fields and handling, audience, author eligibility, approved policy boundaries, host ceiling and any lower administrator cap. Record separate revisions per action and a consumer disconnect generation. Preserve approved rights across compatible implementation changes. A materially changed purpose, recipient data handling or execution authority needs review. Do not silently reinterpret an existing grant.

A live grant can follow the site’s approved default model inside the administrator-reviewed processing policy. A new model within that policy requires no further plugin approval. Show the actual active model on every live review. Pause if a destination, retention rule, logging policy, routing guarantee or recipient exceeds the approved terms. A temporarily unsupported connection does not erase an otherwise valid grant. Example-only access never becomes live by connecting a model.

### What must be fresh

```ts
interface GrantConfirmation {
  integrationVersion: 1
  integrationId: string
  actionId: string
  reviewId: string
  expectedGrantRevision: string | null
  expectedConfigurationIdentity: string
  confirmed: true
}
```

1. The administrator chooses the audience, example-only or live access and optional lower per-call limit, and approves the exact requested output fields. Show the current terms, changes and the effective model used for this decision. Review multiple selected actions together while retaining a separate confirmation per action.
2. Issue a five-minute administrative review tied to that actor and site. The expected configuration identity covers the complete proposal, current installed recipient and version, action declaration, effective capability and policy, disconnect generation and, for live access, the current [active model approval](../../../plugins/emdash-studio/connections.mjs), route, destination, processing notice, profile and tuning. Exclude an unactivated candidate.
3. At confirmation recompute current terms on the server, compare both expected values, and conditionally save only the reviewed proposal. Null revision permits creation only when absent. Require a fresh snapshot for a conflict. Never substitute a newer model, recipient or broader terms while saving. Fence concurrent changes to effective authority or stage the proposal as inactive and verify the same revisions before activation. Prove that a stale proposal cannot be used, including during the write. No cross-store atomicity is assumed.
4. Return a per-action outcome for a grouped change. Show exactly what was applied and what needs fresh review. Revocation uses current grant state without requiring a healthy provider or a working plugin. Advance the applicable generation and invalidate prior reviews. Disconnect affects all actions of that plugin. Usage survives both operations.

**Example.** If the model changes while an administrator is reading an approval screen, reject that confirmation. If the administrator already granted the action, a later compatible model change keeps access. An editor with a pending generation still reviews the changed request before anything is sent.

## 12 · Reviewed execution and shared usage

### Private Studio operations

Use the existing [EmDash request pattern](../../../plugins/emdash-studio/studio-request.mjs) and fixed private JSON routes under `/_emdash/api/plugins/model-studio/integrations/`. The following are proposed names. Every mutation requires the protocol version, strict body, current access, same origin and EmDash CSRF protection. Use `apiFetch`, same-origin credentials, no cache and no redirects. Reads make no plugin calls, inference requests or writes. Enforce section 11 in addition to route permissions.

| Route group | Purpose | Minimum permission |
| --- | --- | --- |
| GET `status`, `usage` | Return eligible actions, current availability and the caller’s own allowance and breakdown. | `plugins:read` |
| GET `manage` | Installed state, access decisions, usage summaries and remedies. | `plugins:manage` |
| POST `manage/review`, `manage/grant` | Review and apply selected terms with separate expected identities. | `plugins:manage` |
| POST `manage/revoke`, `manage/disconnect` | Remove one action or all access for a plugin. | `plugins:manage` |
| POST `example`, `review`, `confirm` | Use an approved fixture or authorize one bounded request with current input. | `plugins:read` |
| POST `share-check`, `cancel` | Check an approved result immediately before sharing or cancel one interaction. | `plugins:read` |

The Studio browser also calls the fixed consumer routes in section 10. The Studio server never accepts an arbitrary URL for a request. Guard all sensitive sends with the current access state. If the user changes, a role is lost or an access check fails, cancel unsent work and suppress late results. Do not queue it for automatic execution after sign-in.

### One review, one admission

Display the normalized input with defaults, fixed instructions and output requirements, operator notice, model, route, requested output cap, possible charges or retries and remaining allowance. Name the integration and explain what would go back. Review sends nothing to the provider. Fixed examples use the named input, real validation and any guard, with zero model calls or quota consumption.

Issue an unpredictable one-use receipt bound to the actor, site and session, grant generation, installation and release, submitted declaration, source reference and revision, actual provider and model approval, effective policy, action, schema, defaults, instructions and client contract. Expire it after five minutes or at the next UTC day boundary, whichever is earlier. Use server time. On confirmation require the receipt, `confirmed: true`, current interaction generation and **current wire input**. For a sandbox submission also compare the current reference, revision and declaration with the reviewed snapshot. Parse again. Check both canonical wire and normalized fingerprints, including omitted defaults. Reject changed, future-dated, expired, malformed and consumed receipts.

Use [R2’s transfer limits](../../../plugins/emdash-studio/workflow-values.mjs) on Studio routes. Cap raw and canonical request envelopes at 98,304 bytes, input before and after defaults at 81,920 bytes, wrapper at 16,384 bytes and output at 65,536 bytes. Preflight the full confirmation envelope. Apply section 10’s tighter limits at sandbox boundaries.

### Five independent pending reviews

Keep at most five unconfirmed live reviews per site and actor across tabs and integrations. Each has an independent server-issued interaction identity, slot generation and monotonic request sequence. Record the accepted sequence before slow preparation. Publish only when the slot generation and newest sequence still match. A changed input or cancellation invalidates just that review. A late request or response cannot replace newer work or reclaim a closed slot. Never silently evict another review. The sixth reports `REVIEWS_FULL` and offers cancellation of an owned review or waiting for expiry. Free the slot on admission, cancellation or expiry. Distinct admitted calls can be in flight together.

Limit outstanding administrative review groups and result proofs separately to five of each per actor. Check capacity before accepting a paid sandbox request and reserve its proof slot at admission. Refuse excess work without displacing another interaction. Release unused slots on failure, cancellation or expiry. A successful proof can be used once within five minutes of issue, even across UTC midnight. Its validity still depends on current access.

### The allowance and its breakdown

The host sets calls per editor per UTC day and maximum requested output tokens per call. Require positive safe integers. Missing per-call limits disable live integration use. Without a daily allowance, live editor access stays off. Ten attempts at 768 tokens permit at most 7,680 requested output tokens per editor under unchanged limits. The token cap applies to administrators too. Administrators confirm their own attempts and honor host quota policy without spending an editor’s personal allowance. These limits do not cap input tokens, price, provider retries or the site’s total bill.

Use one authoritative daily record per site and immutable editor ID. Update the total and per-integration counters **in the same conditional write** as receipt consumption. Derive attribution from the grant being exercised. It identifies the authorized action path, without attesting which browser panel was used. Sum by stable plugin identity across actions and compatible versions. Include disconnected plugins for that day. The breakdown must reconcile to the total. Show an administrator current-day grouped usage with no source content or other users’ drafts. Use paged, authorized summaries, never separate counters for admission decisions.

Preserve usage through role changes, quota changes, disconnect, version changes and reinstall. Apply a lower daily ceiling against existing admissions. A raised limit cannot expand an approved scope silently. Reset on a strictly later server UTC day. Reject invalid clocks, backward days, overflow and corrupted counters. Never purge a usable day’s counter. After a restore, invalidate prior interactions and reconcile usage or wait for a new UTC day before resuming delegated use.

### Charging boundary and recovery

1. Recheck authority, input, active connection, optional guard, retirement, deadline, supported output limit and allowance. No pre-admission rejection spends quota.
2. In one conditional update consume the exact receipt, preserve other slots and debit the shared and plugin counts together where applicable. Use conditional creation for an absent record. An administrator also consumes a receipt once. Retry only a definite pre-admission conflict with fresh validation and a bounded retry limit. An ambiguous write authorizes no send, even if later reads show a debit.
3. Only the winner runs the [existing quota hook](../../../plugins/emdash-studio/execution.mjs) once with a stable invocation ID. Preserve `playground` attribution separately from R3 authority. After the hook recheck any guard and all current authority, model, recipient, cap, retirement, expiry and cancellation immediately before dispatch. A post-admission veto still uses an attempt. Explain this before confirmation.
4. Verify the actual outgoing body and invoke the approved provider once. No Studio retry, fallback or refund after uncertain delivery. Distinguish not sent, responded and unknown outcomes. Capture reported usage when available, even with refusal, truncation or invalid output. Show zero separately from missing usage. Never forward a failed response. Recheck current access and interaction identity before displaying a successful answer.
5. For a successful sandbox result or fixture, give the browser an expiring proof for the authorized projection. Bind it to actor, session, operation, source revision, grant, current recipient and exact projected-value fingerprint. A bounded server record may contain this metadata for up to five minutes. No answer or input is stored. Compare at `share-check` and consume once. Expiry or failure blocks that Studio share. Delivery remains an immediate, separate browser operation. Never use delivery failure to justify fresh inference.

## 13 · Cloudflare-first infrastructure with a portable core

Reuse [the current R1 provider](../../../plugins/emdash-studio/cloudflare.mjs) for interactive work. The portable dispatcher accepts an approved selection, normalized model request, requested maximum, signal and invocation ID. The provider reports a validated result or sanitized failure with delivery and optional usage. Expose no binding, environment, credential or provider selector to the consumer.

| Path | Reviewed use in Release 3 | Required evidence |
| --- | --- | --- |
| Workers AI binding | Use the current site binding and approved profile. | Inspect the final parameters, binding identity and a single Studio dispatch on an isolated Worker. |
| Cloudflare REST on Node | Reuse the existing server-only account configuration and [REST transport](../../../plugins/emdash-studio/workers-transport.mjs). | Prove the same cap in the serialized request, no credentials in browser bundles, correct usage and failure handling. |
| AI Gateway on a supported Worker binding | Preserve the approved, named Gateway and its processing policy. Show retry implications before confirmation. | Prove the route, outgoing cap and Studio dispatch count. Account separately for possible upstream attempts. Never silently bypass a required Gateway. |
| Independent provider | Qualify against the same portable request and outcome contract before allowing paid integration calls. | Independent synthetic implementation passes offline conformance without Cloudflare globals. |
| Background workflows | Preserve R2’s separate authority, budgets, supported transports, claims, replay protection and owner recovery. | No R3 grant, panel or Gateway eligibility broadens unattended access. |

### Enforce what the review promised

The existing [bounded workflow builder](../../../plugins/emdash-studio/workflow-generation.mjs) accepts a direct binding with retries disabled. Reuse its validation concepts in the interactive path without weakening R2. The [normal request builder](../../../plugins/emdash-studio/workers-profile.mjs) can omit a limit without configured tuning or a default. A working R1 connection alone cannot prove a cap.

Take the smallest of host ceiling, action grant, approved tuning or default when tighter, and supported maximum. Refuse unsupported models and limits below the model minimum before admission. Emit exactly one of `max_tokens` or `max_completion_tokens` with the effective positive value. Preserve schema format, reasoning settings, other tuning, approval identity and original settings. Verify the final body on each transport. Return `LIMIT_UNSUPPORTED` with HTTP 409 when a requested guarantee cannot be honored.

Resolve current bindings per request because [Cloudflare may reuse isolates](https://developers.cloudflare.com/workers/runtime-apis/bindings/#making-changes-to-bindings). Recheck retirement, active model authorization, profile, destination, transport and operator revision. [Gateway retry settings](https://developers.cloudflare.com/ai-gateway/configuration/manage-gateway/) can multiply upstream attempts. An operator who changes retry, retention or routing policy must refresh the effective configuration revision and notice. If site policy requires exactly one upstream attempt, require a verified no-retry route or block the action. Never equate admission counts with billed attempts.

### Storage and isolation

Use EmDash’s site database for grants and versioned usage records. Prefer an indexed, Studio-owned EmDash storage collection for paged daily summaries and conditional updates. Grant changes use versioned settings or the equivalent record operation. Store a bounded set of review fingerprints and deadlines separately from payloads. An in-memory implementation and SQLite must satisfy the same conditional semantics as D1. No separate interactive run database or Cloudflare Workers KV dependency.

Use authoritative reads for permission decisions, bound parameters and conditional writes. During a mixed Worker rollout, keep the effective policy revision visible to every serving version. Pause affected actions if a version cannot enforce the current policy. [D1 batches](https://developers.cloudflare.com/d1/worker-api/d1-database/) roll back on errors. A predicate matching zero rows is a normal result. Check write outcomes and guard dependent changes. Never hold a transaction over network activity. [Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/#accuracy) is optional traffic protection. Its approximate counts cannot enforce the allowance.

Keep EmDash’s R2 bundle storage, Worker Loader, `LOADER` and `PluginBridge`. Preserve [the site’s sandbox requirements](../../plugin-sandbox.md), [Worker entrypoint](../../../src/worker.ts), scheduled handler, `remoteBindings: false` and deployment controls. Use the same sandbox artifact under Node/workerd and Worker Loader. Maintain R2’s existing Workflows and run-store configuration independently. No new infrastructure per consumer.

## 14 · Privacy, diagnostics and testing

Keep raw inputs, provider responses, generated answers, source data, cookies, account context and review credentials out of URLs, browser persistence, usage records, copied diagnostics, telemetry, logs and persistent Studio history. Keep only the transient review state needed for the current interaction and the minimal server metadata in section 12. Expired proofs are unusable even before removal. Clean expired metadata on writes and provide a bounded operator cleanup for inactive records. Preserve current-day accounting. Disclose provider policies and any plugin-owned saving separately.

| Condition | Response | Recovery |
| --- | --- | --- |
| Client or target incompatible | `CLIENT_INCOMPATIBLE` · 409 | Show the missing or mismatched contract and remedy. |
| Disabled or incompatible integration | `INTEGRATION_UNAVAILABLE` · 409 | Keep ordinary features usable. Inspect or reconnect if authorized. |
| Access denied | `PERMISSION_DENIED` · 403 or generic unavailability | Stop affected work and verify the user. |
| Stale, expired or spent review | `REVIEW_CHANGED` · 409 | Discard it and review current terms if another attempt is appropriate. |
| Five active reviews | `REVIEWS_FULL` · 409 | Finish, cancel or wait. No automatic eviction. |
| Invalid or oversized payload | `INVALID_INPUT` · 400 or `TOO_LARGE` · 413 | Identify the field or limit without echoing data. |
| Unsupported limit or retry guarantee | `LIMIT_UNSUPPORTED` · 409 | Change the limit or choose a compatible approved route. |
| Exhausted daily allowance | `RATE_LIMITED` · 429 | Show per-plugin counts, UTC reset and admission status. |
| Provider or authority unavailable | `PROVIDER_UNAVAILABLE` · 503 or an availability error | Preserve settings and withhold the operation. |
| Unknown delivery | `OUTCOME_UNKNOWN` · 502 or lost response | Explain potential charges. Check provider records or the receiving plugin. Never repeat automatically. |

Use the standard EmDash error envelope. Report refusal, truncation and validation problems separately. A new optional integration event can include opaque request ID, authorized integration, phase, action, duration, admitted count, delivery status and reported usage. Preserve existing R1 event types. Reporting failures cannot trigger retries. Distinguish a browser-observed plugin response from proof of an exact receiving executable.

**Conformance.** Ship a headless test harness with explicit actors, clocks, contracts, prepared fixtures, an independent provider, simulated state changes, ordered and reversed requests, unknown delivery and interrupted storage. Test examples with outbound requests blocked. [Workers AI has no local inference simulator](https://developers.cloudflare.com/workers-ai/configuration/bindings/). A connected development binding can incur real usage. Keep live qualification separate and explicitly authorized.

## 15 · Distribution, adoption and upgrade

Use additive exports in the [existing Studio package](../../../plugins/emdash-studio/package.json). Supply tested public entrypoints, declarations, styles and all runtime files. Independently pack Writing Tools, the analytics capability, the native panel, both sandbox consumers and a blank non-Lakefront host. Reuse EmDash’s [native distribution](https://docs.emdashcms.com/plugins/creating-native-plugins/distributing/) and sandbox CLI. No new scaffolder or Studio account. Ship guides for registration, consumption, data disclosure, role checks per admin operation, offline validation, diagnostics and withdrawal.

### A real capability baseline

The current [Writing Tools package](../../../plugins/emdash-studio/examples/writing-tools/package.json) is a private example. Prepare it for supported distribution under an owner-approved package name. Its stable capability references are independent of npm naming. Plan to publish it at the distribution gate and adopt it on Lakefront alongside existing tools. No package publication, site registration or deployment is part of this draft.

| Host capability | Input → output | Compatibility decision |
| --- | --- | --- |
| [Writing Tools](../../../plugins/emdash-studio/examples/writing-tools/studio.mjs) · `writing/generate-faq` contract 1 | `content` → `items` | Required by Event Guide and the native example. Preinstall on clean qualification hosts. Preserve the museum fixture. |
| [Lakefront](../../../src/lib/model-studio-playground.ts) · `lakefront/draft-faqs` contract 1 | `page_text` → `suggestions` | Both extensions display “Writing tools”. Show the qualified names. Preserve Lakefront’s instructions and consumers. Never alias fields. |
| Lakefront · `lakefront/page-faqs` `1.0.1` | Page text → word counts and suggestions | Keep its definition, dependencies and run ownership intact. Test the legacy-only site and coexistence with Writing Tools. |
| Analytics · `insights/analyze-traffic` contract 1 | Structured metrics → four validated fields | Separate trusted capability. Install once for the reporting example. |

### Upgrade matrix

The [current Briefs example](../../../plugins/emdash-studio/examples/briefs/studio.mjs) still says `briefs/faq-brief` `1.0.0`. Compared with `500a24f`, the compiled identity on `ea19d7c` includes new `whenToUse`, `outcome`, three step summaries and one skip reason. Capture current identities before changing registration. Version strings alone cannot establish compatibility. Include an older stored plan in the migration rehearsal.

| Installation | Required behavior |
| --- | --- |
| Legacy R1 or R2 only | Keep prior registrations, clients, routes, scopes, [R1 setup](../../../plugins/emdash-studio/PLATFORM.md) and R2 owner controls. Verify unchanged plans against the current baseline. |
| R3 only | Register each trusted export once. Resolve named actions and allowlists with all integration grants initially off. |
| Mixed versions | Retain unrelated legacy definitions. Remove only duplicate registrations. Reject duplicate objects and inconsistent peer resolution. |
| Dependent packages | The [current Briefs peer](../../../plugins/emdash-studio/examples/briefs/package.json) pins Writing Tools `1.0.0`. Rebuild once with a tested compatible peer range and direct capability dependencies. Prove a later compatible patch needs no dependent rebuild. |
| Outstanding workflows | Pause affected admissions, drain to completion or expiry, or keep an executor for the original compiled identity. Never transfer an in-flight paid step to a new plan. Test cold execution and recovery. |
| Withdrawal and rollback | EmDash 1.8 rejects explicitly targeting an older version. Test latest-release selection following withdrawal, or uninstall followed by an allowed older installation. Test native package rollback with matching peers separately. Preserve counters, revocations, compatible recovery and current site settings. |

Invalidate stale interactive receipts before a cutover. Reassess current permissions and disclosures after restoration. Never issue a paid request merely to migrate data.

## 16 · Milestones and release decisions

| Milestone | Demonstration | Decision |
| --- | --- | --- |
| 1. Local exchange | Complete section 3 with private bundles, actual admin, synthetic provider, role and access changes and controlled concurrency. | Establish feasibility without publishing a plugin. |
| 2. Portable Extensions SDK | Deterministic definitions, contract dependencies, compatible patches and exact stored-plan checks. | Preserve old packages and portability. |
| 3. Shared execution | Administrative review, optional guards, bounded providers, five reviews and atomic daily usage. | Stop for stale authority, duplicate admission or unenforced limits. |
| 4. Sandboxed consumers | Event Guide and Analytics Insights exchange typed data, handle denial and continue without Studio. | Verify both plugin pages show their own results. |
| 5. Native integration | Typed panel, one-field draft import, manual fallback, review and projection. | Verify controlled and observable changes separately. |
| 6. Administration and merge readiness | Settings, per-plugin usage, approval changes, diagnostics, migration, clean installs and regressions. | Apply the merge list below. |
| 7. Distribution and public qualification | Authorized listings, ordinary registry installation, isolated live checks, independent trials and release artifacts. | Apply the publication list below. |

### Before merging code

- Pass the merge evidence in section 17 using private artifacts, real local sandbox and admin, simulated inference and automated checks.
- Demonstrate authorization, privacy, request limits, per-plugin accounting, revocation, failures, backwards compatibility and rollback.
- Pass the project’s Node 24 typecheck, tests, build, packed-install and populated browser checks. Keep unfinished public integrations disabled or clearly experimental. No live calls, public listings or timed human trials are required for this gate.

### Before publishing Release 3

- Repeat the applicable automated checks on the release artifacts. Obtain approval for the publishing identity, Writing Tools distribution and example listings. Confirm real registry installation with zero per-consumer site edits, deployments or credentials.
- Complete isolated live qualification, the independent trials in section 18 and the public evidence in section 17. Resolve applicable [R1](../plans/2026-12-26-model-studio-release-1-verification.md) and [R2](../plans/2026-12-26-model-studio-release-2-qualification.md) publication items.
- Record release, licensing, support, maintenance and rollback decisions. Report external blockers explicitly. A merge never authorizes deployment, publication or paid testing.

## 17 · Acceptance matrix

Keep the 32 traceable IDs. **Merge** marks 28 automated or local checks. **Publish** marks four additional gates for the public release. Record commit, artifact, environment, procedure, result and remaining uncertainty per check. A publication dependency cannot turn a passed local check into a failed merge check or count as a public pass.

### Packages and contracts

| ID | Gate | Required evidence |
| --- | --- | --- |
| R3-01 | Merge | Pack Studio, both capability examples, native panel and two separate private sandbox bundles. Install outside Lakefront on Node/SQLite and a local Cloudflare host. A blank site needs no AI or examples. |
| R3-02 | Merge | Import the portable resolver and harness with framework, host, network and Cloudflare dependencies blocked. Run independent provider and memory-store conformance. No server code, secrets or bindings in browser or consumer bundles. |
| R3-03 | Merge | Register Writing Tools once. Verify two abilities and one workflow. The museum fixture yields nine source words, two FAQs and four answer words. The short case yields four, null and zero. Use a direct cross-extension dependency. |
| R3-04 | Merge | Reject unsupported protocols, missing contracts, cycles, duplicate qualified names, shadow objects, missing allowlists, bad fixtures and route collisions. A compatible patch resolves. A bad consumer affects only its own access. |
| R3-05 | Merge | Verify input, output and wire schemas, omitted defaults, nested false and zero, strict unknown keys, UTF-8 escaping, envelope limits and one-byte overflow. Refuse unbounded paid returns before dispatch. Type-check public examples. |
| R3-06 | Merge | Exercise legacy R1, existing R2, mixed, blank, full and standalone installs. Compare HTTP and cold workflow plans. Preserve prior tools, links, consent and MCP permissions. Test Lakefront before and alongside Writing Tools, including their identical display names. |

### Everyday use

| ID | Gate | Required evidence |
| --- | --- | --- |
| R3-07 | Merge | Verify six-tab navigation in both shells, extension attribution and Settings → Integrations. Show missing capabilities, inactive consumers and incompatible connections accurately. Deny editor access to management pages and operations. |
| R3-08 | Merge | Native panel retains only the selected field, supports manual fallback and never writes content. Test observed edits and reversions, unobserved edit-back limits, entry and locale switches, access loss, stale responses and the native trust notice. |
| R3-09 | Merge | Run the same private consumer artifact under Node/workerd and local Worker Loader. Prove isolation and route permissions with no network or model access. Inspect account disclosure and absence of caller data from the model payload and logs. |
| R3-10 | Merge | Trace Event Guide through load, review, confirm and immediate share. Cancel before generation, decline share, revoke before the final check and simulate an in-flight share. Test proof capacity, expiry and midnight. Verify the plugin’s disclosed saving and clearing, with no Studio return storage or retry. |
| R3-11 | Merge | Accept in-scope user input without assuming record provenance. Reject changes after review, redirects, unknown or disabled recipients, excess data, forged roles and malformed outputs. Escape markup. A direct consumer POST cannot authorize inference or CMS changes. |
| R3-12 | Merge | Test populated JavaScript admin on desktop, mobile and narrow panels. Verify keyboard and screen reader use, zoom, contrast, forced colors, reduced motion, both themes and two panels in one tab. Keep private data out of URLs and persistence. |

### Authority and accounting

| ID | Gate | Required evidence |
| --- | --- | --- |
| R3-13 | Merge | Test administrator, editor, author, disabled and anonymous access with real middleware and CSRF. Deny tokens at Studio. Verify bound-token and record checks on consumer routes. Editors cannot read or change settings through `admin` or gain raw model, MCP or background authority. |
| R3-14 | Merge | Independently remove author opt-in, host permission, quota, grant and model approval. Allow an eligible opted-in action without a guard. Deny false, throwing or changed guards after a delayed hook. Preserve the legacy FAQ model permission. |
| R3-15 | Merge | On SQLite and local D1 race duplicate confirmations and the last available attempt across plugins. Test midnight, ambiguous writes and independent in-flight work. Verify one debit per admission and a per-plugin breakdown that sums to the total through disconnect and reinstall. |
| R3-16 | Merge | Reject stale inputs, changed defaults, invalid deadlines, wrong actor, recipient or active model. A failed access check cancels prior unsent decisions even after recovery. Pre-admission rejects cost zero. Post-admission vetoes cannot trigger a retry. |
| R3-17 | Merge | Inspect both token field variants on controlled binding, REST and Gateway requests. Cover tighter tuning, unsupported minimum, HTTP 409, route policy, refusal, invalid output, missing versus zero usage and unknown delivery. Verify one Studio dispatch. |
| R3-18 | Publish | On isolated infrastructure verify real binding, Node REST and supported Gateway paths within a new authorized budget. Give one editor two attempts. Use a native and a registry action, share the second result at zero remaining, deny the third attempt and verify quota, reported usage and revocation. |
| R3-19 | Merge | Regress administrator workflows, mock previews, stored recovery, cold starts, current permissions and changed plans. Verify opt-in discovery of a safe local MCP tool. No integration route is exposed. |
| R3-20 | Publish | Record all independent timed trials and the comparison in section 18, packed artifact checks, supported versions, rollback instructions and public distribution decisions. No automation timing substitutes for a participant. |

### Registry adoption and lifecycle

| ID | Gate | Required evidence |
| --- | --- | --- |
| R3-21 | Publish | Install both compatible consumers through normal registry administration, inspect requests, enable access and use them. Record publisher, approved release and unchanged host code, credentials, infrastructure configuration and deployment IDs. No native companion. |
| R3-22 | Merge | Discover installed candidates without executing them or disclosing the user. Test missing marker metadata, explicit inspection after disclosure, a malformed descriptor and unchanged unrelated access. Use controlled registry state locally. |
| R3-23 | Merge | Begin in the originating Block Kit page and finish with the correct visible result there. Include one combined load-and-review action, explicit share, cancellation, source revision mismatch, expired proof, browser navigation and a changed formatted answer. |
| R3-24 | Merge | Independently authorize Event Guide and Analytics Insights for the FAQ capability. Revoke one with an open review. The other keeps its rights and the remaining shared allowance. New access never restores a revoked receipt. |
| R3-25 | Merge | Test updates, changed requests, disable and re-enable, retained data and rollback. Compare read-only absence, lookup failure, confirmed uninstall on mutation, changed install time and indistinguishable reinstall. Verify disconnect survives all cases and unrelated access stays intact. |
| R3-26 | Merge | Change model, recipient, projection, limits or reviewed policy before or during grant confirmation. Reject stale proposals and race two administrators. A completed compatible grant follows an approved model switch. A pending inference needs fresh review. |
| R3-27 | Publish | Repeat lifecycle and disclosure checks on real installed bundles across Worker version changes. Verify observed changes stop pending sends. Record the in-flight race without claiming atomic recipient verification. Confirm no silent resend or unrelated revocation. |
| R3-28 | Merge | Require `items`, `suggestedTitle` and `internalNotes` on a synthetic output. Authorize only `items`. Inspect the actual sandbox receive body, native response and inferred type. Reject extra fields, nested selectors and tampering. |
| R3-29 | Merge | Open five reviews across integrations. Refuse the sixth without eviction. Reverse request and completion order, cancel and reuse a slot, and prove older work cannot replace a later review or spend the same allowance twice. |
| R3-30 | Merge | Independently package Analytics Insights. Use structured numeric inputs, report-specific permissions, a different contract and a strict two-field projection. A changed recommendation must appear beside its report. |
| R3-31 | Merge | Rehearse section 15 with old and rebuilt Briefs peers, compatible patches, duplicate objects, current and older compiled plans, outstanding R2 runs, native rollback and preserved usage. Never replay a paid step. |
| R3-32 | Merge | Exercise Studio missing, disabled, incompatible, disconnected, out of quota and later restored. Ordinary events, reports and editing still work. No unapproved transfer, unexpected activation or hidden inference. |

## 18 · Qualification and success measures

### Independent trials before public release

Use participants who did not build or rehearse the examples. Supply only published instructions and documented starting conditions. Measure total elapsed time, active interaction and infrastructure or service waiting separately. Count overlap once. Report help, errors, failures, software versions and external delays. Thresholds apply to elapsed time. Time the host’s one-time setup separately.

| Trial | Starting point and observable finish | Target |
| --- | --- | --- |
| First extension | From a blank Studio host, register Writing Tools, run the offline workflow and inspect its result. | ≤10 minutes |
| Original native integration | Add a different reviewed feature to a working plugin, demonstrate input protection and display a typed answer. | <30 minutes |
| Original sandbox integration | With an available capability and runner, implement a new source and result handler, bundle it, decline once and complete a reviewed exchange. | <30 minutes |
| Install and enable | From an existing approved listing, install via the registry, inspect, grant and verify access in a separate editor session. | <5 minutes |
| Approve or revoke | Starting in Settings → Integrations, measure each operation separately through verified effective access. | <2 minutes each |

### The editor task must be faster

Compare the integrated path with manually copying the same kind of data into a separate approved tool and putting the answer back. Use equivalent synthetic tasks, the same capability, response quality and comparable latency. Test both examples. Alternate which path comes first, with participants in both orders. Record sample size and disclose controlled providers.

Start when the editor is viewing the source in the plugin. Stop only when the correct handout or recommendation is visible in that plugin. Count all clicks, switches, reloads and waits. For each participant subtract their manual completion time from their integrated time. **Pass each example only if the median paired difference is below zero, correctness and completion are at least as good, and there is no unintended disclosure.** Report incomplete attempts and assistance alongside timing. No pass without complete pairs in both orders. Four clicks alone prove nothing about speed.

### Live qualification

Use synthetic records, distinct test users, an isolated Worker, sandbox and separate test databases and bundle storage. Verify each binding and destination. Use separate workflow resources when testing durability. A [Worker Version URL](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/) can still use production bindings. Never rely on it for isolation.

Obtain a fresh call budget before paid tests. List connection tests, each supported transport, editor attempts and potential Gateway retries separately. Do not reuse previous allowances. Verify concurrent admissions against real D1. Stop on ambiguity. Record actual usage when available, the outgoing token bound, Studio dispatch count, observed upstream attempts and what could not be measured. No unapproved generation or duplicate Studio dispatch per confirmation is acceptable.

### Evidence at drafting

The rebased baseline is `ea19d7c` with EmDash 1.8.0. On Node 24.24.0, `node --test plugins/emdash-studio/tests/*.test.mjs` passed **341 existing tests**. Comparing compiled FAQ brief manifests confirmed the identity change described in section 15. The [admin verification record](../../verification/2026-12-27-model-studio-admin/README.md) and prior release records document existing behavior.

**All R3 evidence remains open.** The route sketches and SDK additions are proposals. No R3 product code, public account selection, registry publication, paid inference or deployment is part of this revision. After review the first implementation decision is whether the private local exchange meets section 3.
