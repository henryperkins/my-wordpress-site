# Model Studio Release 1 implementation plan

> Use the executing-plans workflow for inline implementation. Track each independently testable step below.

**Goal** — Connect AI once. Build capabilities anywhere in EmDash.

**Architecture** — Keep the portable contracts, schema compiler and execution rules independent of the host. Put authentication, route registration and versioned settings in the EmDash adapter. Confine bindings, model metadata and HTTP transport to the Cloudflare adapter. Preserve the full Lakefront plugin.

**Stack** — ESM, TypeScript declarations, Zod 4.6.7, EmDash 1.8, Astro 7.4.14, React, Node 24, pnpm 11.9.0 and Playwright.

**Specification** — [Model Studio Release 1](../specs/2026-12-26-model-studio-release-1-design.md). All module and test paths below are relative to `plugins/emdash-studio/` unless explicitly rooted at the repository. Run commands from the repository root.

## Global constraints

- Keep platform and full installations under one plugin ID. Never enable a new tool, generation service or provider automatically.
- Local and fixture calls make no provider requests. Require a bound actor, per-surface permission, explicit review for interactive external calls and validated output. Keep server credentials out of client imports and responses.
- Preserve existing CMS records, the `workers-ai` settings key, legacy registrations and Lakefront's local binding isolation. Keep the existing dependencies and peer constraints.
- Start each task with its failing test. Check the reported failure, implement the smallest complete change, rerun the focused suite, then commit only the paths named for the task. Record actual evidence separately from pending release gates.
- The owner authorized pushing the feature branch. Keep `main`, published packages and deployed infrastructure unchanged. Local implementation uses controlled transports. After the SDK review the owner permits up to three synthetic inference attempts across REST, a real binding and the existing `default` Gateway. Keep operator settings and credentials unchanged. Record actual coverage in the [verification record](2026-12-26-model-studio-release-1-verification.md).

## Review focus

1. A late response from connection A must never populate connection B's cache or revoke B's approvals.
2. Cold starts must preserve the tested request without silently fetching fresh capabilities or inferring defaults.
3. A retirement during a quota wait or between review and execution must stop the request.
4. Editing a draft twice or switching accounts cannot resurrect an old confirmation.
5. A missing inspector must be distinguishable from a malformed report, with no diagnostic data leakage.

## Milestone 1 · Foundation

### Task 1: Catalog ownership and scheduled retirement

**Files** — `ai-binding.mjs`, `ai-catalog.mjs`, `ai-compat.mjs`, `generate.mjs`, `assistant.mjs`, `ai-settings.mjs` and `tests/catalog-lifecycle.test.mjs`.

**Interfaces** — Keep `catalogService()(ai, refresh?)`, `inspectModel(ai, listing, name)` and `requestProfile(ai, options)`. Store optional `retiresAt` in epoch milliseconds. Remove cached state on any source or identity change.

- [x] Demonstrate stale model IDs and schema controls with two binding objects. Exercise a failed refresh, A → B → A, delayed A, a revised connection and unlisted schema lookup.
- [x] Use a controlled clock immediately before and at retirement. Assert zero calls after cutoff even for a cached explicit profile.
- [x] Scope row metadata and schema caches to the connection that supplied them. Reject a retired row again after asynchronous inspection.
- [x] Run `node --test plugins/emdash-studio/tests/catalog-lifecycle.test.mjs`. Expect no cross-connection reuse, with caching preserved for the same source. Commit the catalog fix.

### Task 2: Public SDK and fixture harness

**Files** — `sdk.mjs`, `sdk.d.mts`, `sdk-schema.mjs`, `testing.mjs`, `testing.d.mts`, `package.json`, `registry.mjs`, `tests/sdk.test.mjs` and typed fixtures.

**Interfaces** — `defineAbility`, `defineModelAbility`, `defineExtension`, `createTestStudio` and the service contracts in sections 18, 19, 33 and 34.

- [x] Exercise nested defaults, omission, false, zero and strict keys against the actual Zod and MCP serializers. Reject duplicate IDs, unsupported schemas, invalid examples and unstable defaults.
- [x] Compile separate input, output and wire views. Apply defaults inside the executor. Check actor, explicit grants, guard and output on local and simulated runs.
- [x] Run `node --test plugins/emdash-studio/tests/sdk.test.mjs` and typecheck the public examples. Expect a four-word result and no adapter access. Commit the SDK.

### Task 3: Host integration and private routes

**Files** — `platform.mjs`, `platform.d.mts`, `sdk-routes.mjs`, `registry.mjs`, `index.mjs`, `index.d.mts`, `package.json` and `tests/platform.test.mjs`.

**Interfaces** — `studioPlatform(options)` and `createStudio(options, services)` compile private routes and opt-in MCP tools. Full mode accepts `services.sdk`.

- [x] Test two installations, a bound actor with the wrong permission, an opted-in tool, a locked catalog entry, invalid input and a collision with a legacy registration.
- [x] Register routes and tools once per plugin instance. Keep legacy discovery and outputs compatible. Run `node --test plugins/emdash-studio/tests/platform.test.mjs` and expect matching local, HTTP and MCP results. Commit the platform adapter.

