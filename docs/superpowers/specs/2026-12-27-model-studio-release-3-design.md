# Model Studio · Release 3

**Extensions & Integrations** · Product and technical scope · 27 December 2026 · Draft 2 for review

**Connect AI once. Build, distribute and operate intelligent features across EmDash.**

An administrator installs Event Guide from the EmDash registry, approves one AI action and lets editors draft visitor FAQs. The editor starts in Event Guide, reviews what will go to the model and decides what goes back. After initial platform setup, each compatible registry plugin needs zero new credentials, site code changes or deployments.

## 01 · Release decision

**Standard registry installation is a release requirement.** Prove the whole journey through EmDash’s ordinary administration interface before freezing the SDK or building out the screens. A manually registered bundle can help debug the runner. It cannot pass the release gate. The proposed host support in sections 3, 5 and 10 remains unverified on EmDash 1.8.0.

| Audience | Promise | Evidence |
| --- | --- | --- |
| Developers | Build a plugin using an approved capability without implementing AI infrastructure. | Independently package a registry consumer, a native React panel and an extension using public contracts. |
| Administrators | Connect AI once and control installed plugins individually. | Discover requests, inspect recipients and limits, enable selected actions and revoke one consumer while another keeps working. |
| Editors | Use AI inside familiar tools and control what information leaves them. | Review the exact request. For a sandboxed plugin, see the answer privately before sharing approved fields. |

