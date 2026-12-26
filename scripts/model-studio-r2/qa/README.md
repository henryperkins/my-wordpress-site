# Model Studio R2 qualification host

This directory builds a disposable developer test site. It is separate from the deployable Studio package, the site's Astro build, the site's Wrangler settings and its bindings. Use only synthetic inputs. Treat the fixture users, the single shared test login and all generated secrets as temporary. A standalone QA shell is not a replacement for EmDash's sign-in flow.

## Local reproduction

Run in the repository root on Node 24 with the pinned pnpm and the repository's Chromium and WebKit versions. `clean.mjs` installs public tarball entrypoints into temporary Worker and Node projects. Its stdout contains the path. It sends package-install messages and hashes to stderr. It does not copy the site's secrets, config, database or schema. These commands create local state only.

```bash
set -e
umask 077
qa=scripts/model-studio-r2/qa
base=$(mktemp -d)
archives=$(node "$qa/clean.mjs")
node "$qa/cms.mjs" "$base/cms.sql"
node "$qa/bundle.mjs" "$archives" "$base/local" offline
node "$qa/offline.mjs" "$base"
node "$qa/wrangler-local.mjs" "$base"
for host in node worker; do
  for setup in blank full; do
    STUDIO_QA_OUTPUT="$base/screens" node "$qa/site.mjs" "$archives" "$host" "$setup"
  done
done
node --test plugins/emdash-studio/tests/*.test.mjs scripts/model-studio-r2/*.test.mjs \
  "$qa"/*.test.mjs "$qa/browser.mjs"
```

- `check-install.mjs` runs before the admin tests with outbound fetch blocked. `site.mjs` uses a dev-only bypass and Playwright on loopback. Run sites sequentially to avoid Vite cold-start contention.
- `browser.mjs` controls delays, connection failures, lost access and unknown outcomes without live credentials. `bearer.test.mjs` uses a fresh local token and the installed auth middleware with Astro virtual modules supplied by the fixture.
- `offline.mjs` runs the packaged deployment in local workerd with no remote bindings. `wrangler-local.mjs` separately runs the actual Wrangler CLI against disposable local D1 and Workflows with no AI binding.
- `gate.sql` and `chain.sql` are test-only. Never apply them to an EmDash site. They are intentionally absent from the package.

## Isolated deployment procedure

These are operator procedures for an independently authorized test. The local commands above do not provision, deploy, grant model access or spend inference quota. Do not use the site's deploy command, a production version URL, a copy of its database or production approval records.

1. Create a new `model-studio-r2-qa-` name with eight random hexadecimal characters. Verify that the name, its `-flow` Workflow and both D1 names are unused. Record the IDs of the freshly created `-cms` and `-runs` databases, in that order, from the intended account. Never select by a partial name.
2. Use `bundle.mjs "$archives" "$base/isolated"` with no development argument. Keep the separate generated config in that directory and deploy only its compiled Worker and `public/` assets. In the private scratch directory save `manifest.json` with `{ name, subdomain, generation, databases: [{ name, uuid }, { name, uuid }] }`. Use `isolatedConfig(manifest)` from `isolation.mjs` to create `isolated/wrangler.json` and `ensureConfig(config, manifest)` to recheck before **every** remote command. Verify the resulting active version, Workflow name, two database IDs, live bindings and cron on the account as well. Refuse any Wrangler deployment redirect.
3. Generate two independent random 32-byte lowercase hex Worker secrets. Give the tester only `QA_ACCESS` through a private channel. Keep `QA_OPERATOR` out of the shell history, browser assets, cookies and evidence. An authorized operator uses the separate private API with an exact origin and CSRF header. Sign-in codes never go into URLs. Do not retain raw trace headers.
4. From the isolated directory only, use a pinned Wrangler and the explicit isolated config. Load the new `cms.sql` into the new test `DB`. Apply the package migration, then `gate.sql` and `chain.sql`, only to the new `STUDIO_RUNS`. Generate types for this test project. The deployed host mounts the native EmDash runtime and private plugin dispatcher. For the qualification shell only, the test cookie maps to a synthetic user, and authenticated operator tests select one of three synthetic actors. Use the separate clean sites for the real admin application.
5. The first qualification generation `v1` allows explicit operator provisioning. Call `client(env).op("provision")` only on a fresh store. Confirm maintenance and use `checkOffline` in `trial.mjs`. Verify no calls before deliberately approving a fixed request. `v1` through `v3` are the only live trial configurations. `v4` and later omit the AI binding, policy, version previews and second test-only definition. These later generations run only after a verified cutover. Keep the real model disconnected after qualification.
6. For a version test, hold a waiting run. Upload the next generation as a separate candidate against **these test resources only**. The candidate's controls, maintenance and callbacks must be inert. Check the original generation again. After draining, disconnect the current workflow connection, export to a private file and deploy only to the isolated Worker. During propagation an old instance may still answer. Require the active version, repeated inert reads and the old disconnected control record before switching.
7. Use the conditional transition in the [operator guide](../../../plugins/emdash-studio/WORKFLOWS.md#cut-over-or-restore). Match the exact original deployment, revision, scope and binding identity. Require no nonterminal runs, active grants, pending send permits or probes. Reset test, lease, heartbeat and quarter fields. Re-run maintenance, the probe, activation and an offline mock. For a local restore drill put the trusted isolated Worker export at `$base/trial-restore.sql` and run `node "$qa/restore.mjs" "$base"` against the subsequent deployment manifest. The drill opens an in-memory database, checks five identity changes and injects a single uncertain claim into the copy. It never writes to the remote database.
8. Leave the final preview with only the private mock surface, separate 15-minute maintenance and a shared synthetic test account. Inspect after activation, including sign-in, stored mock, independent consumer, access restrictions and deletion in `visitorChecks`. To retire it, block admission, drain or terminate instances, remove the trial Worker, Workflow and named test databases under an approved teardown, and discard test credentials. Treat provider history and backups according to their own retention rules.

## Live test limits

The host never arms inference from a normal page visit. A deliberate live call also needs the next slot in a D1 test ledger. The ledger limits the entire trial to six dispatches of at most 768 requested output tokens each, on the designated direct binding without Gateway or client retries. These limits are a ceiling. A new test needs its own permission and a separate environment. Do not reset a spent ledger to retry an uncertain call.

- `qualification.mjs` contains explicit reviewed connection and model tests. `unattendedBrowser` in `live-browser.mjs` checks the preflight and exits when no attempt is supplied. Supplying the next authorized attempt allows the actual confirmation. The paired trial reserves one admission with two 384-token slots. It checks that the second input was mapped from the committed first response. The test gate records a debit before the single upstream call. A debit alone cannot establish delivery.
- Once complete, seal the ledger with the operator's `seal` action, disable unattended execution and disconnect the model. A sealed ledger cannot issue another permit. Generation four and later also omit the AI binding.
- `measure.mjs` exports `cell(bench => api.op("bench", { bench }), kib, clients)`. Benchmark access exists only in local development and generation three. Use `4, 128, 512` KiB and `1, 8, 32` clients sequentially. Each measurement uses a unique synthetic scope, two concurrent claim attempts, intent, settlement, completion, four summary reads per client and concurrent cleanup. It has no runner or model sends. `finally` removes its own fixtures. Use live tail only for this isolated target. Keep numeric CPU and wall time, outcome and marker checks. Never save the raw request or headers.

See the [qualification record](../../../docs/superpowers/plans/2026-12-26-model-studio-release-2-qualification.md) for the measured results and remaining release gates.
