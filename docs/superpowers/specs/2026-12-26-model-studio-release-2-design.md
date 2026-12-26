# Model Studio · Release 2

**Workflow SDK, Workflow Playground and Cloudflare Workflows**

Product and technical scope · 26 December 2026 · Draft 2 · Architecture approved · Local feasibility verified · SDK provisional

**Compose existing abilities once. Test the whole workflow locally.** On a configured Cloudflare Worker, review AI calls as you go or authorize a bounded run that can finish after you close the browser.

## 01 · The release decision

**Give an EmDash plugin author a repeatable way to turn several typed abilities into one feature.** The author owns the sequence and data mappings. Studio supplies validation, a testing interface and, on Cloudflare, a way to finish after the tab closes.

Keep a portable core and qualify Cloudflare first. Unattended AI requires an explicit host policy, per-run caps on model calls and requested output tokens, and actual usage when available. Local foundation results support starting the portable SDK. Public execution contracts stay provisional through independent review in milestone 5.

### One feature that proves all three parts

An independently packaged **FAQ brief** workflow takes supplied text. It counts the words, drafts two FAQs if there are enough words, then counts the words in the answers. The result is a validated object the calling plugin can render. Nothing is written to the CMS.

| Part | What the developer gets |
| --- | --- |
| Workflow SDK | A TypeScript definition that composes registered abilities, checks data at each boundary and exposes a typed result to another plugin. |
| Workflow Playground | A generated form, example inputs, step timeline, mapped values, fixtures, review, recovery and final output. |
| Cloudflare Workflows | Durable progress, bounded retries for safe work, approval waits and policy-controlled background inference. |

**Two live paths.** Review each model step by default. On a host that explicitly permits it, authorize a single workflow to finish unattended within a per-run budget. The owner can close the browser, reopen the run, see reservations and reported usage, and stop further work. Neither path authorizes autonomous scheduling.

### Measures of success

- A developer runs the example locally in **10 minutes or less** on an existing Studio installation.
- An independent author builds a different workflow and renders its typed result in another plugin in **under 30 minutes**.
- A Worker operator enables durable execution and recovers a run after closing the browser in **under 15 minutes** on a prepared host. Measure a fresh setup separately.

See section 24 for the proposed trial conditions, section 25 for the decision gate and sections 26–31 for the revised contracts. These targets await measurement.

## 02 · Scope and alternatives

### Approaches

| Approach | Benefit | Cost |
| --- | --- | --- |
| Ordinary async TypeScript function with a step helper | Natural loops, branching and familiar debugging. | Harder to preview every possible action, bound spending or resume after control flow changes. |
| **Ordered typed steps with optional conditions** | Studio can list steps up front, infer earlier results, bound the run and compare local and durable behavior. | Authors must express branching as a skip and handle the skipped outcome explicitly. Recommended. |
| Persisted graph with a visual editor | Non-developers could rearrange operations. | Adds a second authoring language, graph validation, migrations and edit permissions before the composition model is proven. |

### Required together

1. A portable definition, compiler and in-process runner with fixtures, a test harness and conformance cases. Run without an account, a provider, Cloudflare imports or Lakefront code.
2. A native EmDash integration with explicit registration, private control routes, a typed consumer client, Workflow Playground and Connections guidance.
3. A Cloudflare adapter, a run store, cleanup and recovery. Demonstrate genuine suspension and continuation across requests, including reviewed and unattended model steps on an authorized test Worker.

### Explicitly deferred

- Loops, parallel branches, joins, subworkflows, user-authored timers, generic webhooks, schedules as workflow triggers and arbitrary wait conditions.
- Unbounded inference, automatic provider retries, currency wallets, arbitrary HTTP tools, publication, CMS writes, file handling and compensating transactions.
- A drag-and-drop builder, visual prompt editor, agents, retrieval, automatic MCP exposure, public endpoints, editor delegation and a long-term run archive.

The optional R1 Markdown converter, EmDash Actions, a permissions expansion and any intermediate release are independent. An AI step that silently runs twice, a local test that contacts a provider, or a workflow that only works inside Lakefront is a release failure.

## 03 · The developer walkthrough

### Try the example

Install the example alongside Writing Tools and register both with the host. Open **Model Studio → Workflows → FAQ brief**. With no Cloudflare services configured, choose **Mock**, load **Museum hours** and run. Studio executes the real count operations and supplies a named fixture for the model.

```text
FAQ brief                        In this request · Mock
The museum opens at noon. Entry costs five dollars.

1   Count source words            Passed       9 words
2   Draft two FAQs                Fixture      Museum hours
3   Count answer words            Passed       4 words

Result    9 source words · 2 FAQs · 4 answer words
          No inference requests
```

The fixture answers are “At noon.” and “Five dollars.” Change the input to “Open by appointment only.” The count is four. The middle step skips, the final step receives empty text and the result contains zero answer words and a null FAQ. The time spent in validation and the decision to skip remain visible.

### Repeat with durability

1. Select **Cloudflare Workflows → Live → Review each step** on a prepared Worker. Inspect the storage notice, the three steps and the maximum of one model call. Start the run and close the tab.
2. Return through **My runs**. The first count is complete. The second step is waiting. Open it to inspect the exact text, instructions, schema, model, processing notice and potential charges.
3. Confirm the single request. The authenticated route records its result and signals the waiting workflow. The final count uses the actual validated answers. Reopen the run to inspect the output or copy it deliberately.

A missing signal can delay the last count. **Sync run** checks progress and can resend a wake-up. It cannot send the model request again. If Studio cannot establish the outcome of a paid call, it shows **Outcome unknown · Usage may have been billed**.

### Let one authorized run finish

On a host with a matching policy, select **Run unattended**. Review the source, possible disclosures and budget once. Close the tab. The Worker may make one permitted model call, finish the last count and save the result. Return to see the reservation, actual usage if reported and any failures. A short passage skips the draft without spending a call.

The example extends the existing [R1 Writing Tools package](../../../plugins/emdash-studio/examples/writing-tools/studio.mjs). Its museum fixture is deterministic. Live answers can differ.

## 04 · A workflow in TypeScript

This is the proposed authoring experience. The R2 edition of `@example/writing-tools/studio` adds a typed named export for its existing `countWords`. Today only `faq` is exported by name. Keep both definitions registered through the same Writing Tools extension.

```ts
import { z } from "zod"
import { defineWorkflow } from "emdash-studio/workflows"
import { countWords, faq } from "@example/writing-tools/studio"

export const brief = defineWorkflow({
  name: "briefs/faq-brief",
  version: "1.0.0",
  label: "FAQ brief",
  description: "Count the text and draft two FAQs if useful.",
  input: z.strictObject({
    text: z.string().min(20).max(16000)
  }),
  output: z.strictObject({
    sourceWords: z.number().int().nonnegative(),
    faqs: faq.output.nullable(),
    answerWords: z.number().int().nonnegative()
  })
})
  .step("count", countWords, {
    map: ({ input }) => ({ text: input.text })
  })
  .when("draft", faq, {
    if: ({ steps }) => steps.count.words >= 8,
    map: ({ input }) => ({ content: input.text }),
    fixture: "museum"
  })
  .step("answers", countWords, {
    map: ({ steps }) => ({
      text: steps.draft.status === "skipped" ? "" :
        steps.draft.value.items.map(item => item.answer).join(" ")
    })
  })
  .finish(({ steps }) => ({
    sourceWords: steps.count.words,
    faqs: steps.draft.status === "skipped"
      ? null : steps.draft.value,
    answerWords: steps.answers.words
  }))
```

The eight-word threshold belongs to the example author. Steps can reuse an ability. A step ID identifies one invocation. The final projection is pure and its output must satisfy the declared workflow schema.

## 05 · Composition and validation

### Authoring rules

