# Model Studio Release 2 foundation implementation plan

> **For agentic workers** — Use superpowers:subagent-driven-development or superpowers:executing-plans for the selected execution method. Track each step with a checkbox.

**Goal** — Decide whether Studio can authorize one durable run, enforce exact per-call limits and survive replay without sending an inference twice.

**Architecture** — Keep the foundation in a local proof harness under `scripts/model-studio-r2/`. Use real EmDash accessors on a migrated disposable SQLite database, local Miniflare D1 and a recording provider with no network access. Exercise the R1 adapters through imports. Avoid shipping any new route, binding, public type or activation path.

**Tech stack** — Node 24, EmDash 1.8, Zod 4, TypeScript 6, Kysely, the installed Wrangler toolchain and `node:test`.

**Spec** — [Draft 2, sections 25–31](../specs/2026-12-26-model-studio-release-2-design.md). The other milestones remain separate.

## Global constraints

- Use the installed workspace dependencies. No deploy, remote binding, provider credential, live generation, shared CMS data, public SDK freeze or changes to R1 behavior.
- Keep workflow protocol 1 provisional. At most 12 steps, three model invocations, 81,920 bytes per input, 16,384 bytes of overhead, 98,304 submitted bytes and 65,536 bytes per output. Retained data cannot exceed 512 KiB.
- One receipt lasts less than five minutes before consumption. Run identity and deduplication last 24 hours. Quota has five seconds inside the 45-second operation deadline. Model dispatch is never automatically retried.
- Unattended attempts require a current host policy, active owner and model, unique claim, call and token reservations, and a verified direct binding request. No Gateway or REST fallback. A missing outcome may represent a charge.

## Review focus

1. Replaying a consumed receipt after early deletion must never create another run.
2. Changing a candidate may preserve the active execution grant. Promoting or reapproving the same model must invalidate an older grant.
3. Mutating a request after preflight must fail the final body check before the provider sees it.
4. Losing a commit acknowledgement must recover an already saved result without another dispatch.
5. A stale deployment must be unable to claim, wake or sweep runs of the active deployment.

---

### Task 1 · Owner, provider and schema compatibility

**Files** — Create `scripts/model-studio-r2/authority.test.mjs` and `scripts/model-studio-r2/authority.mjs`. Keep TypeScript fixtures local to these checks or in a sibling test file.

**Interface** — `resolveAuthority(db, ownerId, services)` reads the current auth user, active plugin status and scoped settings. Return only current actor and comparable provider and active authorization keys to the caller. Never persist an actor’s role as authority.

- [x] Write tests for a migrated disposable site, disabled or demoted owner, inactive plugin, changed candidate, same-model regrant, invalid inspection merge and independent workflow inspection. Pin R1 review-required behavior and its lack of single-use admission. Check the exact FAQ example through a strict type fixture, including a rejected mutation.
- [x] Run `node --test scripts/model-studio-r2/authority.test.mjs`. Confirm the new helper is missing before implementing it. Preserve the R1 tests unchanged.
- [x] Resolve via the EmDash auth adapter, `createSettingsAccess`, the existing connection manager and current permission checks. Compare effective grant and provider identity independently of candidate revision.
- [x] Repeat the test until all positive and negative cases pass. Commit the compatibility proofs.

### Task 2 · Atomic admission and bounded storage

**Files** — Create `scripts/model-studio-r2/store.mjs` and `scripts/model-studio-r2/store.test.mjs`.

**Interface** — `createStore(db, host)` provides review, start, summary, read, claim, intent, settle, sweep and deletion operations on a local D1 binding. Use explicit timestamps and conditional writes. Store the consent digest and unique admission and owner-scoped request keys on the same row.

- [x] Write tests that race one approval with identical and different IDs, retry after acknowledgement loss, delete before expiry and attempt late reuse. Check exact envelope limits, escaped input and a one-byte overage. Verify stale deployment rejection.
- [x] Run `node --test scripts/model-studio-r2/store.test.mjs` and confirm failure for the missing store.
- [x] Bind inputs in prepared statements. Only one pending-to-starting update can assign a run ID. Debit the call and tokens with the unique invocation claim. Gate intent and result on that invocation, revision and live generation. Poll summaries without selecting content.
- [x] Repeat on local D1. Assert one run, zero duplicate claims, correct expiry, retained deduplication and no content in summaries. Commit the store proof.

### Task 3 · Provider cap and delivery evidence

**Files** — Create `scripts/model-studio-r2/provider.mjs` and `scripts/model-studio-r2/provider.test.mjs`.

**Interface** — `prepareBounded(request, reserved)` returns a detached prepared call. `verifyBounded(call, reserved)` checks the emitted body. `sendOnce(call, signal, binding)` returns the section 29 outcome using a synthetic recording binding.

- [x] Cover both token fields, no default, lower saved ceiling, overflows, unsupported profiles, tampering, duplicate send and all five delivery cases. Distinguish missing, partial and zero usage.
- [x] Run `node --test scripts/model-studio-r2/provider.test.mjs` and observe the missing capability.
- [x] Reuse the R1 request builder on a private copy. Verify the same body immediately before invocation. Extract trusted counters before parsing completion failures.
- [x] Repeat the test. Require exact limits for two different calls on one unchanged approval and zero outbound attempts on rejected limits. Commit the provider proof.

### Task 4 · Replay and deployment isolation

**Files** — Create `scripts/model-studio-r2/dispatch.mjs` and `scripts/model-studio-r2/dispatch.test.mjs`. Add a local-only load probe under the same directory.

**Interface** — `dispatchStep(ref, host)` takes an opaque reference and injected server dependencies. Return sanitized control status. The store owns the ledger. No client can supply a valid grant or a prepared request.

- [x] Test races, policy and owner revocation during quota, cancellation on each side of intent, lost writes, an already committed intent and stale cached preparation. Ensure a previously committed result survives a missing acknowledgement. Test a second generation against the first generation’s resources.
- [x] Run `node --test scripts/model-studio-r2/dispatch.test.mjs`. Verify the failure precedes implementing the callback.
- [x] In one callback read fresh state, claim and reserve, check authority and quota, write intent, invoke once and settle. Re-entry reconciles existing work. Separate quota attribution from authorization. Do not add production Worker exports.
- [x] Rerun the tests. Exercise 1, 8 and 32 active clients at 4, 128 and 512 KiB with summary reads and cleanup. Record local timing, errors and limits. Commit the proof.

### Decision record

- [x] Run `node --test scripts/model-studio-r2/*.test.mjs` and `node --test plugins/emdash-studio/tests/*.test.mjs`. Run the repository typecheck, tests and build with the pinned toolchain. Check `git diff --check`.
- [x] Save exact outcomes, unresolved cases and a go or stop recommendation in `docs/superpowers/plans/2026-12-26-model-studio-release-2-verification.md`. Do not call a local restart simulation a live Cloudflare pass. Leave public API approval, production wiring, deployment and live qualification open.
