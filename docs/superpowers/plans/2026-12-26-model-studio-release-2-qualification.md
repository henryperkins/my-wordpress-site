# Model Studio Release 2 qualification

26 December 2026 · [Release 2 design](../specs/2026-12-26-model-studio-release-2-design.md) · [Implementation plan](2026-12-26-model-studio-release-2-implementation.md) · [Workflow guide](../../../plugins/emdash-studio/WORKFLOWS.md) · [Reproduction](../../../scripts/model-studio-r2/qa/README.md)

**Private test deployment only.** The Workflow SDK, Playground, independent FAQ plugin, D1 store and Cloudflare Workflows adapter ran on synthetic data. The SDK is provisional. Keep the public release gated. The trials and further live qualification below apply to that release, not to merging (owner's decision, 26 December 2026). No Lakefront site content, production bindings, production traffic, production approval records, branch merges or registry publishes were part of this exercise.

## What ran

- **Packages.** Local `emdash-studio@0.1.0` plus independent Writing Tools, FAQ and Briefs packages at 1.0.0. Public import paths on Node 24.24.0, pnpm 11.9.0, TypeScript 6.0.3, EmDash 1.8.0, Zod 4.6.7, Astro 7.4.14, Node adapter 11.1.1, Cloudflare adapter 14.4.10 and Wrangler 4.173.1.
- **Admin.** Fresh Node and Cloudflare Astro installations ran the real EmDash admin with the package archives. The first cold starts exceeded the UI timeout or encountered the welcome dialog. The harness now runs each project separately, handles the welcome step and waits for the admin. A Worker-only TypeScript environment is checked separately from DOM declarations. Blank and populated variants passed on both hosts.
- **Deployment.** A separately named Worker, named Workflow and separate D1 databases for the run ledger and a synthetic CMS with 101 EmDash migrations. The hosted test shell uses the native EmDash plugin runtime and private route dispatcher with a test sign-in and synthetic users. It does not reproduce an entire production CMS deployment. Browser access is restricted to synthetic Local and Mock runs, with a shared test identity. Operator tests use a separate authorization. Worker and account settings reported `standard` usage. Subscription and invoice data were not independently verified.
- **Infrastructure.** The isolated Worker uses a 15-minute cleanup trigger. No site Worker, existing trigger, production D1 schema, Lakefront config, gateway or secret was changed. The prepared test host was deployed from a compiled bundle outside the checkout. Its final visitor configuration has no AI binding, live grant, unattended policy or version previews.
- **Evidence boundary.** Local tests use synthetic actors, clocks, fake responses, local workerd or local Wrangler. Live results below come from the isolated resources. The live model calls were performed during successive qualification builds. The final mock-only artifact was checked separately. A successful test on one transport or build does not certify another.

## Live provider ledger

Only the binding for `@cf/meta/llama-3.3-70b-instruct-fp8-fast` was allowed. No Gateway, REST model call, fallback or inference retry was used. A distinct D1 test ledger debited each authorized synthetic request before sending it. Studio's per-run reservation ledger was checked separately. Earlier qualification found a provider-reported minimum of zero. The adapter now enforces positive limits while accepting a supported interval beginning at zero. Its regression ran before the successful unattended trial.

| UTC | Purpose | Outgoing field | Reported input / output tokens | Result |
| --- | --- | ---: | ---: | --- |
| 19:12:08 | Synthetic model test | `max_tokens=768` | Unrecorded | Validated structured response and activated this isolated model |
| 19:15:32 | Owner-reviewed FAQ | `max_tokens=768` | 73 / 48 | One attempted call, two FAQs, 9 source and 9 answer words |
| 19:18:10 | Single unattended FAQ | `max_tokens=768` | 73 / 48 | One reservation, one call, two FAQs and 9 answer words |
| 19:32:33 | Paired draft | `max_tokens=384` | 73 / 48 | A validated draft supplied the next step's input |
| 19:32:36 | Paired rewrite | `max_tokens=384` | 90 / 48 | Distinct invocation, two validated FAQs |

**Five of six authorized calls used.** The four workflow calls reported 309 input and 192 output tokens in total. The opening connection test has no recorded usage in this summary. The five outgoing limits sum to 3,072. These values measure requests and reported usage. They do not establish billed charges. The ledger was sealed after the fifth call and the model disconnected. No permission carries over to another trial.

- The reviewed run took 197,935 ms including a deliberate hold across a candidate upload. Altered input was rejected. Duplicate, buffered and unrelated wake signals did not authorize inference. Two matching confirmations yielded one send.
- The unattended FAQ completed in 5,109 ms. A new request after closing the browser recovered it. Recorded client close preceded the server debit by 1,344 ms. Restarting the actual Cloudflare instance at the dispatch checkpoint completed with the same D1 revision 9, one attempt and unchanged provider count.
- The two-step run took 8,383 ms, with 2,976 and 2,476 ms attributed to the two dispatches. Client close preceded the first server debit by 1,645 ms. The second mapped input matched the first response's joined questions and answers. The total reservation was two calls and 768 requested output tokens. Client and server timestamps use different clocks.
- Preflight, the connection probe, changed input, stale policy, over-budget drafts, denied access, replay and offline tests made no additional inference call. A disabled synthetic owner received a safe 403 for both detail and confirmation. The first test shell incorrectly translated this denial into 503. The corrected shell returned 403 with zero attempts.

## Acceptance evidence

The IDs refer to sections 21–23 of the design. **Controlled** means the behavior was induced locally. **Live** refers only to the parts tested on Cloudflare. See the [local foundation evidence](2026-12-26-model-studio-release-2-verification.md) for the earlier feasibility checks.

| Check | Evidence | Result and scope |
| --- | --- | --- |
| R2-01 | Packed installs | Independent Node and Worker projects each opened blank and populated. Portable import and offline projections ran with network fetch and Worker imports blocked. |
| R2-02 | TypeScript and runtime | Typed read-only FAQ projection and separate controlled definitions compiled. Negative mutation, forward reference, conditional, mapping, kind, spoof and bound cases ran. An uncoached independent author trial remains open. |
| R2-03 | Controlled | The generated form, JSON editor, client and stored run agreed on nested defaults of `false` and `0`. Omission, unknown fields, invalid outputs, UTF-8 byte limits, escaped input and a 98,304-byte confirmation exercised. See the SDK and API suites. |
| R2-04 | Local and live | Both local and durable museum mocks returned 9 words, 2 FAQs and 4 answer words. Short text returned 4, null and 0. Mock checked the actual mapped input. Local workerd trapped outbound calls. |
| R2-05 | Controlled | The independent memory implementation and local D1 ran the published store checks. Runner checks covered duplicate starts, lost responses and termination. Tests also cover concurrent writes and replay. |
| R2-06 | Packed and live | The independent native Briefs package type-checked, previewed, started a stored mock and retrieved its own typed result. Browser bundle inspection excluded runtime, storage, server and provider implementation files and secret identifiers. |
| R2-07 | Browser and live | Desktop Chromium, narrow WebKit, dark theme, keyboard, reduced motion, no-JS guidance, status announcements in the accessibility tree, missing setup, structured input, waiting, cancellation, budgets, recovery and conditional skip. No manual assistive technology session was performed. |
| R2-08 | Middleware, controlled and live | Missing sessions, CSRF and insufficient scope, owner isolation, role, plugin, mapped guards and disabled-user tests. Real EmDash 1.8 middleware rejected an expired synthetic token while an admitted mock completed under the owner. Live editor and cross-owner requests were denied. |
| R2-09 | Controlled and live | Late approvals and draft changes invalidated receipts. Wrong input, step, revision, origin and the five-minute boundary stopped confirmation. Live edited input caused no dispatch. |
| R2-10 | Controlled and live | Missing or changed policy, version, service, step, contract, route and authority tests. Disabling and enabling again did not revive an existing grant. |
| R2-11 | Controlled and live | Both token field formats, exact bounds, missing and lower caps, overflow, overages, skips and unsupported transports checked locally. Live single and paired requests used the verified `max_tokens` values above. |
| R2-12 | D1 and live | Repeated start, changed request ID, lost acknowledgements, early deletion, concurrent claim and receipt confirmation checked. Live matching confirmations observed one send. |
| R2-13 | Controlled | Delayed or denied quota, cancellation, promotion, grant/config changes, retirement and intent-order races used controlled providers. There is an unavoidable interval between the last check and an external send. |
| R2-14 | Controlled and live | Tested network loss, malformed success, HTTP 500, refusal, truncation, untrusted output, partial usage and interrupted writes offline. A real restart at dispatch reused a committed outcome with no second call. Crash windows and uncertain upstream delivery were injected locally. |
| R2-15 | Controlled and live | Inspection remained passive. Missing services and stale maintenance block durable work independently of R1. Live synthetic probe suspended, resumed and cleared before activation. |
| R2-16 | Wrangler and live | Local Wrangler HTTP and remote Workflows ran the same FAQ definition. Separate requests resumed a held run. Duplicate/forged signals were harmless. Lost creation replies, dropped wake and sync were simulated locally. |
| R2-17 | Live binding | Reviewed, single unattended and two-call unattended inference completed. Independent REST and Gateway workflow qualification remains outside this evidence. |
| R2-18 | Controlled and live | Exclusive activation, candidate isolation, stale deployment, binding and policy changes, isolated backup restore, lease and cleanup cases. Measurements below. |
| R2-19 | Controlled and live | Synthetic markers absent from Workflow history, inspected traces, copied diagnostics and web storage. Owner deletion cleared payloads and retained deduplication. A forced deadline denied access while the payload was still present. |
| R2-20 | Repository and packaged sites | See the verification commands and release gates below. Blank installations perform no provisioning, inference or site changes. Existing Worker exports and cron remain intact. |

## Isolation, privacy and recovery

- Generation 1 held a waiting owner review while a second version was uploaded under a candidate alias against the **same test resources**. Candidate control requests were rejected. The maintenance and execution entrypoints returned inert status. D1 state and the model ledger were unchanged and the original owner could still confirm once.
- Cutovers followed explicit disconnect, drain, deployment, inactive check, conditional control transition, fresh maintenance, probe and activation. During the second promotion initial requests still reached the previous disconnected generation. Repeated inert responses were required before the control write. Version propagation alone supplied no authority. Historical results were redacted under a new deployment. The authorized owner could delete them through the new generation.
- A private export of the synthetic run database was loaded into an isolated in-memory database. Integrity checks recovered two completed records. The rehearsal independently changed deployment, storage ID, runner ID, connection revision and environment. All five mismatches denied the old control and writes. A simulated outstanding intent on the copy was quarantined as unknown. No grant, heartbeat or prior test was carried forward. No remote database was rolled back.
- Only opaque run IDs entered instance parameters. The inspected Workflow histories contained status, step identifiers and timing metadata. No synthetic marker, source content or response appeared in the inspected checkpoint outputs. The first completed unattended history had seven steps. The reviewed history had thirteen. A separate live mock produced twelve observed trace entries with no console payloads or exceptions. The tail consumer dropped request headers and other raw data before recording numeric fields.
- The UI verified the difference between copying a result and copying sanitized diagnostics. Desktop and mobile test records had a null payload and were absent from history lists after deletion. The new terminal-delete test covers previous deployments. A navigation test drops in-memory drafts on page hide and bootstraps again on a back/forward cache restore.
- An extra mock initially had a lifetime of 86,400,000 ms. Only its expiry was shortened to simulate the deadline without waiting a day. While still present, detail, status, review, sync, delete and cancel all returned 404. The run was absent from the owner listing. The scheduled sweep recorded a fresh heartbeat at 20:00:22 UTC. A direct D1 check found the expired row removed, with no manual sweep. Database backups, account logs and provider retention remain separately controlled. [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) can outlast a deletion.

## Live D1 matrix

One run at each size and concurrency, in its own synthetic scope, with one expired receipt per client. A separate Worker request per client exercised competing conditional claims, intent, result and completion plus concurrent summary reads. Each client requested four applicable transitions and one deliberately conflicting claim. A separate concurrent request exercised cleanup. Provider dispatch was disabled. Setup and teardown are outside the measured interval. This is a short contention test of the run store.

All p50 / p95 pairs below are milliseconds. Throughput is applied transitions per second using client wall time including the concurrent sweep. Client sequence, transition and summary latency are measured by the Worker. D1 read and write counts and SQL time are sums across the measured requests. CPU is a sample of **whole HTTP requests**, each with four transitions and polling. The number in parentheses is the number of samples. It cannot be compared directly to a single Workflow step.

| KiB | Clients | Applied/s | Sequence | Transition | Poll | CPU (n) | Rows read | Rows written | SQL ms | Conflicts | Removed |
| ---: | ---: | ---: | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 4 | 1 | 8.4 | 287 / 287 | 35 / 37 | 35 / 38 | 13 / 13 (1) | 41 | 12 | 4.94 | 1 | 1 |
| 4 | 8 | 44.6 | 368 / 442 | 38 / 51 | 38 / 51 | 10 / 17 (8) | 293 | 96 | 28.61 | 8 | 8 |
| 4 | 32 | 74.1 | 673 / 781 | 66 / 113 | 64 / 79 | 15 / 19 (9) | 1157 | 384 | 91.45 | 32 | 32 |
| 128 | 1 | 7.7 | 404 / 404 | 41 / 54 | 21 / 23 | 18 / 18 (1*) | 41 | 12 | 15.56 | 1 | 1 |
| 128 | 8 | 42 | 417 / 480 | 43 / 53 | 37 / 48 | 23 / 23 (2) | 293 | 96 | 55.64 | 8 | 8 |
| 128 | 32 | 66 | 939 / 1056 | 80 / 123 | 77 / 122 | 24 / 27 (9) | 1157 | 384 | 212.92 | 32 | 32 |
| 512 | 1 | 6.4 | 491 / 491 | 43 / 74 | 24 / 42 | 31 / 31 (1*) | 41 | 12 | 22.27 | 1 | 1 |
| 512 | 8 | 33 | 549 / 735 | 49 / 75 | 35 / 50 | 35 / 41 (3) | 293 | 96 | 116.84 | 8 | 8 |
| 512 | 32 | 56.7 | 1336 / 1404 | 109 / 171 | 93 / 163 | 38 / 67 (11) | 1157 | 384 | 432.53 | 32 | 32 |

(*) Wrangler tail sampling omitted two single-client writes during the first matrix. The two starred CPU values come from a second single-client pass under the same inputs. Low sample counts and single-client percentiles should be treated as observations only.

Across 123 clients, 492 updates applied, 123 competing claims conflicted as intended, 492 summary reads ran and 123 expired fixtures were removed. Zero unexpected conflicts, lost updates, duplicate winners, errors or cleanup backlogs were observed. The test verified eligibility for a single dispatch. The no-repeat provider check is separate.

The initial live query plans chose the expiry index for two filters. Explicit index selection was added. Live `EXPLAIN QUERY PLAN` checks then used `ms_owner` for lists, `ms_progress` for stalled runs, `ms_expiry` for cleanup, `ms_claims` for stale dispatch and the unique run ID index for status. Stalled states still need a temporary sort across the selected states. The measured matrix predates this change to list and stalled-run scans. Its status polls already used the unique run ID.

[Cloudflare Workflow limits](https://developers.cloudflare.com/workflows/reference/limits/) list 10 ms of CPU per step on Free and 30 seconds by default on Paid. Some entire benchmark requests and admin requests exceeded 10 ms. No Free plan support claim, per-step CPU guarantee, cost estimate, sustained throughput or production capacity guarantee follows from this test. Only the `standard` test environment has been exercised. Use the [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) and actual account limits before promotion.

## Review fixes and final private deployment

The review of `fdc3aa8..2af8ee1` found issues that would have blocked approval. The changes below were reproduced with failing checks and retested locally. The direct binding evidence above predates those fixes. The updated build ran mock workflows and D1 checks on Cloudflare. No further model requests were made. The original ledger remains sealed.

| Boundary | Behavior after review | Verification |
| --- | --- | --- |
| Guards | Adding or removing a guard changes the plan identity. Changed behavior inside a function still requires a version bump. | Recompiled without the original guard. Detail was redacted, the run failed and the recording binding received zero calls. |
| Full plugin | The full editing plugin and its Worker share the explicit `fullPluginModel` default and read the R1 master switch and active approval. Live work requires agreement on the installation type. | A stale platform approval was refused. A current full-plugin approval worked across separate HTTP and Worker catalogs. Disabling the switch withheld the second step. |
| Degraded service | Missing infrastructure prevents work even after quota authorization. Trusted recovery operations remain available on a healthy store to a verified owner. | Four controlled failures, including a change while claiming quota, made zero model sends. Cancellation, deletion, disable and disconnect passed. Chromium also exercised degraded controls. |
| Binding | The provider, receiver and exact method are pinned through the final check. | Replacing the same binding’s method while quota was pending withheld reviewed and unattended sends. |
| Confirmation | Consuming a receipt separates the POST from subsequent review invalidation. | Chromium observed a newer dispatch revision while the provider was held. The request stayed live and only one confirmation was sent. |
| Interrupted calls | A stranded intent adds a failed journal entry with its invocation ID, reservation, attempt and unknown delivery. Totals show partial coverage when appropriate. | Cancellation and 90-second recovery after a reported first step retained both attempts and the entire 1,024-token reservation. |
| Retirement | A D1 trigger persists the exact grant block with the known outcome. A slow or failed settings cleanup cannot withhold the recorded response. | Controlled settings and acknowledgement failures preserved usage. Local D1 and a separate synthetic row on the remote test D1 confirmed the two writes and a reported zero. The two remote fixture records were removed. |
| Maintenance | A per-deployment cursor advances through a fixed inspection window. | A lost start after 32 older healthy waits was recovered at the following sweep. Backlog cleared without changing the waiting reviews. |
| Portability | Both stores enforce identical deadlines and sweep stale attempts. | The shared memory and local D1 suite now checks late intent, late settlement, premature recovery, recovery with and without intent, and repeat sweep. |
| Passive review | A review can reject a retired model without mutating EmDash settings. | A scheduled retirement rejected review, preserved the original settings and made no provider call. |

A fresh private export recovered five retained completed results after applying the updated migration to the in-memory copy. The drill denied all five stale configurations, disabled the previous approvals and quarantined a simulated unresolved intent. The isolated run store then received the additive `ms_scan` table and `ms_retirement` trigger. The pre-release migration is idempotent. No production migration ran.

The isolated Worker served generation `v5` at 100% on version `32de7f10-2c15-4628-a18c-0c8eee2e11d7`. The deployment check matched both test D1 IDs, the dedicated Workflow, the 15-minute schedule and absence of an AI binding. Three inert probes preceded conditional promotion from the disconnected generation. A fresh suspension test and activation succeeded. The first stored FAQ mock completed in 1,504 ms with 9 source words, 2 FAQs, 4 answer words and zero inference attempts. Desktop Chromium and narrow WebKit both exercised private sign-in, stored results, reopening, removal, the separate FAQ plugin and sign-out. A no-JavaScript visit displayed the setup message. The two browser markers were absent from instance history and the deleted D1 payloads were null. The shared test account had no remaining results at handoff.

The preview uses `emdash-studio-0.1.0.tgz` with SHA-256 `9f941ae0288e4faad7c6ebf5a6414fc8d6e326096faacc1ac991ebef3e4f8beb`. The package version is still local and provisional. The SDK and database changes require another approved live pass on the eventual release candidate before a production recommendation.

## Verification and remaining gates

See [the harness instructions](../../../scripts/model-studio-r2/qa/README.md) for the exact local commands. Run the site checks from the repository root using the pinned package manager.

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm test:browser:seeded --project=chromium --workers=3 --timeout=60000 --retries=1
pnpm test:browser:seeded --project=webkit --workers=3 --timeout=60000 --retries=1
git diff --check
```

**Verification.** Typecheck covered 136 files with zero errors, warnings or hints. The site suite passed 413 tests and the Studio, foundation and qualification suites passed 373, up from 355 before review. The production build completed locally. The seeded site reported 258 passes on Chromium, plus 252 passes and six explicit Chromium-only skips on WebKit. An earlier combined invocation was interrupted during WebKit. The next WebKit run printed a complete Playwright summary before its command wrapper received a termination signal. Both standalone browser commands subsequently returned exit code zero. The counts are for one run per engine and exclude interrupted attempts. Development console output can include module-load errors on admin teardown. Check the browser assertions and the clean-admin page error guards separately.

### Human trials

Collect fresh evidence from an independent participant without coaching. For each attempt record the participant's starting environment, package and server versions, UTC start and finish, total elapsed time, active work, deployment, inference and other infrastructure waiting time, any assistance, failures and final result. Count overlapping time once. Keep test sign-in codes and credentials out of the report.

| Trial | Threshold | Required demonstration | Status |
| --- | --- | --- | --- |
| First workflow | ≤10 min | On an existing EmDash site with Studio, install and register both examples, restart offline and show the 9 / 2 / 4 and 4 / null / 0 projections. | Open |
| Original integration | <30 min | With just the public guide, two available abilities and their own plugin, create a different conditional workflow, inspect it in Playground and display its typed result. | Open |
| Prepared durable setup | <15 min | On a disposable host with tested active model, bindings, migration and scheduled maintenance already present, detect, test, enable, start reviewed execution, close, return, confirm and inspect. Measure fresh provisioning separately. | Open |
| Unattended setup | Record end to end | Record policy configuration, deployment, approval, browser closure, usage reconciliation and disabling future calls. | Technical run completed. Human timing open. |

The completed automation timings do not count as human trials. Any new live trial needs independent authorization. Keep [R1-11, the R1 timed trials and publication decisions](2026-12-26-model-studio-release-1-verification.md) open until accepted by the release owner. The R2 binding run adds evidence, but does not certify the R1 SDK Gateway path. Markdown and Actions remain independent. Freeze workflow protocol 1 only after review and release-candidate verification. Do not infer permission to merge, publish packages or deploy production from the test deployment.
