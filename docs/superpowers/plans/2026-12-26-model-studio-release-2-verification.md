# Model Studio Release 2 foundation evidence

[Draft 2](../specs/2026-12-26-model-studio-release-2-design.md) · [Foundation plan](2026-12-26-model-studio-release-2-foundation.md) · 26 December 2026

The decision here concerns local technical feasibility only. Release qualification requires the full R2-01 through R2-20 matrix, a separate test deployment and independent trials. The public workflow protocol remains provisional.

## Milestone 1 decision

**Proceed to the portable Workflow SDK with provisional contracts.** The five high-priority concerns have local proofs in `scripts/model-studio-r2/`. Keep the public protocol, durable activation and live unattended AI gated. The harness imports unchanged Release 1 internals and uses a fixed server-defined plan. It provides no public entrypoint, production binding or migration.

| Decision | Observed locally | What still needs qualification |
| --- | --- | --- |
| One start per review | A substituted request ID failed. Matching retries returned the same run after acknowledgement loss or content deletion. | Authenticated private routes, real duplicate HTTP delivery and instance creation recovery. |
| Fresh authority | EmDash resolved a current actor, activation and scoped settings. Candidate selection survived. A new active grant, demotion, guard refusal, replaced binding, configuration change, quota timeout or policy change blocked a send. | Host enable, disable and reactivation lifecycle, authenticated reviewed execution and independent environments. |
| Exact limits | Two synthetic calls used the same approved profile. The second consumed the first result. The two debits were 640 and 384, totaling 1,024 requested output tokens. Simulated counter loss stopped the second call. Both token field formats passed adapter tests. | The real direct binding, deployed profile compatibility and single upstream attempt. No monetary guarantee. |
| Failure accounting | The run ledger distinguished all five transport cases. A refusal or truncation kept measured usage, including zero. A model retirement invalidated the current synthetic approval. | Deployed error envelopes, provider-reported usage and incident reconciliation. |
| Replay boundary | A Miniflare Workflow used a local service binding to invoke the Node executor. Restarting at dispatch reused the earlier UUID and entered dispatch twice. Exactly one quota check and one synthetic call occurred. A mismatched instance ID never reached the executor. | Run the actual executor in a deployed Worker and exercise restarts, cold resume and cutover on isolated resources. |

A missing result and a missing acknowledgement had different outcomes. After losing the result before commit, the emulator retained a single 640-token reservation and send intent. Advancing the test clock by 90,001 ms produced `outcome_unknown`. Dropping the acknowledgement after a successful result commit preserved the result and advanced the cursor once. The same operation never sent again. Cancellation after intent may still represent a charge.

### Reproduce the gate

Use the pinned repository dependencies and Node 24 from the repository root. The emulator uses ephemeral databases, a local service callback and disabled outbound networking. The recording binding produces synthetic responses. The scripts do not use site content or credentials.

```bash
node --test scripts/model-studio-r2/*.test.mjs
node scripts/model-studio-r2/benchmark.mjs
node --test plugins/emdash-studio/tests/*.test.mjs
pnpm typecheck
pnpm test
pnpm build
git diff --check 8f2311d..HEAD
```

The foundation suite passed **51 of 51**. The separate Studio suite passed **238 of 238**. The repository passed **413 of 413**, typecheck with zero diagnostics, the build and the whitespace check. The suites use separate test selections. Vite repeated the pre-existing warning about minified chunks above 500 kB.

## Review findings and disposition

