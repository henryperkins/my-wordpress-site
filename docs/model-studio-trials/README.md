# Observer guide · Model Studio Release 1

These trials measure a developer using the public guide. This kit contains no participant results. A person who wrote or rehearsed the solution cannot establish an independent pass.

## Prepare the materials

The participant guide is [PLATFORM.md](../../plugins/emdash-studio/PLATFORM.md). Its first section explains how to pack the three archives under `preview/`. Use the copies in the download when available. For the feature trial, give the participant the [feature brief](feature-brief.md) and the guide only. Keep the [provider](controlled-provider.mjs), observer instructions and clock with the facilitator.

Download or copy [observer.html](observer.html) and open it as a local file. It runs without a server. It only saves a record when you download it. Keep participant records outside the repository.

## Record an attempt

1. Open `observer.html` locally in Chromium or WebKit. Select the trial and host, check the version numbers and prepare the starting state. The observer operates the clock. Avoid showing the trial milestones to the participant.
2. Start exactly at the event defined below. Record each milestone in order. Switch between **Active work** and waits for deployment, inference or other infrastructure. Count simultaneous work as active. Keep the clock running through errors and retries. Prevent the machine from sleeping.
3. Count real external attempts, including connection tests, confirmations and any known upstream retries. Never count simulated calls. Stop immediately when the required result appears or the participant gives up.
4. Mark only verified conditions and download the JSON file. Keep failures. Assistance, incomplete observations, wrong starting state and missing output cannot qualify. Record any intervention or error category separately without names, credentials, identifiers, prompts, customer content or provider output.
5. Give a subsequent attempt to a fresh participant after a fix. Report the exact observed total, active seconds, deployment wait, inference wait and other wait. A result with a binding already installed belongs to a separate reference group.

If JavaScript is unavailable, use a stopwatch and the manual worksheet below. This tool does not start or authorize deployments, chargeable calls or infrastructure changes.

## R1-02 · First local ability

**Target** — At most 600 seconds from a working EmDash site before installing Studio through the four-word result. Use an administrator session, the three archives in `preview/` and the public `PLATFORM.md`. Let the participant handle installation, registration and restart. Count words should produce four from “Hello from Model Studio” in Playground. No external calls are necessary.

## R1-27 · First live result

**Target** — Strictly below 300 seconds. A separate operator authorization is required for this exercise. The current preview work authorizes no deployment. Use only an approved disposable Worker and account with quota. Confirm availability of the test account, site deployment rights, starter and documented processing policy before starting the clock.

The site must already have Studio and the writing extension. The host runtime looks up the optional binding per request and supplies an alias, processing notice and revision. Begin with Local selected, services disabled, no AI binding, no saved model, test, approval or prepared result. Do not let the developer rehearse it.

Start at first opening Studio. Include adding the binding, deploying, detecting, discovering, selecting a model, confirming the synthetic test, activating, reviewing and running the museum example in Playground. Stop when two validated live FAQs are visible. A clean pass normally includes two external calls. Count retries and waits. A second, prebound reference trial cannot replace this one.

## R1-23 · First original third-party feature

**Target** — Strictly below 1,800 seconds. Start with the participant's own working native plugin, a signed-in administrator and an existing installation of Studio. Do not supply the FAQ package, writing extension source, sample implementation or test solution. Prepare an isolated project before the clock starts.

### Prepare the controlled service

Use the platform installation from the guide without any FAQ or writing registration. Copy `controlled-provider.mjs` into the same folder as the test site's server entrypoint. This provider is a fixed, local test double for the assignment. It has no cloud credentials or external calls. Never use it for real routing decisions.

```ts
import { createStudio, type PlatformOptions } from "emdash-studio/platform"
import { provider, inspectConnection } from "./controlled-provider.mjs"

export function createPlugin(options: PlatformOptions) {
  return createStudio(options, { extensions: [], provider, inspectConnection })
}
```

Use a JavaScript entrypoint without the type annotation if the host does not compile local JavaScript alongside TypeScript. Register the Studio platform descriptor in addition to the participant's working plugin. In Connections, choose the simulator, review its fixed test, run the test and activate `trial/inbox-v1`. It is normal to see a live action in the UI. This service responds locally. Keep the approved connection in place.

Begin when handing the participant only the public guide and `feature-brief.md`. Stop on a validated classification in their own interface following a fresh review. Observe a second input after timing to rule out a constant result. If the verification fails, keep the elapsed value but withhold the result confirmation in the record.

## Manual worksheet

| Observation | Value |
| --- | --- |
| Trial ID and reference or qualifying variant | |
| Host, Node, EmDash, Studio, Astro and pnpm versions | |
| Correct starting state and independent developer | |
| Started and stopped, UTC | |
| Milestones with seconds from start | |
| Active work in seconds | |
| Deployment, inference and other waits in seconds | |
| Total elapsed and check that the four components sum to it | |
| External attempts, errors, intervention and outcome | |
| Required result independently verified | |
| Target met, missed or unverified | |

## Check the observer locally

From the installed repository, run `node docs/model-studio-trials/check-observer.mjs` with the Playwright Chromium and WebKit browsers installed. A synthetic clock exercises all three time limits, the prebound reference, the wait breakdown and the exported record. This check requires no signed-in session or provider.
