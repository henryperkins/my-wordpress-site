# Workflows for Model Studio

**Release 2 developer preview** · Workflow protocol 1 · EmDash 1.8.0 · Node 24

Connect a set of registered abilities to a typed input and a final result. Run the same workflow from its page in Workflows, try it in the Playground or use it in another native plugin. Test runs, and workflows without AI, run on any host. Real runs that use AI need background runs, which use Cloudflare Workflows. Those runs also survive the browser closing. The SDK remains provisional. These packages are local archives.

## First workflow

Start with a working site and the peers in [the platform guide](PLATFORM.md). Package Studio and the two examples from the project root or use the supplied archives.

```sh
mkdir -p preview
dest="$PWD/preview"
(cd plugins/emdash-studio && pnpm pack --pack-destination "$dest")
(cd plugins/emdash-studio/examples/writing-tools && pnpm pack --pack-destination "$dest")
(cd plugins/emdash-studio/examples/briefs && pnpm pack --pack-destination "$dest")
```

Place the archives in `preview/` in your test site. Install them there.

```sh
pnpm add ./preview/emdash-studio-0.1.0.tgz ./preview/example-writing-tools-1.0.0.tgz \
  ./preview/example-briefs-1.0.0.tgz zod@4.6.7
```

Create `src/studio/runtime.ts`. Register the same ability objects in the extension, workflow and allowlists. Without registrations Studio has an empty workflow catalog.

```ts
import { createStudio, type PlatformOptions } from "emdash-studio/platform"
import writing, { countWords, faq } from "@example/writing-tools/studio"
import { brief } from "@example/briefs/studio"

export function createPlugin(options: PlatformOptions) {
  return createStudio(options, {
    extensions: [writing],
    workflows: { definitions: [brief], pure: [countWords], models: [faq] }
  })
}
```

Add these entries to your existing `emdash({ plugins })` in `astro.config.mjs`. Replace an earlier Studio descriptor. Register Studio only once.

```js
import { fileURLToPath } from "node:url"
import { studioPlatform } from "emdash-studio/platform"
import { briefsPlugin } from "@example/briefs"

const entrypoint = fileURLToPath(new URL("./src/studio/runtime.ts", import.meta.url))
  .replaceAll("\\", "/")
const plugins = [studioPlatform({ entrypoint }), briefsPlugin()]
```

Use your existing **Node** adapter with SQLite, or **Workers** with local D1 and `cloudflare({ remoteBindings: false })`. Start `pnpm dev`. Sign in as an administrator and open **Model Studio → Workflows**. The interface requires JavaScript. These two exercises work with outbound access disabled.

1. Open **FAQ brief**, choose **Museum hours**, then **Start test run**. Expect 9 source words, two saved FAQs and 4 answer words. **What happened** lists each step with a short result.
2. Choose **Short passage** and run it again. Expect 4 source words, a skipped draft with its reason and 0 answer words. The separate **FAQ briefs** admin page consumes the same result.
3. Choose **Open in the Playground** for the developer's view, with schemas, fixtures, run modes and code to copy. Its timeline has the text each step received and gave back, and how long it took.

The Workflows page uses everyday words. The Playground and the SDK use these.

| In Workflows | In the Playground | Execution | Data and costs |
| --- | --- | --- | --- |
| **Test run** | In this request · Mock, or Local when no step uses a model | Mapped inputs and validated fixtures | Processed on the site. Listed in Runs for this visit only. No model call |
| **Test run** and **Keep it for 24 hours** | Cloudflare Workflows · Mock or Local | Durable steps under your account | Temporary D1 storage and infrastructure usage |
| **Real run, ask me each time** | Cloudflare Workflows · Review each step | Each model step waits for its owner to review the exact mapped input | Provider and infrastructure usage |
| **Real run, within limits I set** | Cloudflare Workflows · Run unattended | A host grant plus explicit approval for one run | Reserved calls and requested output tokens, provider and infrastructure usage |