- `defineWorkflow` starts an immutable builder. `.step` adds a required invocation. `.when` runs its predicate first. False records a skip without mapping, executing or charging. `.finish` seals the definition. An exception stops the run at that boundary.
- Every predicate, mapper and projection receives a deeply read-only view of parsed workflow input and **earlier** results. Required steps contribute their parsed output directly. Conditional steps contribute `{ status: "done", value: T }` or `{ status: "skipped" }`. A failed step never contributes a value.
- Accept `DeepReadonly<z.input<S>>` for mapper and projection returns, where `S` is the target input or final output schema. Mutable values are assignable too. Recursively preserve tuple and array shape. Check JSON, clone, parse, recheck and detach. Pass read-only `z.output` views downstream and fresh parsed results to the client. Reject forward access, incompatible maps and unhandled skips. Catalog discovery runs no callbacks.
- Release limits are **1–12 steps**, at most **3** model invocations, and IDs of 1–40 lowercase letters, digits or hyphens beginning with a letter. Reject duplicates, reserved object keys, dynamic names, missing labels and invalid versions. Require a two-part namespaced name and exact semantic version. Host registration decides ownership.

### Same values on both runners

Use the [R1 schema rules](../../../plugins/emdash-studio/sdk-schema.mjs) for strict objects, omission-preserving inputs, parsed outputs, frozen default values and draft-7 views. Check incoming and parsed sizes, nested defaults, unknown keys and non-JSON values. Validate the mapped input, the returned value and the final projection independently. Revalidate persisted values on read.

Allow 98,304 wire bytes per submitted envelope. Limit each workflow or step input to **81,920 bytes** before and after parsing. Keep 16,384 bytes for the wrapper. Cap each output at 65,536 bytes and aggregate retained run data at 512 KiB. Section 26 defines the exact serialization and confirmation checks. Reserve capacity before review or dispatch.

Predicates, mappers and projections are synchronous, pure and deterministic. Require an actual boolean for each predicate. Promise returns fail validation. No clock, randomness, I/O, secrets, mutable closures or user-provided code. Trusted native code is a host responsibility. Registration and types cannot prove purity. The test harness checks for mutations and divergence on repeated input.

## 06 · Registration and portability

The native host opts in once. These are proposed additions to the [platform service options](../../../plugins/emdash-studio/platform.d.mts). Preserve `defineExtension`, the R1 ability registry, existing entrypoints and protocol 1 clients.

```ts
import { createStudio } from "emdash-studio/platform"
import writing, { countWords, faq } from "@example/writing-tools/studio"
import { brief } from "@example/briefs/studio"

const workflows = {
  definitions: [brief],
  pure: [countWords],
  models: [faq]
}

export const createPlugin = () =>
  createStudio({}, { extensions: [writing], workflows })
```

This configuration runs without an external service. A durable host adds the adapter in section 10 and its normal R1 provider services. The example packages ship independently. Installation alone registers no example or workflow.

| Proposed export | Responsibility |
| --- | --- |
| `emdash-studio/workflows` | Typed builder, compiler, deterministic step evaluation, in-process runner, runner and storage contracts. |
| `emdash-studio/workflows/client` | Typed private API client. Take a type-only definition and public identity. Keep server handlers out of admin bundles. |
| `emdash-studio/workflows/testing` | Fixtures, fake clock, local trace assertions and independent adapter conformance tests. |
| `emdash-studio/cloudflare/workflows` | Worker-only binding access, Workflow entrypoint helper, D1 adapter and maintenance. |

Compile against the host’s registered ability definitions before serving the catalog. Require exact registered definitions and kind-specific allowlists. Reject a name collision, substituted handler, wrong extension, missing dependency or incompatible fixture at startup. Duplicate registrations fail within a host. Two host instances remain isolated. Never infer eligibility from the R1 `local` kind or MCP annotations.

The compiler accepts normalized contracts and injected executors. Reuse R1 validation through portable helpers. The core has no runtime dependency on EmDash auth, Astro, React, Node built-ins, Workers globals, credentials or storage. Test the core by importing it directly in a clean Node project. The EmDash adapter supplies identity and permission checks.

## 07 · Execution choices

Keep the R1 setup preferences **Local**, **Cloudflare** and **Advanced**. They control guidance. They never select a runner, transfer data or change grants on behalf of a user.

| Runner and mode | Use | Data and cost |
| --- | --- | --- |
| In this request · Local | Only definitions with pure local steps. | In memory for this request. No Studio run record or external service. |
| In this request · Mock | Execute local logic and substitute fixtures for model results. | Same lifetime. No binding access, quota call, model discovery or inference. |
| Cloudflare Workflows · Local or Mock | Prove progress survives closing the browser. Apply the same eligibility rules. | Input, intermediate values and result enter the configured store. Workflows and storage usage can be billed. |
| Cloudflare Workflows · Live | Requires at least one declared model step, active durable execution and an approved compatible R1 model. | Same storage plus reviewed inference. Optional unattended execution requires both host policy and a per-run budget. |

The default is **In this request**, with Local for pure definitions and Mock for definitions containing models. Do not silently fall back between runners or modes. A missing mock fixture disables Mock with a specific explanation. Live defaults to **Review each step**. **Run unattended** requires section 13. A conditional workflow can still skip every model call.

### A fixture replaces only the response

Use the fixture ID declared for that step, resolved against its registered model ability. Validate the **actual mapped input** before reading the fixture output. Validate the fixture at registration and execution. Show its name and source, even when the supplied text differs. A canned answer tests structure and downstream logic. It makes no quality claim about the supplied text.

