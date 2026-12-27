# Model Studio · Release 3

**Extensions & Integrations** · Product and technical scope · 27 December 2026 · Draft 6 for review

**Connect AI once. Build, distribute and operate intelligent features across EmDash.**

A compatible registry plugin can use the site’s approved AI without new credentials, site code changes or another deployment. The site must already offer the named capability, matching contract, permitted fields and enforceable limits. The host must verify the original interactive sign-in and coordinate live admissions with logout. For sandboxed plugins, Studio must also verify the installed permissions and the plugin must support the private return in section 10. An administrator chooses which actions to enable.

## 01 · Release brief

An editor opens **Draft visitor FAQs** in Event Guide, reviews the exact input and generates two answers. The editor decides whether to share them. Only then does Event Guide save a private handout, which the editor can clear. Analytics Insights follows the same steps for a traffic report. Both plugins work independently of Studio.

| Audience | What Release 3 delivers |
| --- | --- |
| Extension authors | One portable TypeScript export for trusted abilities, workflows, example data and dependencies. Existing R1 and R2 packages keep working. |
| Plugin developers | A small declarative contract for sandboxed plugins and a typed client with optional React components for native plugins. The site provides the model and credentials. |
| Administrators | One place under **Settings → Integrations** to review requests, grant access by action, check usage and disconnect a plugin. Compatible updates and model changes keep their grants. |
| Editors | Reviewed actions in existing tools, an allowance shared across plugins, a per-plugin breakdown and control over each disclosure. Model administration and background runs remain administrator-only. |

### Decisions for this draft

- **Keep the four-action exchange.** The signed-in person uses ordinary EmDash routes for Open, Load and review, Generate and Share. The plugin owns the saved result. Studio has no delivery service or return queue. A share already in flight may arrive after revocation or an update.
- **Check the release and the person.** Compare the installed release before and after the plugin replies. Keep compatible grants. The consumer saves only for the person who prepared that record. Studio separately checks the original sign-in before resuming a view, accepting work or sending it.
- **Count an attempt at admission.** If logout wins the database decision, spend nothing. If admission wins, keep the attempt and stop unsent work on a subsequent veto. Recheck time immediately before dispatch.
- **Protect the saved copy.** Share only approved fields. Separate samples from live records. Keep every accessible result reachable on bounded pages. Clear even a hidden stale answer in one write that advances its revision.
- **Separate inspection from approval.** Reinspection discards the local proposal. Only an authorized write can supersede the pending proposal on the server. Leave other sessions independent.
- **Prove the exchange locally first.** Keep the examples private. Merge readiness depends on the local admin, real sandbox dispatch, controlled providers and regression evidence. Public release also requires normal registry installation, isolated live Cloudflare qualification and independent human trials.
- **Preserve the current admin.** Keep Overview, Tools, Workflows, Playground, Runs and Settings. Tools and Playground identify extensions. Put approvals in Settings.
- **Reuse the approved connection.** Support the Workers AI binding, Node REST and supported binding-based AI Gateway configurations for reviewed use. Always enforce the effective output limit. A Studio confirmation authorizes at most one Studio dispatch. Gateway retries have separate implications for charges.
- **Measure the editor’s outcome.** Aim for four deliberate actions. A successful integrated task must beat copy and paste in the paired trial without reducing correctness or control.

**Status.** This is a proposed specification based on `main` at `ea19d7c`. The examples, SDK additions, screens and acceptance checks describe future work. No R3 implementation or public listing is approved here.

## 02 · The experience to prove

### One-time site setup