## Milestone 2 · Developer experience

### Task 4: Connection inspection and approval state

**Files** — `connections.mjs`, `model-policy.mjs`, `sdk-routes.mjs`, `tests/connections.test.mjs`.

**Interfaces** — `inspectConnection()` returns `ConnectionInspection`. Admin routes inspect, enable, discover, review a test, test, activate, disable and disconnect. Use compare-and-set on a separate versioned SDK key.

- [x] Test missing, unsupported and malformed inspection plus a hostile diagnostic string. Assert zero network access on inspection and server-side denial for Editors.
- [x] Test a cold runtime using only serialized settings, changed tuning or profile, expired test, stale save and revoked approval. Compare synthetic and live dispatch inputs without catalog lookups.
- [x] Apply canonical identity and bounded JSON profile validation. Preserve independent approval and candidate state. Recheck retirement before dispatch and invalidate only matching approval on upstream retirement.
- [x] Run `node --test plugins/emdash-studio/tests/connections.test.mjs`. Expect no credential disclosure, stale activation or surprise fallback. Commit the connection lifecycle.

### Task 5: Playground, reviewed execution and diagnostics

**Files** — `sdk-routes.mjs`, `execution.mjs`, `platform-admin.jsx`, `platform-admin.css`, `admin.jsx`, `package.json` and `tests/playground.test.mjs`.

**Interfaces** — Per-ability Playground detail, review and run routes with the section 13 mode bodies. Reuse activation settings, input guards and the shared executor for all surfaces.

- [x] Fail closed on forged modes, stale or expired review, invalid JSON, aborted request, delayed quota, timeout and invalid output. Verify zero provider requests for fixtures.
- [x] Implement the four modes and the three setup views, generated controls, JSON editing, current connection status and failure recovery. Reuse section 16's review rules.
- [x] Run `node --test plugins/emdash-studio/tests/playground.test.mjs`. Exercise browser flows with synthetic providers, including keyboard and mobile. Expect one dispatch only for an authorized confirmation. Commit the admin flow.

## Milestone 3 · Shared platform

### Task 6: Independent client, example and provider conformance

**Files** — `client.mjs`, `client.d.mts`, `testing.mjs`, `testing.d.mts`, `examples/`, `tests/client.test.mjs`, `tests/conformance.test.mjs` and `package.json`.

**Interfaces** — `bindAbility(name, versions)` exposes `review(input)`, `invalidate()` and `runReviewed(review, currentInput)`. `runProviderConformance(makeCase)` exercises third-party adapters without importing Cloudflare.

- [x] Test A → B → A, late review, double submission, stale user or version, nested edits and no programmatic fallback. Ensure the external FAQ consumer uses a type-only reference.
- [x] Run an independently authored fake through the public suite, including malformed output, absent usage, each normalized error, profile identity, cancellation and refusal.
- [x] Run `node --test plugins/emdash-studio/tests/{client,conformance}.test.mjs` and build the separate example. Expect only public imports and no browser provider code. Commit the consumer and record the internal freeze decision against section 31.

## Milestone 4 · Cloudflare

### Task 7: Production adapters under controlled transport

**Files** — `cloudflare.mjs`, `cloudflare.d.mts`, `ai-compat.mjs`, `ai-catalog.mjs`, `package.json` and `tests/cloudflare.test.mjs`.

**Interfaces** — `createWorkersAI(options)` returns `provider` and `inspectConnection`. Support an explicit binding or direct REST. Gateway applies only to a binding.

- [x] Test named and direct schema bodies, both token field names, ranges, defaults and reasoning after JSON round-trip. Capture requests before and after destroying the provider. Forbid schema calls in the second instance.
- [x] Exercise required Gateway, REST redirects, invalid envelopes, one attempt, scheduled retirement and 410/5028. Confirm a late error for A leaves B active.
- [x] Run `node --test plugins/emdash-studio/tests/cloudflare.test.mjs`. Expect identical request construction across cold starts. Commit the adapter. Only an authorized live R1-11 trial can establish production compatibility.

## Milestone 5 · Distribution

### Task 8: Package and regression evidence

**Files** — `package.json`, `README.md`, `tests/`, `examples/` and a repository-level verification record under `docs/superpowers/plans/`.

**Interfaces** — One tarball with all documented subpaths, declarations, browser assets and separate example packages.

- [x] Install in disposable consumers. Exercise public imports and admin entrypoints without Lakefront aliases. Inspect packed files and check the compiled browser bundle.
- [x] Run `pnpm typecheck`, `pnpm test`, `node --test plugins/emdash-studio/tests/*.test.mjs` and `pnpm build` on Node 24. Run browser checks against populated disposable data. Expect no legacy regressions.
- [x] Record R1-01–27 with evidence and explicit gaps. Keep real user trials separate from smoke tests. For R1-27 capture total, active and wait time with deployment and inference split out. Commit verification notes and release instructions.

## Milestone 6 · Conditional decisions

Defer Markdown unless R1-09 proves image controls on both authorized transports. Keep Actions experimental unless R1-17 succeeds on the named external version. Neither adds a release requirement. Publishing a package, merging to `main` and deploying each need a separate decision.