[Workers AI has no local inference simulator](https://developers.cloudflare.com/workers-ai/configuration/bindings/). An in-request mock must run with outbound access blocked, including during local Worker development.

A workflow example supplies only initial input. Loading one does not run anything. Authors may attach a list of `{ id, label, input }` examples to the workflow header. Test-only overrides are scoped to the harness and never accepted in production requests.

In-process execution ends with a result or safe failure trace. Abort on disconnect where supported. Each new run starts from step one. Only durable runs resume across requests.

## 08 · Workflow Playground

Add a **Workflows** tab beside the ability catalog using the existing Studio admin shell. A blank host shows a short installation example and a link to the guide. Filter by name or namespace. Show the owner package, version, steps, possible live calls and unavailable dependencies before execution.

### Inspect a run

- **Input.** Reuse generated controls, JSON editing, examples and path-level validation. Keep the draft in memory. A stored run is immutable. **Edit as new** opens an independent draft, clears review state and requires another start.
- **Timeline.** Render an ordered list with text statuses, conditional markers, attempt count, elapsed work and waiting time. Distinguish pending, running, skipped, fixture, awaiting review, sending, passed, failed, canceled and uncertain. Show the reason a later step did not run.
- **Details.** Select a step to inspect its ability, input and output schemas, validated mapped values, fixture provenance, decision, validation path and safe error code. Collapse content by default. Mark any shortened display and provide the full authorized view before confirmation. Render text and JSON inertly.
- **Approval and budget.** Keep the live choice visible. Show authorized, reserved and remaining calls and requested output tokens. Report actual input and output tokens separately by step and run. Show **Not reported** for missing usage and **Partial** for an incomplete sum. Show the expiry and a keyboard-accessible **Cancel run** action. Never imply that closing the tab cancels a run.
- **Result.** Show final validated JSON, model calls attempted, reported token usage when available and separate waiting time. Missing usage stays unknown. No invented price estimate. Copy result and copy sanitized diagnostics are distinct actions.

### Leave and return

**My runs** lists only the current owner’s unexpired durable runs, newest first, with workflow, mode, state, current step, update time and expiry. Use opaque references and cursor pagination. Opening a run reads the server record. Never reconstruct approval from browser storage.

Refresh when the view regains focus. Poll active work with bounded backoff. Stop polling when hidden, terminal or denied. A waiting review shows an explicit action. Never auto-submit. Ignore responses for an older revision, prior draft, account or selected run. Clear sensitive state on logout, loss of access, expiry or navigation away.

Support keyboard operation, visible focus, narrow screens, light and dark themes and reduced motion. Use the preflight, timeline and recovery guidance in section 30. Announce state changes once without moving focus on polling. Give list and detail views a linear reading order. Without JavaScript, provide guidance and leave execution unavailable.

## 09 · Connections and first setup

Call `inspectWorkflows()` independently of [R1 provider inspection](../../../plugins/emdash-studio/model-policy.mjs). Keep Workflow, storage and maintenance results in their own namespace. Compose the two reports only in the UI. A missing binding, throwing inspector or broken migration cannot invalidate an existing AI provider or change its identity. Inspect synchronously. Consume any rejected promise without logging its details and report `unknown`.

### Guide the operator

1. **Detect.** Inspect local method availability for the Workflow binding, store, registered workflow set, host identity and cleanup configuration. Use R1 inspection statuses such as `detected`, `missing`, `incomplete`, `unknown` and `unsupported`. Detection performs no remote requests, writes, test runs or model calls.
2. **Explain.** Show the missing pieces, environment-specific configuration, schema migration, cleanup instructions and the storage notice. Report model readiness separately. A working Workers AI binding does not establish a working Workflow.
3. **Test.** With explicit operator consent, perform a synthetic durable round trip. Start a small probe, write a checkpoint, wait for a signal, resume and read a validated known result. Exercise deletion, verify recent maintenance and show a redacted failure at the broken boundary. This consumes infrastructure quota and performs zero inference.
4. **Enable.** Require a passing test for the exact current configuration and an explicit administrator action. Persist the decision with a revision check. The probe is the only allowed run before activation. Keep R1 model approval separate.

### Operate safely

Show deployment environment, safe connection alias, adapter version, last successful test, storage duration, cleanup health, current activation state and next action. Hide account IDs, credentials, raw bindings, database identifiers and exception bodies. Never provision resources or present a token field.

**Disable** fences new starts, reviews and dispatches at the next authoritative check. Retain access to safe status and cancellation, and continue cleanup. An unattended-only disable leaves reviewed runs intact. **Disconnect** also clears saved activation and test evidence. It removes no infrastructure. Re-enabling creates a fresh activation generation. Old runs cannot revive.

Use one permanent service entry on Connections. An absent adapter leaves local execution usable. A stale cleanup heartbeat, inaccessible store, changed binding destination or failed required check closes the affected path with actionable instructions. A failed provider affects Live only.

Display **Unattended AI** as a separate permission. Show the exact workflow grants, budgets, model, route and policy revision. A dry run of the request builder must pass section 13. This grants no paid test and places no inference call. Opening Connections is always passive.

## 10 · Cloudflare host integration

The reference host runs the private EmDash routes and one named [Workflow entrypoint](https://developers.cloudflare.com/workflows/get-started/guide/) in the same Worker. Register many definitions in code. No per-workflow deployment unit is required.

```json
{
  "workflows": [{
    "binding": "STUDIO_WORKFLOWS",
    "name": "studio-workflows-test",
    "class_name": "StudioWorkflow"
  }],
  "d1_databases": [{
    "binding": "STUDIO_RUNS",
    "database_name": "studio-runs-test",
    "database_id": "<test-database-id>"
  }]
}
```

This is an additive [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/) fragment. Replace the placeholder and use distinct resources per environment. Keep user content outside Workflows execution history. This costs an extra binding and migration but supports atomic claims, owner lookup and content expiry. Local use requires neither resource.

```ts
import { WorkflowEntrypoint } from "cloudflare:workers"
import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers"
import { runStudioWorkflow } from "emdash-studio/cloudflare/workflows"
import { catalog, host } from "./studio-workflows"

type Ref = { runId: string }
export class StudioWorkflow extends WorkflowEntrypoint<Env, Ref> {
  run(event: WorkflowEvent<Ref>, step: WorkflowStep) {
    return runStudioWorkflow({ event, step, env: this.env,
      catalog, host })
  }
}
```

`catalog` shares the server registrations, provider factories and workflow options from section 06. `host` supplies a stable site and environment key, deployment revision, connection revision and storage notice. In the native entrypoint, set `workflows.durable` to a request-scoped factory returning `createCloudflareRunner({ env, host })`. Resolve live bindings per invocation. Never import Worker code through a browser, portable or Astro configuration entrypoint.

Apply the versioned run-store migration explicitly. Wire `maintainStudioRuns({ env, host })` into scheduled maintenance and regenerate binding types with `pnpm wrangler types`. Preserve current Worker exports, cron jobs, caching, deployment settings and local binding isolation. No changes are made to a host by installing Studio.

## 11 · The portable execution contract

Split the system where authority changes. The runner advances authorized data transformations. At a model boundary it waits for the owner or invokes the host’s restricted background executor. Only the host resolves credentials and current authority.

| Component | Contract |
| --- | --- |
| Compiler | Resolve a definition into ordered steps, immutable schema views, versioned dependencies and a public manifest. Produce the same plan identity in both entrypoints. |
| Evaluator | Given a plan and validated snapshot, evaluate one boundary. Return a skipped step, validated output, prepared model input, final output or typed failure. No persistence or dispatch. |
| In-process runner | Apply the evaluator until terminal, using only pure steps and named fixtures. Supply an abort signal and injectable clock. |
| Durable runner | Start or find an instance by run ID, observe infrastructure state, wake a waiting step and request termination. Apply the evaluator across durable checkpoints. |
| Run store | Atomically admit a run, read current state, compare and swap a revision, list owner summaries, fence disabled generations and expire data. |
| EmDash controller | Gate routes, resolve active R1 services and handle owner reviews. Supply the same authorization and dispatch checks to the background executor. |

### Minimum replaceable interfaces

```ts
interface DurableRunner {
  ensure(ref: RunRef): Promise<"accepted" | "unknown">
  inspect(ref: RunRef): Promise<RunnerState>
  wake(ref: RunRef, stepId: string): Promise<void>
  terminate(ref: RunRef): Promise<void>
}
interface RunStore {
  admit(request: Admission): Promise<AdmissionResult>
  read(key: RunKey): Promise<Snapshot | null>
  commit(key: RunKey, expected: Precondition,
         change: Transition): Promise<"applied" | "conflict">
  list(owner: OwnerKey, cursor?: string): Promise<RunPage>
  sweep(now: number): Promise<SweepResult>
}
```

Here `RunRef` is an opaque run ID. The adapter captures site and environment. `RunnerState` distinguishes absent, active, waiting, complete, failed, terminated and unknown. Treat inspection as advisory. Sections 12–16 define the records and preconditions. Prove portability with a separately written memory adapter running the same transition tests. It is a test double with no durability claim.

## 12 · Run identity and state

### Admit once

Create one request ID **before review**. The server issues a unique, short-lived `admissionId` bound to that ID, caller, canonical input and effective authority. In the same D1 row, one conditional write consumes the pending admission, stores the run and assigns its ID. A matching repeat recovers the same run. Reject a changed request ID or payload. Section 26 specifies conflicts and expiry.

Commit **starting** before creating a Workflow instance. Use the same run ID as the instance ID and sole parameter. On a duplicate or uncertain create, inspect that ID and reconcile. Never invent a replacement ID. If the Workflow starts before the route returns, the route cannot roll its state back.

### Authoritative transitions

| State | Allowed progress |
| --- | --- |
| `starting` | Worker validates the instance, store, generation and plan, then claims `running`. An uncertain create stays recoverable. |
| `running` | Commit the next skip or result and advance the cursor. A live step saves prepared input and enters `waiting_review` or `ready_to_send` according to the pinned mode. A validated final projection enters `succeeded`. |
| `waiting_review` | Reading a review has no side effects. Only a matching confirmation can claim `dispatching`. |
| `ready_to_send` | Only the authorized background executor can reserve budget and claim `dispatching`. |
| `dispatching` | One claim holder can attempt the request. A saved validated result advances the cursor to `running`. Known failure ends in `failed`. Ambiguous delivery ends in `outcome_unknown`. |
| Terminal | `succeeded`, `failed`, `canceled`, `expired` and `outcome_unknown` never resume. Starting again creates a new run. |

Cancellation, expiry, revoked activation and incompatibility also stop unfinished work under sections 13–20. A transient stale review can be refreshed against the same plan. An incompatible plan requires a new run.

Store a monotonic revision, current cursor, state, timestamps and expiry, dependency identities, immutable input, step journal, authority, budget ledger, prepared input, claim and validated result. A transition checks site, owner where applicable, generation, revision, cursor, state, claim and deadline in one conditional write. Re-read on conflict. A late writer cannot undo a terminal result.

## 13 · Host policy for unattended AI

**Unattended execution is opt-in twice.** The host grants a narrow capability to an exact workflow version. The owner chooses **Run unattended** and confirms the data use and budget for one run. The Workflow can then make the authorized calls after the tab closes. No site-wide switch can make every installed ability autonomous.

```ts
// Illustrative server configuration for one deployment.
const unattended = {
  revision: "briefs-1",
  grants: [{
    workflow: "briefs/faq-brief",
    version: "1.0.0",
    serviceId: "workers-ai",
    modelId: approvedModelId,
    steps: [{
      id: "draft", ability: "writing/generate-faq",
      contractVersion: 1, maxOutputTokens: 768
    }],
    budget: { maxCalls: 1, maxRequestedOutputTokens: 768 }
  }]
}
```

An administrator activates the compiled policy fingerprint per environment after preflight. Show effective limits in Connections. Provide immediate disable. Changing code or raising a ceiling requires a new revision and reactivation. Neither author nor client can expand a grant.

### Admission and consent

- Require a matching plan, step IDs, abilities, versions, approved model grant and provider route. Reject omissions, duplicate grants, wildcards, unbounded fields, incompatible controls, hidden retries and mismatched revisions. Confirm every possible model step is covered, including conditional steps.
- Show exact initial input, ordered calls, instructions, schemas, data each step can receive, approved destination, notice, retention, expiry and per-run ceilings before starting. Include a warning that later inputs can contain earlier generated text and cannot all be previewed. Trusted mappers can read every prior output. Never promise field-level isolation.
- Bind the confirmation to the current normalized input, owner, site, plan, mode, policy, deployment, model grant, route, notice and effective limits. Require a fresh review on edits or expiry. Bind both admission and request IDs at review. Recover a lost response with the same IDs. Never remember consent for another run.

### Preflight without inference

For the first production adapter, require a direct Workers AI binding, existing active R1 approval, supported bounded request shape, fresh durable test and an operator declaration of one upstream attempt per claimed call, with no retries or fallback. Construct a synthetic request locally and verify the exact token field. No additional live setup call. Require separate live evidence before release. Keep REST and Gateway outside unattended qualification. [Gateway policies](https://developers.cloudflare.com/ai-gateway/configuration/manage-gateway/) can independently retry requests.

**Review each step** is the default. Never switch authority, budget, approver or model during a run.

## 14 · A budget the runner can enforce

### What counts

Enforce both caps through the restricted provider contract in section 28. Require positive safe integers and a limit for each permitted step. Show reported input and output usage when available. Never describe these counters as a currency cap. [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) can include input tokens. Infrastructure, storage, provider accounting and other fees are separate.

The host defines finite per-run ceilings. The owner can lower them before starting. Reject a proposed run whose worst-case model count or sum of step limits exceeds the accepted budget. Show the minimum required and the host limit. Skips consume nothing. A budget is scoped to one run. Existing host quotas still apply across runs.

### Reserve before dispatch

| Moment | Ledger rule |
| --- | --- |
| Admit | Store immutable ceilings, per-step limits, zeroed counters and policy identity. Validate against the approved provider profile. |
| Claim | In one atomic transition, check the run is current, the step is unclaimed and both balances suffice. Debit one call and its full token limit. Persist a unique invocation ID. Only the winner may proceed. |
| Send | Use the exact reserved limit within the approved profile. Verify the emitted `max_tokens` or `max_completion_tokens` field. Never loosen an existing lower model cap. Reject silent omissions, upward clamping or unsupported ranges before inference. |
| Finish | Commit validated output, provider usage if available and a sanitized outcome. A smaller result never releases the reservation for another call. A lost response cannot reopen it. |

**Example.** An allowance of two calls and 1,024 requested tokens permits a 640-token draft followed by a 384-token check. After the first request the Playground could show the following ledger.

```text
Budget               Allowed    Reserved    Remaining
Model calls                2           1            1
Output tokens          1,024         640          384

Provider usage       322 input tokens · 211 output tokens
```

If the draft skips, the check still cannot exceed its own 384-token limit. Missing usage stays unknown. If some steps report usage, label the sum partial.

Deny and stop on insufficient allowance, corrupt counters or a provider that cannot enforce the requested control. No automatic top-up. A rejected quota check after reservation ends the run with zero provider attempts for that step. No refunds or new work on a terminal run.

## 15 · Authority after the browser closes

Workflow operations require **`plugins:manage`**, a bound principal and all referenced ability permissions. Limit list, detail, result, review, confirm, cancel and sync to the originating site, environment and owner. Return a uniform missing response to a different owner. A connection administrator can disable service without reading another person’s runs.

### Re-establish authority on the server

A durable host supplies a background access adapter. On each new work boundary it resolves the current owner, Studio activation and workflow generation from authoritative state. Recheck the actual ability permission and run its `canExecute` against the exact parsed input before execution, including fixtures. Require a pure guard safe to evaluate repeatedly. Deny on a false result, timeout, exception or missing identity. Recheck immediately before any provider call.

For the proposed EmDash 1.8 reference integration, use the host’s primary database, `createKyselyAdapter(db).getUserById` from `@emdash-cms/auth/adapters/kysely` and the same role checks as private routes. Reject missing or disabled users. Supply scoped settings through EmDash’s `createSettingsAccess` and `OptionsRepository` for `model-studio`. Read the current `_plugin_state` row through the host’s typed database. Require explicit active status for background execution. Treat the lookup as version-specific and test it on a real EmDash host. Never infer authorization from a stored role or an incoming event.

Use the same [R1 connection manager](../../../plugins/emdash-studio/connections.mjs), approved execution profile and host policy for both live paths. No saved browser session, per-user token, impersonated request or copied provider credential. If a host cannot establish current permissions and service approval, durable execution stays unavailable.

### Who owns a grant

The authorized user owns a single-run grant. A bound `admin` token, like a session, authenticates admission. Signing out, revoking a start token or allowing it to expire leaves an already authorized run active. Reject new requests using expired credentials. Disclose this at start. Cancel the run, revoke the host grant or disable the owner to stop future work. No durable token reference is kept.

### Trust boundary

Only trusted server packages may supply definitions, fixtures, mappers and pure local handlers. An eligible local ability computes solely from supplied data. No ambient CMS reads, writes, network, hidden model calls or credential access. The host must audit this allowlist. Studio does not sandbox trusted native code. Supply only a minimal actor, validated input and abort signal to registered handlers. Keep server services out of mapping contexts.

## 16 · One path to a live request

### Enter the boundary

**Review each step.** The Worker stops at `waiting_review`. The authenticated route validates an interactive authority through the shared internal path in section 27. Show exact mapped input, instructions, output schema, approved target, Gateway if present, notice, quota implications and the affected run. Confirm with the current mapped input. Compare it to the immutable prepared value on the server. Bind the review to step ID, run ID and revision in addition to the R1 checks.

**Run unattended.** After saving the prepared input, a dedicated durable step calls the host executor. It can request only the current `ready_to_send` step of an admitted run. The executor loads the original consent, current policy and grant. It constructs the provider request itself. It accepts no model, instructions or input from an event. Future input is validated when produced.

### Dispatch once from Studio

1. Verify the correct authority, origin where interactive, actor, permission, guard, plan, model, expiry, input and remaining storage. Reviews for an interactive action must be less than five minutes old. A consumed start consent lasts only for the admitted run’s lifetime.
2. Atomically claim this invocation, reserving unattended capacity in the same transition. A duplicate observes the existing state. A lost claim acknowledgement gives no right to send.
3. Call the existing host quota policy once, if registered, within five seconds. Preserve `playground` for quota attribution only. A separate server-owned authority controls dispatch. Use the invocation ID as the quota run ID. Expose workflow attribution through a separate hook. Quota can veto a budgeted call.
4. Recheck current authority, cancellation, active policy, service revision, model grant, retirement, execution profile and applicable review expiry after quota. Persist a send intent conditionally. Only its acknowledged writer may call the provider. Use the R1 45-second operation deadline including quota. No retry, fallback or automatic repair request.
5. Validate output. Commit result, usage if reported and cursor atomically before signaling continuation. Preserve known refusal, rate-limit, retirement and validation errors. Invalidate a retired grant as in R1. A lost response or uncertain result commit follows section 17.

### Revocation boundary

The store serializes cancellation and policy disable against send intent. If the stop commits first, no call is allowed. EmDash permissions and model settings live in a separate database. Check them again immediately after acknowledged intent, just before invoking the provider. Deny on any known change or failed read. A revocation after that last read can race the in-flight call. It blocks future checks and cannot recall a request.

The private dispatch path described in section 27 preserves R1 public unions and interactive review requirements. Section 29 separates delivery from errors and billing.

## 17 · Replay, interruptions and cancellation

### Cloudflare checkpoints

Use [`step.do`](https://developers.cloudflare.com/workflows/build/workers-api/) for all store reads, transitions and effects. Use stable names derived from a plan position and phase. Branch only on checkpointed control values. A replay loads committed state before new work and never downgrades a cursor. A pure step may recompute before a commit. Match the expected run, cursor and revision when saving a mapped input. Verify it against the admitted input and committed results. A late preparation cannot populate a later step.

Set [retry behavior](https://developers.cloudflare.com/workflows/build/sleeping-and-retrying/) explicitly. Allow up to two retries of transient failures in safe steps, with exponential delay starting at one second. Give safe steps a 15-second wall timeout. Make validation, authorization, policy and guard failures terminal. One zero-retry, 60-second `step.do` owns the **entire** unattended dispatch, from the fresh read and reservation to the result commit. Never pass an acquired claim between checkpoints. Section 27 covers direct restarts at this step.

For reviewed steps, call [`step.waitForEvent`](https://developers.cloudflare.com/workflows/build/events-and-parameters/) with a type such as `resume-draft`. Signal only after a committed result. Treat the event as a hint. Re-read the store after a signal or timeout. Use numbered waits of at most one hour, bounded by the run deadline. An early, duplicate or forged event grants nothing. Bound wake cycles to 32 per waiting step and fail safely on exhaustion.

### Recovery rules

| Interruption | Outcome |
| --- | --- |
| Result stored, wake lost | **Sync run** or the next bounded wake can continue from the committed cursor. Never resend inference. |
| Claim stranded for 90 seconds | Reconcile by invocation ID. A reservation without intent fails closed. Unresolved intent becomes `outcome_unknown`. Never reclaim or refund it. |
| Cancel wins before send intent | Fence the run and prevent dispatch. A later worker or stale confirmation loses its conditional write. |
| Cancel after send intent | Show that usage may be billed. Stop subsequent steps. If unresolved, mark the outcome unknown. Reject late results. |
| Worker fails or disappears | Reconcile instance and row. Fail stalled work conservatively. Only an unstarted record may repeat `ensure` with its existing ID. |

Cancel writes the authoritative stop first, then requests best-effort termination. **Sync run** cannot claim a model step. Studio offers a new run with new consent. It never promises exactly-once billing.

## 18 · Storage, privacy and expiry

### The run store owns the content

Use one dedicated D1 store per reference environment. Use separate summary and payload columns on the same row. Select only summaries for polling and list views. Use conditional updates for changed columns. Use [prepared statements](https://developers.cloudflare.com/d1/worker-api/prepared-statements/) and [primary reads](https://developers.cloudflare.com/d1/best-practices/read-replication/). Check the affected row count. Include the current activation generation in claim predicates. Index owner, creation time and expiry. Keep connection control records separate from run payloads.

Explain before starting that initial text, mapped inputs, intermediate outputs and final results may be stored on Cloudflare even in durable Mock. Store only needed values and identifiers. Never persist credentials, raw review messages or provider envelopes. Keep only the admission identifiers and comparison digests required in section 26. An owner can explicitly delete a terminal result early. Retain a content-free deduplication record until expiry.

The Cloudflare instance receives only an opaque reference. Check it against the instance ID and configured environment. Keep step returns, completion output, wake signals, errors and dashboard-visible identifiers free of user content. Do not copy inputs, model answers or credentials into logs, analytics, URLs or browser persistence. Use private, no-store responses.

### Proposed lifetimes

- Runs expire **24 hours from admission**, including results and pending approvals. A server deadline check blocks content access and new work at expiry even if maintenance is late. Terminate active work. Preserve uncertainty about a possible charge.
- Invoke bounded [scheduled maintenance](https://developers.cloudflare.com/workers/configuration/cron-triggers/) on its own 15-minute cadence, outside existing hourly tasks (section 31). Remove expired payloads, reconcile stale claims, stop orphaned instances and record a content-free heartbeat. Fail closed on durable starts and dispatches if the last complete sweep is over 30 minutes old. Surface a backlog and the last successful sweep.
- Disclose infrastructure retention separately. [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) can retain backups after row deletion. [Workflows storage and billing](https://developers.cloudflare.com/workflows/reference/pricing/) and provider retention have their own policies. Do not promise physical erasure at the deadline.

**Operator responsibility.** Before replacing bindings or restoring a database, stop admission, fence the old store, drain or terminate every instance and stop old executors. Restore into isolation. Rotate the host deployment revision outside the restored data and quarantine all recovered nonterminal records. Re-test before enabling a new generation. Studio cannot protect against an operator restarting old code with an unfenced, rolled-back store. Document this prerequisite and rehearse it before release.

## 19 · Private routes and shared client

Extend [EmDash’s private plugin routes](https://docs.emdashcms.com/plugins/creating-plugins/api-routes/) under `/_emdash/api/plugins/model-studio/workflows/`. Follow the host JSON envelope. Sessions require `X-EmDash-Request: 1` even on reads. Bound API tokens require `admin` scope and the same permissions. Reject unbound tokens. An authenticated confirmation records the owner’s decision. The server cannot prove a physical click.

| Proposed route | Input and response |
| --- | --- |
| GET `catalog`, `connection` | Visible manifests, dependency versions, example names, readiness and safe connection status. |
| POST `describe`, `preview` | Name and version select a definition. Return schemas and examples, or run validated Local or Mock input immediately. |
| POST `review-start`, `start` | Review the current draft with its stable request ID. Confirm the issued admission with the same draft. Return run ID, revision and state. |
| POST `list`, `status`, `detail` | Return paginated summaries, redacted progress or explicitly requested authorized content and typed terminal result. |
| POST `review`, `confirm` | Run, step and revision select immutable prepared input. Confirm with the fresh receipt and current value. Return updated state. |
| POST `cancel`, `sync`, `delete` | Bounded owner actions. No caller-supplied transition, provider parameters or replacement output. |
| POST `test`, `activate`, `disable`, `disconnect` | Require current connection revision, explicit intent and service scope. Activation also requires exact test evidence. |

```ts
import type { brief } from "@example/briefs/studio"
import { bindWorkflow } from "emdash-studio/workflows/client"

const flow = bindWorkflow<typeof brief>("briefs/faq-brief", {
  workflowProtocol: 1, version: "1.0.0"
})
const result = await flow.preview({ text }, { mode: "mock" })
if (result.ok) renderBrief(result.result)
```

The client mirrors these routes. Call `flow.reviewStart(draft, requestId)`, display the review, then invoke `flow.start(review, currentDraft)` from the owner’s confirmation. Reopen with `flow.status(runId)`. Fetch the typed result with `flow.detail(runId)` only on success. At a review wait use `flow.review(runId, stepId, revision)` and `flow.confirm(review, currentInput)`.

Use a separate workflow protocol. Reject incompatible writes before side effects. Enforce `confirmed: true`, server time and exact matching on both confirmation routes. Invalidate on edit, mode, limit, identity or route change, including late responses. A committed duplicate returns authorized state without new effects. Clients never replay a paid request on transport failure.

## 20 · Changes, recovery and diagnostics

### Pin what will execute

Fingerprint normalized workflow name, exact version, ordered step IDs, conditional flags, schemas, fixtures, dependency names, extension and contract versions, workflow protocol and author-supplied logic revision. Use the workflow version as the logic revision. Bump it for mapper, predicate and projection changes. Require corresponding extension version bumps for handler and guard changes.

Pin the host deployment revision, site and environment, runner and store identities, adapter version, activation generation and relevant authority. Live runs pin provider configuration and active authorization separately. Exclude candidate-only edits and test evidence from the durable identity (section 27). Unattended runs pin the host policy and selected ceilings. No metadata discovery during resume.

The deployed host controls the active generation. An uploaded version cannot promote or invalidate it (section 31). Any incompatible code, host, model or policy change stops stale work before the next affected boundary. For content access require the current owner, exact compatible definitions, current permissions, guard checks on every retained mapped input and schema revalidation. When the plan or guard is unavailable or denies access, return only redacted state, times, counters and safe error codes to an otherwise authorized owner. Cancellation, deletion and expiry still work. No owner access after loss of `plugins:manage`. A deployment must drain runs or explicitly invalidate them before replacing the old runtime or store. Never assume Cloudflare pins old code on the host’s behalf.

### Diagnose without exposing content

Use a dedicated `onWorkflowEvent` hook. Allow opaque run and invocation IDs, workflow and step names, versions, mode, authority, status, duration, attempt, safe error code, reservation counters and reported usage. Exclude raw inputs, output, user details, stacks, secrets and exception messages. A reporting failure cannot change execution or trigger another attempt.

| Signal | User action |
| --- | --- |
| `REVIEW_CHANGED` | Inspect the current value and review again if the run is still compatible. |
| `PLAN_CHANGED`, `POLICY_CHANGED` or retired model | Stop. Explain the changed dependency. Start over only with a compatible plan and fresh consent. |
| `BUDGET_EXCEEDED` or `LIMIT_UNSUPPORTED` | Show the rejected limit. Ask the operator to adjust policy or choose a supported profile before a new run. |
| `OUTCOME_UNKNOWN` | Show the reservation and possible charge. Reconcile with provider records before choosing to start again. |

Keep validation paths, quota denials and connection failures distinct. Never offer one-click retries for a potentially billed step.

## 21 · Acceptance · SDK and Playground

Run these checks with synthetic data. All numbered checks in sections 21–23 are proposed release requirements. A test description is not evidence of a pass.

| ID | Evidence needed |
| --- | --- |
| **R2-01** | Install packed Studio and independent examples on a clean Node EmDash host and a clean Worker host. Use public imports only. Blank installs show no examples. Import the core without any Cloudflare runtime. |
| **R2-02** | Compile the section 04 example and a second author’s workflow. Type-check read-only FAQ arrays returned unchanged. Reject mutation, forward access, wrong mapper output and unhandled skips. Startup rejects duplicate IDs, spoofed abilities, disallowed kinds and out-of-bounds plans. |
| **R2-03** | Compare form, JSON, client and both runners with nested defaults including false and zero, omitted fields, unknown keys, oversize payloads, invalid predicates and invalid step or final outputs. Confirm 81,920 input bytes plus 16,384 wrapper bytes. Reject either limit plus one, including escaped multibyte data. No later step executes after failure. |
| **R2-04** | Run the museum fixture to obtain 9 source words, two FAQs and 4 answer words. Verify the short example returns 4, null and 0. Change the text and prove Mock validates the mapped input. Trap provider, quota and binding access in offline modes. |
| **R2-05** | Publish the runner and store conformance cases. An independent memory implementation and the D1 adapter agree on conditional output, transition ordering, accounting, conflict handling, replay and terminal states. |
| **R2-06** | In an independently packaged native plugin, consume a typed final result and exercise durable start, status and owner recovery. Assert that no provider settings, credentials, Worker runtime or server handlers enter its browser bundle. |
| **R2-07** | Exercise the catalog, generated controls, inspector, conditional skip, waiting review, unattended budget, cancellation, missing setup and uncertain outcome. Check desktop, narrow layout, keyboard, screen reader announcements, dark mode, reduced motion and the no-JavaScript message. |

R1 regression coverage includes the existing FAQ client, provider approval, local examples, legacy Studio tools, private HTTP, opt-in MCP and the current site. No workflow appears as an MCP tool.

## 22 · Acceptance · Authority and budget

Use an instrumented provider and a controllable clock. In every negative test assert both the stored outcome and the number of actual provider invocations. A disabled button alone proves nothing.

| ID | Evidence needed |
| --- | --- |
| **R2-08** | Deny missing sessions, missing CSRF headers, unbound or under-scoped tokens, editors, other owners and cross-site IDs. Revoke the owner’s role, disable the user or plugin, or fail a mapped input guard after admission. No disclosure or dispatch after a failed check. Expire a bound starting token and verify the owner grant survives, while new token requests fail. |
| **R2-09** | Review draft A, edit to B and race a late response from A. Try a stale revision, a different step, mismatched authority and the five-minute boundary on both review routes. Neither A nor B reaches a model through that confirmation. |
| **R2-10** | With no host grant, a forged unattended start fails. Repeat for an unlisted workflow version, conditional step, model, adapter, route, guard or policy revision. A reviewed run never promotes itself. Test immediate disable and re-enable without resurrecting a prior grant. |
| **R2-11** | A two-model plan tests exact allowance, one-call overage, one-token overage, min/max profile bounds, numeric overflow and a skipped branch. Check actual outbound token fields for both supported formats. Unsupported limits, hidden retries and missing caps fail before send. |
| **R2-12** | Race one receipt with matching IDs and with two different request IDs. Drop the write acknowledgement. Repeat after early deletion. Race confirmations and workers. Exactly one logical run and at most one Studio dispatch per reached model step. Verify the reservation and unique quota invocation in the same test. |
| **R2-13** | Deny or delay quota. Revoke policy, cancel, change provider configuration or retire the model during that wait. Exercise the documented final-read race and both orderings of the send-intent fence. Check upstream retirement invalidates the correct R1 grant. |
| **R2-14** | Restart directly at dispatch with stale cached preparation and a committed intent. Interrupt before intent, after send and on either side of commit. Require zero or one call. Test all five section 29 outcomes individually. Check invalid output, abort and partial usage. |

Include a positive unattended case where step two uses generated text from step one. Close the browser before the first model step. Verify both inputs, independent debits and final output. A fixture-only pass cannot qualify this path.

## 23 · Acceptance · Cloudflare and distribution

| ID | Evidence needed |
| --- | --- |
| **R2-15** | Prove detection is passive. Missing binding, store, migration, cleanup or host access yields actionable status. A consented test checks round trip, suspension, resume and deletion. Keep R1 usable with failed workflow inspection. Candidate edits preserve A. Promotion or regrant invalidates it. |
| **R2-16** | Run the same definition with [local Wrangler](https://developers.cloudflare.com/workflows/build/local-development/) and a separately authorized, disposable Worker. Establish genuine durable progress across isolated requests. Test lost creation responses, cold resumes, buffered, duplicate and forged events and a dropped wake-up. |
| **R2-17** | On that Worker, run a reviewed model step and an explicitly authorized unattended step through the Studio Workers AI binding. Verify the exact approved route, required output field, attempt ledger, validation and final result. Prove preflight makes no extra inference. Require separate evidence before claiming reviewed REST or Gateway support. |
| **R2-18** | Replace the definition, approval, binding, host policy and deployment revision independently. Older code cannot dispatch after the generation fence. Rehearse the operator cutover, isolated backup restore and stale-store rejection. Verify guard removal, expiry, missed sweeps and isolated candidate uploads. Benchmark concurrent updates, summary polling and cleanup as in section 31. |
| **R2-19** | With canary values, inspect persisted rows, Workflow history, logs, errors, browser storage, events and copied diagnostics. Only authorized displays, intended provider requests and temporary store fields may contain the test content. Prove owner deletion and deadline denial even with cleanup paused. |
| **R2-20** | Run the R1 regression matrix, clean package checks and repository verification on Node 24. Verify both Worker and Node onboarding, existing Worker exports, cron, site pages and local isolation. An upgrade with no workflow services performs no migration, provisioning or paid calls. |

### Evidence boundary

The primary live target is a direct [Workers AI binding](https://developers.cloudflare.com/workers-ai/configuration/bindings/) in a Worker running Cloudflare Workflows. Test fixtures, local emulation and proposals do not establish live behavior. Record separate evidence for each. Live trials require their own approval, test environment and agreed cost limits. No prior release authorization carries forward.

## 24 · Developer trials and release gates

### Measure outcomes

| Trial | Start and finish |
| --- | --- |
| **First workflow · ≤10 minutes** | Begin with a running EmDash installation and compatible Studio package. Install the two example packages, register them, restart and obtain the expected museum result and short-input skip with external access blocked. |
| **Independent integration · <30 minutes** | Give a developer their own native plugin, two registered abilities and the public guide. They create a different workflow, handle a conditional result, run it in Playground and render the typed result in their plugin. No prepared solution or private imports. |
| **Durable setup · <15 minutes** | Begin with a disposable Worker, active R1 model, migrated test store, scheduled maintenance and required bindings already deployed. Detect, test, activate, start a reviewed run, close and return, confirm and inspect the final result. This clock measures Studio setup on a prepared host. |

For each trial record total elapsed time, active developer time, infrastructure and inference wait, prior configuration, help needed, failed attempts, versions and outcome. Use an independent participant without coaching. Report fresh provisioning and deployment separately from the prepared-host clock. Also record the unattended setup path, including policy configuration, deployment, approval and a completed run with the browser closed. All timing targets await measurement.

### Release gates

- Pass R2-01 through R2-20 on the release candidate. Attach reproducible evidence and distinguish controlled, local, live and human results.
- Pass all three timed trials. Publish the setup prerequisites and measured unattended path, including failure recovery and how to stop future calls.
- Verify the [Cloudflare limits](https://developers.cloudflare.com/workflows/reference/limits/) and storage, CPU, wait and cost characteristics of the supported host configuration. Document the tested plan and compatibility range. No implicit free-tier promise.
- Resolve the [R1 distribution and verification gates](../plans/2026-12-26-model-studio-release-1-verification.md) before a public R2 release. R2 design work can proceed in parallel. Do not change the R1 review branch, represent pending tests as passed or attach a release date to this draft.

## 25 · Sequence and decision points

| Milestone | Demonstrable exit |
| --- | --- |
| 1 · Technical decision gate | Prove fresh background authority, one-run admission under contention, immutable per-call limits and the five delivery cases. Re-enter the exact dispatch callback with a prior intent. Exercise recovery without inference. |
| 2 · Portable SDK | Independently package the FAQ brief and execute both paths without network access. Run a second definition through the compiler, harness and alternative runner. Review the new types alongside frozen R1 clients. |
| 3 · Playground and client | Use the same server behavior from Playground and a separate plugin. Inspect every mapped value, fixture and validation failure. Demonstrate stale-response handling and recovery with a controlled durable runner. |
| 4 · Cloudflare Workflows | Wire the Worker entrypoint, D1 store, maintenance and Connections. Pause for a real review, resume from another request and cancel without redispatch. |
| 5 · Unattended AI | Activate a narrow policy, close the browser, complete the budgeted path, revoke the policy and demonstrate hard stops under races, failures and replay. Complete independent SDK review before freezing workflow protocol 1. |
| 6 · Qualification | Run clean installs, live checks with separate authorization, the three timed trials and compatibility tests. Ship guides for host setup, rollback, budget interpretation and incident recovery. |

### Foundation exit criteria

Milestone 1 is a go or stop decision. Resolve all five high-priority risks in sections 26–29 using repeatable local evidence and record unresolved platform assumptions. Require role and settings parity, durable uniqueness, no duplicate sends, exact token fields and accurate failure accounting. The local foundation passed this decision gate. The verification record details its limits. Real Cloudflare qualification stays in milestones 4–6.

Builders can choose internal module boundaries, SQL layout, visual spacing, polling intervals and test tooling within these contracts. Adding a new provider, distribution channel or graph language requires a separate scope decision.

**Baseline.** This draft builds on the [R1 specification](2026-12-26-model-studio-release-1-design.md) and the [R1 platform guide](../../../plugins/emdash-studio/PLATFORM.md) at `c8f6fd2`. It defines proposed behavior. This revision delivers the contracts for foundation work. A public SDK, live qualification and rollout remain separate.

## 26 · Single-use admission and wire limits

### One approval creates at most one run

1. Generate a random UUID once per intended run. `reviewStart(draft, requestId)` authorizes the owner and validates the full draft. Issue a random server `admissionId`. Persist **pending** metadata, server issuance time, a five-minute deadline and a canonical comparison digest. Persist no draft body yet. This is a disclosed metadata write for durable starts only.
2. Include site, environment, origin, owner, protocol, both IDs, normalized input, workflow, plan, runner, mode, authority, processing and storage notices, generation and effective grant and limits in the comparison. Use a unique admission key and a second unique key on site, environment, owner and request ID. Retrying an identical review returns only that same pending receipt. No renewal on replay.
3. `start(review, currentDraft)` sends both bound IDs, explicit confirmation and the current draft. Verify owner, request, payload, active configuration and server time. Generate a run ID. One conditional update of the pending row sets consumption time, run ID, initial snapshot, counters and `starting`. Require unexpired pending status, matching digest, owner, IDs and active generation. Enforce uniqueness of run ID. **No separate receipt consumption and insertion.**
4. On zero changes or uncertain acknowledgement, reread from the primary. Return only the original authorized summary for an exact consumed duplicate, even after the five-minute review window. Never reauthorize from a consumed receipt. Return `START_CONFLICT` for a changed request ID, mismatched draft or a different receipt reusing a request ID. Reject expired pending approvals. Require a new review and ID. Unknown or missing records cannot start anything.

Retain consumed keys for the full 24-hour run lifetime, including after early content deletion. Expire pending metadata on the next sweep. Use the [same key on D1 retries](https://developers.cloudflare.com/d1/best-practices/retry-queries/). Recovery creates an instance only through `ensure` with the existing run ID.

### Confirm every admitted value

Count UTF-8 bytes. Send one compact canonical JSON input object. Bound all other fields, punctuation and wrapper bytes together at 16,384. Enforce raw and canonical envelope limits of 98,304. Never echo the entire review, output schema or instructions. Rehearse the final compact payload before offering review. Count normalized defaults and escaped text. Reject a size overflow with 413 and a safe field path before admission or a paid claim. These smaller input limits apply only to workflows.

## 27 · Authority and replay boundaries

### Keep identity separate from quota

Inside the trusted host, let `DispatchAuthority` be `InteractiveReview | WorkflowGrant` for workflow model calls. These are ephemeral server capabilities. Reject client-serialized grants and ignore all event fields except the opaque reference. A receipt by itself never authorizes an inference.

- **InteractiveReview** requires a fresh, verified receipt for the current owner, run, revision, step, prepared value and effective configuration. A reviewed dispatch executes in one authenticated request.
- **WorkflowGrant** can be minted only inside the background executor, after validating the admitted policy and current actor and winning the persistent claim with its budget debit. Bind to this invocation, step, run, grant generation and reserved limit. Never serialize the capability or accept it as a request argument.

Split [R1 dispatch internals](../../../plugins/emdash-studio/execution.mjs) behind the existing public interfaces. Keep current R1 validation and programmatic paths intact. Share quota, timeout, model and retirement checks, provider invocation and output validation. The quota callback still sees `playground`. That label grants no authority. A normal Playground call without review must still fail.

### One unattended dispatch checkpoint

One dedicated `step.do` callback performs the full section 16 sequence. Read fresh authoritative state, claim and reserve, recheck quota and permission, commit intent, send at most once and persist the result. Return only a non-authorizing status. [Restarting at a selected step](https://developers.cloudflare.com/workflows/build/workers-api/) can reuse earlier outputs. Ignore cached permission, balances and claims. Re-entry with a prior claim can observe or reconcile only. A new send requires a new run. Apply [Cloudflare’s idempotency guidance](https://developers.cloudflare.com/workflows/build/rules-of-workflows/) at every write.

### Three independent identities

1. **Provider configuration** covers source, adapter, destination, route, notice, policy and operator revision. The adapter owns the approved binding. Check it again on resume. A host replacing a logical destination must change its identity or revision, including across cold starts.
2. **Active authorization** covers enabled status, exact active grant ID, selection key, execution profile, tuning, effective eligibility and retirement. Resolve fresh at dispatch. Promotion, revocation or reapproval of the same ID invalidates affected runs.
3. **Candidate state** covers selection, testing and other settings edits. The settings revision still protects writes and R1 reviews. For durable checks compare the first two identities directly. Candidate-only changes must not break a run. A refresh that actually changes active eligibility still stops it.

## 28 · Bounded generation contract

Keep `StudioProvider` unchanged. Unattended execution requires an additional trusted, server-only capability. Only the direct Workers AI binding qualifies initially. Refuse REST, Gateway, hidden retries, fallback routes and adapters without verified output controls.

```ts
interface BoundedGeneration {
  inspect(approved: ApprovedModel): LimitSupport
  prepare(request: ApprovedRequest, reserved: number): PreparedCall
  verify(call: PreparedCall, reserved: number): void
  sendOnce(call: PreparedCall, signal: AbortSignal):
    Promise<DispatchOutcome>
}
```

`ApprovedModel` holds the pinned selection, profile, tuning and service identity. `ApprovedRequest` adds server-derived instructions, schema and validated input. `LimitSupport` is either unsupported or an inclusive integer range with exactly one output field. `PreparedCall` is an opaque single-use value scoped to the executor. The adapter owns its detached request body. Nothing in the public manifest can override it.

### Enforce the actual request

1. Before admission, validate model and profile compatibility. Require a positive safe-integer step limit within the supported range and the approved ceiling. Respect the model maximum and any lower saved tuning. If the approved request already implies a lower default, preserve it as a ceiling. Reject conflicting limits explicitly. Never silently change a reservation.
2. Use a private copy of the approved tuning. Set only its logical `max_tokens` to the exact reserved value. Let the [Workers AI request builder](../../../plugins/emdash-studio/workers-profile.mjs) apply the pinned profile. Preserve schema format, other controls, instructions and reasoning settings. Compare before and after to catch mutations.
3. Before intent and at the final send boundary, verify the **same** body has the profile’s exact field, `max_tokens` or `max_completion_tokens`, equal to the reservation. Check the serialized body, reject custom serializers and accessors, then freeze it. Reject missing, duplicate, wrong, fractional, clamped or inflated values before invocation. No reconstruction after verification.
4. Pass that body once to the approved binding with the existing signal. Capture delivery and usage through section 29. A preflight runs the first three checks with synthetic data and has no send capability.

Test no configured limit, each field format, lower saved limits and a second step with a different reservation using the same immutable approval. Verify the approved request remains identical on subsequent ordinary R1 calls.

## 29 · Delivery and accounting

The current [transport](../../../plugins/emdash-studio/workers-transport.mjs) maps several failures to the same public error. Establish delivery evidence inside the adapter before translating errors. Keep the existing public error vocabulary. An error code never determines delivery on its own.

```ts
type DispatchOutcome =
  | { delivery: "not_sent", error: ProviderError }
  | { delivery: "unknown", error: ProviderError, usage?: Usage }
  | { delivery: "responded", usage?: Usage } & (
      | { ok: true, value: unknown }
      | { ok: false, error: ProviderError }
    )
```

Extract only provider-reported nonnegative safe integer input and output counters from trusted response metadata. Do this before checking refusal, truncation and schema validity. Never read usage from generated content. Keep individual missing counters unknown. A reported zero is meaningful. Do not record raw upstream bodies, exceptions or headers in the journal.

### Five required transport cases

| Observed event | Delivery and terminal state | Accounting |
| --- | --- | --- |
| Connection lost after invocation, no definitive response | `unknown` → `outcome_unknown` | Possible charge. Retain reservation. |
| Complete 2xx response with malformed content | `responded` → `failed`, invalid output | Retain trustworthy usage if available. |
| Complete HTTP 500 | `responded` → `failed`, provider failure | Keep reported usage. No retry. |
| Explicit refusal with usage | `responded` → `failed`, refused | Persist both reported counters. |
| Truncated generation with usage | `responded` → `failed`, incomplete | Persist both reported counters. |

A quota veto, rejected body or a provable abort before invocation is `not_sent`. Keep any existing reservation and record zero actual attempts. A broken response stream or timeout with no definitive response is `unknown`. A complete refusal or length stop differs from a broken transport.

Commit delivery, validated result or sanitized error, usage and next state atomically. If acknowledgement is lost, read by invocation ID. Prefer the stored result. An unresolved send intent with no committed outcome follows the 90-second reconciliation rule. A reply establishes delivery evidence only. Billing remains provider-controlled.

Preserve a retirement reply and usage independently of approval cleanup. Block the affected grant, record any pending revocation and reconcile it against the current generation. Never let an older deployment revoke a replacement grant.

## 30 · What the operator sees

### Before unattended execution

Show one summary above the exact input, instructions, schemas and processing notice. Present the highest possible usage for the selected workflow alongside the authorized ceilings. Require an explicit action. Never infer acceptance from loading an example or returning to a tab.

```text
FAQ brief                                      Unattended

3 steps                                        1 conditional
Maximum AI calls                               1
Maximum requested output tokens                768
Model                                          Approved Workers AI model
Storage                                        Cloudflare D1
Expires                                        In 24 hours

[Cancel]                                       [Authorize and run]
```

### During execution

Show why each step ran, skipped or stopped. Separate compute time, approval wait and total elapsed time. The values below illustrate the presentation. They are synthetic.

```text
Passed    Count source words                     12 ms
          9 words

Passed    Draft two FAQs                         2.8 s
          9 words met the 8-word threshold
          Output tokens    768 reserved · 211 reported

Passed    Count answer words                      9 ms

Completed                                        2.9 s
```

### Recovery actions

| State | Action |
| --- | --- |
| Validation failed | **Edit as new** opens a fresh draft with no inherited approval. |
| Awaiting approval | **Review request** opens the current immutable step input. |
| Wake signal lost | **Sync run** checks progress and may resend a wake signal. |
| Policy changed | **Review configuration** explains which permission changed. |
| Budget exceeded | **Start with an authorized budget** requires fresh approval. |
| Outcome unknown | **Check provider records** shows safe reference IDs and a possible-charge warning. |

Do not offer a generic retry for a potentially billed request. Keep content behind an explicit authorized detail read.

## 31 · Deployment and D1 qualification

### Isolate the test environment

Use a separate Worker, Workflow name and binding, D1 run database, EmDash test database, environment identity and model grant. Test with synthetic data and explicitly authorized quota only. A [Version URL](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/) can use production resources. It cannot establish isolation.

The [deployment checker](../../../scripts/deploy-checked.mjs) uploads a version and checks public pages before promotion. Neither module initialization nor any visit can migrate data, change activation, start work, dispatch, signal or perform cleanup. Require an explicitly trusted environment, origin where applicable and the active deployment generation at every mutation boundary. A mismatch returns inert status. It never invalidates runs owned by the deployed generation.

Use two disposable versions sharing **test** resources to simulate the risk. Hold a waiting run on A. Check B’s preview pages, try its controls and invoke its maintenance and execution adapters. Compare before and after. Require no mutation, no calls and no loss of authority on A. Promote only through an explicit cutover. No automatic activation on version upload.

### Maintenance

The current [Worker](../../../src/worker.ts) already has an [every-minute trigger](../../../wrangler.jsonc). Preserve `super.scheduled` and the hourly tasks. In a separate branch at UTC minutes 00, 15, 30 and 45, schedule workflow maintenance via `waitUntil` on an enabled host. Deduplicate ticks by generation and scheduled quarter hour. Retry failed sweeps safely. Keep cleanup active while disabled until drained. Never move this work into the hourly block.

### Cost and contention

[D1 limits](https://developers.cloudflare.com/d1/platform/limits/) include a 2,000,000-byte row limit and serial execution per database. Bind values in prepared statements. Return explicit summary columns only, with no content decoding on status reads. Avoid rewriting unchanged payloads. Verify query plans use the intended indexes.

Benchmark concurrent transitions plus owner polling and cleanup at 4, 128 and 512 KiB of retained data, with 1, 8 and 32 active clients. Record throughput, p50 and p95 latency, CPU, rows read or written, conflicts, backlog and errors. Check for lost updates and duplicate dispatches. Compare the target plan with [Workflows limits](https://developers.cloudflare.com/workflows/reference/limits/), including the Free plan’s 10 ms CPU allowance per step. Report measured support only. Defer Queues and Durable Objects.