The developer installs Studio, configures [EmDash’s sandbox](https://docs.emdashcms.com/deployment/plugin-sandbox/) and registers the trusted capabilities the site offers. At setup the host provides permissions, limits, read access to installed releases (section 5) and trusted access to the sign-in lifecycle (section 11). For live actions the same site database must order session revocation and quota admission (sections 12–13). These checks are configured once per host. Configure the public site origin for admin links, including behind a proxy. An administrator approves the shared model for live use. Fixtures work without a model.

After that setup a compatible consumer travels as a normal [EmDash registry plugin](https://docs.emdashcms.com/plugins/registry/). The administrator installs it, opens **Settings → Integrations**, inspects what it wants and enables selected actions. No per-consumer source mapping, model key, native companion, binding or deployment. Adding a capability the site does not offer is a separate developer task. State the missing name and contract before asking for access.

### Four actions from Event Guide

| Action | What the editor sees | What happens |
| --- | --- | --- |
| 1. Open **Draft visitor FAQs** | A Studio view naming Event Guide, the action and what loading the source will disclose. | A same-site link carries only non-authorizing selectors. No source retrieval, inference or preapproval on open. |
| 2. **Load and review** | The selected event text, exact model request, destination, possible charges, limits and remaining allowance. | One action checks the installed release, loads the selection and checks again before showing the review. Discard an outdated reply. No model call. |
| 3. **Generate FAQs** | Two validated FAQ pairs, visible privately in Studio. | Confirm the current input once. Preview exactly what Event Guide will save, where it will appear and how to clear or replace it. |
| 4. **Share two FAQs with Event Guide** | The private handout beside the right event, a way to find that event on a longer list, or a clear explanation of a failed save or display. | Studio checks the original sign-in before sending. Event Guide checks the preparing user before saving and acknowledges the write. Open its approved page. **Keep in Studio** shares nothing. Closing the review discards the unsaved answer. |

The museum fixture reads “The museum opens at noon. Entry costs five dollars.” A controlled change to a live test answer must change the handout. **Try example** previews the named fixture at zero cost. To practice sharing, open the dedicated museum sample in Event Guide. Only that sample can receive its fixed answer. Section 10 keeps ordinary events separate.

Count all real interactions, including an extra tab switch, refresh or navigation required to see the result. A successful POST alone does not finish the task. Section 18 defines the trial.

### Analytics Insights and the native panel

Analytics Insights owns a synthetic report with organic visits up 18%, consultation visits down 12%, mobile bounce rate 64% and landing path `/hosting`. It supplies typed metrics to `insights/analyze-traffic` contract 1. The server validates `summary`, `observations`, `recommendations` and `confidenceNotes`. Only `summary` and `recommendations` reach the integration review. Sharing saves these two fields beside the report. No raw visits or customer records. For independent revocation tests Analytics Insights also requests **Draft report FAQs**. Leave that second action off by default.

The independent native visitor panel lets an editor select a supported text field or enter text, count words locally, review the FAQ request and copy approved answers. It never patches or publishes a draft. The site’s existing editorial tools remain available.

### When Studio is unavailable

Each plugin owns the fallback on its original page. Event Guide keeps the event details available. Analytics Insights still shows the report. Native editing remains available. Keep ordinary actions and unsaved work available before any navigation. Hide the Studio link when unavailability is known or the public admin origin cannot be established. No background probe, network capability, polling or fallback model.

When availability is unknown, put a short notice beside the optional link. **Requires Model Studio. Opens in a new tab. If unavailable, close that tab and continue here.** EmDash’s [admin router](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/admin/src/router.tsx#L4066-L4087) can fall back to a missing Block Kit handler. A plugin cannot count on an absent Studio screen to explain that error. When Studio does load, explain disabled access, incompatible versions, disconnection or exhausted allowance before loading source data. Keep a way back to the originating plugin.

## 03 · Two separate proofs

The [recommended EmDash plugin format](https://docs.emdashcms.com/plugins/creating-plugins/choosing-a-format/) makes sandboxed consumption a core product requirement. Registry review and indexing are external dependencies. Separate those from the engineering proof.

| Question | Local feasibility and merge | Public qualification |
| --- | --- | --- |
| How does the plugin arrive? | Private CLI-built artifacts loaded in a disposable, configured sandbox. Include representative registry metadata in controlled tests. | Real approved listings installed through EmDash’s ordinary Registry screen on an otherwise prepared site. |
| What runs? | Real EmDash hooks and private routes, actual Studio screens and a deterministic provider. No remote inference. | The distributable packages, a real sandbox, approved Cloudflare transports, synthetic data and independent participants. |
| What does success establish? | The user journey, permission boundaries, output projection, accounting, recovery and compatibility work locally. | A new compatible consumer actually installs and works with zero site edits, credentials or redeployments. |

### Milestone 1 exit

1. Use [EmDash’s plugin test tools](https://docs.emdashcms.com/plugins/creating-plugins/testing/) for route contracts and `createPluginRuntimeTestHost` for activation and user checks. Then use a populated local admin with an administrator, two editors who can open the same record and two independent sign-ins for one editor. Keep remote bindings off.
2. On Node/workerd with SQLite and local Worker Loader with D1, prove section 11 through real middleware and native dispatch. Trace sign-in, replacement, expiry, logout and revocation across requests. Hold an open review and a late answer through a same-account sign-out and sign-in. The old view must not return. Preserve the independent session.
3. Race logout against admission on both stores. Pause **after** the session read but before the debit. Complete logout and resume. Require zero attempts. Repeat after admission during quota, with and without a new login. Require one spent attempt, no send, no proof and a freed reservation. Hold the last authority read across expiry. Race duplicate confirmations and verify one properly capped synthetic request with one attributed count in the allowed case.
4. Load a private configured bundle and a controlled registry fixture with a registry-shaped ID through real host storage. Hold inspection and preparation replies across an update. Keep compatible grants, discard stale replies and require fresh approval for changed permissions. Exercise direct and proxied admin origins and two Settings tabs.
5. Register an action once. Inspect, grant, launch and complete all four actions. Check the actual editor response, receive body, acknowledgement and visible handout. Preview a fixture on an ordinary record, then share from its dedicated sample. Change accounts between the Studio check and consumer send. Neither editor’s copy may change. Test reversed deliveries on a long list, hidden stale answers and Clear racing a delayed save.
6. Disable or revoke before confirmation and before Share. Exercise a disclosure already in flight separately. Verify editor restrictions and the manual fallback with Studio absent.

**Stop before SDK freeze** if either host cannot prove the middleware decision, current revocation, atomic admission, installed permissions, limits or correct private return. Record the missing host capability and revise the contract. Disabling an unsupported path protects the user. Both required hosts must still pass. The earlier EmDash 1.8 sample exchange and disabled-recipient check cannot establish these outcomes or real registry compatibility.

### Publication is a separate decision

Keep Event Guide and Analytics Insights private throughout development. No account, public name, release upload or publication is authorized. Recommend a dedicated, maintainer-controlled Model Studio Atmosphere identity if the owner chooses public distribution. Confirm the account, publisher, maintainers, slugs, licensing and exact artifacts before publishing anything. Follow [EmDash’s publishing flow](https://docs.emdashcms.com/plugins/creating-plugins/publishing/). Until the approved releases are visible, record registry qualification as pending. Report moderation, indexing and service waits separately. A local fixture cannot pass the public installation check.

## 04 · Architecture and scope

| Boundary | Reuse | Release 3 adds |
| --- | --- | --- |
| Trusted extension | [R1 SDK](../../../plugins/emdash-studio/sdk.d.mts) and [R2 workflows](../../../plugins/emdash-studio/WORKFLOWS.md) | One versioned export, direct contract dependencies and deterministic registration. Only explicitly imported code runs with host privileges. |
| Portable core | Existing schemas, fixtures and provider contracts | Pure resolution, compatibility, projection and access decisions with explicit identity, clock, storage and provider inputs. No EmDash, Cloudflare or React imports. |
| EmDash | Registry, plugin activation, authentication, permissions, Block Kit, private routes, native panels and [versioned plugin storage](https://docs.emdashcms.com/plugins/creating-plugins/storage/) | A host integration for sign-in evidence and atomic admission, one approval policy and shared accounting. The signed-in browser uses ordinary routes for each participant. |
| Cloudflare | Worker Loader, `PluginBridge`, EmDash’s D1 and R2, Workers AI, Gateway and existing Cloudflare Workflows | Qualify the same contract on real infrastructure. Keep the new interactive path independent of workflow provisioning and maintenance. |

An **ability** performs one operation. A **workflow** composes abilities. An **extension** contributes trusted definitions. A host **action** permits a particular capability within set limits. An **integration** requests use of that action. A **grant** records the administrator’s lasting decision. A **review** covers one person’s current request.

**Core scope.** Support native and sandboxed consumers, the shared service, both demonstrations, usage attribution, administration, revocation, diagnostics, independent installation and the existing R1/R2 surfaces. Optional enhancements include declarative field mappings beyond the example and an administrator-only local/mock workflow preview inside a native panel.

**Out of scope.** No second marketplace, custom sandbox runner or delivery adapter, installation ledger, Studio return database, arbitrary cross-plugin RPC, sandbox-provided executable abilities, new AI provider, visual builder, automatic CMS changes, autonomous jobs for editors, Queues or Durable Objects. Future agent features use the [Cloudflare Agents SDK](https://developers.cloudflare.com/agents/) directly. Existing opt-in MCP tools keep their scopes. Never auto-expose integrations or review, management and sharing routes through MCP.

## 05 · Discover installed plugins and keep access current

### Inventory before inspection

1. **List local candidates.** Use EmDash’s authenticated `GET /_emdash/api/admin/plugins` inventory and native registrations. Show publisher, source, version and enabled state. Missing and disabled plugins are unavailable. Navigation, refresh and deep links never call a consumer, change permissions or invoke AI.
2. **Check compatibility.** A private `studio-integration-v1` route in a verified manifest identifies a candidate. Verify that marker in the packaged artifact. EmDash 1.8 strips an unknown top-level `studio` field. If inventory metadata is incomplete, offer **Check compatibility** for that row. Never probe every plugin. EmDash 1.8’s [registry summary](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/api/handlers/plugins.ts#L270-L308) can return `capabilities: []` and `hasAdminPages: false` despite a working sandbox. Treat those defaults as unknown. An [implicit route fallback](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/emdash-runtime.ts#L7266-L7308) cannot establish a private route contract.
3. **Inspect explicitly.** Explain what calling the plugin discloses. When an administrator chooses to inspect, verify the installed evidence and capture the comparison value below. Only then may the browser call the fixed private descriptor route. Validate the response against Studio’s trusted catalog. Report missing requirements per action.
4. **Compare on use.** Check the submitted action against the grant during preparation. An updated release needs a fresh **Load and review**. The editor never invokes the administrator’s descriptor route. Resolve the audience, limits and fields from Studio records. A browser assertion cannot establish installed permissions or expand a grant.

### Three kinds of identifier

| Identifier | Source and rule | Purpose |
| --- | --- | --- |
| EmDash runtime ID | The plugin reads [`ctx.plugin.id`](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/plugins/types.ts#L1059-L1067). Studio resolves the exact value against the current host. For the EmDash 1.8 registry this is [`r_` plus 16 base32 characters](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/registry/plugin-id.ts#L45-L57). | Route to the installed plugin. Treat as opaque, never lowercase, reconstruct, parse as a Studio slug or put in `studioPage`. |
| Installed package | Site, installation source, verified publisher DID and registry slug from EmDash. Check the actual runtime ID, install time, current version and status separately. | Identify whose access and usage to show. Two publishers using the same slug stay independent. |
| Author identifiers | Descriptor `id` and action `id` are local slugs. Host action IDs and qualified capability names come from trusted registration. | Resolve the requested action within this consumer. Matching labels or local names confer no authority. |

EmDash [rewrites the installed manifest ID](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/api/handlers/registry.ts#L912-L929). For example, `event-guide` can declare `visitor-faq` while the host routes through `r_abcdefghijklmnop`. For configured local bundles use the actual configured entry and enabled state under a distinct site-local identity. Native clients use the host’s registered identity. Never promote a local or simulated grant to a registry installation.

### Verify permissions on the installed release

At site setup the host supplies a read-only lookup of current installation state and permissions. Keep version-specific access inside Studio’s EmDash integration. The portable core compares normalized facts. The lookup needs no Workflow binding, plugin call or access to generated answers.

1. **Resolve the current record.** Recheck the signed-in actor and enabled Studio as in [R2’s EmDash access check](../../../plugins/emdash-studio/cloudflare-workflows.mjs). Use authoritative site state to resolve the runtime ID, source, publisher, slug, install time, active status and version. Never form a storage path from browser values.
2. **Read the installed manifest.** Use the host’s [EmDash database and site storage](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/astro/types.ts#L724-L727) or an equivalent trusted summary with the same evidence. For registry packages, EmDash 1.8 [stores the manifest](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/api/handlers/marketplace.ts#L223-L255) under `registry/<runtimeId>/<version>/manifest.json`. Read just that object through the configured storage interface, locally or from R2. Check ID, version and schema. Follow [EmDash’s access normalization](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/plugins/manifest-schema.ts#L593-L619) including authoritative `declaredAccess` and legacy capabilities where supported. For configured bundles use the host’s installed build manifest.
3. **Compare effective permissions.** Normalize capability and host sets, restrictions, storage declarations, relevant editor or tool permissions, declared return page and the four routes in section 10. Include declared request header names. Require explicit private JSON POST methods, permissions and data limits. Reject unsupported, conflicting or public contracts. Ignore declaration order, release number alone, labels and unrelated page copy when comparing permissions. Store the normalized terms and their identity with the grant so Settings can explain changes.
4. **Recheck freshness.** Reread state after loading the manifest. If the installation or version changed, discard the comparison. Verify the installed release before and after a consumer read, at grant confirmation, before admission, immediately before provider dispatch, before issuing a shareable result and at `share-check`. Verify the provider separately for live calls. A snapshot used to list plugins cannot authorize a send.

A manifest establishes what EmDash installed. It cannot prove what the publisher’s code does with a shared answer. Use the administrator-reviewed declaration for purpose and saving behavior. Treat it as fixed for the release under section 10. A changed return page or action scope requires review of that change. A change to package-wide data access puts all affected actions for that package on hold pending review. An unchanged permission set and action keep their grants across a patch.

**Missing evidence pauses access.** If the manifest is absent, inconsistent, unreadable or too new to interpret, block inspection calls to that consumer, new approvals, generation and sharing. Say which evidence is missing. Keep existing grants suspended, allow disconnect and leave unrelated consumers usable. The admin list, public listing and browser descriptor cannot substitute for installed facts. Prove host access on both runtimes in milestone 1. The [plugin interfaces](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/plugins/types.ts#L1059-L1109) available to a sandbox do not grant access to another package’s files.

### Match a reply to the release that was checked

The runtime ID can survive an update. A compatible patch can also leave the declaration, source and saved-result revisions unchanged. Carry one comparison value across each browser round trip.

1. **Before the call**, the browser requests the selected sandbox consumer from Studio. Use `GET manage` for inspection or `GET status` for the selected action on **Load and review**. After verifying access and the installed manifest, return the observed `consumerVersion` and an opaque `expectedInstallation` value. Bind the value to the site, actor, server-verified session, operation, runtime ID, installation identity and time, active release and normalized permissions. For a load include the action, current grant revision and disconnect generation. Compute it from trusted state without writing on GET or exposing a session identifier.
2. **While waiting**, keep the pair only in memory with that interaction and request sequence. Send neither value to the consumer. The browser must use the original pair even if Settings or a different tab refreshes. Discard superseded replies. The consumer independently reports `ctx.plugin.version` as `consumerVersion`. A mismatch stops the interaction.
3. **When the reply arrives**, require the original `expectedInstallation` and the consumer’s reported `consumerVersion` on `POST manage/review`, sandbox `POST review` and shareable `POST example`. Administrative replacement also requires section 11’s proposal comparison. Recompute the installation pair from fresh host facts and compare both values before accepting the reply and again after any delayed checks before issuing a review or result proof. Retain the verified identity with that work for later checks. Never substitute a new comparison value for an old reply.
4. **If the comparison fails before review**, discard the proposal or input. Issue no review, grant or proof and spend no attempt. Section 12 governs changes after admission. Ask for a new inspection or **Load and review**. A compatible patch preserves the standing grant. Changed permissions follow the table below. Missing host evidence pauses access.

For example, an editor loads a record from release A. The site installs B before the browser submits A’s reply. Reject it even when A and B declare the same action. This comparison detects an observed change between Studio checks. It cannot attest the origin of browser data or detect an intervening change that leaves no observable difference.

### Standing access and pending work

| Event | Standing grant | Pending work |
| --- | --- | --- |
| Compatible update, same publisher, request and data permissions | Retain access. Resolve the current version without asking for the same approval again. | Discard reviews and unsent shares tied to an older release. Reload the current source. |
| New compatible site model within approved policy | Follow the active model automatically. Candidate testing has no effect. | Review the changed request before generation. An existing result proof authorizes only the original fields under unchanged sharing terms. |
| Disabled then enabled | Suspend while disabled. Resume if the request, current authority and grant still match. | Cancel affected interactions on observed disablement. Never replay them on re-enable. |
| New action, broader inputs, additional return fields, changed sample designation or recipient permissions, higher ceiling or wider audience | Leave new rights off. Require review of the affected change only. Apply stricter host limits immediately. | Reject superseded reviews. Unchanged actions continue. |
| New publisher, incompatible contract, changed handling outside policy or untrusted status | Block affected access until compatible and approved. | Invalidate affected work. |
| Uninstall confirmed during a protected operation, explicit revoke or disconnect | Clear affected grants or advance their revocation generation. Disconnect covers all the plugin’s actions. Preserve admitted usage. | Block the next check. An in-flight request or disclosure may finish. |

**When removal takes effect.** A read-only status or Settings check that finds the plugin missing reports it unavailable and cancels the current interaction in the browser. It never writes a revocation. On a definitive uninstall during an authorized Studio mutation such as `review`, `confirm` or `share-check`, invalidate the affected grant generation and refuse the operation. A failed lookup only pauses access. EmDash 1.8 [preserves the installation timestamp on update](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/plugins/state.ts#L288-L353) and [removes the state row on uninstall](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/api/handlers/registry.ts#L1197-L1239). A changed installation timestamp requires fresh approval. Keep activation time separate.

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

The example lists a capability, maximum projection and illustrative limits. No consumer list, version pins for individual plugins, hard-coded sources or per-plugin credentials. The host separately supplies the installed release lookup, sign-in lifecycle checks and atomic admission once per site. Studio verifies them at the boundaries in sections 5, 11 and 12. The qualification host also registers the analytics extension and action before testing. Do not copy contributed workflows into `workflows.definitions`. Host `pure` and `models` allowlists remain separate trust decisions. Local execution alone cannot establish purity. Retain R2’s durable factory and unattended policy.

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

An administrator sees the installed publisher, source, version, capability owner, requested inputs and returned fields, verified permissions, declared saving behavior and return page, audience, current model, destination, limits, usage and any changes. Distinguish missing evidence from a confirmed permission change. Explain that the grant lets the person submit any input within the approved action’s schema and limits. Studio cannot verify which record supplied it. Display the selected actions in one review. Allow changes without revisiting unchanged actions. Default new access to off. Show a clear conflict if another administrator changes access while the screen is open. Revocation must still work with a disconnected provider or unavailable consumer.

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
- Use independent interaction generations. Drop late responses, clear stale approvals on navigation, identity change, sign-out or unmount and respect the [shared access check](../../../plugins/emdash-studio/access-hold.mjs). Apply the view check in section 11 even when ID and role match. A failed check permanently cancels previously authorized unsent work. Returning to the page must never send it.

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
  returnPage: "/events",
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
    sample: { fixtureId: "museum", ref: "demoA" },
    returnFields: ["items"],
    representation: "json",
    handling: "private-until-cleared-or-replaced"
  }]
})
```

Version 1 takes a strict descriptor with one local ID, one return page and 1–16 actions with unique local IDs. This is a request for access. Resolve the trusted target by kind, exact name, protocol and contract. Validate local names separately from the runtime ID in section 5. The sample happens to reuse the host action name. Reject unknown fields, versions and representations. A workflow target can be reported as unsupported. Sandbox consumers cannot start, inspect, approve or receive stored runs.

**One declaration per release.** Ship the descriptor as a constant in the bundle. Its actions, purpose, sample designation, return fields, handling and return page cannot vary by user, plugin settings or record. Localize display copy separately. A change needs a new release. The descriptor route returns the full declaration. Preparation returns the same shape with `actions` narrowed to the selected action. Require an exact match to the approved action and enclosing fields. A mismatch blocks that request and prompts administrator review. It cannot replace approved terms or change another grant.

Studio validates the relayed declaration as a proposal. It can verify the installed version, permissions and declared pages independently. It cannot detect an undisclosed change in what a plugin does or prove which declaration its handler produced. Version 1 excludes dynamic descriptors. Test that both examples return consistent declarations across users, settings and records.

**Return destination.** Require one normalized `returnPage` matching a declared Block Kit page on this same installation, such as `/events` or `/reports`. Reject a URL, query, fragment, dynamic record suffix, another plugin’s page or a redirect. Bind the page to the grant. Studio builds the admin destination from the site’s admin base, verified runtime ID and approved page. Never follow a URL returned by the consumer.

**Saving.** Each action describes its source and must declare `private-until-cleared-or-replaced`. Repeat that commitment before sharing. Only the consumer stores the approved result. Defer `display-only` in v1. EmDash opens the link without an opener, and its [next page load](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/admin/src/components/SandboxedPluginPage.tsx#L50-L107) carries the page name alone. A transient POST response cannot populate that page. Reject unsupported handling before inference. The receiving plugin remains responsible for its stated retention behavior.

### Private operations

Use the following fixed consumer routes with explicit private JSON POST contracts. Require `plugins:manage` for inspection and `plugins:read` plus the operation checks below for the other three. No public or MCP registration. The examples need no network, AI, user directory, email, CMS or draft capability. Payloads below describe data inside the EmDash response envelope.

| Route on the consumer | Caller and input | Response and checks |
| --- | --- | --- |
| `admin` | Block Kit interactions | Check the bound user and operation. Show ordinary content, optional launch and a bounded view of the user’s accessible records. Check record access again for viewing and clearing. |
| `studio-integration-v1` | Administrator inspects `{ v: 1 }` | Return `{ v: 1, consumerVersion, declaration }` with the complete descriptor. No source records. |
| `studio-prepare-v1` | Load `{ v: 1, action, ref }` | Verify record access and issue a user-specific source revision. Return `{ v: 1, consumerVersion, action, ref, sourceRevision, expectedResultRevision, hasSavedCopy, declaration, label, input }`. Include only the selected action’s declaration, enclosing ID, return page and selected input. |
| `studio-receive-v1` | Share `{ v: 1, action, ref, sourceRevision, expectedResultRevision, mode, data }` | Match the bound user to the prepared selection. Recheck access, action, both revisions, mode and exact field schema. Save conditionally and acknowledge the outcome below. Never generate or publish. |

`consumerVersion` comes from `ctx.plugin.version`. Keep it outside the declaration. Use it only for the release comparison in section 5. `v: 1` is the protocol version. `mode` is either `{ kind: "live" }` or `{ kind: "example", fixtureId }`. It identifies the intended destination rules and never attests provenance.

**Prepared selection.** `ref` is a non-authorizing opaque selector. Resolve it for the bound user. Never use it as the storage key. On preparation the consumer produces an opaque `sourceRevision` specific to its site, installed consumer, bound user, stable record lifetime and current source version. The same event at the same version must give different values to different users. Reusing a public record ID starts a new lifetime. Keep account and session details out of the value. The plugin can derive it from its own state without storing a pending answer.

**Before saving**, resolve the selection again from the current `routeCtx.user` and plugin state. Require current role and record access and an exact match to the user-specific `sourceRevision`. Reject a mismatch with no write to either user’s row. Do not reveal which other account or record may have prepared it. This applies to samples and live results. Require the same user and record checks on view and Clear using the current selection, including when clearing a hidden answer.

**Saved copy.** `expectedResultRevision` identifies the preparing user’s presentation or empty marker for that record, even after a source edit. Use `null` only if the row has never existed. Two editors can both have `null`, so this comparison alone cannot establish who prepared the result. Bind `hasSavedCopy` to the review for the replacement warning. It is true for an existing answer, including a hidden one, and false for absence or an empty marker. Reject true with a null revision. Only the saved revision controls the conditional write.

Enforce permissions on direct calls. The `admin` route serves every page, so its handler must separately restrict settings reads and mutations to administrators. Hiding a settings button is insufficient. Test both reads and submissions as an editor.

EmDash 1.8 invokes a [sandbox handler](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/plugin-types.ts#L247-L275) with `(routeCtx, ctx)`. Read the bound caller from `routeCtx.user`, the request from `routeCtx.request` and the body from `routeCtx.input`. The second argument supplies `ctx.plugin.id`, `ctx.plugin.version`, `ctx.url` and `ctx.storage`. EmDash can authorize a suitably scoped, user-bound token on a private consumer route. The sandbox cannot reliably distinguish it from a browser session. Reject unbound callers and enforce the same record and role checks for every bound user. These routes can neither authorize Studio actions nor spend its allowance. Section 11 specifies Studio’s stricter check.

### Launch from the public admin origin

The [Block Kit page request](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/admin/src/components/SandboxedPluginPage.tsx#L56-L64) is a POST. On the consumer’s private `admin` route explicitly declare `request.headers: ["origin"]` alongside the JSON body contract. Read `routeCtx.request.headers["origin"]`. EmDash [filters the headers on declared requests](https://docs.emdashcms.com/plugins/creating-plugins/api-routes/#accessing-the-request). The other three exchange routes need no forwarded headers.

Build the fixed Tools link with `ctx.url` using the configured public site and supported EmDash admin path. Require a single valid browser Origin matching the resolved link and configured public origin by scheme, host and effective port. Use HTTPS, allowing HTTP only on explicit loopback during local trials. Use Origin only as a consistency check. Authentication, record authorization and CSRF protection remain independent. Missing, opaque (`null`), malformed, multiple or conflicting origins mean no link. Preserve the ordinary plugin page.

Behind a [TLS-terminating proxy](https://docs.emdashcms.com/reference/configuration/#siteurl), the browser and configured site may both use `https://cms.example.test` while `routeCtx.request.url` points to `http://localhost:4321`. The internal URL does not set the public origin. Never build the destination from request headers. In Studio, verify the active browser origin before loading and construct the approved return on that same public admin origin.

### Four actions, two disclosures

1. **Open.** Use the verified Tools address, normally `/_emdash/admin/plugins/model-studio/studio?studioView=tools`. Append a fragment such as `#v=1&runtimeId=r_abcdefghijklmnop&action=visitor-faq&ref=ev7Q`. Encode each value once. Require exactly those four keys with no repeats. Clear the fragment after parsing. No record ID, source, review, session value, credential or answer in the address. Opening resolves the selection against the current site, actor and grant without contacting the consumer or model.
2. **Load and review.** After disclosure, obtain the current comparison pair from Studio and call the fixed private preparation route once. Check the reply against that pair, selection and approved action under section 5. Submit it to Studio with the original `expectedInstallation` and the reported `consumerVersion`. Show the validated, read-only input and exact processing terms in one step. A changed selection or release starts over. Include no other draft, retrieved context, tool output or consumer prompt.
3. **Generate.** Confirm the current snapshot once under section 12. For a dedicated sample, run its named example instead. The trusted server validates the full result and filters it before responding to the browser. Show exactly the fields available to share, the recipient, affected source, example or live status, any replacement and the private saving and clearing rules. Declining makes no receive request.
4. **Share.** On a separate explicit click, send the current selection, mode and exact approved values to Studio’s one-use `share-check`. If the same interaction is still active on success, immediately POST only the receive envelope to the verified plugin route. If interrupted, discard permission to send. Never queue or replay it. The plugin checks the preparing user again. Send no Studio proof, view comparison or session material to the plugin. Sharing checks access but spends no quota, calls no model and never runs a generation guard. The final admitted answer stays shareable at zero remaining attempts.

**Account disclosure.** Before inspection or preparation and again before sharing, explain that a private EmDash call may give the plugin account ID, name, email, role, creation date, browser, IP, referrer or approximate location. Suppress referrers where supported. Keep that context out of model input, diagnostics and consumer payloads. The user separately approves sending data to the model and releasing selected output to the plugin.

### Keep fixed examples separate from live answers

- **Standalone preview.** `POST example` with `share: false` uses the named fixture’s own input and output. This is the only **Try example** behavior on an ordinary record or native panel, including when its text happens to match the sample. Show the example label and input. Send no record selection, call no consumer, reserve no proof slot and offer no Share.
- **Dedicated sample.** A sandbox action may declare one fixed `sample: { fixtureId, ref }`. Resolve the ID against the trusted capability’s fixtures. The consumer reserves that opaque selector for a distinct synthetic record with its own storage identity. Show this designation at approval. The same sample cannot serve as a live record, alias one or replace its saved result. An action without a declared sample still supports standalone preview when it has fixtures.
- **Shareable example.** Use the ordinary **Load and review** path on that sample. On **Run example**, `POST example` with `share: true` requires the original `expectedSample` from section 12, approved action, fixture ID, current sample selection, both revisions, input and the original section 5 comparison. Match the declared selector and both the canonical wire and normalized input to the named fixture. Recheck access and release before issuing a proof. Use only the trusted fixture reply. Show **Example** on the preview and saved presentation. Preserve the separate Share decision.
- **Enforcement.** Bind mode, fixture ID where applicable, sample designation, selection and both revisions to the proof. Require an exact match at `share-check`. The consumer independently checks record identity, current revisions and mode on receive. Reject example delivery to a live record and the reverse. Any mismatch stops the operation without replacing an answer. No fallback to live generation. Fixed examples use no inference or allowance.

### Save, acknowledge and show the result

Each consumer keeps one private, versioned row per user and stable source record in its own storage. Distinguish separate lifetimes of a reused record ID. A new approved answer replaces the current presentation for that record, including one made with a different action. Disclose a replacement before Share. Keep the action, mode, source revision and approved fields needed to render it. Never save an unshared result or the original model response.

- **Save once.** Check the preparing user, current record access, mode and source revision before touching the presentation. Use [EmDash conditional storage](https://docs.emdashcms.com/plugins/creating-plugins/storage/#conditional-writes) to compare and set the presentation against `expectedResultRevision` from preparation. A conflict saves nothing. Do not reread and silently overwrite. If two reviews started from the same presentation, the first successful save wins. A source edit after the last check cannot be made atomic with a separate presentation row. On render compare the stored source revision with the current value for the same user and lifetime. Withhold stale output.
- **Clear atomically.** Check record access. In one [`compareAndSet` operation](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/database/repositories/plugin-storage.ts#L249-L285) compare the revision the user saw and replace the whole payload with an empty marker **and a fresh revision**. Use only the revision returned by that write. A user may also clear from the record when the first save has yet to arrive. For a previously absent row, conditionally create the versioned marker against `null`. Never delete the row back to absence. A delayed save using the previous revision or `null` must fail. A stale Clear leaves a newer answer untouched. On conflict reload the current state and require a fresh decision. Never retry automatically or regenerate.
- **Acknowledge.** Only after a successful write return `{ v: 1, status: "saved", action, ref, sourceRevision, expectedResultRevision, mode, resultRevision, returnPage }`. The browser requires an EmDash success envelope, exact echoes, the approved page and a new, nonempty result revision from the write. A known refusal with no write returns `{ v: 1, status: "rejected", reason }` with `source-changed`, `result-changed`, `denied` or `invalid`. Preserve normal EmDash permission errors. A missing, malformed or mismatched acknowledgement or an ambiguous write leaves delivery **unknown**. Tell the user to check the plugin. Never resend automatically.
- **Return.** On acknowledged success navigate the Studio tab to the approved page. EmDash sends `page_load` with only that path. No opener, URL selector, receive response or shared “latest result” pointer can identify the record. A failed page load after a confirmed save is a display failure. Reopen the page without repeating the save or generation.

### Find and clear a saved answer

Show answers next to their events or reports. Keep the common small-list case visible on return. For longer lists use bounded Block Kit pages or a record picker on the approved page. Offer a stable order with distinguishable labels, including for records with the same title. Use ordinary private `admin` interactions to move between pages or open a record. Keep navigation state per interaction. A second tab cannot redirect the first tab’s selection.

Read only a bounded set of authorized records per interaction. Bind any cursor to the user and view, recheck access and current revisions on every page, open and Clear, and offer a fresh list on a stale cursor. Never expose another user’s records, hidden answer fields or a count of inaccessible records. Keep every accessible record and its Clear control reachable, including an empty record awaiting its first save. The consumer must work without Studio, a grant or new model calls. Count every additional navigation in section 18.

**When the source changes**, show “This record changed” and **Clear saved answer** to a user who still has access. Return only the notice, control and opaque selection and revision needed to clear that row. Exclude the old fields from the entire page response. Clear must work without preparing a new answer, contacting Studio or having an active AI grant. A later preparation observes the marker’s revision.

**When access is lost**, withhold the copy, its existence and Clear. Deny direct reads and clears. If access is restored, recheck the original user, record lifetime and source revision before offering the applicable view or Clear. On permanent record deletion the consumer retires that identity, removes its saved payloads through its own cleanup and rejects outstanding deliveries. A new record with the same public ID gets a distinct internal identity. Never reuse the old presentation or allow a delayed write to restore it. Disclose the consumer’s retention and deletion behavior. Studio cannot purge another plugin’s storage.

### The deliberate tradeoff

**Who may submit what.** The grant authorizes the person to submit any schema-valid input within the approved action’s limits. Studio’s interface uses just the selected snapshot. The browser relays the declaration, reference, revision and input. Studio checks them against the grant and rejects changes after review. It cannot prove the original source of those values or continuously verify access to the plugin’s record. The consumer enforces record access at prepare and receive. Exclude actions that need independent proof of origin or continued record access at dispatch.

**Who receives the answer.** The last Studio sign-in check and the private plugin POST are separate operations. Stop before sending on any observed session, grant or installation change. The sandbox checks the preparing account. It cannot distinguish two sign-ins by that account or verify that Studio sent the data. If the account changes in the gap, an honest receiver refuses to save the old selection even if both people can open the event and neither has an answer. The handler has already received the fields when it checks. A share already in flight can arrive after revocation or a release change. Trust the installed publisher through compatible updates. Studio cannot recall a disclosure or enforce third-party retention. Leave sharing off where delivery must be atomic with a specific session or executable.

An authorized person can directly submit other schema-valid data to a consumer. The private route must treat that as user input. It cannot attest model provenance, identify the calling panel, confer permission to change CMS content or act as a general service endpoint. No credential forwarding, external callbacks, arbitrary URLs, cross-origin requests or raw HTML.

### Projection and transfer limits

Require a nonempty, unique subset of required top-level output keys within the host ceiling. Reject optional, unknown, prototype, dotted and wildcard keys. The administrator approves the exact list or leaves the action off. Validate the full output on the server, construct a new object from those keys, then validate that object separately. The same field list limits what the user sees and what the plugin receives. Show all nested values. The user may share that preview or decline. Apply this rule to sandbox and native integration responses, fixtures and live calls, including administrator sessions. Preserve existing R1 and R2 surfaces.

Inspect every R3 response, including `status`, native `describe`, review and example metadata. Expose only labels, IDs and other permitted metadata where an answer is unnecessary. Never embed an unfiltered fixture response in a catalog, schema example, diagnostic or review. Preserve the [existing R1 Playground](../../../plugins/emdash-studio/sdk-routes.mjs) under its existing permissions.

Apply **32,768 UTF-8 bytes** separately to each request and decoded response on the descriptor, prepare and receive routes, including the EmDash envelope where present. Allow five seconds per consumer operation or tighter host limits. Require local descriptor and action IDs to start with a lowercase letter and contain at most 64 lowercase letters, digits or hyphens. Runtime IDs use the host’s own identifier rules. Limit labels and source descriptions to 1–120 characters, each fixture ID, consumer version, reference or non-null revision to 1–128 bytes and the normalized return page to 128 bytes.

Apply the **same 32,768-byte ceiling** to `admin` messages for the integration’s return, paging, detail and Clear views, including all labels, controls and envelope overhead. Also satisfy the installed [Block Kit limits](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/blocks/src/validation.ts#L67-L74) and tighter host limits. Unrelated admin pages keep their normal EmDash limits. Measure the complete serialized response. Reserve space for controls before adding records. Move a whole record to another page or show it in a bounded detail view. Never clip or drop an answer to make the list fit. Demonstrate that one worst-case presentation, including Clear and navigation, fits before offering an action. If rendering unexpectedly fails, preserve the copy and allow clearing without rendering its fields.

Bound reads before parsing. Check the actual serialized input before review. Before offering a shareable example or paid use, prove a conservative maximum for the complete receive request and acknowledgement, including mode, any fixture ID, all metadata, JSON escaping, nested lists, delimiters and keys. Refuse unbounded or oversized messages. Recheck actual sizes at share time. Never truncate, split or retry a paid request.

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

### Verify the same interactive session

Every new Studio `integrations/*` operation, including reads, requires an interactive sign-in. [EmDash’s authentication middleware](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/astro/middleware/auth.ts#L454-L519) chooses the caller before dispatch. The [native route context](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/plugins/types.ts#L1796-L1817) supplies a user and [a wrapped request](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/plugins/routes.ts#L284-L296). It has no direct session identity or authentication method. A lookup keyed only by the original request object can miss the wrapper. The existing [R2 access helper](../../../plugins/emdash-studio/cloudflare-workflows.mjs) checks user and plugin state. A user and role alone cannot distinguish two sign-ins by one person.

At site setup the host supplies the following trusted, server-only operations. These names describe proposed host responsibilities. Milestone 1 must demonstrate them with the installed EmDash version. The portable core sees decisions and bounded comparison data. Consumer plugins receive none of this authority.

| Host operation | Required evidence |
| --- | --- |
| `captureSession(request)` | The host middleware carries the authentication decision to Studio using trusted request-scoped context around native dispatch. Bind site, actor, interactive method, this sign-in’s generation and a finite deadline. Match the route user. Prove the scope survives wrapping and awaits without mixing concurrent requests. Reject bearer and machine access even when user-bound, ambiguous methods and missing evidence. |
| `recheckSession(binding)` | Read current authoritative state for that original sign-in. Require the same site, actor, method, active generation and an unexpired deadline. Deny on mismatch, timeout or uncertainty. A snapshot from earlier in the request, a cached user or another valid sign-in is insufficient. |
| `admitIfCurrent` | Decide session validity and consume the live receipt in the same database operation as the usage change and any proof reservation. Section 12 defines the ordering. A separate successful recheck cannot authorize a later unconditional debit. |

### How the host proves continuity

1. **Start.** For [EmDash sessions](https://docs.emdashcms.com/guides/authentication/#sessions), observe the actual [sign-in and rotation](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/auth/start-user-session.ts#L13-L25) through trusted host integration. Register an independent generation for each verified sign-in in the site database. Only a verified lifecycle event can create or replace it. Store an opaque, non-reusable generation reference, its site, user, method, state and deadline. A later request with cached session data cannot recreate missing or revoked evidence. If an existing session has no reliable starting evidence, ask the user to sign in afresh. Replacing one session does not revoke another independent session for that user.
2. **Bound its lifetime.** Require a finite, host-configured maximum from the verified start of the sign-in. Use the earlier of that deadline and any known authentication expiry. [Astro permits an unspecified session lifetime](https://github.com/withastro/astro/blob/astro@7.4.14/packages/astro/src/core/session/types.ts#L37-L42). Without a usable deadline, disable the affected path. Do not extend it on reads, page focus or review. A deadline never substitutes for checking revocation.
3. **End.** Order logout, replacement, rotation and revocation against live admission in the same authoritative store. Retire the old generation before reporting the transition complete or enabling its replacement. Expiry applies at the deadline even without cleanup. An uncertain lifecycle change must prevent further R3 use of the affected authority across instances until reconciled. Allow ordinary sign-out even if R3 becomes unavailable. If the host cannot prove that failures stop R3 work, the path is unsupported.
4. **Read fresh evidence.** [EmDash logout](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/astro/routes/api/auth/logout.ts#L17-L38) requests destruction. Astro [reuses loaded data](https://github.com/withastro/astro/blob/astro@7.4.14/packages/astro/src/core/session/runtime.ts#L355-L364) and [removes stored sessions during finalization](https://github.com/withastro/astro/blob/astro@7.4.14/packages/astro/src/core/session/runtime.ts#L303-L315). The [site’s Cloudflare adapter](../../../astro.config.mjs) uses [KV sessions](https://docs.astro.build/en/guides/integrations-guide/cloudflare/#sessions). [KV reads can lag writes](https://developers.cloudflare.com/kv/concepts/how-kv-works/). Neither rereading the request nor polling KV establishes that logout has completed. Prove current generation checks on separate requests and instances under section 13.

For external authentication, require the provider’s current interactive decision and equivalent lifecycle evidence. A provider that cannot order revocation with admission cannot support live integrations. Never substitute an unrelated local session. Explain any unsupported path to the administrator. Preserve ordinary EmDash sign-in and R1/R2 access. No new authentication service, consumer credentials or per-plugin database.

Capture each Studio request. Bind pending comparisons, administrative reviews, execution receipts and result proofs to the original sign-in. Persist only the minimal host lifecycle state and non-reusable fingerprints and deadlines for transient work. Exclude raw session identifiers, cookies and credentials from Studio storage, protocol data and logs. Another sign-in shares the actor’s limits but cannot confirm, share or cancel that session’s work. Standing grants and admitted usage survive sign-out.

Recheck before issuing reviews and proofs, applying access changes, dispatching after quota, releasing a result and consuming a share proof. Finish slow checks first. A session ending before admission costs zero. After admission retain the debit, stop unsent work, suppress late results and issue no proof. A sent request cannot be recalled. Section 10 defines the separate consumer calls.

### Returning to an open view

The current [Studio focus check](../../../plugins/emdash-studio/studio-app.jsx) compares an [actor identity](../../../plugins/emdash-studio/sdk-routes.mjs) derived from [ID and role](../../../plugins/emdash-studio/sdk-runtime.mjs). Keep it for the shell. For native panels, sandbox reviews and Settings proposals also verify the original interaction.

- **Open.** A first `GET status` or `GET manage` returns an opaque `viewCheck` for this view. Bind it to the site, sign-in generation, actor, purpose, a fresh per-view nonce and a deadline no later than that sign-in’s validity. Make it verifiable without a write on GET. Limit it to 128 bytes. It confers no authority. Keep it only in memory. Send it as `X-Studio-View` to private Studio routes on continuations, including review and `share-check`. Require the host to compare it against independently verified current session evidence. Keep it out of URLs, logs, plugin requests and browser persistence.
- **Pause.** On blur or when the tab becomes hidden, hide sensitive R3 content and block pending sends, copying and acceptance of late responses. Hold a response arriving during this pause only in memory for that interaction. On return, keep the view hidden while repeating the appropriate read with its original comparison. Check the current sign-in, relevant access and interaction deadlines. Never replace the old comparison with a fresh one to resume work. Only the newest successful check for that same view may reveal eligible state. Require a new user action for any interrupted send.
- **Discard.** On mismatch, failure, expiry or uncertainty, invalidate the local interaction, its receipts, pending confirmations, inputs and unsaved answers. Ignore late completions. Reopening after recovery starts empty. On navigation, unmount, observed sign-out or `pagehide`, discard the view. Start afresh on back/forward cache restoration. A read never cancels work in another tab or consumes a receipt. Unused server slots expire under section 12. Do not erase the originating editor’s draft or the plugin’s saved records.

### Role and ability checks

Require `plugins:read` and `content:edit_any` for delegated use under the installed [EmDash permission map](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/auth/src/rbac.ts#L21-L94). Administrators use `plugins:manage`. Recheck the enabled user, session, role and active Studio. No browser-provided identity, fabricated administrator, role numbers in extensions or broad delegation through a plugin toggle.

**Guards stay optional.** Keep R1’s [existing preparation behavior](../../../plugins/emdash-studio/sdk-runtime.mjs). Share schema validation and guard evaluation with the internal reviewed path. An editor always needs author opt-in. A missing `canExecute` is acceptable. Never require a placeholder that always passes.

For R3, a guard must be a repeatable, read-only decision with no side effects. No quota debit, mutation, notification or inference. Pass the real actor and detached normalized input. Check at review, before admission and after the quota hook immediately before dispatch. Current authority can change between calls. Allow at most five seconds per evaluation or the tighter host deadline. Only literal `true` permits progress. Deny on errors and timeouts and ignore late answers.

### What stays approved

Use a separate grant for each site, installed consumer and local action. For a registry consumer use installation source, verified publisher DID and package slug. Verify the matching runtime ID and installation continuity under section 5. Namespace configured bundles and native registrations separately.

Bind the grant to the descriptor ID, action, capability contract, source and input limits, any sample designation, verified permissions, approved fields, handling, return page, audience, author eligibility, processing policy, host ceiling and any lower administrator cap as applicable. Record a revision per action and a disconnect generation per consumer. Preserve rights across compatible implementation changes. Require fresh review for changes to purpose, recipient handling or authority.

A live grant can follow the site’s approved default model inside the administrator-reviewed processing policy. A new model within that policy requires no further plugin approval. Show the actual active model on every live review. Pause if a destination, retention rule, logging policy, routing guarantee or recipient exceeds the approved terms. A temporarily unsupported connection does not erase an otherwise valid grant. Example-only access never becomes live by connecting a model.

### Administrative confirmation

`POST manage/grant` accepts a `GrantConfirmation` for each selected action. This records an access decision. It cannot authorize a model call. Only the execution confirmation in section 12 includes an interaction generation and current input.

```ts
interface GrantConfirmation {
  integrationVersion: 1
  consumer:
    | { kind: "sandbox", runtimeId: string }
    | { kind: "native", integrationId: string }
  actionId: string
  reviewId: string
  expectedGrantRevision: string | null
  expectedConfigurationIdentity: string
  confirmed: true
}
```

**Inspection changes the screen first.** On an edit or a new inspection discard that view’s proposal, disable confirmation and ignore earlier replies immediately. A targeted `GET manage` only reads state. Calling the plugin for a descriptor cannot cancel a server review. Until a protected write succeeds, another tab can still confirm an otherwise current proposal. Show that distinction and offer explicit cancellation.

**One pending proposal per sign-in and consumer.** A proposal groups the administrator’s selected actions for that consumer. Scope its revision to site, administrator, sign-in and installed consumer, including native integrations. Keep the five-group limit across the actor’s sessions. Use these rules for creation, replacement and confirmation.

1. A targeted `GET manage` returns an opaque `expectedProposalRevision` of at most 128 bytes and whether a pending group exists. For a sandbox it also returns the installation pair from section 5. Keep the original comparisons with the inspection. Refreshing a list cannot silently replace them. A revision must distinguish an initial absence from the state after an intervening change, even after expiry or cancellation.
2. Select the audience, example-only or live access, approved output fields and optional lower per-call limit. Show the current terms, changes and effective model. Warn before replacing this sign-in’s pending group for that consumer. Submit the selection and original proposal comparison to `POST manage/review`. For a sandbox include the original installation comparison and reported release.
3. Verify the session, proposal and current facts. In one conditional write require the expected group revision, supersede the prior group and advance its revision. Return the new revision and `reviewId`. Only an accepted replacement invalidates the old group this way. A delayed request with an obsolete revision fails. A stale response cannot restore an old screen. On conflict reload and require a fresh decision. To cancel explicitly, use `POST cancel` with the consumer and exact pending `expectedProposalRevision` under `plugins:manage`. Cancel only that sign-in’s current group and advance its revision. A stale cancellation cannot close its replacement.
4. Keep the exact reviewed proposal on the server for five minutes under `reviewId`. Bind its configuration identity to that group and session, installation, version, verified permissions, action declaration, return destination, handling, capability, audience, limits, policy and disconnect generation. For live access include the [active model approval](../../../plugins/emdash-studio/connections.mjs), route, destination, processing notice, profile and tuning. Exclude an unactivated candidate.
5. At `POST manage/grant` require the still-current group and exact unspent action. Re-resolve the installation and host terms. Compare both expected values in `GrantConfirmation`. Use the frozen declaration without replacement fields or a hidden plugin call. Apply once per action, consuming the reviewed choice and advancing the group revision. Null grant revision permits creation only when absent. Return individual outcomes and the resulting group revision for grouped changes. Order each action against cancellation and replacement. Leave already applied choices intact. A stale operation cannot authorize remaining choices after the group closes.
6. Guard the write against concurrent changes to effective authority or stage the proposal as inactive and verify the same revisions before activation. Prove that stale terms cannot take effect during a write. Never silently substitute broader terms or a new recipient or model. A conflict requires fresh review. Revocation works from current grant state even with an unavailable provider or plugin. Advance the applicable generation and invalidate affected reviews. Disconnect covers all actions for that plugin. Preserve usage.

Replacing a pending proposal leaves other consumers, administrators and independent sign-ins alone. Actual grant changes still affect every session. If the model changes during grant review, reject confirmation. A later compatible model change preserves a standing grant. An editor with pending generation reviews the changed request before anything is sent.

## 12 · Reviewed execution and shared usage

### Private Studio operations

Use the existing [EmDash request pattern](../../../plugins/emdash-studio/studio-request.mjs) and fixed private JSON routes under `/_emdash/api/plugins/model-studio/integrations/`. The following are proposed names. Every mutation requires the protocol version, strict body, current access, same origin and EmDash CSRF protection. Use `apiFetch`, same-origin credentials, no cache and no redirects. Reads make no plugin calls, inference requests or writes. Section 11’s initial reads create no stored view. Require the original `viewCheck` on continuations and reject missing or changed comparisons. Route permissions are the first check. Each handler must also enforce section 11 before any mutation. For editor execution require **both** `plugins:read` and `content:edit_any`, plus the current editor grant and host policy. An administrator uses `plugins:manage` and the applicable grant. A caller with only `plugins:read` cannot use Studio to prepare, spend, share or cancel. In EmDash 1.8 the two editor permissions share a role threshold. Also test a policy fixture that supplies only one.

| Route group | Purpose | Route permission floor |
| --- | --- | --- |
| GET `status`, `usage` | Return eligible actions, availability and the caller’s own allowance and breakdown. `status` starts or rechecks a consumer view for either role and supplies section 5’s installation pair on an authorized sandbox load. | `plugins:read` |
| GET `manage` | Start or recheck Settings, read installed state, usage and remedies. Targeted reads include the proposal revision and applicable installation pair. | `plugins:manage` |
| POST `manage/review`, `manage/grant` | Conditionally create or replace the reviewed group, then apply the current decisions separately by action. | `plugins:manage` |
| POST `manage/revoke`, `manage/disconnect` | Remove one action or all access for a plugin. | `plugins:manage` |
| POST `example`, `review`, `confirm` | Enforce section 11. Use a fixture, review input or admit a bounded request. | `plugins:read` |
| POST `share-check`, `cancel` | Verify a result for sharing or cancel the caller’s own interaction. The administrative cancellation branch additionally requires `plugins:manage` and the current group comparison. | `plugins:read` |

The Studio browser also calls the fixed consumer routes in section 10. The Studio server never accepts an arbitrary URL for a request. Keep the targeted reads limited to the consumer and, for `status`, the action. Keep source selectors, input and review material out of query strings. For a sandbox inspection, live review or shareable example, require the release comparison in section 5. A standalone preview needs no consumer round trip. All Studio routes require section 11’s session checks. Use section 10’s separate caller checks on the consumer.

Use the shared access check and section 11’s view check. If a user, session, role or relevant permission changes, cancel unsent work and suppress late results. Never queue an operation for automatic execution after sign-in. A foreground check is read-only and cannot spend allowance, issue a share proof or start a consumer call.

### One review, one admission

For a live request display the normalized input with defaults, fixed instructions and output requirements, operator notice, model, route, requested output cap, possible charges or retries and remaining allowance. Name the integration and explain what would go back. Review sends nothing to the provider. Use `mode` for sandbox reviews.

**Sample review.** For the dedicated sample, show the fixed input, fixture name, approved fields and **Run example**. Explain that no model is called and no allowance is spent. The sample branch of `POST review` returns an opaque `expectedSample` comparison value covering the verified session and installation, action, fixture, prepared input, selection, `hasSavedCopy` and both revisions. It issues no live receipt and consumes no live slot. On `POST example` with `share: true` recompute and match that value against the current submission and repeat section 10’s checks before issuing a proof. Limit `expectedSample` and `expectedInstallation` to 128 bytes each. Keep them only for the current interaction. Neither value authorizes execution. Both example paths use the named input, validation, projection and any guard, with zero model calls or quota consumption.

**Execution confirmation.** Issue an unpredictable one-use receipt bound to actor, site, session, grant generation, installation and release, verified permissions, action, schema, defaults, instructions, client contract, provider, model approval, policy and reviewed selection. `POST confirm` requires `integrationVersion: 1`, the receipt, `confirmed: true`, current `interactionGeneration` and **current wire input**. For a live sandbox request require `mode: { kind: "live" }` and the same `runtimeId`, action, `ref`, `sourceRevision`, `expectedResultRevision`, `hasSavedCopy` and declaration including its return page. Parse again. Match both canonical wire and normalized fingerprints, including omitted defaults. Reject changes, malformed data and consumed receipts.

**Time.** Take issue time and current time from the authoritative host clock. At admission use the store’s decision time in the same UTC time base and precision. Never reuse a time captured before waiting for the write. A live receipt expires at the earlier of five minutes after issue or the next UTC midnight. Require `issuedAt <= now < expiresAt`. Reject a future issue time, an invalid clock or a deadline reached exactly. Never extend a deadline to accommodate clock drift. Apply the same comparison to the separate five-minute lifetimes of administrative reviews and result proofs, which have no daily cutoff.

Use [R2’s transfer limits](../../../plugins/emdash-studio/workflow-values.mjs) on Studio routes. Cap raw and canonical request envelopes at 98,304 bytes, input before and after defaults at 81,920 bytes, wrapper at 16,384 bytes and output at 65,536 bytes. Preflight the full confirmation envelope. Apply section 10’s tighter limits at sandbox boundaries.

### Five independent pending reviews

Keep at most five unconfirmed live reviews per site and actor across tabs and integrations. Each has an independent server-issued interaction identity, slot generation and monotonic request sequence. Record the accepted sequence before slow preparation. Publish only when the slot generation and newest sequence still match. A changed input or cancellation invalidates just that review. A late request or response cannot replace newer work or reclaim a closed slot. Never silently evict another review. The sixth reports `REVIEWS_FULL` and offers cancellation of an owned review or waiting for expiry. Free the slot on admission, cancellation or expiry. Distinct admitted calls can be in flight together.

Limit outstanding administrative review groups and sandbox result proofs separately to five of each per site and actor. Count in-flight proof reservations against this limit. Replacing one current administrative group keeps its existing slot. Reserve a proof slot before accepting a shareable fixture and atomically at admission for a paid sandbox call. Reject excess work without displacing other interactions. Release a reservation on failure, cancellation or request deadline. On success convert it into a single-use proof with a five-minute lifetime from issue.

**Midnight example.** A result proof issued at 23:58 UTC can be used at 00:01 if access remains current. It expires at 00:03. The original admission stays on the previous day. Rolling the allowance forward must preserve unexpired proofs. A share never consumes an attempt.

### The allowance and its breakdown

The host sets calls per editor per UTC day and maximum requested output tokens per call. Require positive safe integers. Missing per-call limits disable live integration use. Without a daily allowance, live editor access stays off. Ten attempts at 768 tokens permit at most 7,680 requested output tokens per editor under unchanged limits. The token cap applies to administrators too. Administrators confirm their own attempts and honor host quota policy without spending an editor’s personal allowance. These limits do not cap input tokens, price, provider retries or the site’s total bill.

Use one authoritative daily record per site and immutable editor ID. Update the total and per-integration counters **in the same conditional write** as receipt consumption. Derive attribution from the grant being exercised. It identifies the authorized action path, without attesting which browser panel was used. Sum by stable plugin identity across actions and compatible versions. Include disconnected plugins for that day. The breakdown must reconcile to the total. Show an administrator current-day grouped usage with no source content or other users’ drafts. Use paged, authorized summaries, never separate counters for admission decisions.

**When limits change.** Record the shared daily ceiling reviewed for each live editor grant. For that action, subtract the editor’s total admissions today from the lower of the current and approved daily ceilings. Show zero when this value falls below zero. Apply decreases immediately. The approved ceiling stays in place when the host raises its limit. An administrator can approve the increase for selected actions together. Show the shared total and, if tighter, what remains for this action. There are no independent daily buckets per plugin.

For example, raise the host allowance from 10 to 20 and approve the increase only for Analytics Insights. After ten combined admissions, Event Guide has zero attempts left and Analytics Insights has ten. Neither plugin can take the combined count past 20.

Preserve usage through role changes, quota changes, disconnect, version changes and reinstall. Reset on a strictly later server UTC day. Reject invalid clocks, backward days, overflow and corrupted counters. Never purge a usable day’s counter. After a restore, invalidate prior interactions and reconcile usage or wait for a new UTC day before resuming delegated use.

### Charging boundary and recovery

**Admission is the successful conditional write.** Logout and admission must have a single observable order at the authoritative store. Submission time, completion of a session read, the quota hook and arrival of an acknowledgement do not determine that order.

| What the store or dispatcher observes | Editor attempts | Provider and result |
| --- | --- | --- |
| Logout, revocation or expiry wins before admission | Zero | No receipt consumption, reservation, quota hook, dispatch or proof. Reject the stale interaction. |
| Admission wins, then a veto is observed before dispatch | One | Stop, release any proof reservation and issue no answer or proof. Never refund or retry. |
| Sign-out is observed after dispatch | One | Suppress the late answer and proof and release the reservation. The sent call may be billed. |
| Admission acknowledgement is lost | Unknown until reconciled | Never send or repeat the admission. Refresh the authoritative usage record. Preserve a committed debit. Reclaim abandoned reservations by deadline. |

1. **Prepare.** Recheck current authority, reviewed input and session, installed release, active connection, optional guard, retirement, deadline, supported output limit and allowance. Finish asynchronous preparation outside the write. A rejection here costs zero.
2. **Admit once.** Call `admitIfCurrent` with the original verified sign-in generation and receipt. In one atomic decision require that generation still active, the session and receipt valid at decision time, the same UTC day as issue, current grant and policy revisions, the exact unused receipt, current allowance and available proof capacity where applicable. Consume the receipt, reserve the sandbox proof slot and update both the shared and integration counts together. Preserve unrelated slots. Allow conditional creation for an absent usage record. Administrators also consume a receipt once without an editor debit. A failed predicate changes nothing. Retry only a definite pre-admission contention conflict with complete fresh validation and a bounded retry limit. A stale session, expired receipt or ambiguous outcome never qualifies.
3. **Recheck after quota.** Only the winner runs the [existing quota hook](../../../plugins/emdash-studio/execution.mjs) once with a stable invocation ID. Keep `playground` attribution separate from R3 authority. Repeat any guard. Verify the outgoing body, cap, model, grant, current recipient and access. Finish delayed work with an authoritative recheck of the original sign-in, then check the clock. Explain before confirmation that a veto after admission still uses an attempt.
4. **Dispatch.** At the actual transport boundary take fresh time and synchronously check cancellation, receipt interval including UTC cutoff, sign-in and request deadlines and scheduled model retirement. Reject at any end deadline, including exact equality. Allow no intervening await or queued send. Any deferred transport work must precede that final check. For external state the guarantee ends at the last authoritative observation. Invoke the provider at most once. No Studio retry, fallback or refund after uncertain delivery. Distinguish not sent, responded and unknown outcomes. Capture reported usage even on refusal, truncation or invalid output. Show zero separately from missing usage. Never forward a failed response. Recheck session, current access, applicable recipient and interaction before returning a successful answer. Discard superseded responses.
5. **Share separately.** For a successful live sandbox result or eligible shareable fixture, issue a proof for the exact approved projection. Bind it to site, actor, session, operation, grant generation, installed recipient, release and permission identity, action, mode and any fixture designation, source reference, `hasSavedCopy`, both reviewed revisions, return page and projected-value fingerprint. Store only this short-lived metadata, never the input or answer. At `share-check` recheck the same session, current access, recipient and terms, compare the submitted selection, mode and fields, then consume once. For a live result verify the site still has an approved connection inside the grant’s policy. A compatible model switch is allowed. A fixture needs no live connection. Sharing spends no attempt. An incompatible policy or revoked grant blocks sharing. A successful check permits one immediate browser send. Only the plugin can acknowledge the save.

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

Resolve current bindings per request because [Cloudflare may reuse isolates](https://developers.cloudflare.com/workers/runtime-apis/bindings/#making-changes-to-bindings). Recheck retirement, active model authorization, profile, destination, transport and operator revision. When changing retry, retention or routing policy, operators must refresh `configRevision` and the processing notice.

### Gateway retries and evidence

**Ordinary reviewed use.** Permit a supported Gateway with disclosed retries if policy allows them. Count one Studio admission and at most one Studio dispatch. Explain that the [Gateway may retry](https://developers.cloudflare.com/ai-gateway/configuration/manage-gateway/) and charges may reflect several upstream attempts. The [Gateway API](https://developers.cloudflare.com/api/resources/ai_gateway/methods/get/) reports configuration and [request options](https://developers.cloudflare.com/ai-gateway/configuration/request-handling/) can affect retries. The [installed types](../../../worker-configuration.d.ts) include `gateway.retries.maxAttempts`. The current Studio binding path sends no such override.

**If the host requires at most one upstream attempt**, count the initial send as one. Require all of the following before accepting that guarantee.

1. The provider documents an enforceable no-retry setting for the actual transport, including precedence over other settings. Inspect the final outgoing options after all overrides. A dashboard value, operator statement or `maxAttempts: 1` in a type declaration alone cannot establish this.
2. On an isolated route, qualify a normal request and a controlled retryable failure with an independent upstream count. Record the observed attempts and the configuration, adapter version and destination covered by that evidence. Never infer attempts from one SDK call.
3. Verify the guarantee is still enforced on this request. Invalidate evidence on a relevant route, adapter, policy or configuration change. If the guarantee cannot be enforced or observed, reject strict use with `LIMIT_UNSUPPORTED` (409) before admission. Recheck before dispatch. Never bypass a required Gateway.

Treat strict Gateway use as **unqualified** until this evidence exists. Ordinary disclosed-retry qualification remains independent. No additional Cloudflare management credential is required for ordinary operation.

### Storage and isolation

Use the existing site database for grants, host sign-in evidence and versioned usage. Keep the accounting interface portable. The host owns the lifecycle writes and `admitIfCurrent`. Require identical outcomes from an in-memory test store, SQLite and D1. Use indexed records for bounded summaries. Store only the comparison data, deadlines and counters needed for enforcement. No separate interactive run database or new Workers KV dependency.

**One decision for revocation and admission.** In SQLite and D1 the reference design uses a conditional database mutation whose predicates read the original sign-in generation, validity deadline, current authorization and expected actor-record revision at write time. The mutation consumes the exact receipt, reserves any proof capacity and applies all usage changes to the actor record. Serialize lifecycle changes against that mutation in the same store. An equivalent transaction may be used if it proves the same order and rolls back every dependent change on a failed condition. Ordinary [EmDash conditional storage](https://github.com/emdash-cms/emdash/blob/9787470108ded8a82d9a10b15e5953044ea48c46/packages/core/src/database/repositories/plugin-storage.ts#L249-L285) compares a single key’s revision. It suffices for the plugin’s saved copy. Reading a separate session record and then comparing only the usage revision cannot establish this ordering.

**Fresh reads.** Require independent current reads for authority, especially after a wait. On replicated D1, [`first-primary` covers the first query of a session](https://developers.cloudflare.com/d1/best-practices/read-replication/). Use a fresh primary read at each such boundary as in [R2’s store](../../../plugins/emdash-studio/workflow-store.mjs), or prove equivalent freshness. This does not replace the atomic admission predicate. A database session and a user sign-in are separate concepts.

Use bound parameters and check every write outcome. During a mixed Worker rollout, keep the effective policy revision visible to every serving version. Pause affected actions if a version cannot enforce the current policy. [D1 batches](https://developers.cloudflare.com/d1/worker-api/d1-database/) roll back on errors. A predicate matching zero rows is a normal result. Guard dependent changes. Never hold a transaction over network activity. [Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/#accuracy) is optional traffic protection. Its approximate counts cannot enforce the allowance.

Keep EmDash’s R2 bundle storage, Worker Loader, `LOADER` and `PluginBridge`. Preserve [the site’s sandbox requirements](../../plugin-sandbox.md), [Worker entrypoint](../../../src/worker.ts), scheduled handler, `remoteBindings: false` and deployment controls. Use the same sandbox artifact under Node/workerd and Worker Loader. Maintain R2’s existing Workflows and run-store configuration independently. Use read-only access to existing bundle manifests for section 5. Each consumer owns the versioned copies and empty markers in its own EmDash storage. No new infrastructure per consumer.

## 14 · Privacy, diagnostics and testing

Keep raw inputs, provider responses, generated answers, source data, cookies, account context and review credentials out of URLs, browser persistence, usage records, copied diagnostics, telemetry, logs and persistent Studio history. Treat view comparisons, proposal revisions and admission evidence as private. Never record their values in diagnostics or request logs. Keep only the transient review state needed for the current interaction and the minimal server metadata in section 12. Expired proofs are unusable even before removal. Retire lifecycle records only when no pending work can use them. Missing evidence always denies access. Clean expired metadata on writes and provide a bounded operator cleanup for inactive records. Preserve current-day accounting. The receiving plugin stores only the approved copy and metadata needed for display and conflict checks. Before Share disclose the copy, how to clear it after an edit and what happens on lost access or deletion. Provider retention follows the reviewed connection policy.

| Condition | Response | Recovery |
| --- | --- | --- |
| Client or target incompatible | `CLIENT_INCOMPATIBLE` · 409 | Show the missing or mismatched contract and remedy. |
| Disabled or incompatible integration | `INTEGRATION_UNAVAILABLE` · 409 | Keep ordinary features usable. Inspect or reconnect if authorized. |
| Access denied | `PERMISSION_DENIED` · 403 or generic unavailability | Stop affected work and verify the user. |
| Changed comparison or stale, expired or spent review | `REVIEW_CHANGED` · 409 | Discard the affected view or review. Check access and start afresh. Never relabel an older reply. |
| Five active reviews | `REVIEWS_FULL` · 409 | Finish, cancel or wait. No automatic eviction. |
| Invalid or oversized payload | `INVALID_INPUT` · 400 or `TOO_LARGE` · 413 | Identify the field or limit without echoing data. |
| Unsupported limit or retry guarantee | `LIMIT_UNSUPPORTED` · 409 | Change the limit or choose a compatible approved route. |
| Exhausted daily allowance | `RATE_LIMITED` · 429 | Show per-plugin counts, UTC reset and admission status. |
| Provider or authority unavailable | `PROVIDER_UNAVAILABLE` · 503 or an availability error | Preserve settings and withhold the operation. |
| Provider delivery unknown | `OUTCOME_UNKNOWN` · 502 or lost response | Explain potential charges. Check provider records. Never repeat automatically. |
| Consumer refuses a save | Known rejection from section 10 | Explain that the fields reached the plugin. Check the record in the plugin. No new copy was saved. |
| Consumer acknowledgement missing or invalid | Save outcome unknown | Check the plugin’s own page. Do not claim a save, repeat the share or invoke the model. |
| Confirmed save, page unavailable | Display failed | Reopen the approved page when available. Never send the fields again to refresh the display. |

Use the standard EmDash error envelope for transport and route errors. A consumer can return a typed rejection inside a successful route response. Report refusal, truncation and validation problems separately. A new optional integration event can include opaque request ID, authorized integration, phase, action, duration, admitted count, delivery status and reported usage. Preserve existing R1 event types. Reporting failures cannot trigger retries. Distinguish a browser-observed plugin response from proof of an exact receiving executable.

**Conformance.** Ship a headless test harness with explicit actors, clocks, contracts, prepared fixtures, an independent provider, simulated state changes, ordered and reversed requests, unknown delivery and interrupted storage. Test examples with outbound requests blocked. [Workers AI has no local inference simulator](https://developers.cloudflare.com/workers-ai/configuration/bindings/). A connected development binding can incur real usage. Keep live qualification separate and explicitly authorized.

## 15 · Distribution, adoption and upgrade

Use additive exports in the [existing Studio package](../../../plugins/emdash-studio/package.json). Supply tested public entrypoints, declarations, styles and all runtime files. Independently pack Writing Tools, the analytics capability, the native panel, both sandbox consumers and a blank non-Lakefront host. Reuse EmDash’s [native distribution](https://docs.emdashcms.com/plugins/creating-native-plugins/distributing/) and sandbox CLI. No new scaffolder or Studio account. Ship guides for registration, consumption, data disclosure, release comparisons, host lifecycle integration, session continuity, admission ordering, rechecking an open view, opaque runtime IDs, proxy origins, role checks per admin operation, sample isolation, user-specific selection, bounded return pages, conditional saves, stale copies and clearing, fallback without Studio, offline validation, diagnostics and withdrawal.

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
| 1. Local exchange | Prove original sign-in, admission versus logout, view recovery, release checks, proxy origin, sample separation, private save and return on both local hosts under section 3. | Stop before SDK freeze if real middleware, sandbox dispatch or storage cannot meet these requirements. |
| 2. Portable Extensions SDK | Deterministic definitions, contract dependencies, compatible patches and exact stored-plan checks. | Preserve old packages and portability. |
| 3. Shared execution | Proposal replacement and cancellation, optional guards, bounded providers, five reviews and atomic admission with daily usage. | Stop for stale authority, duplicate admission or unenforced limits. |
| 4. Sandboxed consumers | Package both examples independently. Exercise filtered fields, account changes, conditional saves, bounded pages, rejected deliveries, clearing, reverse order and fallback. | Verify the right results appear on both declared pages. |
| 5. Native integration | Typed panel, one-field draft import, manual fallback, focus recovery, review and projection. | Verify controlled and observable changes separately. |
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
| R3-08 | Merge | Native panel retains only the selected field, supports manual fallback and never writes content. Test observed edits and reversions, unobserved edit-back limits, entry and locale switches, access loss, stale responses and the native trust notice. Hide the panel during a view check. Preserve the original draft on discard. |
| R3-09 | Merge | Use the same private bundle on Node/workerd and local Worker Loader. Type-check both handler arguments. Launch with configured and registry-shaped IDs. Test the private admin POST with only `origin` allowed, including direct HTTPS and public HTTPS over internal HTTP. Check malformed selectors, isolation, route permissions, account disclosure and absence of caller data in inference and logs. |
| R3-10 | Merge | Trace Event Guide through review, confirmation, Share, conditional save, return and Clear. Cancel, decline and revoke before the last check. Simulate an in-flight share. Test proof capacity, single use, expiry, midnight, compatible model switch and lost approval. No debit for sharing. No Studio return storage. Preview the museum example on an ordinary record with a saved answer, even with identical input. Require no consumer call, proof, overwrite or inference. Share the exact example only to its approved sample. Reject switched modes, fixture, input, record or revisions. After successful `share-check` switch between two authorized editors with the same source and no saved row. Both expect `null`. Reject the other user’s selection without creating either row. Repeat with a sample, a live result and existing copies. Verify normal saves still work. |
| R3-11 | Merge | Accept valid user input without assuming provenance. Reject changed input, redirects, unknown recipients, invalid pages, oversized output and false roles. Test denied saves, mismatched or lost acknowledgements and page failure after save. Escape markup. Never retry, publish content or infer on receipt. |
| R3-12 | Merge | Test populated JavaScript admin on desktop, mobile and narrow panels. Verify keyboard and screen reader use, zoom, contrast, forced colors, reduced motion, both themes and two panels in one tab. Keep private data out of URLs, browser persistence and Studio history. Inspect the plugin-owned copy separately. Exercise focus, visibility and back/forward restoration in Tools, Settings and native panels. During recheck hide open answers and hold late responses. Test valid return, same-account re-entry in another tab, failed checks, out-of-order checks and recovery. Verify `X-Studio-View` reaches only Studio, missing or mismatched comparisons stop continuations, and no check renews a deadline. Never redisplay revoked work or resume an interrupted send. |

### Authority and accounting

| ID | Gate | Required evidence |
| --- | --- | --- |
| R3-13 | Merge | On both hosts trace the real middleware decision through wrapped requests and interleaved calls. Exercise CSRF, administrators, editors, authors, disabled and anonymous users. Deny the route floor alone and tokens at Studio. Test bound tokens and record access at consumers. Editors cannot use `admin` settings, model, MCP or background authority. Verify lifecycle creation, rotation, absent deadlines, host maximum, revocation, stale cache, missing evidence and failed lifecycle writes. Require equivalent external auth or explicit refusal. |
| R3-14 | Merge | Remove author opt-in, host permission, quota, grant and model approval independently. Accept eligible use without a guard. Deny false, non-boolean, throwing, timed-out and changed read-only guards after quota. Ignore late replies. Pause quota and sign out, with and without signing back in as the same editor. Require one spent attempt, zero sends, no proof and a released reservation. A second valid session remains usable but cannot confirm, cancel or share the first session’s work. Preserve legacy permissions. |
| R3-15 | Merge | On SQLite and local D1 race duplicate confirmations and the last available attempt across plugins. Test a raise from 10 to 20 for just one grant, a decrease, ambiguous writes and concurrent work. Roll over counts while a 23:58 proof remains valid at 00:01. Verify one debit per admission and a per-plugin breakdown that sums to the total through disconnect and reinstall. Pause after the last pre-admission session read. Commit logout on a separate connection, then resume. Require zero debits, receipt consumption, reservations, hook calls, sends and proofs. Repeat with rotation, expiry and midnight at write time. Reverse the commit order and require one retained debit on veto. |
| R3-16 | Merge | Reject stale inputs, defaults, generations, actor, recipient or model. Test issue time, just before and at expiry, future issue, backward clock and midnight. Hold the final post-quota authority read across receipt expiry, sign-in deadline, UTC cutoff, cancellation and model retirement independently. Expect one spent attempt, no send or proof and no held reservation. Expire or revoke during inference and before Share. Suppress late results and unsent disclosures. Failed access or unavailable authority stops the operation. No automatic resend. |
| R3-17 | Merge | Inspect both token fields on controlled binding, REST and Gateway paths. Test tighter tuning, invalid limits, disclosed retries, changed overrides and absent or stale strict evidence. Expect 409 before admission for unsupported guarantees. Verify at most one Studio dispatch, refusals, invalid output, absent versus zero usage and unknown delivery. |
| R3-18 | Publish | Qualify actual binding, Node REST and supported Gateway policies in isolation within a new authorized budget. Require section 13 evidence for strict claims. Give one editor two attempts. Use a native then a registry action, share at zero remaining, deny a third attempt and verify usage and revocation. |
| R3-19 | Merge | Regress administrator workflows, mock previews, stored recovery, cold starts, current permissions and changed plans. Verify opt-in discovery of a safe local MCP tool. No integration route is exposed. |
| R3-20 | Publish | Record all independent timed trials and the comparison in section 18, packed artifact checks, supported versions, rollback instructions and public distribution decisions. No automation timing substitutes for a participant. |

### Registry adoption and lifecycle

| ID | Gate | Required evidence |
| --- | --- | --- |
| R3-21 | Publish | Install both compatible consumers through normal registry administration, inspect requests, enable access and use them. Record publisher, approved release and unchanged host code, credentials, infrastructure configuration and deployment IDs. No native companion. |
| R3-22 | Merge | On both local hosts read controlled registry state and installed manifests through the real storage path. Inventory alone discloses nothing to plugins. Test empty summaries, implicit routes, absent evidence, consent, malformed descriptors and consistency across users, settings and records. Hold the descriptor across a patch. Reject absent, changed or mismatched release evidence, including an older reported consumer version. Issue no administrative review or grant. |
| R3-23 | Merge | Launch from two records with registry-shaped IDs in separate tabs. Cover both shells, site base paths and session continuity. Combine load and review, then share in reverse order. Verify the approved page shows both results under the right records without an opener. Test cancellation, stale source, expired proof, Back and a changed answer. Verify public origin through the return behind a proxy. Delay preparation across an update before review, for both live and sample paths. Require reload, no receipt or proof, no debit and no send. Repeat with two records off the first page. Find and clear both on independent tabs. Reopening the page after a display failure cannot repeat a save or inference. |
| R3-24 | Merge | Independently grant Event Guide and Analytics Insights the FAQ action. Repeat with two publishers using identical local names and distinct runtime IDs. Trace review, usage and sharing. Revoke one during review. Preserve the other’s access, remaining allowance and correct attribution. |
| R3-25 | Merge | Keep a grant through a compatible patch. Change network access with the same descriptor and require review. Test disablement, new requests, read-only absence, confirmed uninstall, retained data, changed and indistinguishable reinstall, rollback and lookup failure. Preserve disconnects and unrelated grants. Repeat the delayed-reply cases with unchanged declarations and with changed permissions, including the allowed request headers. Check the unaffected grant remains usable. |
| R3-26 | Merge | Race two administrators. Change the model, installed release, verified permissions, limits or policy during confirmation. Reject stale proposals and substituted fields. A revised page or projection needs a new review. Keep compatible grants through a model switch while requiring fresh inference review. Repeat the release change after inspection begins but before Studio creates the review. Reject the old descriptor even if another tab has refreshed its comparison value. In two Settings tabs verify that an edit or reinspection invalidates only the local copy. GET and failed replacement leave the server group intact. Race replacements against one revision. Reject a delayed older write, superseded confirmation and stale cancellation. Test partial application and isolation across consumers, administrators and sign-ins. |
| R3-27 | Publish | Repeat lifecycle and disclosure checks on real installed bundles across Worker version changes. Verify the actual manifest comparison and stop pending sends on observed changes. Repeat the delayed inspection and load across an installed update. Record the in-flight race without claiming atomic recipient verification. Confirm no silent resend or unrelated revocation. Across serving instances verify that completed logout and rotation prevent stale admission, dispatch and release of results despite cached session reads. Verify independent sessions and behavior on lifecycle failure. |
| R3-28 | Merge | Require `items`, `suggestedTitle` and `internalNotes` in a synthetic answer. Approve only `items`. Inspect all R3 metadata, `status`, `describe`, review, standalone and shareable examples, controlled generation, receive body, native response and inferred type. No unapproved field reaches any of them. Reject extra fields, nested selectors and tampering. Preserve R1 permissions. |
| R3-29 | Merge | Open five reviews, deny a sixth without eviction, reverse requests and reuse a cancelled slot. No stale replacement or duplicate debit. Race saves and Clear on absent and existing rows, including Clear before the first save arrives. Verify the empty marker and fresh revision in one conditional write. Delayed saves against `null` or the old revision must fail. A stale Clear must leave a newer answer intact. Reload the marker. Verify `hasSavedCopy: false` with a non-null revision, no replacement warning and a successful fresh save. Change the user between preparation and receipt and between view and Clear. Never write against another user’s selection. |
| R3-30 | Merge | Independently package Analytics Insights. Validate numeric input and four output fields. Save only the two approved fields. Show the changed recommendations beside the correct reports on the declared page. Enforce record access on prepare, receive, view and clear. Edit the source and verify the old fields are absent from the page response. A fresh preparation reports a saved copy without returning its contents. Clear without Studio, then deliver the old save. Test access loss and restoration, deletion and ID reuse. Neither example may reveal or restore a stale copy. On both examples test large collections, duplicate labels, multilingual text, JSON escaping, unauthorized records, stale cursors and maximum-sized details. Verify every envelope and Block Kit constraint including controls. Keep approved answers and Clear reachable without truncation. |
| R3-31 | Merge | Rehearse section 15 with old and rebuilt Briefs peers, compatible patches, duplicate objects, current and older compiled plans, outstanding R2 runs, native rollback and preserved usage. Never replay a paid step. |
| R3-32 | Merge | Click from each plugin with Studio missing or disabled. Verify the advance notice, original work and manual features. Omit the link on an unusable origin. Exercise incompatibility, disconnection, no allowance and restoration. No automatic transfer, activation or inference. Omit the link for missing, `null`, malformed, multiple or conflicting public origins. An internal proxy address alone must never select a destination. |

## 18 · Qualification and success measures

### Independent trials before public release

Use participants who did not build or rehearse the examples. Supply only published instructions and documented starting conditions. Measure total elapsed time, active interaction and infrastructure or service waiting separately. Count overlap once. Report help, errors, failures, software versions and external delays. Thresholds apply to elapsed time. Time the host’s one-time setup separately.

| Trial | Starting point and observable finish | Target |
| --- | --- | --- |
| First extension | From a blank Studio host, register Writing Tools, run the offline workflow and inspect its result. | ≤10 minutes |
| Original native integration | Add a different reviewed feature to a working plugin, demonstrate input protection and display a typed answer. | <30 minutes |
| Original sandbox integration | With a capability and runner, build and bundle a new integration. Decline sharing once, then complete a reviewed exchange through the visible result on its own page. | <30 minutes |
| Install and enable | From an existing approved listing, install via the registry, inspect, grant and verify access in a separate editor session. | <5 minutes |
| Approve or revoke | Starting in Settings → Integrations, measure each operation separately through verified effective access. | <2 minutes each |

### The editor task must be faster

Compare the integrated path with manually copying the same kind of data into a separate approved tool and putting the answer back. Use equivalent synthetic tasks, the same capability, response quality and comparable latency. Test both examples. Alternate which path comes first, with participants in both orders. Record sample size and disclose controlled providers.

Start when the editor is viewing the source in the plugin. Stop only when the correct handout or recommendation is visible in that plugin. Count all clicks, switches, reloads, waits and navigation through the plugin’s list or picker. Include records beyond the first page. For each participant subtract their manual completion time from their integrated time. **Pass each example only if the median paired difference is below zero, correctness and completion are at least as good, and there is no unintended disclosure.** Report incomplete attempts and assistance alongside timing. No pass without complete pairs in both orders. Four clicks alone prove nothing about speed.

### Live qualification

Use synthetic records, distinct test users, an isolated Worker, sandbox and separate test databases and bundle storage. Verify each binding and destination. Use separate workflow resources when testing durability. A [Worker Version URL](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/) can still use production bindings. Never rely on it for isolation.

Obtain a fresh call budget before paid tests. List connection tests, each supported transport, editor attempts and potential Gateway retries separately. Do not reuse previous allowances. Verify concurrent admissions, fresh authority reads and the order of logout versus debit against real D1. Record the host’s sign-in integration, clock precision, session limits and observations across instances. Stop on ambiguity. Record actual usage when available, the outgoing token bound, Studio dispatch count, observed upstream attempts and what could not be measured. Record any unqualified retry guarantee as unsupported. No unapproved generation or duplicate Studio dispatch per confirmation is acceptable.

### Evidence at drafting

The baseline is `ea19d7c` with EmDash 1.8.0. On Node 24.24.0, `node --test --test-reporter=spec plugins/emdash-studio/tests/*.test.mjs` passed **341 existing tests**. Comparing compiled FAQ brief manifests confirmed the identity change in section 15. The [admin verification record](../../verification/2026-12-27-model-studio-admin/README.md) and prior release records document existing behavior.

The installed EmDash manifest validator accepted all four private POST declarations. A synthetic proxy request produced a public HTTPS link and a different internal HTTP request origin. The declared JSON route forwarded the browser’s Origin only when explicitly allowed. The tested declarations forwarded it only to `admin`. TypeScript 6.0.3 confirmed the two sandbox arguments and the absence of direct session or authentication-method fields on EmDash’s native route context.

In an in-memory SQLite check of EmDash’s plugin storage repository, replacing a payload with an empty marker changed its revision. Delayed saves against the old revision or missing row failed. A stale Clear preserved a newer answer. Two distinct user rows both accepted first writes against `null`. That confirms the need to check the preparing user separately.

Local checks of installed components found that the wrapped native request missed an object-identity lookup, a repeated Astro session read reused a test value, and a second call with the same actor ID and role produced the same Studio access identity. These checks used synthetic inputs. They do not prove continuity or atomic admission through real sign-in and logout.

A minimal Block Kit page with nine maximum-length multilingual FAQ results measured 35,955 bytes including the EmDash envelope, before adding Clear controls. With 66 such results even the inner page exceeded the validator’s 262,144-byte limit. These are size examples. The protocol limit is measured in bytes for each actual message.

Earlier checks showed EmDash stripping a custom top-level `studio` field. Its Block Kit validator accepted a declared page, absolute HTTPS link and loopback link. It rejected an undeclared page and a relative external target. EmDash accepts `r_abcdefghijklmnop` as a registry ID. Studio’s current extension slug and `studioPage` validators do not accept it.

**All R3 evidence remains open.** The route sketches and SDK additions are proposals. No R3 product code, public account selection, registry publication, paid inference or deployment is part of this revision. After review the first implementation decision is whether the private local exchange meets section 3.