Release 1 supplies abilities, models, fixtures and the Playground. Release 2 composes them into workflows, including administrator-authorized background runs. Release 3 distributes access through integrations. Future agent work will use the [Cloudflare Agents SDK](https://developers.cloudflare.com/agents/) directly with these capabilities and authorization rules.

### Scope

- **Required.** Versioned extensions and dependencies, a shared public integration protocol, standard registry discovery and lifecycle, native SDK and React integration, administrative approval and revocation, individually reviewed actions, enforced editor quotas, offline examples and conformance, R1/R2 compatibility, migration, independent installs and isolated Cloudflare qualification.
- **Required proof of generality.** Two independently built sandboxed consumers must work. A minimal **Integrations** screen with management, access status and recovery is part of the core journey. The second example and screen need only the functionality in this specification.
- **If capacity permits.** Declarative native field mappings beyond the sample, richer diagnostics, per-integration usage reports and administrator-only workflow previews from an integration. The underlying R2 workflow checks remain mandatory. A missing optional feature must have a clear unavailable state.
- **Deferred.** A Studio marketplace, a second installer, arbitrary sandbox-supplied abilities or prompts, unrestricted plugin calls, automatic provider selection, new providers, public execution, automatic saving or publishing, visual workflow building, autonomous agents, Queues and Durable Objects. EmDash Actions and Markdown conversion remain separate work.

**Decisions proposed in this draft.** Use one host adapter, passive discovery followed by explicit inspection, a protected five-minute return to the originating plugin and up to five independent pending reviews per person. The proposed storage, timing and size limits need validation at the first gate. Qualify new paid integrations first on the direct Workers AI binding. Section 3 sets the conditions for accepting that design.

## 02 · What people will do

### Install and approve

1. The site developer installs Studio and EmDash’s sandbox infrastructure once. They register trusted extensions, expose named capabilities, configure the host adapter and set ceilings. An administrator approves a compatible model in Connections for live use. Offline examples work before that last step.
2. An administrator uses **EmDash → Plugins** to install and activate Event Guide through the registry, reviewing EmDash’s own permission request. Studio lists it under **Integrations → Available**. No inference, plugin probe or grant occurs.
3. **Inspect request** explains any account information the plugin will receive. The administrator checks the publisher, requested capabilities, output fields, destination, actual limits and compatibility. They approve **Draft visitor FAQs** for administrators and eligible editors. Other requests stay off.
4. The administrator installs Analytics Insights the same way. Both plugins inherit the approved site connection. Each retains its own access decision. Disconnecting one leaves the other and its users’ remaining allowance intact.

### Event Guide

In the plugin’s own Block Kit page, the editor chooses **Draft visitor FAQs** for a fictional museum event. The private Studio review identifies Event Guide, the selected action and what loading the source will disclose. **Load details** retrieves only the selected input.

> The museum opens at noon. Entry costs five dollars.

**Try example** uses the labeled museum fixture and two fixed answers. **Review request** shows the live input, model, processing notice, cost warning and remaining allowance. **Generate FAQs** permits one attempt. The user sees the result in Studio first. **Keep in Studio** ends the exchange. **Share two FAQs with Event Guide** previews the exact pairs, recipient and temporary storage. After approval, **Show approved result** in the original plugin formats the pairs as a visitor handout. Changing a pair in a controlled test must change the handout. Nothing publishes.

### Analytics Insights

A separately built sandbox plugin owns a synthetic report. It sends typed measurements such as organic visits up 18%, consultation visits down 12%, mobile bounce rate 64% and the landing path `/hosting`. It requests `insights/analyze-traffic` contract 1. The trusted extension returns `summary`, `observations`, `recommendations` and `confidenceNotes`. After approval, the plugin receives only `summary` (up to 320 characters) and `recommendations` (up to four strings of 240 characters each). It displays them beside the metrics. No raw visits, customer details or real site data enter the example.

For the independent revocation test, Analytics Insights also declares **Draft report FAQs** as a second request for the existing `writing/generate-faq` capability. Leave it off by default. This lets two different registry installations use the same capability without introducing another extension or modifying site configuration.

### Native editor panel

A separately installed React panel offers **Use current text** or manual entry, local **Count words**, the same FAQ action and a copy control. It preserves the draft and stays usable without draft access. Administrators can inspect the registered workflow in the Workflow Playground. A permitted editor never gains workflow or model administration through the panel.

**Optional dependency.** With Studio missing, off, incompatible, disconnected or over quota, Event Guide still shows events, Analytics Insights still shows reports and the native plugin still edits normally. Offer one concise explanation where AI would appear. Hide unavailable actions when the host can signal absence. If the plugin cannot detect Studio, offer an explicit availability check with a usable return path. Avoid broken links, recurring prompts, background polls and fallback inference.

## 03 · The first decision gate

[EmDash recommends sandboxed plugins](https://docs.emdashcms.com/plugins/creating-plugins/choosing-a-format/) for most authors. The [registry installer](https://docs.emdashcms.com/plugins/installing/) supplies distribution, activation and removal. The missing proof concerns authority between installation and the moment the receiving code sees a result.

| Approach | What it offers | Decision |
| --- | --- | --- |
| Configure each consumer in site code | Simple for a controlled demonstration | Keep as a developer fixture only. Installing the next compatible plugin would require another deployment. |
| Verify a plugin and then post its result to a URL | Works with ordinary authenticated routes | Reject for private results. A later request could resolve to different code. |
| One trusted host adapter with a user-mediated exchange | Reuses EmDash isolation and allows install-time discovery without per-plugin code | Preferred feasibility path. Require verified lifecycle and delivery evidence before promising support. |
| Narrow upstream EmDash capability | Exposes the missing guarantees at the host that already owns installation and dispatch | Pursue if the supported adapter surfaces fall short. Record the minimum compatible release and rerun the same gate. |

### What exists and what needs proof

- **Documented surfaces.** [Block Kit](https://docs.emdashcms.com/plugins/creating-plugins/block-kit/) supports plugin-local page navigation and external links. A same-site absolute HTTPS link can be a launch affordance. Validator acceptance proves neither a working browser transition nor caller identity. [Private routes](https://docs.emdashcms.com/plugins/creating-plugins/api-routes/) carry user and request context. The installed `PluginContext` exposes no general private service call to another plugin.
- **Version-specific evidence.** In the installed `emdash@1.8.0` source, `src/api/handlers/registry.ts` verifies releases. `src/api/handlers/marketplace.ts` stores manifest and code separately. `src/plugins/state.ts` records plugin state and a site-wide change counter. The [manifest](https://docs.emdashcms.com/plugins/creating-plugins/manifest/) schema in `src/plugins/manifest-schema.ts` has no Studio field. Avoid dependence on an unknown key surviving packaging, verification and normalization.
- **Candidate seam.** EmDash exports `SandboxRunnerFactory` and `SandboxedPluginInstance`. Investigate whether the host can observe an authenticated Block Kit action and deliver through a verified, immutable loaded instance while retaining EmDash’s permission checks. The installed Cloudflare runner in `@emdash-cms/cloudflare/src/sandbox/runner.ts` uses ID and version in instance identity and resolves a Worker at invocation. A wrapper, handle label or cached manifest alone proves too little. Lakefront’s [compatibility wrapper](../../../src/lib/plugin-sandbox.ts) demonstrates a local seam only.
- **Required proof.** A supported installation must supply verified manifest and executable provenance, per-installation continuity, a trusted user-bound origin, conditional access checks and delivery to that implementation. Isolate version-specific reads in the EmDash adapter with version checks and conformance tests. No direct core imports of host internals, forked runtime, loader replacement or reliance on Lakefront patches.

### Milestone 1 demonstration

On a clean host with the proposed one-time setup, record all ten steps with synthetic data, an instrumented provider and the real registry and sandbox paths.

1. Install a consumer through the ordinary registry UI and activate it.
2. Resolve its verified identity and supported contract. Prove passive discovery reveals no caller to the plugin.
3. Enable one previously registered action with a current administrator review.
4. Initiate from the consumer’s own page as a distinct eligible editor.
5. Load and review a synthetic request, including a cancel path.
6. Execute through the shared Studio service. Race confirmations and prove a single admission.
7. Return only the approved fields and display a result derived from them in the correct plugin.
8. Revoke access. Check pending work and a second consumer using the same action.
9. Exercise update, disable, re-enable, uninstall with retained data, identical reinstall, rollback and mixed Worker versions.
10. Compare the initial and final deployment IDs, host configuration, code and credentials. Show no per-consumer changes. Also test when the Studio integration is unavailable.

**Stop if any guarantee is missing.** Document the failing step, installed versions, minimal reproduction and the smallest upstream change. Evaluate a host-issued installation generation, access to the verified installed descriptor and conditional invocation bound to a specific loaded implementation and actor. Assess maintenance and compatibility, record an upstream proposal and repeat the gate on a supported release. Keep R3 unqualified while blocked. Do not advertise a registry integration based on a native companion, a pasted result or a manually configured bundle.

## 04 · Who owns each part

| Layer | Reuse | Studio responsibility |
| --- | --- | --- |
| Trusted extension | [Native npm packages](https://docs.emdashcms.com/plugins/creating-native-plugins/distributing/), R1 abilities and R2 workflows | Resolve one explicit, versioned export and enforce host allowlists. A native extension runs with full host trust. |
| Consumer | EmDash [registry](https://docs.emdashcms.com/plugins/registry/), [publishing tools](https://docs.emdashcms.com/plugins/creating-plugins/publishing/), native React or Block Kit | Describe capability requests. Supply typed input and render a permitted result. Studio never installs consumer code. |
| EmDash host | Plugin state, auth, CSRF, route permissions, [sandbox](https://docs.emdashcms.com/deployment/plugin-sandbox/) and [plugin storage](https://docs.emdashcms.com/plugins/creating-plugins/storage/) | Adapt verified identity, lifecycle and conditional delivery. Enforce user, grant and quota checks. Keep approval separate from EmDash install consent. |
| Portable core | R1 schemas, provider contracts and R2 compiler | Compile, negotiate, validate, project and decide access through explicit inputs. No EmDash, React, Worker or database imports. |
| Infrastructure | [Connections](../../../plugins/emdash-studio/PLATFORM.md), Workers AI, existing REST and Gateway, EmDash’s D1 and R2, [Dynamic Workers](https://developers.cloudflare.com/dynamic-workers/) and [Workflows](../../../plugins/emdash-studio/WORKFLOWS.md) | Qualify direct bounded inference and authoritative accounting on Cloudflare. Keep workflow storage and host bindings behind adapters. |

A **capability** is a registered ability or workflow. A host **action** exposes a specific capability under fixed limits. An **integration** is a consumer’s request to use it. A **grant** is the administrator’s decision about one integration and action. A **review** is one person’s consent to one particular request. No declaration, installation, grant or launch constitutes inference consent.

## 05 · Installed identity and lifecycle

### Discover without running consumer code

On first open and **Recheck**, read the host’s local verified inventory, activated state and normalized manifest. Look for a private POST JSON route named `studio-integration-v1` with the expected metadata. It marks a **candidate**. Missing or unsupported markers cannot execute. No scans of remote registries, probing every plugin, inference, model discovery, settings writes or hidden requests carrying a user’s identity. Bound and paginate inventory reads.

On explicit **Inspect request**, show the publisher, relevant EmDash capabilities and account disclosure in section 10 before invoking that exact installed plugin’s descriptor route. Validate the returned data without executing instructions. Present each action as compatible, unavailable or incompatible with a remedy. A future verified static descriptor can skip this call if it provides the same validation. Prove the marker survives the real CLI, registry, installation and runtime. EmDash 1.8’s `getPluginRouteMeta` can return fallback private metadata for an unrecognized sandbox route. Require a positive declaration in the verified normalized manifest. Neither a fallback response nor an unverified listing qualifies.

### Establish continuous identity

| Identity | Authoritative inputs | Use |
| --- | --- | --- |
| Installation | Site and Studio installation, registry source, publisher DID, slug, actual EmDash runtime ID and a host-issued unique installation epoch | New epoch on every creation, even if ID, version, timestamps and retained settings match. Never derive the runtime ID from the slug. |
| Loaded release | Installation, installed version, verified release identity, fingerprint of actual normalized manifest and executable bytes, scoped lifecycle generation and active state | Verify what will actually run. Match the host’s verified installation record to the loaded implementation. Block during partial updates. |
| Approved action | Installation and release, canonical requested action, negotiated protocol, trusted capability, exact recipient, allowed fields, audience, limits and active processing configuration | Independent monotonically changing grant generation for each installation and action. Section 11 covers administrative confirmation. |
| Interaction | Site, authenticated actor and session binding, installation, action, grant generation, interaction ID, source selection revision and expiry | Pin the origin and return destination. A user-supplied ID, URL or declaration never establishes these facts. |

Use the site-wide plugin generation to invalidate inventory caches and trigger fresh checks. An unrelated installation must leave other approvals usable. Installed and activated timestamps, version strings, plugin-owned state, lifecycle hooks observed by a running process and snapshots taken on either side of a change cannot prove continuity. Require a durable host event or mutation record that captures every relevant transition, including uninstall and identical reinstall between reads. Keep a per-installation counter or equivalent non-reusable epoch across restarts, with durable tombstones or unique incarnations to prevent reuse. A missed transition, unsupported host version or unknown provenance blocks the affected path until continuity can be re-established and access reviewed.

### State transitions

| EmDash or Studio event | Required outcome |
| --- | --- |
| Install and activate | List a candidate. No grant. Bind any later approval to this incarnation only. |
| Disable or lose activation | Suspend immediately at the next authoritative check. Invalidate launches, reviews and undelivered returns. Re-enabling requires fresh approval under a new generation. |
| Change the descriptor | Recompute compatibility. Block a changed or removed request. New actions start off. Preserve other unchanged actions on the same verified release. |
| Upgrade, same-version replacement or rollback | Advance the consumer’s lifecycle generation, invalidate pending work and require reinspection and approval. Explain changed capabilities. Never inherit grants from an older version. |
| Uninstall and reinstall | Invalidate the old installation even when EmDash keeps plugin data. Tombstone grants, purge temporary returns and assign a new epoch. A reinstall starts disconnected. |
| Disconnect, revoke or narrow access | Increment the affected authorization generation. Block prior reviews and returns. Preserve usage already admitted and unrelated grants. Disconnect covers all the consumer’s actions. |
| Change the active provider, model or processing terms | Resolve the same registered capability against the site’s new approved connection. Require fresh access review for changed effective terms. No consumer credentials or redeploy. A candidate alone changes no live authority. |
| Disable or replace Studio | Stop integration dispatch and delivery. Existing plugins retain their ordinary functionality. Reconcile identity and require fresh access after reinstallation. |

A release’s descriptor must be stable and independent of the viewer. Bind normalized declarations to the verified loaded release. Revalidate the requested action on actual use against the inspected version. Detect a changed declaration without silently expanding authority. If the adapter cannot verify a stable declaration without an undisclosed request, stop and require explicit inspection again.

## 06 · Extension authoring and registration

All R3 names below are **proposed interfaces**. They describe the design to implement. The current [SDK](../../../plugins/emdash-studio/sdk.d.mts) groups abilities. The current [workflow compiler](../../../plugins/emdash-studio/workflows.mjs) receives a separate list of definitions and matches exact ability objects against host allowlists. Preserve that safety check.

### One package, one export

Extend `defineExtension` in `emdash-studio/sdk`. An R3 package opts into `integrationVersion: 1`. Keep `id`, `name`, `version` and `abilities`. Add optional `workflows` and `requires`. A workflow-only extension can supply an empty ability list. Keep `defineWorkflow`, `defineAbility` and `defineModelAbility`. For model definitions, the new opt-in `allowEditorReview: true` requires an explicit `canExecute` guard at both type-check and registration time. The existing `permission: "plugins:manage"` remains mandatory on the definition.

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

The R3 sample keeps `writing/count-words` and `writing/generate-faq` contract 1. It adds an explicit guard and the delegation marker to the latter and packages `writing/faq-brief`, version `1.0.0`. That workflow uses the same conditional pattern and fixture as the [R2 FAQ brief](../../../plugins/emdash-studio/examples/briefs/studio.mjs). Keep the original `briefs/faq-brief` identity available for compatibility tests. Never rename an existing workflow in place or transfer an existing run.

### What the site developer configures once

```ts
// Proposed capability policy. Host services, including identity, are injected separately.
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

This is a registration-only example for the FAQ capability. It contains no consumer list, publisher pin, event reference or source mapping. Configure the trusted host services in section 13 once for registry use. The example site also registers the separate analytics extension and its action before the trials. Adding a new trusted capability can require deployment. Installing another compatible consumer of an existing capability cannot.

The host’s `returnFields` sets the maximum set of output fields. Each integration requests a subset. The administrator approves the exact request or leaves that action off. No positive editor quota or authority is implicit. The sample values illustrate a host decision.

**Register once, authorize separately.** The host lists each extension once. Omit contributed definitions from `workflows.definitions`. The `pure` and `models` lists remain deliberate workflow trust decisions. Never infer purity from `kind: "local"`. Preserve the R2 `durable` factory and separate unattended policy. An extension cannot set site quotas, install other plugins, provide the trusted resolver or grant itself access.

## 07 · Resolution, compatibility and failure

**Portable phase.** A pure resolver takes the explicit extension list, legacy workflow options and host allowlists. It returns detached metadata, normalized workflow options and a validated capability index for the host. A second pure function matches an untrusted consumer descriptor against that index. A bad installed consumer disables only its own affected actions. No file scanning, npm lookup, dynamic imports, networking, route registration, handler execution or Cloudflare globals. The existing [compiler](../../../plugins/emdash-studio/sdk-contracts.mjs) remains the authority for schemas, defaults, fixtures and names. Reuse its compiled snapshot per registry.

1. Validate the known integration version. Check extension IDs, reserved categories and unique namespaces. R3 capability names follow the existing workflow slug rules and belong to the contributing namespace. Enforce a single catalog name across R3 abilities and workflows. Reject collisions with legacy registrations, routes, tool aliases and the full plugin.
2. Optional `requires: [{ id: "writing", version: "1.1.0" }]` pins exact extension versions. npm handles package dependencies. The resolver checks missing, duplicate, self, conflicting or cyclic dependencies regardless of registration order. Require each external step’s owner as a direct declared dependency. No implicit installation or transitive authority.
3. Combine contributed workflows with optional legacy `workflows.definitions` into a new list. Reject duplicate identities even if a host passed the same object twice. Keep `WorkflowOptions` valid for old callers. Permit the list to be omitted on the new path. Preserve exact object identity for abilities throughout normalization, including cross-package imports. Fail with a useful peer-dependency diagnostic if two copies of a package produce different objects.
4. Match each step to its host-approved object and kind. Preserve the 12-step and three-model limits, conditional execution, guard checks, fixtures and R2 identity. An omitted allowlist never enables a contributed workflow. Fail invalid configuration at build or startup before routes are exposed. A deployment precheck reports the extension, dependency and corrective action without invoking an ability.
5. Validate the host’s action IDs and maximum projections separately. Require an exact registered model object, a unique action ID and at most one host action per model ability. The R3 action contract can operate independently of `playground.enabled` and `mcp`. Never auto-expose an action through MCP or raw integration dispatch. Resolve each untrusted request to a pre-existing capability by exact reference and contract. A consumer cannot create a host action, handler, mode or workflow.
6. Use the same resolver before [HTTP route installation](../../../plugins/emdash-studio/sdk-routes.mjs), [workflow compilation](../../../plugins/emdash-studio/workflow-routes.mjs), [cold Worker execution and maintenance](../../../plugins/emdash-studio/cloudflare-workflows.mjs), and test harness setup. Compute each catalog once per instance. Compare normalized manifests and workflow identities across fresh instances without requiring object equality between processes.

**Version rules.** Keep ability protocol 1, positive integer ability contract versions and workflow protocol 1. Version the R3 interaction envelope separately. Increment the relevant contract for incompatible wire changes and the extension version for implementation, instructions, schema, guard or dependency changes. A workflow behavior change requires a new workflow version. Include an operator revision for changes that are invisible in metadata. Use explicit revisions for trusted extension code. Separately verify the integrity of installed registry artifacts as required by section 5.

**Compatibility.** Legacy calls to `createStudio`, the root plugin’s optional `sdk`, `bindAbility`, `bindWorkflow` and old extension objects retain their contracts and permissions. Empty installations stay empty. Old hosts might ignore extra object fields. Native packages declare their supported Studio peer range. New clients require an explicit version handshake. Missing or incompatible endpoints yield setup guidance. Never fall back to a more permissive route. No implicit migration of an existing grant, approval, workflow record or legacy MCP tool.

## 08 · Administration and discovery

Give **Extensions** and **Integrations** distinct destinations in the [existing dashboard](../../../plugins/emdash-studio/platform-admin.jsx). Preserve Get started, the three setup modes, Playground, Abilities, Workflows, Connections and Settings where currently available. The embedded dashboard must respect its outer tabs. Test overflow, labels, keyboard navigation, deep links and role changes in both shells before fixing placement.

| Destination | Question it answers | Primary action |
| --- | --- | --- |
| Extensions | What does the host provide, which package owns it and what depends on it? | Inspect version and dependencies, test in a Playground or visit consuming integrations. |
| Integrations | Which installed plugins want which capabilities, and who may use them? | Inspect, approve individual actions, change access, revoke or disconnect. |
| Connections | Where will data go, and is the approved connection usable? | Reuse the current detection, testing and activation screens. |
| Playground and Workflows | How does the registered capability behave? | Run a permitted example or use the existing administrator tools. |

Group integrations under **Connected**, **Available** and **Attention required**. Distinguish native and registry sources. Show the installation’s verified publisher and version, last reviewed terms, requested versus allowed actions, users, effective limits, current connection, output recipients and changed permissions. Link to EmDash for installation and removal. Give precise reasons for an incompatible contract, missing capability, missing runner, stale approval or unavailable provider. Leave unrelated integrations usable.

```text
Event Guide                                          Connected
Example Developer · 1.2.0                            Registry

Draft visitor FAQs                  Administrators and editors
Summarize event descriptions        Off

Returns              FAQ pairs only
Model                Approved Workers AI model
Allowance            Shares 10 attempts per editor each UTC day
Per request          Up to 768 requested output tokens

Manage access        Disconnect
```

This mockup shows an illustrative second request. Only advertise requests the installed plugin actually declares. Before granting access, show the full change, affected plugin, capability owner, model, destination, processing notice, limits, data requested and returned, and whether the recipient has storage or network permissions. Allow an administrator to choose an audience and reduce the per-call maximum within host limits. Default every action to off. Explain when another grant uses the same allowance. Make revocation available when the model, plugin or runner is broken.

Editors see only their available interactions, their own allowance and relevant disclosures. Preserve existing R1 catalog read access. Keep global management, other users’ usage and workflow history out of their view. Opening a tab or link can read status only. No setup change, draft retrieval, access mutation or external processing on navigation.

## 09 · Native integration and developer experience

Provide a browser-only typed binding in `emdash-studio/client` and an optional React entrypoint `emdash-studio/react`. Keep framework imports out of the core and headless client. Ship source declarations, styles, all transitive runtime files and examples in the packed artifacts. Use type-only imports for server definitions. No handler, binding, provider token or server-only prompt template should enter an admin bundle.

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

The client supports `describe`, `example`, `review`, `runReviewed` and `invalidate`. A successful live run returns a validated, projected `result` and sanitized `meta`. The component renders input or a host-supplied plain text value, example, review, status, result and copy controls. It uses the same binding as the headless example. Reuse the existing form and review logic. Link administrators to the Workflow Playground for stored runs. If the optional workflow embed ships, limit it to local/mock `bindWorkflow.preview` for administrators. No global navigation, setup state or connection controls inside an embed.

**Native identity.** A trusted native package supplies a versioned, explicitly registered integration declaration. Bind its stable key and package revision to the host action and check it against the authenticated user’s grant. Browser code can name an integration but cannot prove which panel called a route. A native grant permits that actor to submit schema-valid input. It gives no return channel to a sandbox or record-specific authority. A sandbox grant requires the verified launch in section 10 and cannot be used on its own as a native grant.

**What native code receives.** The named panel is the destination. Its review shows the exact output fields that will return to it. One explicit **Generate and return FAQ pairs to Visitor Panel** authorizes that attempt and return. No separate sandbox share occurs. Require the binding’s field set to match the approved native declaration exactly. The server validates the complete output, checks current return authority and sends only the fresh projection. Type the result as `Pick<z.output<typeof faq.output>, K>` in this example, where `K` is the union of selected keys. A wider or narrower client contract must fail negotiation. Omitted fields never reach the panel, its metadata or browser logs. The same rule covers fixtures. Trusted native code still runs with host privileges.

### Unsaved drafts

Use [EmDash’s editor panel and draft API](https://docs.emdashcms.com/plugins/creating-native-plugins/react-admin/#content-editor-panels). Show the selected field and character count. Read `editorDraft.get()` only after **Use current text**. The snapshot may include other fields. Extract the chosen supported text immediately, retain only that text and its selection metadata, and drop the snapshot. Reject unsupported values and oversize input without clipping. No draft patch, save, publish, automatic clipboard access or inference on mount.

- **Studio-controlled input.** Each observed edit invalidates the current review, including A → B → A. Track a monotonically increasing client generation per mounted action. Drop stale requests and late results even if abort is ignored.
- **Imported draft.** Bind collection, entry, locale, field, field value and observed revision. Re-read before review, confirmation and accepting a late response. Invalidate on any observed change, even if the text matches again but the revision differs. A → B → A between reads may be invisible on EmDash 1.8. Promise continuous detection only if a supported subscription proves it. Explain that confirmation covers the displayed snapshot.
- On entry or locale switch, user change, sign-out, lost role or unmount, clear the interaction. A sent request cannot be recalled. With draft access unavailable, offer clearly labeled manual input.

**Accessibility.** Use the host’s native controls and theme. Keep the form usable in a narrow editor sidebar, at 320 CSS pixels and at 200% zoom. Test keyboard-only use, focus return, text alternatives, announced pending and error states, forced colors, reduced motion and both admin color schemes. Do not render model or plugin output as executable HTML. With JavaScript disabled show an explanatory message where the host can render one. No action may fire.

## 10 · Sandboxed integration protocol

The SDK should let a registry author declare the capability, validate input and handle an approved result entirely within the sandbox. Authorization belongs to the host. The wire shapes below are proposals for the feasibility gate. They do not claim an existing EmDash service API.

### One declaration travels with the bundle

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
    returnFields: ["items"],
    representation: "json"
  }]
})
```

Bundle only the data validator, types and small Block Kit helpers the plugin uses. Keep the plugin loadable without Studio installed. The consumer’s local action ID is scoped to its installation. The sample happens to match the host action ID. Match on the exact target reference and contract, never by label, local ID or package name. A consumer ID in JSON is descriptive. Only the host resolves the recipient.

- **Negotiation.** The versioned marker selects the interaction protocol. For version 1, accept a strict object with 1–16 unique action declarations, bounded slug IDs, plain text labels and exactly one target each. Check `integrationVersion` separately from the ability protocol and positive integer contract version. Resolve the schema from the trusted registry. A missing target, unsupported version or unrepresentable return field disables that action with a reason. A malformed or ambiguous descriptor blocks the consumer.
- **Workflow reference.** Reserve `{ kind: "workflow", name, protocolVersion: 1, version }` with an exact workflow version. Report unsupported by default. If implemented in R3, offer an administrator-only link or local/mock preview under R2 checks. A descriptor cannot start, approve, monitor or receive output from a stored workflow. No workflow target can acquire an editor grant.
- **Data.** Use type-only capability contracts or generated wire types. Validate source data, input after defaults, complete trusted output and the projected response separately. Version 1 supports plain JSON objects with validated nested data. A scalar text or list view is a presentation choice over declared JSON fields. No executable templates, HTML, remote URLs as instructions, caller-selected model, prompt, route, handler, credential or fallback. Display data as escaped text.
- **Projection.** Require a nonempty, duplicate-free list of required top-level output keys within the trusted host maximum. Reject unknown, optional, dotted, wildcard and prototype keys. Approve the exact list. For a sandbox share, show all nested values in each selected field. Construct a fresh object using only the selected keys from the validated result. Revalidate against a strict projected schema. Never pass the whole result and ask the consumer to filter it.

### A host-mediated round trip

Use private, fixed JSON operations and a real Block Kit page. The recommended design uses a short-lived, user-approved return held by the host so the originating page can retrieve it without an opener, a public callback, a saved draft or access to Studio credentials. EmDash’s own dispatcher must retain authentication, CSRF, route authorization, sandbox isolation and Block Kit validation. The host operations below are requirements to prove in milestone 1.

| Phase | User decision | Required exchange |
| --- | --- | --- |
| Inspect | Administrator selects **Inspect request** after disclosure | The host verifies the loaded recipient, then invokes private `studio-integration-v1` with `{ v: 1 }`. The response is the static declaration. No source records or personal data in the descriptor. |
| Begin | User selects the plugin’s AI action | A button on the plugin’s private `admin` route selects an action and a plugin-local source by opaque reference and revision. The trusted host observes the actual authenticated invocation and pins its identity. It creates a short-lived launch and supplies a canonical Studio link. |
| Open | User follows **Review in Model Studio** | Studio authenticates the same user and resolves the launch. Show origin, action, data notice and a cancel option. Opening the link retrieves no source. |
| Prepare | User selects **Load details** | Invoke private `studio-prepare-v1` on the verified instance with `{ v: 1, action, ref, revision }`. Require `{ v: 1, action, ref, revision, declaration, label, input }`. Match the selection and normalized action declaration against the approved version. Validate the exact input. A stale selection needs a new launch. |
| Review | User chooses an example or confirms a live review | Use section 12. Show the validated result to the user privately. Issue a short-lived server proof binding the permitted projection to this result, interaction and recipient. |
| Share | User previews the projection and explicitly approves | Validate the current proof and exact selected values against server state. Admit a single pending return. Declining creates none. No plugin receives the payload at this point. |
| Receive | User selects **Show approved result** in the original plugin | The host verifies the authenticated action and pinned handler, obtains current source permission and revision without a payload, then claims the return. Only the verified handler receives `{ v: 1, action, ref, revision, data }`. The consumer renders its own view. |
| Finish | User views, cancels or lets the exchange expire | Remove transient state. A missing, rejected, expired or uncertain return never restarts inference. A delivered result cannot be recalled. |

### What the host must prove

**Host participation.** Test a host-mediated pair of reserved Block Kit button actions for beginning and collecting an interaction. On begin, observe the actual sandbox invocation and its bounded selection before the host generates the link. On collection, let the pinned consumer confirm access to the selected record without seeing the result. Deliver to that same implementation under the host’s conditional claim. Treat browser-supplied action fields as untrusted. If EmDash cannot support both operations through a documented extension point, identify the minimum upstream change in section 3. Do not assume the SDK can insert fields into arbitrary Block Kit messages.

**Origin.** Bind a launch to the real installed plugin executing the button, current site, interactive session, actor, grant, approved action, source selection and version. The plugin owns source lookup and access checks. References are opaque selectors with no authority. Do not fetch generic CMS entries on their behalf. The review covers a displayed snapshot. It neither authorizes future changes nor requires polling the plugin while the user edits. Confirm the source revision again on return. Never attach a result to a different selection.

**Navigation.** A Block Kit button calls the current plugin. A subsequent external link may open the canonical same-site HTTPS Studio page in another tab. Test EmDash base paths, external auth and both admin shells. Use a non-authorizing opaque selector at most, preferably in a removable fragment. Resolve it only against the authenticated actor’s pending launches. No private content, identifiers of records, approval secrets or tokens in URLs. Deny redirects and arbitrary origin or return targets. Do not trust the referrer, browser opener or an actor supplied in JSON. Provide a clear path back to the original tab.

**Release to the exact recipient.** The host must verify the authenticated receiving action, permissions, installation epoch, current release and lifecycle, grant, policy, loaded handler provenance, selection, deadline and one-use return in the same trusted dispatch boundary. Hold the exact executable instance through invocation. Use a conditional claim under the current authority before releasing any payload. If the version or underlying code could be resolved again after that check, refuse delivery. Never perform a separate browser POST of private data to a mutable plugin URL. A changed Worker or plugin either establishes the same approved identity or receives zero bytes. Revocation ordered before the claim blocks disclosure. A successful claim may already be in flight when access is withdrawn. No automatic redelivery after uncertainty.

**Authorization after execution.** Record a successful, guarded execution decision on the short-lived result proof, including the grant, actor, operation and projection fingerprint. At native return, sandbox share and sandbox collection recheck current interactive identity, role, policy, grant generation, installation, approved recipient and result validity. For a live result, require the same effective model approval and processing configuration. For a sandbox return, the originating plugin must still authorize this source and confirm its revision before accepting the projection. No remaining call allowance, second quota hook or replay of the input-dependent `canExecute` guard is needed. The last admitted call can still be collected. Decline a capability that needs the original input to reauthorize delivery. Never reload or store that input for collection.

**Return storage.** Until sharing, keep the source and answer in the current Studio view only. A server-issued, one-use proof covers a canonical fingerprint of the allowed projection, result generation and expiry. The browser submits the projection only on **Share**. Revalidate the proof and schema. Store the approved projection in a private host-owned record separate from quota metadata until consumed, cancelled or expired. The approved projection can be the entire output when every field was authorized, as with the FAQ example. Store no separate copy of the source, instructions, complete provider response or extra fields. No shared plugin KV key, public object or client-side persistence. Before consent show the recipient, fields, five-minute maximum availability and the plugin’s ability to retain shared data. The examples render without saving a copy. A third-party recipient controls information after delivery.

The launch, result proof and pending return each expire five minutes after issue and cannot outlive their authority. Keep these deadlines independent of the consumed inference receipt. A return approved before midnight may still be collected after the daily counter rolls over. Exchange-wide maximum is 20 minutes from launch. No background renewal. Consume launch once into an owned interaction. On cancellation, revocation or expiry refuse access immediately, delete or clear the payload on consume and cancellation, and sweep orphaned and expired payloads at least every 15 minutes. Expose cleanup health. Block new stored returns if cleanup is unavailable for 30 minutes. Document residual backups and restoration. Prior to **Share**, closing the view leaves no retrievable result. After **Share**, the short return window remains available in the original plugin.

### Disclosure and bounds

EmDash [authenticated private routes](https://docs.emdashcms.com/plugins/creating-plugins/api-routes/) can convey account ID, name, email, role and creation date, plus request information such as IP address, browser, referrer and approximate location. Ordinary use of a plugin already has its own EmDash context. Before Studio first calls it, disclose what that additional call conveys, including inspection by an administrator. Repeat the recipient and disclosure before loading and sharing. Use a no-referrer policy where supported. Keep this context out of request bodies, model input, displayed examples, logs and returned values. Never pass session cookies, CSRF values or authorization headers to sandbox code.

The examples use private POST JSON routes, `plugins:manage` for descriptor inspection and `plugins:read` plus a bound user for the interactive routes. The editor flow checks the declared action from the authenticated prepare response against the approved snapshot, without calling an administrator-only descriptor as an editor. Require their own source checks. No network, user-directory, CMS, email, MCP, provider or infrastructure permission. Each handler must be safe when called directly with untrusted data. Only a host-observed authorized operation can use the exchange. Ignore caller-injected host state.

Limit each sandbox protocol message and decoded response envelope to 32,768 UTF-8 bytes and each handler invocation to five seconds, subject to tighter host limits. Use 1–64 character slug IDs, 1–120 character labels and at most 128 bytes per opaque reference or revision. Count serialization overhead and bound reads before parsing. Before enabling paid sandbox use, prove every valid projection fits the full return envelope. Compute a conservative maximum from bounded schema lengths, list cardinalities, property names, worst-case JSON escaping, delimiters and maximum metadata. Refuse live access for an unbounded, unsupported or over-limit projection. Offer only a separately labeled, verified-to-fit example when appropriate. Check actual bytes again before delivery. A runtime violation blocks return and records a contract failure. Never truncate, silently charge for a private-only fallback or split the request into hidden calls.

Keep the [FAQ schema](../../../plugins/emdash-studio/examples/writing-tools/studio.mjs) and event formatting in the example package. Analytics uses bounded numeric fields and a relative path in a separate schema. The general protocol knows nothing about museum events, word counts or report layout.

Use the errors in section 14 for unsupported versions, expired selections, changed identities, denial and delivery uncertainty. Cancel through an authenticated operation bound to that interaction. Preserve the private answer for copying while access is current if presentation fails. Failure to display a result confers no new inference authority.

## 11 · Administrative approval and user authority

Three people make independent decisions. The author opts a model ability into delegated review and supplies an explicit guard. The host registers the exact action, any native consumers, maximum projection and quotas. The administrator approves individual installed integrations and requested actions within that ceiling. Each user then decides whether to send a reviewed request and whether to share a result.

| Operation | Administrator | Eligible editor | Other principal |
| --- | --- | --- | --- |
| R1 abilities, private HTTP and MCP | Existing checks | Existing checks | Existing checks |
| Inspect, grant, revoke or disconnect | `plugins:manage` plus current interactive access | Deny | Deny |
| Use a fixed R3 fixture | Approved example or live grant, guard and current integration | Same with editor audience | Deny |
| Review and confirm live generation | Current live grant, guard and approved bounded connection | Same plus editor opt-in, host policy and remaining allowance | Deny |
| Release to sandbox | Current authority for the same operation and verified recipient | Same, within editor grant | Deny |
| Workflow previews, durable approvals, grants and runs | Existing R2 checks including ownership | Deny | Deny |
| Model approval and connection changes | Existing administrative checks | Deny | Deny |

For delegated use require `plugins:read` and `content:edit_any` on EmDash 1.8. Verify the installed [permission map](https://github.com/emdash-cms/emdash/blob/main/packages/auth/src/rbac.ts) for each supported version. Use an authenticated interactive session or a host-verified interactive external-auth equivalent. Reject bearer/API credentials at a trusted boundary even if they name a user with sufficient permissions. Check same origin, EmDash CSRF, freshness, enabled account, active Studio and current access on both sides of a sandbox exchange. Show generic unavailability to unauthorized callers. A grant authorizes bounded user-supplied input. It provides no CMS read or write rights.

**Preserve R1.** The [existing preparation path](../../../plugins/emdash-studio/sdk-runtime.mjs) checks the original model permission before the optional guard. Keep it intact. Extract common validation and guard evaluation for a separate internal R3 authorization path. Never elevate an editor to an administrator. For editor opt-in, reject an absent guard at registration and at use. Require literal `true` for the real actor and detached normalized input. Fail closed on error or timeout. Recheck at review, confirmation and after any delayed quota operation immediately before sending. Keep `canExecute` optional on ordinary legacy definitions. R3 example calls run applicable guards too.

### What the administrator confirms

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

1. **Propose.** The administrator chooses one action, an audience (administrators or administrators and eligible editors), example-only or live access, and an optional lower per-call output cap. The server validates the proposed terms and returns a five-minute review bound to that administrator, site and installation. Show current and proposed values side by side. Example-only access uses a fixed fixture, never a model. Connecting AI cannot promote it to live.
2. **Identify.** The reviewed identity includes the installed recipient and delivery implementation from section 5, exact requested declaration and projection, trusted action and dependency versions, schemas, instructions, author opt-in and guard revision, host and operator policy, limits, selected audience and access mode. For live use include the [active model grant](../../../plugins/emdash-studio/connections.mjs), effective provider configuration, transport, destination, model, profile, tuning, processing notice and route. Track candidate selection separately. Example-only reviews exclude live settings.
3. **Commit.** Require both expected values above and the same unconsumed review. Re-resolve current authority and recompute the configuration on the server. Conditionally consume the administrative review and advance the scoped grant generation against the matching revision and authority versions. Null means no previous grant. Prevent stale writes even when the model or installation changes between the read and the write. Every use must match the approved identity. Never substitute a newer configuration or trust a client-supplied digest alone.
4. **Conflict.** A changed recipient, model activation, policy, terms, revoked grant or competing approval yields `REVIEW_CHANGED` or a revision conflict. Issue no usable grant. Display the change and require a new review. A reverted configuration must not revive an old generation. Revocation uses the current grant revision and can always reduce authority without contacting the consumer or provider. Re-granting creates a fresh generation.

Maintain independent grant revisions per consumer and action plus an installation-wide disconnect generation. A change to one action does not disturb another unless its effective authority also changed. A stale admin page cannot undo a disconnect. Grant records are Studio-owned, never plugin settings controlled by the recipient.

## 12 · Reviewed execution and accounting

### Private operations

Use fixed private routes under `/_emdash/api/plugins/model-studio/` with EmDash’s JSON envelopes and `apiFetch` from `emdash/plugin-utils`. Use explicit POST operations for mutations. Version every interaction, reject unknown fields, forbid redirects and caching, and validate method, origin, session and role independently of route metadata. This is a proposed route family. Use static registrations compatible with the EmDash dispatcher. Keys and opaque review identifiers belong in validated request bodies.

| Method and relative route | Purpose | Permission floor |
| --- | --- | --- |
| `GET integrations` | Eligible actions and status only | `plugins:read` |
| `GET integrations/manage` | Inventory, grants, effective policy and remediation | `plugins:manage` |
| `POST integrations/manage/inspect` | Explicit disclosed descriptor request | `plugins:manage` |
| `POST integrations/manage/review` and `/grant` | Propose terms and confirm the reviewed configuration | `plugins:manage` |
| `POST integrations/manage/revoke` and `/disconnect` | Reduce access for one action or the whole installation | `plugins:manage` |
| `POST integrations/open` and `/prepare` | Open a native interaction or consume a verified launch and load selected data | `plugins:read` |
| `POST integrations/example`, `/review` and `/confirm` | Run a named fixed fixture or authorize one live attempt | `plugins:read` |
| `POST integrations/share` and `/cancel` | Approve one return or invalidate one interaction | `plugins:read` |

Short paths in the table share the first route’s directory. The receiving action stays in the originating plugin under the host boundary in section 10. No public, raw integration, MCP or generic cross-plugin execution endpoint.

### What a person reviews

Show the action, named origin, normalized input with defaults, fixed instructions and output requirements, provider, model, route, processing notice, possible charges, requested output cap, remaining allowance and UTC reset. Explain that sharing requires a separate decision. No inference on open, inspection, review, rejection, cancellation before admission or example. An example runs a named fixture with its exact input and validated output. Never disguise a fixed reply as a response to the current record.

The server issues an unpredictable, actor-bound receipt valid for five minutes or until the next UTC day boundary, whichever comes first. Require the original receipt, `confirmed: true`, matching interaction generation and **current wire input** at confirmation. Validate both original wire representation and normalized request independently, including missing versus defaulted values. Bind them to the actor, session, site, action and contract, grant, installation, slot, target and policy identities. Compare against server-held fingerprints. Reject stale, malformed, future-dated, expired or spent receipts.

Use the [R2 byte limits](../../../plugins/emdash-studio/workflow-values.mjs) for Studio requests. Limit raw and canonical envelopes to 98,304 bytes, input before and after defaults to 81,920 bytes, wrapper to 16,384 bytes and validated output to 65,536 bytes. Enforce the combined limit including escaping. Preflight the complete confirmation shape before issuing a receipt. Apply the smaller sandbox limits on each relevant leg.

### Concurrency and ordering

Keep at most **five pending live reviews per site and actor** across tabs and consumers. Each belongs to one server-issued interaction and a distinct slot generation. The sixth gets `REVIEWS_FULL` and a way to cancel one of the caller’s own pending reviews or wait. Never silently evict another consumer’s review. Use separate bounded records for launch, administrative review and return state. Allow at most five outstanding records per actor in each of those categories, with explicit expiry and no automatic replacement.

Use a monotonic request sequence inside each interaction, scoped to its server-issued identity. Record the highest accepted sequence before slow preparation. Publish a receipt only if the same interaction, slot generation and latest sequence still match. An edit or cancel invalidates that interaction’s previous receipt. An older request arriving or completing later cannot recreate a closed slot or overwrite the newer one. Track the same order in the client and discard late responses. Reusing a slot requires a new server-issued generation. Expiry, cancellation or successful admission frees that slot. A newly opened review cannot cancel an already admitted attempt.

### One shared editor allowance

The host sets positive safe integers for calls per editor per UTC day and maximum requested output tokens per call. In the proposed configuration, `editorQuota.callsPerEditorPerDay` limits editors only. The host’s `maxOutputTokensPerCall` applies to all live R3 integration calls. Without that ceiling, live R3 use stays off. All consumers share one daily counter for the same site and immutable EmDash actor. Ten attempts at 768 tokens allow up to 7,680 requested output tokens under unchanged limits. Input tokens, actual usage and charges are separate. This does not guarantee a spending ceiling. Display reported usage independently, distinguishing zero from unavailable.

A lower daily ceiling counts admissions already recorded. A higher ceiling needs fresh approval. Reconnection, a new policy, role change, plugin update, revocation and reinstall never replenish that day’s allowance. Administrators also review each request and observe the host token cap and any host quota hook. They do not consume an editor’s allowance. R1 usage policy and R2 run budgets remain independent.

### From confirmation to outcome

1. **Validate.** Recheck current input, deadline, UTC day, actor, grant, installation, guard, model approval, retirement, supported limit and allowance. A rejected pre-admission request consumes no attempt.
2. **Admit once.** A single conditional actor-record update consumes the matching receipt and increments the editor’s counter together. Preserve the other slots. An administrator also consumes a receipt once. Retry a definite version conflict only before admission, with bounded re-reads and validation. An ambiguous write confers no permission to send. A later read cannot turn uncertainty into ownership.
3. **Recheck.** Only the winning request invokes any [host quota hook](../../../plugins/emdash-studio/execution.mjs), once with a stable invocation ID. Preserve `playground` for quota attribution. Use separate internal R3 authorization. After the hook, repeat the authorization-dependent guard, fresh actor, grant, current release, policy, model, retirement, deadline and abort checks immediately before dispatch. A hook denial or late veto consumes that admission. Explain this before confirmation.
4. **Send once.** Verify the final bounded request. Invoke the approved direct provider once, with no fallback or automatic retry. Independent admissions can proceed concurrently. A revocation before the final authority check blocks a send. A provider request in flight cannot be recalled.
5. **Report.** Preserve delivery status separately from output validation, including available usage on refusal, truncation and malformed responses. A lost response or ambiguous delivery may be billable. No refund or replay on uncertainty. Never forward a failed response. Recheck access and interaction currency before displaying or sharing a result.

Use an authoritative server clock, monotonic day checks and versioned creation even for an absent actor record. Reject backward days, invalid records and overflow. Reset only on a later UTC day. Keep the actor record bounded to a pseudonymous key, day, count and slot metadata, with no content or credentials. Never purge a still-usable day’s counter. A database restore requires suspending delegation, invalidating old exchanges and reconciling usage or waiting for the next UTC day.

## 13 · Cloudflare-first implementation and portability

### Minimal host contracts

The core deals in validated data and conditional outcomes. Only the trusted host handles EmDash dispatch, account state and Cloudflare bindings. Implement the same conformance cases with independent memory and SQLite adapters. A memory adapter can prove contract behavior, never registry provenance or real Cloudflare isolation.

| Required operation | Host obligation | Fail closed when |
| --- | --- | --- |
| Resolve access | Authenticate the interactive principal, site and session. Load the current role, account status, Studio activation and host authority. Reuse the approach in [R2’s resolver](../../../plugins/emdash-studio/cloudflare-workflows.mjs) independently of a Workflow binding. | Identity is stale, disabled, mismatched or unverifiable. |
| Inspect installed | Read verified inventory, manifest, scoped lifecycle and loaded release evidence. Resolve a stable identity without executing the plugin. | Missing provenance, activation, freshness or lifecycle continuity. |
| Open and deliver | Observe an authorized originating action, invoke a pinned private operation and bind one release claim to the actual receiving implementation. | The adapter can provide only a name, redirect, mutable route or version string. |
| Commit grant and admit | Compare effective revisions, consume one receipt and apply the associated state change conditionally. Distinguish applied, definite conflict and unknown result. | Authority checks cannot be ordered with the protected mutation, storage is stale or the write is ambiguous. |
| Hold an approved return | Atomically accept a matching proof once, limit access by actor and verified recipient, clear on claim, sweep expired payloads and expose maintenance health. | Isolation, deadlines, a unique claim or timely cleanup cannot be guaranteed. |

These are proposed host obligations. Use versioned EmDash settings and plugin-scoped KV where a single record suffices. Preserve the R1 connection record and R2 run store. A read of two records followed by a compare-and-set of just one cannot guarantee an atomic comparison of both. For grants, admissions and delivery that depend on several records, require a transactional host operation or equivalent authority generation covering every relevant writer, including lifecycle and activation changes. Prove this at milestone 1. Never equate the browser’s expected values with an authoritative comparison.

### Cloudflare adapter

- **D1.** Use the EmDash site database for authoritative integration state with host-approved, namespaced storage and versioned migrations if needed. Use parameterized conditional writes, [primary-first reads](https://developers.cloudflare.com/d1/best-practices/read-replication/) for authority, real contention tests and an efficient index for expiry. A [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/) rolls back errors. A predicate matching zero rows is a normal SQL result. Guard every dependent mutation and check the affected rows. Keep network calls outside transactions. The [Rate Limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/#accuracy) is optional for traffic smoothing. Its approximate counts cannot enforce the daily allowance.
- **EmDash sandbox and R2.** Reuse Worker Loader, `LOADER`, `PluginBridge` and EmDash’s registry bundle storage. Compare the installed manifest and loaded bytes against the verified release. [R2 consistency](https://developers.cloudflare.com/r2/reference/consistency/) supplies no transaction spanning D1, the loader cache and multiple objects. An incomplete transition blocks the affected consumer. Keep the original isolation budget, admin validation and credential stripping.
- **Deployment.** During [gradual deployments](https://developers.cloudflare.com/workers/versions-and-deployments/gradual-deployments/) two requests can reach different Worker versions. Require an effective host policy generation visible to all serving versions. Only a compatible host with the current generation and matching loaded implementation can release data. Drain or disable exchanges across unsafe cutovers. Test a stale isolate and mixed deployments. Routing affinity is insufficient.
- **Maintenance.** Keep return cleanup independent of durable workflows. Reuse a host scheduler and the existing [Worker entrypoint](../../../src/worker.ts) in Lakefront. Preserve cron, deployment controls, `remoteBindings: false` and the [site sandbox precautions](../../plugin-sandbox.md). No consumer-specific Worker binding, secret, migration, timer or R2 bucket.

### Inference, workflows and tools

Give the internal dispatcher a provider-neutral bounded generation capability. Its inputs are the approved service selection, model request, maximum permitted requested tokens, signal and invocation ID. It returns validated data or a sanitized outcome with delivery and optional usage. Use the existing [bounded builder](../../../plugins/emdash-studio/workflow-generation.mjs) and [dispatch checks](../../../plugins/emdash-studio/workflow-dispatch.mjs) behind the Cloudflare adapter. Emit exactly one of `max_tokens` and `max_completion_tokens` using the approved profile. Apply the smallest of the host ceiling, administrator-approved cap, approved tuning and supported maximum. If below a model minimum, refuse before admission. Test with a separately implemented synthetic provider and no Worker imports.

Resolve bindings for the current request. [Cloudflare can reuse isolates after binding changes](https://developers.cloudflare.com/workers/runtime-apis/bindings/#making-changes-to-bindings). Keep approval, grant and metadata scoped to the actual destination, transport and revision. A changed binding, profile or policy requires rechecking. Keep REST and Gateway paths available to existing installations under their existing rules. New paid integrations require the bounded direct adapter in the initial qualification. [Gateway-level retries](https://developers.cloudflare.com/ai-gateway/configuration/manage-gateway/) can multiply upstream sends. Show an explicit incompatibility with a remedy. Never quietly bypass an operator’s Gateway.

Use strict offline fixtures. [Workers AI has no local inference simulator](https://developers.cloudflare.com/workers-ai/configuration/bindings/). No real account, inference or remote production binding is needed to author, test or render examples. Cloudflare’s sandbox deployment requires the Worker Loader prerequisites in the [EmDash guide](https://docs.emdashcms.com/deployment/plugin-sandbox/), including the supported plan. Keep local examples usable when the runner is absent. Keep existing connection approvals intact.

**Workflow invariants.** The new registration path preserves admissions, model limits, review waits, single-send claims, expiry, cleanup and owner recovery. Authorize paid background work only through existing R2 policy and budgets. Preserve the [Workflows retry boundary](https://developers.cloudflare.com/workflows/build/rules-of-workflows/) and compare plan identities across deploys. Replacing a catalog never migrates in-flight paid steps automatically. Quiesce affected runs or retain a compatible executor until terminal or expired.

**Agent boundary.** Preserve EmDash’s explicit tool declarations, administrative consent, scopes and route checks. Test a synthetic local word-count tool using an MCP client in isolation. No automatic exposure of workflow, editor, review, sandbox or grant routes. Keep the Cloudflare Agents SDK outside the R3 core.

## 14 · Diagnostics, privacy and recovery

Use structured errors through EmDash’s existing plugin envelope. Keep the user-facing message useful without including actor IDs, model credentials, private text, raw exceptions, approval fingerprints, headers or returned JSON.

| Situation | Result | What the user can do |
| --- | --- | --- |
| Package, client or contract mismatch | `CLIENT_INCOMPATIBLE` · 409 | Install matching versions. No fallback. |
| Integration missing, changed or unavailable | `INTEGRATION_UNAVAILABLE` · 409/503 | Check the installed plugin, compatibility and runner. |
| Permission denied or lost | `PERMISSION_DENIED` · 403, or a generic unavailable item | Clear drafts, stop polling and contact the administrator. |
| Review stale, expired or already spent | `REVIEW_CHANGED` · 409 | Check whether another tab already sent the request. Start a new review only when appropriate. |
| Input invalid or too large | `INVALID_INPUT` · 400 or `TOO_LARGE` · 413 | Identify the field and limit without echoing its contents. |
| Five reviews open | `REVIEWS_FULL` · 409 | Finish or cancel a review, or wait for expiry. No displacement. |
| Return no longer eligible | `RETURN_UNAVAILABLE` · 409 | Recheck the plugin and destination. Never resend automatically. |
| Daily allowance used | `RATE_LIMITED` · 429 | Show remaining count, UTC reset and whether an attempt was admitted. |
| Unbounded route or unavailable authority | `LIMIT_UNSUPPORTED` or `PROVIDER_UNAVAILABLE` · 503 | Keep the connection intact. Ask the host to inspect support. |
| Delivery uncertain | `OUTCOME_UNKNOWN` · 502 or lost response | Explain possible charges. No generic retry or auto-share. |
| Invalid or refused output | Existing structured provider error | Keep the usage summary if provided. Do not pass the result onward. |

Use a separate optional integration event callback for origin, action and extension versions, opaque operation ID, phase, outcome, duration, admission, usage and delivery. Preserve the frozen R1 event and quota types. Distinguish share consent, claimed delivery and successful rendering. Treat callback failure as a diagnostic failure only. Keep URLs, browser storage, telemetry, link previews, server logs and copied diagnostics free of event text, draft content, question/answer pairs and approval data. Check operator-managed logging separately. Keep stored projections out of telemetry and status responses. No silent background upload.

### Offline conformance

Ship a headless harness using fixed clocks, explicit actor and lifecycle changes, a separately implemented synthetic bounded provider, adversarial input fixtures and controllable completion order. It exercises typed declarations, examples, projections, grant conflicts, cancellation, cleanup and unknown outcomes without a Cloudflare account. Mark provenance and dispatch simulated in its reports. The same consumer bundle must also pass on real runners. Keep ordinary plugin operation independent of the Studio package at site runtime.

## 15 · Distribution and migration

Deliver additive exports in the [existing Studio package](../../../plugins/emdash-studio/package.json), source declarations, required styles, transitive runtime files and a clean, non-Lakefront host. Supply separate installable Writing Tools and analytics capability packages, a native visitor panel and two independent registry consumer bundles. Reuse EmDash’s [authoring and publishing flow](https://docs.emdashcms.com/plugins/creating-plugins/publishing/). No required Studio CLI, second registry or native package per sandboxed consumer.

Give extension authors a registration guide, native authors a reviewed-action example, and sandbox authors a declaration, Block Kit launch, typed source and result handlers, and graceful absence examples. Include minimum verified versions, permission and privacy notes, reset instructions, conformance fixtures and a compatibility diagnostic. The offline tutorial needs no listing or public account. Qualification requires real registry installation with authorized test artifacts. Publication of a new public listing is a separate decision.

### Dependency and upgrade matrix

The [existing Briefs package](../../../plugins/emdash-studio/examples/briefs/package.json) pins Writing Tools `1.0.0`. The [R2 compiler](../../../plugins/emdash-studio/workflows.mjs) tracks exact ability references and extension versions in the compiled plan. A move to `1.1.0` can change workflow identity even with the same name, workflow version and ability contract.

| Site state | Safe path and evidence |
| --- | --- |
| R1 or R2 only | Install the candidate with the old explicit registrations and matching peers. Confirm identical plan identities, permissions and routes before adopting R3. |
| R3 only | Register Writing Tools `1.1.0` once, retain explicit allowlists and verify `writing/faq-brief`. Start with integrations off. |
| Mixed legacy and R3 | Keep unrelated legacy definitions. Remove only duplicates moved into the extension. Reject conflicting namespaces, incompatible peers and two copies of the same ability. |
| Rebuilt dependent packages | Publish or locally pack a compatible Briefs build with tested Studio and Writing Tools peers. Resolve one shared copy. Use a rebuilt Briefs extension with a direct `requires` entry on Writing Tools to exercise cross-package registration. Compare old and new compiled plans. Never silently widen a peer range. |
| Outstanding R2 runs | Pause affected admissions. Drain through completion or expiry, or preserve a verified compatible executor for the original identity. Do not migrate an in-flight paid step to a new plan. |
| Rollback | Stop new affected admissions and delivery, invalidate grants and receipts, clear temporary returns and restore the matching package set and registrations. Preserve usage, connection settings and authorized run recovery. Require fresh access. |

Rehearse both directions with real packed dependencies, a cold executor and an outstanding reviewed workflow. Record the old and new identities. A rollback that cannot preserve a compatible executor must wait for affected runs to finish or expire safely. Never issue a model request as part of the migration.

## 16 · Milestones and decision gates

| Milestone | Independently demonstrable outcome | Stop condition |
| --- | --- | --- |
| 1. Ecosystem feasibility | Complete section 3 with an ordinary registry install, verified identity and delivery, zero per-plugin setup, fresh authority, SQLite and D1 contention and revocation. | Any unproven private boundary, lifecycle gap, unverified recipient or partial write. Record the upstream gap before freezing an SDK. |
| 2. Portable Extensions SDK | Register one export, resolve dependencies and compile matching HTTP and background plans. Rehearse package upgrades. | Hidden runtime coupling, implicit trust, legacy drift or unsafe workflow transfer. |
| 3. Shared execution | Demonstrate grants, editor guards, five reviews, one-use admission, bounded inference and failure accounting with controlled providers. | Stale consent, wrong authority, duplicate attempt, limit violation or cross-interaction interference. |
| 4. Sandboxed Integrations SDK | Install independent Event Guide and Analytics Insights bundles, complete both round trips, test optional dependency states and run protocol conformance. | Per-consumer setup, data disclosure, loss of isolation or a contract specific to FAQs. |
| 5. Native Integrations SDK | A separately packaged React panel and headless client handle draft import, manual fallback, accessible review and late responses. | Unintended draft capture or write, server code in browser or stale confirmation. |
| 6. Administration | Manage discovery, access changes, effective limits, revocation, diagnostics and cleanup in both Studio shells. | Misleading approval, unavailable revocation or unrelated access lost. |
| 7. Qualification | Clean installs, isolated Cloudflare evidence, live checks with separate authorization, human trials, compatibility, rollback and distribution decisions. | Missing mandatory evidence, unresolved safety issue or unsupported public artifact. |

Milestone 1 uses the smallest end-to-end experiment possible. Subsequent milestones replace the experiment with supported implementations. Keep experimental shortcuts out of shipped artifacts. This design authorizes neither implementation nor spending.

## 17 · Acceptance matrix

All R3 checks below are proposed requirements. Record the artifact version, commit, environment and reproducible evidence for each. A controlled provider cannot establish live transport behavior. Passing prior tests cannot establish an R3 pass.

### Extension and compatibility

| ID | Required evidence |
| --- | --- |
| R3-01 | Pack Studio, both trusted capability examples, a native panel and two sandbox consumers independently. Install outside Lakefront. Test the existing EmDash 1.8 baseline on Node/SQLite and Cloudflare and qualify the registry path on a supported version. Blank setup requires no AI, registers no examples and leaves CMS data intact. |
| R3-02 | Import the portable resolver and harness with network, React, host and Cloudflare runtime imports blocked. Compare an independent memory adapter’s results with the EmDash adapter. Browser and sandbox bundles contain no server implementation, provider secret or host bindings. |
| R3-03 | Register Writing tools once. Both abilities and the workflow appear exactly once. The R2 museum fixture produces 9 source words, two FAQs and four answer words. Short input yields four, null and zero. A second package consumes a declared cross-extension dependency. |
| R3-04 | Negative cases cover wrong integration version, missing dependency, version drift, cycles, name and route collisions, duplicate workflow, shadow object, missing allowlist, wrong kind, bad fixture and unsupported schema. No handler or provider runs. |
| R3-05 | Compare schema input, output and wire defaults, omitted and nested values, false and zero, strict unknown-field handling, exact UTF-8 limits and one-byte overflow. Reject unbounded or oversized sandbox projections before spending an attempt. Exercise worst-case JSON escaping. Type-check the public examples and reject incompatible clients. |
| R3-06 | R1-only, R2-only with its R1 dependencies, mixed, empty, full Lakefront and standalone hosts work. HTTP and cold Workflow builds resolve the same plans. Old clients keep their exact authority. Existing full-plugin tabs and six legacy MCP tools retain behavior. |

### Human interaction and sandbox

| ID | Required evidence |
| --- | --- |
| R3-07 | Verify Extensions and Integrations status for a missing runner, disabled plugin, missing provider, stale approval, wrong protocol and empty setup. Passive navigation, recheck and discovery make zero inference calls, consumer invocations or setup writes. |
| R3-08 | Exercise a separately packed native panel. Retain only the selected field. Test manual fallback, no writes, observed A → B → A and unobserved between-read edits, entry and locale switches, role loss and late responses. Do not assert detection of an invisible edit. |
| R3-09 | Run the same sandbox artifact on Node/workerd and Cloudflare Worker Loader. Verify active identity, account disclosure before Studio-initiated calls, private permissions, no privileged imports, credentials or network access, and no caller context in JSON, model input or logs. A second controlled input changes the displayed result. |
| R3-10 | Trace Event Guide’s selected source, cancel and share paths. Cancel before admission sends nothing. Declining share creates no pending return or delivery. Inspect the exact envelope, revocation before claim, in-flight boundary, five-minute expiry, cleanup and failed rendering. Never repeat inference to repair formatting. |
| R3-11 | Reject untrusted paths, extra fields, changed recipient, version drift, stale selection, redirects, malformed and oversize data, forged actor, raw markup and commands. Test missing, disabled and replaced consumers. Never execute or render injected code. |
| R3-12 | Verify desktop, mobile, narrow editor, keyboard, screen reader, zoom, reduced motion, contrast and no-JavaScript behavior in a populated site. Check two panels in one tab and concurrent tabs. Diagnostics and URLs contain no private markers. |

### Authority, charging and recovery

| ID | Required evidence |
| --- | --- |
| R3-13 | Run authenticated Administrator, Editor, Author, anonymous, disabled and API-token scenarios through the real dispatcher. Verify CSRF, action eligibility, current access and sandbox handler checks. An editor grant cannot unlock raw model HTTP, MCP, model settings, stored workflow or unrelated integrations. |
| R3-14 | Remove author opt-in, host permission, positive quota, current grant, explicit delegation guard and approved connection independently. Test a throwing guard and changes during a delayed quota hook, including permission, policy, retirement and guard denial. No invalid dispatch. Legacy unguarded FAQ remains administrator-only. |
| R3-15 | Race duplicate confirmations across requests, separate admitted calls in flight, last allowance across plugins, midnight rollover and ambiguous writes. Prove at most one provider attempt per receipt and accurate shared counters on SQLite and real D1, including revocation and reinstallation. |
| R3-16 | Test changed input, invalid server timestamps, expired review, changed defaults, role downgrade and recipient or version mismatch. Rejected pre-admission attempts use no allowance. A post-admission veto cannot trigger a retry. |
| R3-17 | Verify both supported outgoing token fields, a tighter existing cap, unsupported model minimum, rejection of an ineligible Gateway route, preserved tuning and refusal, incomplete, invalid, timeout and unknown outcomes. Count reported zero separately from missing usage. |
| R3-18 | On a separately authorized isolated Worker, have the same editor use a native action and registry Event Guide against one approved direct Workers AI model. Cap the editor at two calls. Verify outgoing limits, usage or its absence, accurate admissions and collection of the second answer with zero calls remaining. Deny a third and revoke access. |
| R3-19 | Exercise an administrator’s registered workflow through mock, stored recovery and the R2 authorization checks. Test a cold start and a changed catalog. Demonstrate opt-in MCP discovery of one safe local tool with current scopes. No new integration route appears. |
| R3-20 | Rehearse an upgrade and rollback with pending reviews and an existing run, verify reset and cleanup behavior, run repository and packaged-site checks, and record all independent trials and public release decisions. |

### Registry adoption, lifecycle and delivery

| ID | Required evidence |
| --- | --- |
| R3-21 | Install and enable a compatible consumer through ordinary EmDash registry administration after one-time setup. Record the verified release and unchanged credentials, host source, build and deployment. A manually pinned bundle cannot pass. |
| R3-22 | Discover the candidate from verified local inventory with zero consumer execution, user disclosure or inference. Explicitly inspect the contract with disclosure. Verify the normalized marker, reject malformed descriptors and keep unrelated plugins usable. |
| R3-23 | Start from an actual consumer Block Kit action, follow the launch, review a synthetic request, execute through Studio and complete an approved return in the original plugin. Exercise cancellation, stale sources, expired launches and double collection. |
| R3-24 | Grant two distinct registry installations the same action. Revoke one with an open review and a pending return. The second still works under the shared allowance. Re-enabling the first revives no prior authority. |
| R3-25 | Exercise disable, re-enable, changed requests, incompatible upgrade, rollback, uninstall with retained data and identical-version reinstall, including transitions between reads. No inherited grant. An unrelated plugin change leaves access intact. |
| R3-26 | Switch the active model, destination, policy, recipient or projection between grant review and commit, including during the conditional write. Race two administrators. Require fresh review and prove no unintended grant. A candidate alone preserves effective authority. |
| R3-27 | Replace the recipient between verify and receive, including same-version bytes, stale caches, a partly installed bundle and different Worker versions. Prove only the exact approved loaded implementation can receive the payload. Check the old and new recipients for leakage. |
| R3-28 | Use a synthetic result requiring `items`, `suggestedTitle` and `internalNotes`. Permit only `items`. Check the actual recipient envelope, temporary return record and consumer UI. Repeat for the native client and inspect its HTTP response and inferred type. Reject added fields, arbitrary nested selectors and a modified projection. |
| R3-29 | Open five concurrent reviews across integrations and tabs. Deny the sixth without eviction. Reverse request and completion order within one interaction, cancel, reuse a slot and race old responses. Prove independent reviews survive and the shared last attempt is admitted once. |
| R3-30 | Build and install Analytics Insights independently through the registry. Validate structured numerical input, field projection, schema and contract mismatches, and a changed returned recommendation beside its report. No FAQ-specific adapter or extra site change. |
| R3-31 | Rehearse the entire upgrade matrix with pinned and rebuilt Briefs peers, duplicate objects and outstanding R2 runs. Verify cold-start identity and safe rollback without a changed plan executing an existing paid step. |
| R3-32 | Exercise Studio absent, disabled, incompatible, disconnected, over quota and later restored. Verify ordinary events, reporting and native editing still work, no unexpected data transfer occurs and restored access requires valid authority. |

**Evidence rule.** All 32 checks are required. A test of a reserved optional feature may assert a clear unavailable state where specified. Repeat the privacy, revocation and downgrade cases against the final distribution artifacts. Record environment, permissions, sanitized observations, result and unresolved gaps against each ID.

## 18 · Success measures and qualification

### Independent trials

Use participants who did not build or rehearse the examples, a published guide and documented starting conditions. Measure total elapsed time, active interaction time and infrastructure or inference waiting separately. Count overlap once. Record assistance, errors, abandoned attempts and version information. Targets apply to elapsed time. Time initial host setup separately and identify it as a prerequisite.

| Trial | Start and observable finish | Target |
| --- | --- | --- |
| First extension | On a blank Studio host register Writing Tools, run the offline workflow and inspect the result. | ≤10 minutes |
| Original native feature | In a working plugin bind a different capability to a panel. Demonstrate stale input protection and a typed answer. | <30 minutes |
| Original sandbox integration | With an available action and working runner, add an original source and result handler, build the bundle, decline once and complete a reviewed round trip. | <30 minutes |
| Install and enable | Starting in the standard plugin registry, install an existing compatible listing, inspect it, grant one action and make it usable by an eligible editor. | <5 minutes |
| Manage access | Start from Integrations. Time approval and revocation independently. Verify effective access with a separate session. | <2 minutes each |
| Editor task | Compare completing the same representative task inside the plugin with manually moving data between tools. Alternate order and use equivalent synthetic inputs. Check correctness, control and errors as well as time. | Report both times and whether integration is faster. |

For each compatible registry consumer after setup require **zero additional credentials, zero source changes and zero deployments**. Across all trials require **zero unapproved inference requests and zero duplicate provider attempts per confirmation**. A clearly labeled controlled provider may establish interaction timing for a developer or editor trial. The installation trial always uses EmDash’s real registry. It cannot establish live transport behavior.

### Test environment and release boundary

Use synthetic text, separate test data and identities, an isolated Worker, a real sandbox and its own database. Add separate Workflow and run-store resources only for durable qualification. Verify each binding and environment before any test. A [Worker Version URL](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/) can use the uploaded version’s production resources. It does not prove isolation.

For the live test propose a fresh, operator-approved call ledger. Budget the connection test separately from the two positive interactions. Cap each request, disable automatic retry and stop on ambiguity. Rejection and offline cases must produce zero extra provider calls. Record quota decisions, provider-reported usage and any available billing evidence separately. No previous trial allowance carries over.

Run the pinned repository checks on Node 24, plus the Studio package suite, clean packed-site tests, a populated browser suite and the relevant [R2 qualification harness](../../../scripts/model-studio-r2/qa/README.md). Verify release-candidate migrations and rollback separately. Preserve the [R1 release record](../plans/2026-12-26-model-studio-release-1-verification.md) and [R2 qualification record](../plans/2026-12-26-model-studio-release-2-qualification.md). Those records leave real provider checks, independent trials and public package decisions open. Reassess on the intended candidate. Neither prior automation nor a merge establishes readiness for publication.

### Decisions and evidence at drafting

The builder can choose internal module and table names, accessible component layout, starter directory structure and test tooling. Record the supported EmDash boundary, exact transport, lifecycle evidence, cleanup mechanism and any required upstream dependency after milestone 1. Substantive changes to consent, retention, privileges or the user journey require design review before SDK freeze.

**Draft 2 baseline.** This review used the repository at `fe358b8`, the installed EmDash 1.8.0 source and the linked documentation. On Node 24.24.0, `node --test plugins/emdash-studio/tests/*.test.mjs` passed all 305 existing tests. An in-memory check of the installed `pluginManifestSchema` retained the proposed private route names, methods and permissions and stripped a custom top-level `studio` field. The installed Block Kit validator accepted the current plugin’s own declared page and an absolute HTTPS link, and rejected an undeclared page in another plugin. These checks cover validation only.

Separate in-memory checks confirmed that the existing FAQ has one output field, lacks a guard, admits administrators and denies editors. Changing the Writing Tools version changed the compiled workflow identity. Substituting a duplicate ability object failed compilation.

**Release status.** All R3 acceptance checks remain open. No R3 implementation, live registry install, identity or delivery proof, onboarding trial, paid inference, infrastructure change, deployment or publication is represented here.
