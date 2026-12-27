# Model Studio admin redesign: implementation plan

> **For agentic workers:** implement task by task with superpowers:executing-plans. Steps use checkboxes for tracking. The owner approved the spec on 27 December 2026 and asked for implementation to go straight ahead, so this plan isn't another approval step.

**Goal:** one Model Studio interface for the full and platform installs, organised as Overview, Tools, Workflows, Playground, Runs and Settings, that serves developers and site owners without removing any capability.

**Architecture:** a shared shell (`studio-app.jsx`) owns the session, the address, drafts and this visit's runs. It takes an optional `extras` object. The full install passes its writing, theme, check and settings screens through it. The platform install passes nothing. Wording, catalog and code-generation rules live in small `.mjs` modules with no React, so they're tested in Node.

**Tech stack:** React 19, plain controls styled from Kumo's variables in shared screens, Kumo 2.19 inside the full install's own tools, Node's test runner, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-27-model-studio-admin-ux-design.md`. Section 16 there is the parity checklist.

## Global constraints

- No deploys, production changes, live settings or paid inference. AI is always simulated.
- Server routes, request and response fields, MCP tools and permissions don't change. The one addition is optional workflow text.
- An editor's screen never calls a route that needs `plugins:manage`. A 403 raises `model-studio:access-lost`, which checks the account again and drops the work only if it has changed.
- Text, results, run IDs, reviews and keys never go in the address or browser storage.
- Shared screens import neither Kumo nor Lingui, and never a server module.
- Every new `.jsx` and `.css` file goes in the plugin's `package.json` `files`.
- American spelling, sentence case, "registered" rather than "installed".

## Review focus

1. The connection drops while someone is writing and they refocus the window. Their text must be hidden, then come back.
2. An answer holds markup, or is long, empty or deeply nested. It shows as text, and copying escapes it.
3. Two extensions use the same label. Each row still says which one it is.
4. Someone opens another tab during a paid run. The answer lands in Runs.
5. Another administrator changes the connection while the setup panel is open. The panel says so and recovers without a second paid test.

## Files

| File | Responsibility |
| --- | --- |
| `studio-location.mjs` | Address in, place out, and back |
| `catalog-view.mjs` | Origin, access note, search, filters, grouping |
| `answer-text.mjs` | Any schema and value to readable blocks, text and HTML |
| `run-words.mjs` | Failure, step, condition, state and AI-use wording |
| `plugin-code.mjs` | Copied code, types from schemas, setup code |
| `visit-log.mjs` | Rules for this visit's runs |
| `studio-app.jsx` | Session gate, shell, tabs, address, guard |
| `studio-visit.jsx` | Drafts, this visit's runs, connection status |
| `studio-ui.jsx` | Page head, rows, folds, dialog, failure, waiting, copy |
| `answer.jsx` | The shared result layout |
| `overview.jsx`, `tools.jsx`, `workflows-page.jsx`, `playground.jsx`, `workflow-playground.jsx`, `workflow-runs.jsx`, `studio-settings.jsx`, `build-guide.jsx` | One screen each |
| `shared-ai.jsx` | Test and turn on, for any provider. Replaces `live-ai.jsx` |
| `ability-run.jsx`, `workflow-run.jsx` | Run logic shared by the plain and developer screens |
| `platform-admin.jsx`, `platform-admin.css` | Platform entry, shared styles |
| `admin.jsx` | Full entry: loads `studio-full.jsx` on demand, and exports the editor panels |
| `studio-full.jsx`, `write-tool.jsx`, `theme-tool.jsx` | The full install's extras |

## Tasks

### 1. Rules without React

**Produces**

- `readPlace(search) -> { view, page, ability, workflow }`, `placeSearch(search, place) -> string`
- `originOf(item) -> { key, name, note }`, `accessNote(permission)`, `filterCatalog(items, { query, origin, ai })`, `groupCatalog(items)`
- `describeAnswer(schema, value) -> Block[]`, `answerText(blocks)`, `answerHTML(blocks)`, `answerSummary(schema, value)`
- `explainFailure(code) -> { text, next }`, `aiUse(manifest, trace) -> "real" | "saved" | "none"`, `stepText`, `skipText`, `inputNeeds`
- `schemaType(schema)`, `callKind(item) -> "reviewed" | "direct-ai" | "direct"`, `abilityCode(item)`, `workflowCode(manifest)`, `httpExample(item)`, `setupCode(kind)`
- `openEntry(list, entry)`, `closeEntry(list, id, outcome)`, `dropEntry(list, id)`
- `defineWorkflow({ whenToUse?, outcome? })` and step options `{ summary?, skipReason? }`

- [x] Tests in `plugins/emdash-studio/tests/studio-*.test.mjs`, written first. They include: old addresses still open; every error code in the server sources has an explanation; generated code compiles and runs for each kind of ability; markup is escaped; a review key never reaches the visit log; a workflow without the new text keeps its exact identity.
- [x] `node --test plugins/emdash-studio/tests/*.test.mjs` passes from the repository root.

### 2. Shell and Overview, both installs

**Produces:** `<StudioApp extras />`. `extras = { kind: "full", load, Provider, tools, shortcuts, settings, notes }`. `useStudio() -> { access, items, extras, place, go, href, guard }`. `useVisit() -> { runs, start, cancel, drop, clear }`, `useDraft(key, initial)`, `useStatus() -> { ai, background, refresh }`.

- [x] One harness, `tests/browser/studio-harness.mjs`, mounts either install with simulated services.
- [x] Tests: six tabs for every role and install; Back, refresh and old links; drafts survive tabs and vanish on an account change; a failed recheck hides and restores a draft.

### 3. Tools and shared AI

- [x] Registered tool page: run, example answer, example text, review and send, inline setup that keeps the text.
- [x] `shared-ai.jsx`: default model, no default model, other provider, interrupted turn-on, another administrator's test, switched off.

### 4. Workflows

- [x] List and page with purpose, needs, outcome and numbered steps. Four run choices, each saying why it isn't ready. Limits, plain approvals, recovery of a lost start.

### 5. Runs

- [x] Waiting runs from up to five pages, stored runs, this visit. The five runner states. Run page with result first and diagnostics folded.

### 6. Playground

- [x] Every ability and workflow, contract-only reasons, all current developer controls, code panel, *Build your own*.

### 7. Settings

- [x] Hub, connection and models, background runs, data and limits, AI assistant. The warning before a default model change.

### 8. The full install's tools

- [x] Write, theme and checks on their own pages. Checks default to the connected source and read nothing until asked. Site questions work without the assistant service.

### 9. Prove it

- [x] Parity test per area against section 16. A1–A10 and D1–D11. Large, empty and other-provider installs. Keyboard, phone, dark, reduced motion, WebKit, contrast.
- [x] `corepack pnpm typecheck`, `corepack pnpm test`, plugin tests, `scripts/model-studio-r2/qa/browser.mjs`, both Model Studio browser suites.
- [x] Guides, before and after screenshots, and a record of each problem and its fix.
