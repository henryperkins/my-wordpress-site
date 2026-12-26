# Model Studio Release 2 implementation plan

> **For agentic workers:** Use superpowers:executing-plans or superpowers:subagent-driven-development to implement each task. Keep checks reproducible.

**Goal** — Build the Workflow SDK, Playground and durable execution, then qualify a private test Worker.

**Architecture** — The portable evaluator supplies a single boundary at a time. Private EmDash handlers and a Cloudflare entrypoint share the compiled plan and enforce current authorization through conditional D1 transitions. Only a claimed, acknowledged invocation may send inference.

**Tech stack** — Node 24, pnpm 11.9.0, EmDash 1.8, Zod 4, React, D1, Workers AI and Workflows.

**Spec** — [Release 2, draft 2](../specs/2026-12-26-model-studio-release-2-design.md). [Foundation evidence](2026-12-26-model-studio-release-2-verification.md) covers milestone 1.

## Global Constraints

- Preserve R1 exports, provider protocol and route checks. Package paths below start at `plugins/emdash-studio/` unless prefixed by `scripts/` or `docs/`.
- Keep definitions at 1–12 steps, up to 3 model steps. Enforce 81,920 input bytes, 16,384 wrapper, 98,304 wire, 65,536 output and 524,288 retained bytes.
- Owner only with `plugins:manage` and dependency permissions. Five-minute reviews, 24-hour runs, 90-second claim recovery, 15-minute maintenance, 30-minute heartbeat.
- Separate test databases, version, Workflow, Worker, credentials, synthetic owner and model approval. No production bindings or publishing. Direct Workers AI only, six synthetic calls maximum, each ≤768 requested output tokens, no Gateway, retries or fallback.

## Review Focus

- A mapper returns a nested read-only FAQ array unchanged. The next value must be detached.
- An edited draft discards a late receipt, including an edit back to the same text.
- A lost admission acknowledgement followed by early deletion still consumes exactly one approval.
- A candidate edit leaves the active grant usable. Promotion or a stale authority stops dispatch.
- A stale Worker with access to test resources cannot change the active generation or dispatch.

### Task 1: Portable composition and examples

**Files** — `workflows.mjs`, `workflows.d.mts`, `workflow-evaluator.mjs`, `workflow-testing.mjs` and declarations, `examples/{writing-tools,briefs}/studio.*`, `package.json` and `tests/workflow-sdk.test.mjs`.

**Interfaces** — `defineWorkflow(header).step().when().finish()`, `compileWorkflows({extensions, workflows})` returns a plan map, `evaluateBoundary(plan, snapshot, options)` returns one validated journal entry, prepared input or projection. `runWorkflow(plan, input, options)` returns a detached trace with a typed result or error.

- [ ] Pin the museum and skip results, frozen inputs, detached readonly projection, strict schemas, mode eligibility, exact bounds, registration and type failures in sections 4–7 and R2-02–04.
- [ ] Run `node --test plugins/emdash-studio/tests/workflow-sdk.test.mjs` and see the missing behavior.
- [ ] Implement explicit identity allowlists, pure evaluation with injected guard, abort and clock, harness and independent example.
- [ ] Rerun the test and type fixtures. Expect both examples and negative checks to pass.
- [ ] Commit the portable SDK.

### Task 2: Private API and client

**Files** — `sdk-routes.mjs`, `platform.d.mts`, `workflow-routes.mjs`, `workflow-client.mjs` and declarations, `examples/briefs/admin.tsx`, `tests/workflow-api.test.mjs`.

**Interfaces** — Task 1 plans feed `workflowRoutes(services, privateHandler)`. The optional durable factory supplies `handle(action, ctx, body, plans)`. `bindWorkflow(name, identity)` and `workflowRequest` use workflow protocol 1.

- [ ] Test blank host, permission failures, envelope limits, offline traps, stale review races including A→B→A, compact confirmation and duplicate recovery.
- [ ] Run `node --test plugins/emdash-studio/tests/workflow-api.test.mjs` and confirm failure.
- [ ] Implement strict private routes from section 19, version checks, in-memory invalidation and a typed independent consumer.
- [ ] Rerun the command and verify no workflow MCP registration or server code in browser bundles.
- [ ] Commit the API and client.

### Task 3: Conditional run storage

**Files** — `workflow-store.mjs`, `migrations/0001_studio_runs.sql`, `workflow-testing.mjs`, `examples/memory-workflows.mjs`, `tests/workflow-store.test.mjs`.

**Interfaces** — `createRunStore(db, host)` supplies primary reads, pending review, atomic admission, conditional transitions, owner pages, deletion, activation, expiry and sweeps. The conformance harness compares independent memory and D1 adapters.

