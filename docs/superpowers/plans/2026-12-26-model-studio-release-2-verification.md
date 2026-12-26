# Model Studio Release 2 foundation evidence

[Draft 2](../specs/2026-12-26-model-studio-release-2-design.md) · [Foundation plan](2026-12-26-model-studio-release-2-foundation.md) · 26 December 2026

The decision here concerns local technical feasibility only. Release qualification requires the full R2-01 through R2-20 matrix, a separate test deployment and independent trials. The public workflow protocol remains provisional.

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

## Qualification still required

Prove the real Workflows restart, production binding request and isolated version cutover on independently authorized test resources. Never use a production Version URL as an isolated test site. Verify the separate quarter-hour maintenance cadence, no writes during public preview checks, bounded execution under the chosen Workers plan, the final package, the Playground and the three human trials. Retain the existing [R1 release gates](2026-12-26-model-studio-release-1-verification.md).