A test run always uses a fixed server fixture for each model step, and its result says that AI steps show a saved example. Editing the source changes mapped inputs and conditions. It does not generate new answers. Local Workers development can still reach a remote [Workers AI binding](https://developers.cloudflare.com/workers-ai/configuration/bindings/). Keep live bindings off your offline host.

## Write your own definition

Place definitions in server code. The example below reuses the two abilities. Add `summary` to `workflows.definitions`. Keep the original `brief` entry if you want both.

```ts
import { z } from "zod"
import { defineWorkflow } from "emdash-studio/workflows"
import { countWords, faq } from "@example/writing-tools/studio"

export const summary = defineWorkflow({
  name: "notes/summary", version: "1.0.0", label: "Source summary",
  description: "Draft FAQs for a longer source.",
  whenToUse: "You have a long source and want FAQs from it.",
  outcome: "A word count, and two questions with answers.",
  input: z.strictObject({ text: z.string().min(20).max(16000) }),
  output: z.strictObject({ words: z.number().int(), faqs: faq.output.nullable() }),
  examples: [{ id: "hours", label: "Hours", input: { text: "Open by appointment only." } }]
})
  .step("count", countWords, {
    summary: "Count the words in the source.",
    map: ({ input }) => ({ text: input.text })
  })
  .when("draft", faq, {
    summary: "Draft two FAQs, if the source has at least eight words.",
    skipReason: "The source has fewer than eight words.",
    if: ({ steps }) => steps.count.words >= 8,
    map: ({ input }) => ({ content: input.text }),
    fixture: "museum"
  })
  .finish(({ steps }) => ({
    words: steps.count.words,
    faqs: steps.draft.status === "skipped" ? null : steps.draft.value
  }))
```

- `whenToUse`, `outcome`, `summary` and `skipReason` are optional and up to 300 characters each. They're what people read before a run and beside each step, and Studio can't work them out from your code. Without them, a step shows its ability's description and a skipped step says it wasn't needed. They are part of the plan's identity. Adding or changing one stops runs that are already in progress with `PLAN_CHANGED`, so let those finish first. Workflows without them keep the identity they had.
- Give output fields a title with `.meta({ title: "source words" })`. The result, **You'll get** and Runs all use it.
- Names are `namespace/slug`. Use lowercase letters, digits and hyphens, starting with a letter. Step IDs are unique within a workflow. Set a semantic version and bump it for changes to schemas, conditions, mapping, guards, step order or final projection. Bump the ability's contract version when its behavior or contract changes. Deploy changes under a fresh deployment identity. The compiler detects additions and removals of `canExecute`. It cannot fingerprint changes inside a JavaScript closure.
- Use strict, JSON-compatible object schemas. Parsed values are validated, copied and exposed as deeply read-only input to synchronous predicates, mappers and projections. A mapper sees only the initial input and earlier step values. Handle both `done` and `skipped` on conditional steps. It is safe to return an earlier read-only array directly.
- Native extensions are trusted server code. Use deterministic local abilities with no writes, network, credentials, clock dependence or random data. Steps and guards may be evaluated again. The host decides which local and model abilities to allow. Cycles, parallel branches, arbitrary side effects and agent tools are outside this API.
- Each plan allows 1–12 ordered steps and at most 3 possible model calls. A model step without a fixture disables test runs for that plan, and the page names the step. A fixture that names an example the ability doesn't have stops the site from starting, and the terminal says which examples it does have. An invalid input, guard, output or projection stops the run.
- Limits use UTF-8 JSON bytes. Workflow and mapped input each allow 81,920 bytes. The wrapper allows 16,384 bytes and the entire envelope 98,304. Each step output and final projection allow 65,536 bytes. A retained run allows 524,288 bytes including the validated input, intermediate values, output and metadata. Leave space for each later result.

Import `compileWorkflows` and `runWorkflow` from `emdash-studio/workflows` for an offline harness. Pass `compileWorkflows(catalog).get(name)` to `runWorkflow` with the input and `{ mode: "mock", actor: { id, role } }`. Use real access checks at trust boundaries. Direct evaluation is a trusted library call. `emdash-studio/workflows/testing` exports `checkDeterminism`, `createClock`, `runRunnerConformance` and `runStoreConformance`. Use disposable stores only. The conformance cases advance time and sweep expired rows.

## Use the workflow from another plugin

Import the definition as a type in the browser. No binding, provider credentials or server handlers belong in the client. Pin the workflow version and protocol in the consuming package.

```ts
import type { brief } from "@example/briefs/studio"
import { bindWorkflow } from "emdash-studio/workflows/client"

const flow = bindWorkflow<typeof brief>("briefs/faq-brief", {
  version: "1.0.0", workflowProtocol: 1
})

export async function preview(text: string) {
  const trace = await flow.preview({ text }, { mode: "mock" })
  if (!trace.ok) throw Error(trace.error.code)
  return trace.result.faqs?.items.map(item => item.answer) ?? []
}
```

Use one client per draft. All HTTP operations use private `/_emdash/api/plugins/model-studio/workflows/` routes. The client sends the EmDash CSRF header. Require an authenticated, bound administrator with `plugins:manage` plus each ability's permission. Runs are private to their owner. A scoped token must independently satisfy EmDash request checks. The background grant follows the owner and survives closing a tab, signing out or expiry of the initiating token. A revoked role, disabled user or inactive Studio blocks subsequent work. Workflow routes have no MCP exposure.

1. Call `flow.reviewStart(draft, crypto.randomUUID())` with `{ input, mode: "mock" }`, `"reviewed"` or `"unattended"`. Unattended also needs `budget: { maxCalls, maxRequestedOutputTokens }`. Keep a single request ID for the logical start. Render the server's input, destination, instructions, schemas, storage notice, expiry, calls and budget. Never auto-confirm.
2. On a separate user action, call `flow.start(review, currentDraft)` with the original receipt object and the current draft. Call `flow.invalidate()` immediately on any edit, navigation or loss of access. Discard late responses, results and pending confirmations. Keep drafts and receipts out of URLs and browser storage. Both reviews expire in five minutes.
3. If the start response is lost, use `flow.recoverStart(currentDraft)` on the same client. It reuses the one admission and request ID. After a reload use `flow.list()`, `flow.status(runId)` and `flow.detail(runId)`. Respect `redacted` before showing content. During a runner outage `status()` can return `redacted: true` as well, with the same revision. Hide what you already show, then ask for `detail()` again once it's gone. Stop polling on terminal states, blur or loss of access.
4. When `state === "waiting_review"`, request `flow.review(runId, stepId, revision)` and display the exact immutable mapped input and processing terms. Require a separate click to call `flow.confirm(receipt, currentMappedInput)`. Start a new draft for edits. Use `flow.sync(runId)` to reconcile missing status or wake signals.
5. `flow.cancel(runId, revision)` stops future work where possible. An already started send may still be billed. `flow.delete(runId, revision)` removes a terminal result. It leaves a minimal deduplication record until expiry.

The packaged `@example/briefs/admin` source demonstrates a consumer that previews, starts a stored mock, and reopens a completed result without any provider configuration.

## Add a durable Cloudflare host

Keep each environment's Worker, Workflow, run database, CMS database and identifiers separate. Confirm the account and resources before provisioning. Workflows, D1 and live inference can incur charges. This preview was exercised on a separate Workers deployment with a direct Workers AI binding. No Free plan qualification is claimed. Check [Workflow limits](https://developers.cloudflare.com/workflows/reference/limits/) and your [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) against representative workloads.

1. Create a dedicated D1 run store. Keep EmDash's `DB` binding for the existing site. Merge the entries below into the test Worker's Wrangler configuration. Preserve existing bindings, routes, compatibility flags, scheduled work and Worker exports. Use the real database ID and distinct names. The optional `AI` binding is needed only for live modes.
2. Regenerate types with `pnpm wrangler types`. Apply `node_modules/emdash-studio/migrations/0001_studio_runs.sql` to **STUDIO_RUNS** using a deliberate operator migration. Use `pnpm wrangler d1 execute STUDIO_RUNS --local --file=node_modules/emdash-studio/migrations/0001_studio_runs.sql` for local D1. Target a verified isolated config and use `--remote` only for its approved deployment. Never point this migration at the CMS store. If upgrading an earlier private R2 preview, drain it and reapply the complete idempotent migration on its isolated run store before activating the new build. The current version also requires the `ms_scan` table and `ms_retirement` trigger.
3. Use the same server catalog across EmDash requests, Workflow callbacks and maintenance. The example uses `@emdash-cms/cloudflare` 1.8.0 and `kysely` 0.29.6. Replace the origin, identifiers, revisions, allowed model, notices and per-site deployment identity. Use an exact origin without a trailing slash. Keep the deployment revision outside D1. Avoid reusing a value on rollback.
4. Export `StudioWorkflow` from the Worker's actual entrypoint. Point `studioPlatform({ entrypoint })` at the Worker-only runtime file below. Keep its imports out of Astro configuration, browser code and Node. The runtime resolves Cloudflare bindings for the current invocation. For a different auth backend, implement `resolveOwner(id)` with fresh user, plugin-activation and settings reads.
5. Run `provision(env)` once using a trusted setup task with the new run binding. Check its return value. `false` indicates a pre-existing control scope. Inspect it before proceeding. Do not expose provisioning as a public endpoint. A visit, upload or installation never creates or updates the control record.
6. Call `maintain(env, controller.scheduledTime)` using `ctx.waitUntil` every 15 minutes. If you already handle every minute, call at UTC minutes 00, 15, 30 and 45 in a separate branch alongside `super.scheduled(controller)` and the existing hourly jobs. Do not replace your existing cron schedule. Confirm a successful sweep and a fresh heartbeat.
7. As an administrator, open **Settings → Background runs**. Detection is passive. **Test the connection** writes a temporary probe, suspends it, wakes it and clears the probe reference. This uses infrastructure and makes zero model calls. Then choose **Turn on**, and start a test run with **Keep it for 24 hours** checked before you approve a model.

```json
{
  "workflows": [
    { "binding": "STUDIO_WORKFLOWS", "name": "example-staging-workflow", "class_name": "StudioWorkflow" }
  ],
  "d1_databases": [
    { "binding": "STUDIO_RUNS", "database_name": "example-staging-runs", "database_id": "<separate test D1 ID>" }
  ],
  "ai": { "binding": "AI" },
  "triggers": { "crons": ["*/15 * * * *"] }
}
```

### Worker runtime

```ts
import { env as bindings, WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers"
import type { Database } from "emdash"
import { Kysely } from "kysely"
import { createDialect } from "@emdash-cms/cloudflare/db/d1"
import { createStudio, type PlatformOptions, type StudioServices } from "emdash-studio/platform"
import { createWorkersAI } from "emdash-studio/cloudflare"
import {
  createRunStore, createCloudflareRunner, createEmDashWorkflowAccess,
  maintainStudioRuns, runStudioWorkflow, type WorkflowHost
} from "emdash-studio/cloudflare/workflows"
import type { RunRef } from "emdash-studio/workflows"
import writing, { countWords, faq } from "@example/writing-tools/studio"
import { brief } from "@example/briefs/studio"

interface AppEnv {
  DB: D1Database
  STUDIO_RUNS: D1Database
  STUDIO_WORKFLOWS: Workflow<RunRef>
  AI?: Ai
}

const model = "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
const host: WorkflowHost = {
  site: "example",
  environment: "staging",
  origin: "https://staging.example.org",
  alias: "Staging runs",
  deployment: "build-001",
  runnerId: "example-staging-workflow",
  storageId: "example-staging-runs",
  connectionRevision: "1",
  storageNotice: "Cloudflare D1 stores run inputs and outputs for up to 24 hours.",
  maintenance: true,
  resolveOwner: createEmDashWorkflowAccess(() =>
    new Kysely<Database>({ dialect: createDialect({ binding: "DB" }) })
  )
}

function setup(env: AppEnv) {
  const catalog: StudioServices = {
    ...createWorkersAI({
      binding: () => env.AI,
      destinationId: "example-staging",
      configRevision: "1",
      processingNotice: "Cloudflare Workers AI processes the submitted request.",
      preferredModels: [model],
      tuning: { max_tokens: 768 }
    }),
    allowedModels: [model],
    defaultModel: model,
    extensions: [writing],
    workflows: {
      definitions: [brief], pure: [countWords], models: [faq],
      durable: () => createCloudflareRunner({ env, host })
    }
  }
  return { env, host, catalog }
}

export function createPlugin(options: PlatformOptions) {
  return createStudio(options, setup(bindings as AppEnv).catalog)
}
export class StudioWorkflow extends WorkflowEntrypoint<AppEnv, RunRef> {
  run(event: WorkflowEvent<RunRef>, step: WorkflowStep) {
    return runStudioWorkflow({ ...setup(this.env), event, step })
  }
}
export function maintain(env: AppEnv, scheduledTime: number) {
  return maintainStudioRuns({ ...setup(env), scheduledTime })
}
// Call once in an operator-owned provisioning task, never from a page or cron.
export function provision(env: AppEnv) {
  return createRunStore(env.STUDIO_RUNS, host).provision()
}
```

### Approve live execution

**Using the full editing plugin.** The example above uses the standalone platform. For a host that calls `createPlugin({ model }, { sdk: catalog })` from the root export, set `fullPluginModel: model` on the shared `WorkflowHost` in both the HTTP and Workflow entrypoints. Pass the same explicit default model ID to both. Leave this property out on standalone installations. A missing or mismatched setting on the full plugin blocks live workflows, and Studio says that background runs can't use the shared model yet. The full plugin rechecks its Workers AI master switch, current default and active SDK approval before dispatch, including after quota checks.

[Connect and approve a model](PLATFORM.md#connect-cloudflare) for this installation. Testing a model can incur provider charges. With a healthy workflow connection, choose **Real run, ask me each time**. Each model step pauses before sending. Close the tab, return through **Runs**, choose **Review and send**, check the exact input and confirm it with **Send**. Changing a candidate leaves the active authorization intact. A different approval, service configuration or scheduled retirement blocks further sends.

To allow unattended generation, add the following fields to the **trusted host** object only after verifying direct binding routing, support for the exact cap, and one upstream attempt with no automatic retries or fallback. This is a narrow example for the supplied FAQ definition. Include every potential model step in order, even conditional ones. Use the current approved model ID.

```ts
const grant = {
  noRetries: true,
  unattended: {
    revision: "policy-001",
    grants: [{
      workflow: brief.name,
      version: brief.version,
      modelId: model,
      serviceId: "workers-ai",
      steps: [{ id: "draft", ability: faq.name, contractVersion: 1, maxOutputTokens: 768 }],
      budget: { maxCalls: 1, maxRequestedOutputTokens: 768 }
    }]
  }
} satisfies Pick<WorkflowHost, "noRetries" | "unattended">
```

Spread `...grant` into `host` after declaring `grant` above it. Deploy with a new generation. Re-test the connection, check the plan, model, policy and processing terms in **Settings → Background runs**, then choose **Turn on runs that don’t ask**. No inference occurs during preflight. Each run still needs an owner to select unattended mode and authorize its exact input and maximum usage.

- The host policy sets ceilings. Requested limits must cover all potential steps. The first qualified route is a **direct Workers AI binding**. REST and AI Gateway are excluded from unattended execution. Reviewed use of other routes still needs separate qualification.
- A claim reserves one call and its full requested output limit once. The adapter checks the actual outbound `max_tokens` or `max_completion_tokens` field against the approved profile. Conditional skips reserve nothing. Do not assume unused reservations are refunded. Reported input and output usage can be missing or partial. **Charges can exceed a simple output-token estimate.** Input tokens, execution, storage and other charges depend on the provider and plan.
- Treat prior inputs, outputs and generated text as potential input to every later step. Avoid sensitive content. Pin any changes to credentials, routing, data processing, logging or retry policy in the provider's `configRevision`. Change `unattended.revision` for host policy changes. Change `connectionRevision` for binding or store changes. Any such changes require a deliberate cutover and fresh checks. A dashboard edit may be invisible to the SDK.

## Recovery and operations

| Observation | Action |
| --- | --- |
| Ready to send, or waiting for you | Open the run in **Runs**, choose **Review and send** and check the mapped input. An expired review can be replaced while the run remains eligible. |
| Lost start response or wake signal | Choose **Finish starting** on the workflow, or **Check progress** on the run. Reconciliation uses the stored result and never repeats a model send. |
| Wrong draft, invalid output or budget rejected | Correct the input, plan or configuration. Choose **Use this text again** for a fresh review. |
| Policy or model changed | Check the owner's permissions, Studio plugin status, active grant and host configuration. A new grant cannot resume an old authorization. |
| Unknown outcome | Check provider records using the run and invocation IDs. A charge is possible. Never retry the same dispatch. |
| Maintenance overdue | Check schedule, binding and deployment identity. Reconcile any stalled instances, finish cleanup and confirm the heartbeat before admitting work. |
| Redacted content | The current definition or permissions no longer support disclosure. A bound owner with access can delete a terminal result. |

Never store content in Workflow parameters, wake events, logs, copied diagnostics or status polling. Studio uses opaque run IDs and small state checkpoints. Only the owner detail read returns a validated payload. Use `onWorkflowEvent` for content-free reporting. Restrict operator and backup access. The active run store denies content after 24 hours from start, even if cleanup has stopped. Deletion removes the payload early. [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/), [Workflow history](https://developers.cloudflare.com/workflows/reference/pricing/) and the provider have separate retention policies.

A sweep handles up to 64 expirations and 64 stale claims and inspects up to 32 stalled runs. Expiry or stale-claim backlogs hold back the heartbeat. If there are more stalled runs, a saved cursor lets the next sweep continue past healthy waits. This pending inspection page also appears as a backlog. Investigate a persistent backlog. A gap over 30 minutes blocks new durable work and paid dispatch. Leave maintenance active while draining a disabled host. An uncertain in-flight claim ages out after 90 seconds. Underlying calls already accepted by a provider may finish independently.

If execution infrastructure fails, the owner can still list, cancel and delete through a working, trusted store with current permissions. An administrator can turn background runs off or disconnect in **Settings → Background runs**. Content is redacted while inspection is degraded. Restore the missing service before resuming execution. The same applies after you remove the last workflow definition. Keep `workflows.durable` configured until the remaining runs have expired, so their owners can still stop and delete them under **Runs**.

A model retirement response records the exact grant in `ms_blocked` in the same D1 transaction as the failed step. Removing a result does not remove the block. If EmDash cannot revoke it during dispatch, the `pending` marker remains. An optional `host.reconcileGrant(grantKey)` can complete cleanup during maintenance. Return `true` only after checking the current deployment and resolving that exact grant. Never revoke a replacement approval by model ID alone.

### Cut over or restore

1. Stop new admissions. Drain or cancel runs and check D1 and Workflow instance status. Disable unattended execution, disconnect durable execution and leave the old environment fenced. Revoke live approval separately if the destination changes. Stop old executors before restoring data.
2. Quiesce writes. Export the test run database securely. Never use a production Version URL to establish isolation. Uploaded versions can share bindings. Check the candidate against its own disposable resources before promotion.
3. For a code-only transition on the same store, use a conditional operator write matching the exact scope, previous deployment, storage identity and revision. Require no active generation, policy, probe or nonterminal run. Set a new deployment ID, increment the revision and clear probe, test, heartbeat, lease and quarter fields. Require exactly one change. Abort on conflict. Do not copy active grants or update the deployment IDs on historical run rows.
4. For a binding change, use a fresh provisioned store. For recovery, restore a backup in isolation. Rotate the deployment identity outside the recovered database, quarantine every nonterminal record and treat prior send intent as `outcome_unknown`. Never restart old code against an unfenced backup. Do not replay paid steps. Check expiry and retain the old environment under operator control until drained.
5. With the new Worker and store agreeing, run maintenance, test, activate, verify a stored mock and separately approve live access if required. Use this same process for rollback with a fresh deployment ID. The SDK cannot identify an operator who has rolled back both the code and the database to matching old values.