- [ ] Assert admission conflict on changed IDs, lost acknowledgements, tombstones, claim ordering, intent fencing, unknown outcomes and stale Worker behavior.
- [ ] Run `node --test plugins/emdash-studio/tests/workflow-store.test.mjs` and confirm failure.
- [ ] Implement sections 12, 18, 26 and 31 with unique keys, separate summary and payload columns and prepared conditional writes.
- [ ] Rerun with both stores and confirm summary reads omit payloads.
- [ ] Commit the migration and storage contract.

### Task 4: Reviewed and bounded execution

**Files** — `workflow-engine.mjs`, `workflow-policy.mjs`, `workflow-dispatch.mjs`, `workflow-generation.mjs`, `execution.mjs`, `cloudflare.mjs`, `tests/workflow-engine.test.mjs`.

**Interfaces** — `createWorkflowEngine({plans, services, host, store, runner, ...})` supplies the task 2 handler plus `advance` and `dispatch` to the durable runner. Uses task 1 boundaries, task 3 conditional claims and active R1 settings.

- [ ] Test R2-08–14, including two model steps, candidate changes versus promotion, unknown delivery, quota veto, expiry, duplicate confirmations, generation and replay.
- [ ] Run `node --test plugins/emdash-studio/tests/workflow-engine.test.mjs` and confirm failure.
- [ ] Implement server-owned authority, workflow grants, compact receipts, atomic reservations and one bounded request through shared R1 checks. Carry trusted usage through all outcomes.
- [ ] Rerun with the foundation proof suite. Verify actual send counts and persisted outcomes.
- [ ] Commit execution and authority.

### Task 5: Workflows and Connections

**Files** — `cloudflare-workflows.mjs` and declarations, `workflow-connections.mjs`, `tests/workflow-cloudflare.test.mjs`, `scripts/model-studio-r2/qa/`.

**Interfaces** — `createCloudflareRunner({env, host})`, `runStudioWorkflow({event, step, env, catalog, host})` and `maintainStudioRuns({env, host})` drive tasks 3–4 with opaque checkpoints.

- [ ] Pin passive inspection, durable probe, activation, maintenance deduplication, wake loss, replay and inert candidates.
- [ ] Run `node --test plugins/emdash-studio/tests/workflow-cloudflare.test.mjs` and see failures.
- [ ] Implement the binding adapter, current EmDash owner reads, bounded wait loop, deployment fence, controls, sweep and scoped diagnostics.
- [ ] Exercise local Workflows and D1. Verify content-free checkpoints and at most one inference per claim.
- [ ] Commit the Cloudflare adapter.

### Task 6: Workflow Playground

**Files** — `platform-admin.jsx`, `workflow-playground.jsx`, `workflow-connection.jsx`, `platform-admin.css` and `scripts/model-studio-r2/qa/browser.mjs`.

**Interfaces** — The platform shell opens the task 2 client and task 5 controls. Render trace, budget, recovery and approval from authorized detail reads.

- [ ] Add browser assertions for R2-07 and R2-09 including late responses and terminal polling.
- [ ] Run the browser check against a populated local test host and verify the absent controls.
- [ ] Implement sections 8–9 and 30 with generated fields, inert details, consent, cancellation and accessible polling.
- [ ] Repeat at narrow and desktop widths, light, dark, reduced motion, keyboard and script-disabled.
- [ ] Commit the Playground.

### Task 7: Isolated qualification and handoff

**Files** — `scripts/model-studio-r2/qa/`, `WORKFLOWS.md`, `docs/superpowers/plans/2026-12-26-model-studio-release-2-qualification.md`.

**Interfaces** — Exercise the packed task 1–6 exports from a clean host. Keep the temporary Wrangler configuration and test secrets outside the repository.

- [ ] Test that the deployment rejects production identifiers, missing isolation, unsigned actions and synthetic quota overrun.
- [ ] Verify those failures locally, then implement private QA hosting, setup and clean install checks.
- [ ] Run `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:browser:seeded` and the package and foundation suites. Resolve regressions.
- [ ] Deploy the isolated Worker. Exercise offline controls, durability, live review, unattended completion, privacy, recovery, benchmarks, version isolation and revocation with bounded synthetic data.
- [ ] Record R2-01–20 evidence, timing limits, remaining gates and operator recovery steps. Commit the qualification record without credentials.

## Release boundary

Review the branch against the specification and repeat affected checks after fixes. Keep the separate deployment gated and the SDK provisional until independent trials and public release requirements are met.
