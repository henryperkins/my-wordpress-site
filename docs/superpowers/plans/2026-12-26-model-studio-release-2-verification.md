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
| 5 · Replay | Cloudflare’s [restart API](https://developers.cloudflare.com/workflows/build/workers-api/) can reuse earlier cached results. | Sections 17 and 27. A single callback owns the fresh claim through commit. R2-14 restarts at dispatch with previously saved intent. |
| 6 · Read-only output | TypeScript 6.0.3 returned TS2322 for a read-only FAQ array assigned to mutable schema input. The read-only-compatible target compiled and rejected mutation. | Section 05 and R2-02. Accept compatible read-only returns, then clone, parse and detach. |
| 7 · Inspection | Adding a `workflows` service to an otherwise healthy provider report made the provider unavailable. | Section 09 and R2-15. Inspect infrastructure independently and combine reports in the UI. |
| 8 · Candidate selection | Selecting a second candidate preserved the active grant but changed the settings revision. R1 recheck failed. | Sections 20 and 27. Compare service and active grant separately. Preserve R1’s interactive recheck. |
| 9 · Envelope | An input of 98,304 bytes required 98,331 bytes with only `input` and `confirmed`. Escaped multibyte input with the revised allowance fit the envelope. | Sections 05 and 26. Require ≤81,920 bytes per workflow input, ≤16,384 bytes of wrapper and ≤98,304 bytes in total. R2-03 checks one byte over. |

## Baseline

Checked against `8f2311d` with Node 24.24.0, pnpm 11.9.0, EmDash 1.8.0, TypeScript 6.0.3 and Wrangler 4.173.1. No provider credentials, shared database, deployment or live inference were used.

- `node --test plugins/emdash-studio/tests/*.test.mjs` passed 238 tests. `pnpm test` passed 413 repository tests. Counts are separate.
- `pnpm typecheck` reported zero errors, warnings and hints. `pnpm build` completed.
- On a new disposable SQLite database, the EmDash migration executor applied 101 migrations with zero pending. Fresh settings access resolved an approved synthetic model. The auth adapter reflected a disabled account. A fresh database had no Studio activation row.
- A local Miniflare D1 binding accepted 4,096, 131,072 and 524,288 bytes through prepared statements. This verifies parameter handling only.
- The specification has 31 sections and 20 acceptance checks. Its TypeScript examples parsed, its additive binding fragment matched the installed Wrangler schema, and its repository references resolved. PDF navigation passed. The standalone HTML passed layout and navigation checks in Chromium and WebKit at 320, 375, 768 and 1280 CSS pixels.

## Qualification still required

Prove the real Workflows restart, production binding request and isolated version cutover on independently authorized test resources. Never use a production Version URL as an isolated test site. Verify the separate quarter-hour maintenance cadence, no writes during public preview checks, bounded execution under the chosen Workers plan, the final package, the Playground and the three human trials. Retain the existing [R1 release gates](2026-12-26-model-studio-release-1-verification.md).