| Finding | Reproduced or verified against Release 1 | Draft 2 requirement |
| --- | --- | --- |
| 1 · Admission | Calling the interactive dispatch service twice with the same valid receipt invoked a synthetic provider twice. | Sections 12, 19 and 26. Bind both IDs at review. Consume a pending row and create the run in one conditional write. R2-12 covers mismatched IDs and acknowledgement loss. |
| 2 · Authority | A missing Playground review returned `REVIEW_CHANGED` with zero calls. | Sections 16 and 27. Create a server-only grant from a winning claim. Quota attribution cannot confer authority. Preserve R1 behavior. |
| 3 · Output cap | The request builder omitted a token field with no tuning or default. Explicit 1,024 and 640 limits appeared on both supported field names. | Sections 14 and 28. Verify the emitted body immediately before sending. Reject conflicting limits. R2-11 covers both formats. |
| 4 · Delivery | Lost connection, malformed 2xx and HTTP 500 each became `PROVIDER_FAILED`. Refusal and truncation discarded usage. | Section 29 defines five distinct evidence cases for R2-14. Extract trusted counters before completion handling. |
| 5 · Replay | A two-step Miniflare Workflow using the [restart API](https://developers.cloudflare.com/workflows/build/workers-api/) at step two kept step one’s UUID and changed step two’s UUID with zero configured retries. | Sections 17 and 27. A single callback owns the fresh claim through commit. R2-14 restarts at dispatch with previously saved intent. |
| 6 · Read-only output | TypeScript 6.0.3 returned TS2322 for a read-only FAQ array assigned to mutable schema input. The complete section 04 example body compiled against provisional declarations and the actual FAQ type. Negative samples rejected mutation, a forward reference, a missed skip and a wrong input. | Section 05 and R2-02. Accept compatible read-only returns, then clone, parse and detach. |
| 7 · Inspection | Adding a `workflows` service to an otherwise healthy provider report made the provider unavailable. | Section 09 and R2-15. Inspect infrastructure independently and combine reports in the UI. |
| 8 · Candidate selection | Selecting a second candidate preserved the active grant but changed the settings revision. R1 recheck failed. | Sections 20 and 27. Compare service and active grant separately. Preserve R1’s interactive recheck. |
| 9 · Envelope | An input of 98,304 bytes required 98,331 bytes with only `input` and `confirmed`. Escaped multibyte input with the revised allowance fit the envelope. | Sections 05 and 26. Require ≤81,920 bytes per workflow input, ≤16,384 bytes of wrapper and ≤98,304 bytes in total. R2-03 checks one byte over. |

## Baseline

Checked against `8f2311d` with Node 24.24.0, pnpm 11.9.0, EmDash 1.8.0, TypeScript 6.0.3 and Wrangler 4.173.1. No provider credentials, shared database, deployment or live inference were used.

- `node --test plugins/emdash-studio/tests/*.test.mjs` passed 238 tests. `pnpm test` passed 413 repository tests. Counts are separate.
- `pnpm typecheck` reported zero errors, warnings and hints. `pnpm build` completed.
- On a new disposable SQLite database, the EmDash migration executor applied 101 migrations with zero pending. Fresh settings access resolved an approved synthetic model. The auth adapter reflected a disabled account. A fresh database had no Studio activation row.
- A local Miniflare D1 binding accepted 4,096, 131,072 and 524,288 bytes through prepared statements. This verifies parameter handling only.
- The local Workflows probe used Miniflare 5.20261208.1 via Wrangler, isolated storage and no outgoing network. Restarting from `second` reused the checkpoint from `first` while re-executing `second`. The probe had no provider access. This establishes local replay behavior separately from application-level claim safety.
- The specification has 31 sections and 20 acceptance checks. Its TypeScript examples parsed, its additive binding fragment matched the installed Wrangler schema, and its repository references resolved. PDF navigation passed. The standalone HTML passed layout and navigation checks in Chromium and WebKit at 320, 375, 768 and 1280 CSS pixels.

## Isolated D1 baseline

A disposable indexed table in the local D1 emulator held a payload, integer counter and expiry per client. Each client completed five rounds of one conditional counter update followed by one summary-only read. One expired row was deleted per round alongside those operations. Each of the nine scenarios verified the final counter totals, unchanged payload lengths and cleanup count. The expiry query plan used the covering index. Across the matrix 615 updates, 615 reads and 45 deletions completed with no lost counters.

| Payload | Clients | Successful cycles | Update p50 / p95 (ms) | Read p50 / p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| 4 KiB | 1 | 5 | 32.48 / 37.30 | 13.92 / 15.14 |
| 4 KiB | 8 | 40 | 113.14 / 128.14 | 58.25 / 96.88 |
| 4 KiB | 32 | 160 | 376.76 / 400.09 | 180.45 / 309.63 |
| 128 KiB | 1 | 5 | 25.56 / 27.31 | 11.19 / 14.75 |
| 128 KiB | 8 | 40 | 98.28 / 121.36 | 44.30 / 78.11 |
| 128 KiB | 32 | 160 | 351.92 / 396.46 | 163.56 / 290.02 |
| 512 KiB | 1 | 5 | 24.81 / 25.90 | 9.34 / 10.37 |
| 512 KiB | 8 | 40 | 102.67 / 138.57 | 44.85 / 75.55 |
| 512 KiB | 32 | 160 | 347.40 / 450.20 | 158.68 / 273.59 |

One local sample per configuration. Nearest-rank timings include the local Node-to-emulator bridge. Payloads were inserted once per client and only summary columns changed. This baseline cannot establish latency or CPU limits for deployed D1, full workflow transitions, snapshot replacement or live inference. R2-18 remains open.

## Foundation store under contention

The second probe uses the foundation store and its conditional SQL at `13bf5ab`, after the review fixes. Each scenario ran three rounds. Per active client it loaded a prepared run, raced two claims, committed intent, rechecked ownership and persisted one synthetic result. Two summary polls ran concurrently, one on the active run and one on an existing terminal result. Each round also swept an expired result. Fixture insertion and verification are outside the timer.

**369 committed transitions, 369 rejected duplicate claims, 738 summary polls, 27 expired rows removed.** Every final cursor, reservation and saved value matched. No lost updates, unexpected conflicts, errors or expired backlog. The query plans used the expiry index and the unique run ID index. The probe measured storage operations alone. Provider call counts come from the separate executor tests.

| KiB | Clients | Completed | Runs/s | Transition ms | Poll ms | Sweep ms | Node CPU ms | Rows read / written |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4 | 1 | 3 | 4.18 | 235.9 / 256.2 | 104.3 / 126.5 | 83.0 / 95.4 | 435.8 | 60 / 12 |
| 4 | 8 | 24 | 5.37 | 1327.7 / 1623.4 | 461.1 / 546.8 | 273.5 / 481.4 | 2473.0 | 354 / 75 |
| 4 | 32 | 96 | 5.54 | 4737.0 / 6955.8 | 1439.9 / 2221.2 | 736.3 / 1262.3 | 8484.7 | 1362 / 291 |
| 128 | 1 | 3 | 4.70 | 209.4 / 228.2 | 70.2 / 95.5 | 58.8 / 63.4 | 251.8 | 60 / 12 |
| 128 | 8 | 24 | 5.31 | 1361.3 / 1589.1 | 397.3 / 436.2 | 333.4 / 376.2 | 1909.3 | 354 / 75 |
| 128 | 32 | 96 | 6.02 | 4691.0 / 5276.5 | 1403.6 / 2134.9 | 676.2 / 720.1 | 7232.8 | 1362 / 291 |
| 512 | 1 | 3 | 3.97 | 262.5 / 266.3 | 87.1 / 113.8 | 75.7 / 91.0 | 342.6 | 60 / 12 |
| 512 | 8 | 24 | 4.35 | 1684.1 / 1818.8 | 389.9 / 502.8 | 169.3 / 296.1 | 2304.6 | 354 / 75 |
| 512 | 32 | 96 | 4.39 | 6361.8 / 7045.8 | 1164.1 / 1634.0 | 493.4 / 496.3 | 9250.7 | 1362 / 291 |

Latencies are nearest-rank p50 / p95. KiB is the retained size for polling and cleanup. The active snapshot starts at 4, 128 or 447 KiB to reserve 64 KiB for output and 1 KiB for metadata in the largest case. Values were bound through prepared statements. The measurements include local process communication. The reported CPU is aggregate Node process time for each scenario. Row counts are emulator metadata. The probe uses the same unique-key reads with `all()` to collect those counters.

At 32 clients with 512 KiB retained, transition p95 was 7.05 seconds and poll p95 was 1.63 seconds. Earlier transition samples reached 5.28 and 5.68 seconds. The final matrix reproduced every count from the earlier run at `d8e72cf`. Shared machine load was uncontrolled and each scenario measured just three sweeps. These timings cannot establish a performance regression or production capacity. Measure actual Worker CPU, deployed database queueing, storage costs and end-to-end latency before choosing polling defaults or claiming plan compatibility.

## Independent review and follow-up

At `2a03749` an independent reviewer ran all 41 initial checks and found cases outside that suite. The implementation pass reproduced each issue before correcting it. Ten additional regression tests passed in the final 51-test suite. The reviewer did not rerun the fixes, the full performance matrix or the repository suites.

| Concern | What the new local checks establish |
| --- | --- |
| Stale preparation | A late mapper result cannot move to the next position. The expected run, cursor and revision must match. The fixed two-step plan checks the admitted input and prior committed result at preparation and dispatch. |
| Serialized body | Both token field formats reject hidden serialization hooks, accessors and changes to nested data. Compare against the original wire body and freeze the verified request for the single call. |
| Destination | A replacement binding before dispatch or during quota cannot inherit the grant. Check the adapter’s binding, method, destination, version and revision. On cold hosts, operators must still declare changes to the logical destination. |
| Retirement | A complete 410 with usage remains a received failure even when EmDash revocation fails. The run records pending cleanup. D1 blocks the exact grant. Losing the active generation before recording the retirement prevents the old executor from revoking the current grant. |
| Wake isolation | A local Workflow entered a wait. The harness simulated the reviewed result commit in D1. A preview generation, wrong owner and wrong step emitted no event. One authorized, content-free event resumed the instance, which read the committed cursor. The test observes the local checkpoint because Miniflare can report `running` during the wait. |
| Passive inspection | A rejected asynchronous inspector produced `unknown` without an unhandled rejection or exposing its private diagnostic. |
| Wire limits | Both identifiers must be UUIDs. The compact confirmation must fit before admission. An 81,920-byte normalized input passed with its metadata. An oversized request ID, wrapper or unexpected confirmation field failed. |
| Current owner | Disabling the EmDash owner between review and confirmation prevented creation of a pinned run. Each later protected action requires another fresh read. |

This is a local demonstration of the contracts. The recording binding uses a trusted synthetic adapter. A live service may still charge an in-flight call. Separate databases do not provide a shared transaction. A revocation that arrives after the final successful authority check cannot recall that request. The production host needs reconciliation for pending revocations and independent monitoring of its activation and maintenance state.

## Qualification still required

Prove the real Workflows restart, production binding request and isolated version cutover on independently authorized test resources. Never use a production Version URL as an isolated test site. Verify the separate quarter-hour maintenance cadence, no writes during public preview checks, bounded execution under the chosen Workers plan, the final package, the Playground and the three human trials. Retain the existing [R1 release gates](2026-12-26-model-studio-release-1-verification.md).
