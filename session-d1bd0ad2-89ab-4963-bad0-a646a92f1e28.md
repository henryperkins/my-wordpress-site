# Model Studio plugin review

**Session ID:** ses_d7db895b5ffeMy5yiKC0WcaR2C
**Created:** 12/17/2026, 4:34:08 AM
**Updated:** 12/17/2026, 5:41:59 AM

---

## User

Review the Model Studio plugin.

---

## Assistant

Overall, Model Studio (`plugins/emdash-studio/` + `src/lib/model-studio.ts` + `src/lib/model-studio-example.ts`) has a strong security and architecture foundation: private routes enforce EmDash RBAC and CSRF, theme CSS is strictly allowlisted and re-validated in `page:fragments`, KV/settings mutations use optimistic CAS revisions, MCP exposure excludes public theme mutations and validates contracts strictly, and all 80 unit tests + `corepack pnpm typecheck` currently pass.

Below are the concrete bugs, edge cases, and rough spots found during review, ordered by severity.

---

### High

1. **A stale catalog cache breaks live inference, and cold-start catalog denial breaks tuned models**
   - **Files:** `plugins/emdash-studio/ai-catalog.mjs:96-99,131-159`
   - **What happens:**
     - If `catalog()` succeeded once and a later refresh (after 1 hour or via `?refresh=1`) fails, `catalogService()` retains `previous.models` with `stale: true` (`ai-catalog.mjs:96-98`).
     - During live inference (`studio/generate-post`, `studio/generate-theme`, `assistant/ask-ai`), `requestProfile()` only falls back when `!listing?.models.length` (`ai-catalog.mjs:156`). Because the stale cache still has `models.length > 0`, it enters `checkModel()` → `inspectModel()`, which throws `503 "Refresh the Workers AI catalog before changing models."` (`ai-catalog.mjs:132`). Live generation fails until `ai.models()` recovers (or the isolate restarts with an empty cache), and `assistant.mjs:117` swallows that 503 into a generic 502.
     - On a cold start with catalog access denied (`models.length === 0`), `requestProfile()` never attempts `ai.schema(options.model)` and instead falls back to `fallbackProfile(options.model, typeof ai?.schema === "function")` (`ai-catalog.mjs:157`). Since both `nativeAI(env.AI)` and `localAI()` define `schema`, `canInspect` is `true`, so `fallbackProfile()` returns `controls: []` (`ai-compat.mjs:47`). Any already-configured model with saved tuning parameters then fails `validateProfile()` with `400 "This model does not support the selected controls."`—contradicting `docs/model-studio-workers-ai.md:83` (*"An already configured model may still work for inference."*).
   - **Fix:** In `requestProfile()`, separate live-inference profile resolution from model-assignment gating: allow using cached (even stale) rows or direct `ai.schema(options.model)` inspection when `ai.models()` is unavailable/denied, while keeping the `!catalog.stale` requirement strictly on `settings/ai/model`, `settings/ai/test`, and `settings/ai/save`.

2. **UI/server deadlock when re-enabling Workers AI if a disabled config has invalid/stale tuning**
   - **Files:** `plugins/emdash-studio/settings.jsx:382,525-528,649`, `plugins/emdash-studio/ai-settings.mjs:273,279-280`
   - **What happens:**
     - Suppose a site has saved tuning parameters (e.g., `temperature: 0.3`), disables Workers AI (`enabled: false`), and later schema lookup fails (`controls: []`) or a model drops/narrows that control.
     - When the admin flips **Enable Workers AI** back on (`draft.enabled = true`, `saved.value.enabled = false`), `<fieldset disabled={!!busy || !draft.enabled || !saved.value.enabled}>` (`settings.jsx:526`) disables all controls—including the **Reset controls** button (`settings.jsx:249`).
     - Meanwhile, `invalidSettings` (`settings.jsx:382`) becomes `true`, disabling **Save settings** (`settings.jsx:649`), and the server also validates `tuned` tasks when `value.enabled` is `true` (`ai-settings.mjs:273-280`).
     - The admin cannot clear the stale tuning before saving `enabled: true`, and cannot save `enabled: true` until the tuning is cleared; the only escape is **Restore defaults**, which wipes the default model and all task overrides.
     - Related: if Workers AI is offline while `saved.value` has `enabled: false` and tuned parameters, toggling **Enable Workers AI** leaves **Save settings** enabled (`find(name)` is `undefined`), only for the server to reject with `503 "Refresh the Workers AI catalog before changing models."`
   - **Fix:** Either allow clicking **Reset controls** outside the disabled fieldset (or when `draft.enabled && !saved.value.enabled` and `problem` is set), or allow toggling `enabled` on without forcing re-validation of unchanged parameters until the user edits/runs them.

---

### Medium

3. **Controlled `<Input type="number">` mangles decimal and negative keystrokes**
   - **File:** `plugins/emdash-studio/settings.jsx:278-289`
   - **What happens:**
     - Binding `value={value[key] ?? ""}` and parsing immediately via `Number(e.target.value)` corrupts multi-keystroke entry in Chromium (verified with Playwright):
       - Typing `0.05` into **Temperature** or **Top-p** produces **`5`**: on `"0.0"`, `Number("0.0")` is `0`, React writes `"0"` back to `input.value`, stripping `.0`, and the trailing `5` becomes `05` → `5`.
       - Typing `-0.5` into **Frequency penalty** or **Presence penalty** produces **`0.5`** (positive): on `"-0"`, `Number("-0")` stringifies to `"0"`, stripping the minus sign.
     - Existing Playwright tests use `.fill("0.3")`, which sets the whole string atomically and doesn't exercise typing.
   - **Fix:** Keep local string input state per numeric control in `Parameters` (resetting when `model` or external `value` changes via Reset/Discard/Restore) and parse/commit numbers without overwriting the user's in-progress text.

4. **Schema extraction drops `defaults`, can downgrade known models via `publicPrompt`, and rejects `int64`/`uint64` schema bounds**
   - **Files:** `plugins/emdash-studio/ai-capabilities.mjs:44-48,145-177`, `plugins/emdash-studio/ai-catalog.mjs:121-125`
   - **What happens:**
     - **Dropped `defaults` (`ai-capabilities.mjs:174-175`):** `const capabilities = format || reasoning || tokens !== "max_tokens" ? { format, tokens, reasoning, defaults } : undefined;` omits `Object.keys(defaults).length`. Any `max_tokens` model without reasoning whose `response_format` schema is generic `{ type: "object" }` (so `formatFor()` returns `undefined`, as in `tests/ai-settings.test.mjs:478`) gets `capabilities: undefined`, silently discarding `defaults.max_tokens` (breaking `tokenLimit()` and UI default placeholders). Also, `field.default` (`line 168`) ignores `option.default` inside nullable `anyOf`/`oneOf` wrappers.
     - **`publicPrompt` downgrade (`ai-capabilities.mjs:151,159`, `ai-catalog.mjs:123`):** When `nativeAI` falls back to Cloudflare's public `sync-input.json` and that export contains only the `prompt` variant (without `response_format` or `max_completion_tokens`), `formatFor(undefined)` returns `"prompt"` and `inspect()` overwrites `model.capabilities` (`capabilities: undefined, ...info`). A known JSON-mode or named-schema chat model then silently loses structured `response_format` and `max_completion_tokens`.
     - **Large integer bounds (`ai-capabilities.mjs:45-47,171`):** `Number.isSafeInteger(end)` runs *before* clamping `end` to `numericControls[key][2]` (`Number.MAX_SAFE_INTEGER`). A schema emitting `uint64`/`int64` maximums (`2^63-1` or `2^64-1`) for `seed` drops `seed`, and for `max_tokens`/`max_completion_tokens` causes line 171 to mark the entire model `"unsupported"`.
   - **Fix:** Include `Object.keys(defaults).length` in the `capabilities` check (and check `option.default`), avoid overwriting `fallbackProfile` `format`/`tokens` with `"prompt"`/`"max_tokens"` when only a `publicPrompt` branch was found without `messages`, and clamp `end` to `high` before checking `Number.isSafeInteger`.

5. **Settings UI bugs: `Restore defaults` skips inspection, `MAX_SAFE_INTEGER` leaks into helper text, and failed inspection retries repeatedly**
   - **File:** `plugins/emdash-studio/settings.jsx:67,91-98,286,653-664`
   - **What happens:**
     - **Unbounded range display (`settings.jsx:286`):** After commit `c73f98e` set `max_tokens` upper bound to `Number.MAX_SAFE_INTEGER`, `min.toLocaleString() + " – " + max.toLocaleString()` displays `1 – 9,007,199,254,740,991` for any model whose schema omits `maximum` on `max_tokens` (and `0 – 9,007,199,254,740,991` for `seed`).
     - **`Restore defaults` / `Discard` don't call `inspectSelection()` (`settings.jsx:653,661`):** If `saved.siteModel` wasn't selected on initial load, clicking **Restore defaults** switches the draft back to `saved.siteModel` without inspecting it—leaving **Advanced controls** saying `"No verified controls are available for this task."` until a manual **Refresh catalog**.
     - **Failed inspection on models with fallback/catalog capabilities (`settings.jsx:67,92,98`):** Returning `{ ...m, inspected: false }` when `info.capabilities && info.schemaFound !== true` prevents `"Catalog information only"` (`line 67`, which requires `model.inspected`) from ever appearing for those models, and `!m.inspected` (`line 92`) re-fetches `/settings/ai/model` for that failing model on every subsequent selection or test.
   - **Fix:** Format `max === Number.MAX_SAFE_INTEGER` as e.g. `≥ 1` (or `min` only), invoke `inspectSelection()` when restoring/discarding to uninspected models, and distinguish `inspected: "failed"` from uninspected `undefined`.

6. **Timeout attribution race in `settings/ai/test`, missing timeout on live `ai.run()`, and opaque live generation failures**
   - **Files:** `plugins/emdash-studio/ai-settings.mjs:233-252`, `plugins/emdash-studio/generate.mjs:55-62`, `plugins/emdash-studio/assistant.mjs:89-119`
   - **What happens:**
     - In `ai-settings.mjs:247-248`, `Date.now() - start >= 45000` is checked *after* `await ctx.kv.set(...)` instead of using a `timedOut` boolean set in the `setTimeout` callback. A real provider/format failure near 45s (or slow KV write) is misclassified as `504 "Workers AI did not respond in time."`
     - Live `generate()` (`generate.mjs:55`) and `chooseView()` (`assistant.mjs:90`) pass no `AbortSignal` to `ai.run()`, so a hanging Workers AI binding request has no timeout (unlike `settings/ai/test` and `localAI`).
     - When a live generation hits `finish_reason: "length"` or `refusal`, `structuredResponse()` returns `null` and `registry.mjs:72` reports only `"The ability returned invalid output."` instead of the clearer token-limit/refusal guidance already implemented in `ai-settings.mjs`.
   - **Fix:** Track `let timedOut = false` inside the `setTimeout` callback; pass `{ signal: AbortSignal.timeout(45000) }` to live `ai.run()` calls; surface `completionIssue(result)` errors in `generate.mjs`.

---

### Low / Minor

7. **Editors (`plugins:read`) see active Apply/Restore theme buttons**
   - **File:** `plugins/emdash-studio/admin.jsx:472,486-490`
   - `admin.jsx` hides **Settings** and disables **Generate** when `!aiStatus?.canManage`, but leaves **Apply theme** and **Restore original theme** enabled for Editors. Clicking them opens the confirmation dialog and fails with `403` from EmDash only after confirming. Gate both buttons on `aiStatus?.canManage`.

8. **Stale revision reuse on a real race in the editor sidebar**
   - **File:** `plugins/emdash-studio/editor.jsx:70-88`
   - If `editorDraft.patch()` returns `EDITOR_DRAFT_STALE` because the draft changed between `editorDraft.get()` (`line 70`) and `patch()` (`line 81`), line 86 sets `review.revision` to the pre-patch `current.revision` instead of re-reading `editorDraft.get()`.

9. **Assistant wording and turn classification assume media browsing is available**
   - **Files:** `plugins/emdash-studio/assistant.jsx:22,213`, `plugins/emdash-studio/media-view.mjs:34-47`, `plugins/emdash-studio/assistant.mjs:176`
   - Even in production (`mediaSource === null`), `Answer` says *"I can explain post fields and help find images"* and `clarify` suggests *"try an image filter such as 'landscape'"* (which immediately returns *"Image browsing isn't connected"*).
   - `classifyTurn()` also treats field questions containing `"details"`, `"preview"`, or any ordinal/number (e.g., *"Give me details about post fields"*, *"Which 3 fields does Studio fill?"*) as `"clarify"` on the client and `{ view: "unsupported" }` on the server (`assistant.mjs:176`), even when no media library is connected.

10. **Corrupted `workers-ai` setting locks out the entire Model Studio page**
    - **Files:** `plugins/emdash-studio/ai-preferences.mjs:31`, `plugins/emdash-studio/abilities.mjs:71`, `plugins/emdash-studio/admin.jsx:244-259`
    - Because `studio/get-theme` calls `readPreferences()`, an invalid stored `workers-ai` record makes `get-theme`, `settings/ai`, and `settings/ai/save` all fail with `500`, blocking even Theme, Post draft, and Settings (**Restore defaults**) from rendering.

11. **Small metadata, styling, and packaging nits**
    - **Cloudflare `price` property shape (`plugins/emdash-studio/ai-catalog.mjs:22,52`):** `property("price")` runs `clean()` which ignores non-strings; Cloudflare's `/ai/models/search` returns `price` as an array of `{ currency, price, unit }` objects, so prices are silently omitted from live catalog rows.
    - **Plain-text regex false positives (`plugins/emdash-studio/content.mjs:11`):** `/<\/?[a-zA-Z][^>]*>/` rejects benign plain-text notation like `<hello@example.com>` or `<your-domain>` in drafts and model outputs (even though Portable Text escapes all text spans).
    - **Theme dirty check (`plugins/emdash-studio/admin.jsx:236`):** `JSON.stringify(current) !== JSON.stringify(theme)` is sensitive to hex casing (`#FFF9EE` vs `#fff9ee`) and object key order for custom host `baseTheme`s.
    - **Link color specificity (`plugins/emdash-studio/admin.css:109`):** Unlayered `.ms-studio :is(h1, h2, a) { color: inherit; }` overrides Tailwind's `.text-kumo-link` on links inside `.ms-studio` (`admin.jsx:175,521`).
    - **Package types (`plugins/emdash-studio/package.json:6-9`):** `"./admin"` has no `.d.mts` declaration for TypeScript hosts importing `createEditorPanels` (`plugins/emdash-studio/README.md:156`), and `exports["."]` has no explicit `"types"` entry.
    - **Verification doc link (`docs/verification/2026-12-13-model-studio/README.md:19`):** Still describes `#task-examples-and-limits` as the *"2,048-token sample limit"*, which commit `c73f98e` removed.

---

### Checks Run
- `node --test tests/model-studio.test.mjs tests/model-studio-media.test.ts` — 80/80 passed.
- `corepack pnpm typecheck` — 0 errors, 0 warnings across 126 files.
- Verified the `<input type="number">` typing behavior (`0.05` → `5`, `-0.5` → `0.5`) in headless Chromium via Playwright.

Let me know which of these findings you'd like me to fix.

---

## Shell

```
$ Implemented fixes for all 11 findings.

### High
1. **Live inference profile resolution** (`ai-catalog.mjs`)
   - `requestProfile()` now uses cached/stale catalog rows for inference and falls back to direct `ai.schema(model)` inspection when the catalog is empty/denied.
   - `catalog.stale` gating remains on `settings/ai/model`, `settings/ai/test`, and `settings/ai/save`.

2. **Re-enabling Workers AI deadlock** (`settings.jsx`, `ai-settings.mjs`)
   - Server skips re-validating unchanged tuning when transitioning from disabled to enabled.
   - UI no longer blocks saving `enabled: true` for unchanged invalid tuning; after enabling is saved, the fieldset unlocks so controls can be reset.

### Medium
3. **Numeric input typing** (`settings.jsx`)
   - Added local string state per numeric control, preserving in-progress text such as `0.05` and `-0.5`, with external resets on model/value changes.

4. **Schema extraction** (`ai-capabilities.mjs`, `ai-catalog.mjs`)
   - Retains `defaults` in capabilities, reads defaults from nullable `anyOf`/`oneOf` variants.
   - Preserves fallback `format`/`tokens` for `publicPrompt`-only schemas.
   - Clamps schema maximums before safe-integer validation for `int64`/`uint64` bounds.

5. **Settings inspection and range display** (`settings.jsx`)
   - Unbounded ranges render as `≥ min` instead of exposing `Number.MAX_SAFE_INTEGER`.
   - Restore defaults/Discard now run `inspectSelection()`.
   - Failed inspections use `inspected: "failed"` instead of repeatedly retrying.

6. **Timeouts and completion errors** (`ai-settings.mjs`, `generate.mjs`, `assistant.mjs`)
   - Timeout is tracked via a flag and timer is cleared before KV writes.
   - Live `ai.run()` calls now receive a 45-second `AbortSignal`.
   - Live generation surfaces token-limit, refusal, and incomplete-answer errors.
   - Assistant preserves `AbilityError` statuses and maps timeouts to 504.

### Low
7. **Editor theme permissions** (`admin.jsx`) — Apply/Restore theme buttons are gated on `canManage`.
8. **Editor stale race** (`editor.jsx`) — Re-reads `editorDraft.get()` after a stale patch result.
9. **Assistant wording/classification** (`assistant.jsx`, `media-view.mjs`)
   - Production copy no longer mentions image browsing or image filters.
   - Field questions with “details”, “preview”, or numbers now classify as field questions rather than clarify/unsupported.
10. **Corrupted `workers-ai` setting recovery** (`ai-preferences.mjs`, `settings.jsx`)
    - Invalid stored settings fall back to defaults with the existing revision, marked `invalid: true`, allowing page rendering and overwriting via Save/Restore defaults.
11. **Metadata, styling, packaging, docs**
    - Formats array-shaped Cloudflare prices.
    - Allows benign angle-bracket placeholders/emails while still rejecting HTML markup.
    - Theme dirty check is case-insensitive and key-order independent.
    - Link color specificity no longer overrides `.text-kumo-link`.
    - Added `admin.d.mts` and explicit package `types` exports.
    - Updated the verification doc link wording.

### Verification
- `node --test tests/model-studio.test.mjs tests/model-studio-media.test.ts` — 80/80 passed
- `corepack pnpm test` — 201/201 passed
- `corepack pnpm typecheck` — 0 errors, 0 warnings
- `corepack pnpm build` — completed successfully
/bin/bash: line 1: Implemented: command not found
/bin/bash: -c: line 4: syntax error near unexpected token `('
/bin/bash: -c: line 4: `1. **Live inference profile resolution** (`ai-catalog.mjs`)'

```

---

## User

Implemented fixes for all 11 findings.

### High
1. **Live inference profile resolution** (`ai-catalog.mjs`)
   - `requestProfile()` now uses cached/stale catalog rows for inference and falls back to direct `ai.schema(model)` inspection when the catalog is empty/denied.
   - `catalog.stale` gating remains on `settings/ai/model`, `settings/ai/test`, and `settings/ai/save`.

2. **Re-enabling Workers AI deadlock** (`settings.jsx`, `ai-settings.mjs`)
   - Server skips re-validating unchanged tuning when transitioning from disabled to enabled.
   - UI no longer blocks saving `enabled: true` for unchanged invalid tuning; after enabling is saved, the fieldset unlocks so controls can be reset.

### Medium
3. **Numeric input typing** (`settings.jsx`)
   - Added local string state per numeric control, preserving in-progress text such as `0.05` and `-0.5`, with external resets on model/value changes.

4. **Schema extraction** (`ai-capabilities.mjs`, `ai-catalog.mjs`)
   - Retains `defaults` in capabilities, reads defaults from nullable `anyOf`/`oneOf` variants.
   - Preserves fallback `format`/`tokens` for `publicPrompt`-only schemas.
   - Clamps schema maximums before safe-integer validation for `int64`/`uint64` bounds.

5. **Settings inspection and range display** (`settings.jsx`)
   - Unbounded ranges render as `≥ min` instead of exposing `Number.MAX_SAFE_INTEGER`.
   - Restore defaults/Discard now run `inspectSelection()`.
   - Failed inspections use `inspected: "failed"` instead of repeatedly retrying.

6. **Timeouts and completion errors** (`ai-settings.mjs`, `generate.mjs`, `assistant.mjs`)
   - Timeout is tracked via a flag and timer is cleared before KV writes.
   - Live `ai.run()` calls now receive a 45-second `AbortSignal`.
   - Live generation surfaces token-limit, refusal, and incomplete-answer errors.
   - Assistant preserves `AbilityError` statuses and maps timeouts to 504.

### Low
7. **Editor theme permissions** (`admin.jsx`) — Apply/Restore theme buttons are gated on `canManage`.
8. **Editor stale race** (`editor.jsx`) — Re-reads `editorDraft.get()` after a stale patch result.
9. **Assistant wording/classification** (`assistant.jsx`, `media-view.mjs`)
   - Production copy no longer mentions image browsing or image filters.
   - Field questions with “details”, “preview”, or numbers now classify as field questions rather than clarify/unsupported.
10. **Corrupted `workers-ai` setting recovery** (`ai-preferences.mjs`, `settings.jsx`)
    - Invalid stored settings fall back to defaults with the existing revision, marked `invalid: true`, allowing page rendering and overwriting via Save/Restore defaults.
11. **Metadata, styling, packaging, docs**
    - Formats array-shaped Cloudflare prices.
    - Allows benign angle-bracket placeholders/emails while still rejecting HTML markup.
    - Theme dirty check is case-insensitive and key-order independent.
    - Link color specificity no longer overrides `.text-kumo-link`.
    - Added `admin.d.mts` and explicit package `types` exports.
    - Updated the verification doc link wording.

### Verification
- `node --test tests/model-studio.test.mjs tests/model-studio-media.test.ts` — 80/80 passed
- `corepack pnpm test` — 201/201 passed
- `corepack pnpm typecheck` — 0 errors, 0 warnings
- `corepack pnpm build` — completed successfully

---

## Assistant

I reviewed the full `git diff` across all 16 modified files and `plugins/emdash-studio/admin.d.mts`, re-ran the test suites and typecheck, and verified `NumericControl` typing in headless Chromium.

Most of the fixes look good—in particular `NumericControl` (`0.05`, `-0.5`, `-0.05`, and mid-decimal edits all preserve keystrokes in Chromium), the `timedOut` flag, `sameTheme`, `admin.css`, Editor permission gating, `editor.jsx` stale-revision re-read, and `priceText`. However, the diff introduces **1 High regression**, **3 Medium issues**, a few minor edge cases, and currently includes **no new regression tests**.

---

### High

1. **Corrupted `workers-ai` settings now fail *open* to `enabled: true`**
   - **Files:** `plugins/emdash-studio/ai-preferences.mjs:31-32,37-41`, `plugins/emdash-studio/ai-settings.mjs:146-152,187-188`, `plugins/emdash-studio/abilities.mjs:71-75`, `plugins/emdash-studio/settings.jsx:353,507-511,707-718`
   - **What happens:**
     - When stored settings fail schema validation, `readPreferences()` returns `{ value: defaults, revision, invalid: true }`, where `defaults.enabled` is **`true`**.
     - None of the callers check `invalid`: `taskConfig()` (`ai-preferences.mjs:38-40`) allows live `generate-post`, `generate-theme`, and `assistant/ask-ai` (including MCP calls) to run on `config.model` even if the site previously had AI disabled; `settings/ai/test` (`ai-settings.mjs:187-188`) allows running quota-consuming tests; and `ai/status` / `studio/get-theme` report `enabled: true, ready: true`.
     - In `settings.jsx`, because `saved.value` and `draft` are both `defaults` and `dirty` is forced `true` by `saved.invalid === true`, both **Discard** (`line 707`) and **Restore defaults** (`line 714`) are enabled as no-ops (clicking them sets `draft` to `defaults` again and leaves the warning banner and `dirty` state unchanged).
   - **Fix:** Keep `readPreferences()` returning `invalid: true` so the UI still loads, but fail closed on inference/tests (`taskConfig()` throws, `settings/ai/test` rejects, `ai/status` and `studio/get-theme` report `ready: false` / `enabled: false`). In `settings.jsx`, only enable **Discard** when `!sameSettings(saved.value, draft)` and **Restore defaults** when `!sameSettings(draft, defaults)` (so **Save settings** is the clear action to overwrite the invalid record).

---

### Medium

2. **`requestProfile()` leaves `inspectUnlisted()` uncached and skips `row.support` checks**
   - **File:** `plugins/emdash-studio/ai-catalog.mjs:152-162,186-194`
   - **What happens:**
     - When catalog discovery is denied or empty (or the model isn't in `listing.models`), `inspectUnlisted()` calls `ai.schema(name)` with **no cache**—so every single live generation or assistant request triggers a fresh outbound HTTP lookup (`developers.cloudflare.com/.../sync-input.json` or REST `/ai/models/schema`) before calling `ai.run()`.
     - When `row` *is* found in `listing.models`, `requestProfile()` no longer checks `["supported", "test"].includes(row.support)`, allowing `retired` or `moderation`-tagged `unsupported` models whose schema happens to accept `messages` + `max_tokens` to reach `ai.run()`.
   - **Fix:** Cache `inspectUnlisted()` results (e.g., per-catalog/per-isolate map with the same 1-hour TTL as `catalogService`, invalidated on refresh) and reject `row.support === "unsupported"` / `"retired"` when a fresh catalog explicitly marks the row unusable.

3. **`inspected: "failed"` disables post-test re-inspection and labels network errors as `"Catalog information only"`**
   - **File:** `plugins/emdash-studio/settings.jsx:67,92,98,467`
   - **What happens:**
     - Line 98 sets `inspected: "failed"`, while `verify()` (`line 467`) now checks `find(models[task])?.inspected === undefined`. Because any selected model has already passed through `inspectSelection()` on load/select/restore (setting `inspected` to `true` or `"failed"`), line 467 can no longer retry inspection after a successful **Test model** run.
     - Because `"failed"` is truthy, line 67 (`if (model.inspected && !model.schemaFound && !model.ranges)`) displays `"Catalog information only"` even when `/model` failed due to a transient network/503 error (`!info`).
   - **Fix:** Separate `"catalog-only"` (or `inspected: true` when `info` succeeded without a schema) from `"failed"` (`!info`), only show `"Catalog information only"` when `model.inspected !== "failed"`, and allow `verify()` to re-inspect when `inspected === "failed"`.

4. **`fromSchema()` lets `existing` override explicit fields on `publicPrompt` schemas**
   - **File:** `plugins/emdash-studio/ai-capabilities.mjs:168-174`
   - **What happens:** `promptOnly && existing?.format ? existing.format : formatFor(props.response_format)` (and the same for `tokens`) prioritizes `existing` even when `props.response_format` or `props.max_completion_tokens` *is* present in the prompt schema.
   - **Fix:** Only fall back to `existing` when the prompt-only schema omits those fields:
     - `format`: `promptOnly && !props.response_format && existing?.format ? existing.format : formatFor(props.response_format)`
     - `tokens`: `props.max_completion_tokens ? "max_completion_tokens" : promptOnly && existing?.tokens ? existing.tokens : "max_tokens"`

---

### Low / Minor

5. **Assistant production state & copy edge cases** (`plugins/emdash-studio/assistant.jsx:215,224`, `plugins/emdash-studio/media-view.mjs:45`)
   - When `library === false` (production), `intent === "clarify"` displays `"Choose one topic. Ask about post fields."` even though there is only one topic.
   - `setTopic(schema ? "fields" : "media")` (`assistant.jsx:215`) still flips the heading to `"Images"` and switches `topic` to `"media"` in production when a user asks about images (causing a follow-up like `"Which ones are required?"` to be classified under `topic === "media"`).
   - `media-view.mjs:45` (`(wantsDetail && (pronoun || edit))`) still routes field questions like `"Give me details about these fields"` to `"clarify"` (and `{ view: "unsupported" }` on the server) even when `topic === "fields"` and there are no media words.

6. **Slash-separated HTML attributes slip past `hasMarkup()`** (`plugins/emdash-studio/content.mjs:15-28`)
   - `tagPattern = /<\/?([a-zA-Z][a-zA-Z0-9-]*)(?:\s[^>]*)?\/?>/g` no longer rejects `<img/onerror=1>` or `<svg/onload=1>` (Portable Text still escapes spans, so it isn't XSS, just a loosening vs. the previous regex). Changing `(?:\s[^>]*)?` to `(?:[\s/][^>]*)?` (and `/[\s/]/.test(full.slice(1, -1))`) closes it while still permitting `<hello@example.com>`, `<https://example.com>`, and `<your-domain>`.

7. **Live Assistant completion errors & binding timeout consistency** (`plugins/emdash-studio/assistant.mjs:114-123`, `plugins/emdash-studio/generate.mjs:75-77`)
   - `chooseView()` still doesn't check `completionIssue(result)`, so live Assistant truncation (`finish_reason: "length"`) or refusal still surfaces as the generic `"Workers AI couldn’t interpret that question..."` error.
   - Both `generate()` and `chooseView()` rely solely on `{ signal: AbortSignal.timeout(45000) }` (no `Promise.race` guard if a native `env.AI` binding ignores `signal`, unlike `settings/ai/test`).

8. **No regression tests added**
   - `git status` shows no changes under `plugins/emdash-studio/tests/`, `tests/`, or `tests/browser/`. Existing suites pass (`corepack pnpm test`: 201/201, `node --test plugins/emdash-studio/tests/*.test.mjs`: 77/77, `corepack pnpm typecheck`: 0 errors), but none of the 11 fixes are currently exercised by automated tests.

Would you like me to fix these follow-up items and add regression tests covering all of the fixes?

---

## User

Committed and pushed to `origin/main`.

- Commit: `7921767 Harden Model Studio inference and settings recovery`
- Pre-existing deleted `LakefrontDigitalDesignSystem` files were left unstaged and untouched.

---

## Assistant

Checked commit `7921767` — all 8 follow-up items from the diff review are cleanly addressed:

- **Fail-closed recovery for corrupted settings:** `taskConfig()`, `settings/ai/test`, `ai/status`, and `studio/get-theme` now fail closed on `invalid: true`, while `settings.jsx` keeps **Save settings** enabled without no-op **Discard** / **Restore defaults** buttons.
- **Catalog & schema hardening:** `inspectUnlisted()` is cached with a 1-hour TTL and invalidated on refresh/reload, `requestProfile()` enforces `row.support`, and `fromSchema()` only falls back to `existing` on `publicPrompt` schemas when explicit `response_format` / `max_completion_tokens` fields are absent.
- **Inspection states & retry:** `settings.jsx` separates `"failed"` from `"catalog-only"`, hides `"Catalog information only"` on network errors, and retries failed inspection after a passing model test.
- **Timeouts, completion failures, markup, and Assistant:** `runModel()` adds a `Promise.race` + `AbortController` 45-second timeout shared by `generate()` and `chooseView()`, `chooseView()` now surfaces `completionIssue()` errors, `hasMarkup()` catches slash-separated tags like `<img/onerror=1>`, and production Assistant keeps field copy and topic.
- **Regression coverage:** Added 12 unit tests in `plugins/emdash-studio/tests/regressions.test.mjs` and 7 browser tests in `tests/browser/model-studio.spec.ts`.

Verified on `7921767`:
- `corepack pnpm test` — 213/213 passed
- `corepack pnpm typecheck` — 0 errors, 0 warnings

No further issues found.

---

## User

Help me brainstorm new features to implement. 

---

## Assistant

Here are feature ideas grounded in the current Lakefront Digital codebase, `PRODUCT.md`, and the Model Studio plugin we just hardened—grouped by where they add the most leverage.

---

### 1. Model Studio (`plugins/emdash-studio`)
*Expanding the native plugin from first-draft generation into an everyday editorial & design tool.*

1. **Page SEO & Search Metadata Assistant (`editor.jsx`)**
   - Because page blocks aren't indexed by full-text or AI search, every page relies on `summary` and `keywords`.
   - Extend the saved-entry sidebar to support `pages` (not just `posts`), reading the current draft fields/blocks and suggesting plain-English `summary`, `keywords`, and `excerpt` copy via `editorDraft.patch` (still review-before-replace).
2. **Non-Destructive Post Editing Actions**
   - Right now the sidebar generates a full `title` + `excerpt` + `body` from scratch, so authors have to leave `body` unchecked on posts with inline images.
   - Add targeted actions that read the *existing* draft from `editorDraft.get()`: **Suggest 3 titles**, **Write excerpt from body**, **Tighten intro**, or **Generate outline**—leaving inline media untouched.
3. **Read-Only Live Media & Schema Bridge for Production Assistant**
   - In production (`mediaSource: null`), Assistant can't browse real images or live collection schemas.
   - Wire a read-only server adapter backed by EmDash's native `ctx.media` / schema APIs (still gated by `media:read` / `schema:read`, no AI on media metadata) so you can actually find uploads missing alt text or check 21:9 hero / 4:3 card aspect ratios on the live site.
4. **Side-by-Side Model Comparison in Settings**
   - Extend **Settings → Test model** to run two candidate models (or two reasoning efforts) on the same synthetic brief and display latency, token limits, and structured output side by side before switching assignments.
5. **Multi-Page Theme Preview & Saved Presets**
   - Let the **Theme** preview iframe switch between `/`, `/services`, `/hosting`, and `/blog` (not just `/`), and save named theme drafts/presets in plugin KV before applying one live.

---

### 2. Public Site & Lead Conversion
*Serving Lakefront's three visitor situations (new build, WordPress takeover, app/non-WordPress hosting) while staying true to "show the machinery in plain English" and no-JS progressive enhancement.*

6. **Plain-English Hosting / Site Readiness Check**
   - A 4-question interactive diagnostic on `/hosting` or `/consultation` (platform today, who handles updates/backups, biggest pain point, timeline) that works as a plain server-POST form without JS and upgrades smoothly with JS.
   - Outputs a concrete summary of what Lakefront would take over—with a one-click handoff to `/contact?service=...` carrying the context into Henry's inbox.
7. **Non-WordPress & App Hosting Stack Section**
   - `PRODUCT.md` flags an open gap: the site details the WordPress stack, but not the stack and ongoing routine for apps and non-WordPress sites.
   - Add a CMS-managed tab/block structure on `/hosting` explaining deploys, SSL, monitoring, backups, and support for custom apps in plain English.
8. **White Paper / Resource Library Block**
   - `PRODUCT.md` notes two finished white papers (*"Optimizing Your Website for Increased Conversions"* and *"Leveraging Digital Marketing for Business Growth"*) awaiting upload.
   - Build a clean `resource_cards` CMS block backed by R2/Media Library for un-gated PDF downloads paired with a companion consultation CTA.
9. **Case Study Collection (`/work`) Scaffolding**
   - Prepare the `/work` collection, card grid, and case-study template (problem → real stack → ongoing care, with real screenshots and zero invented metrics) so it's ready to preview privately and add to the menu as soon as the first client grants permission.

---

### 3. Founder Operations in EmDash Admin
*Reducing manual triage and pre-publish checks for a solo founder.*

10. **Pre-Publish Editorial Checklist Panel**
    - A lightweight native EmDash sidebar panel for `pages` and `posts` that checks Lakefront's rules before publishing: `summary` and `keywords` populated, featured/inline image alt text present, no accidental "team/staff" phrasing, heading hierarchy, and estimated reading time.
11. **Enquiry Inbox Reply Drafter (No Auto-Send)**
    - Using Model Studio + Forms submissions, generate a plain-English first-reply draft in Lakefront's voice tailored to the visitor's selected service, website URL, and notes (strictly quoting no unapproved prices), ready to copy into Google Workspace.
12. **Operations & Enquiry Dashboard Widget**
    - Surface two things currently buried in logs/SQL directly inside `/_emdash/admin`:
      - Unresolved failed email notifications or pending Alex bookings (with a manual retry button), using the existing `checkAlexNotifications` data.
      - A read-only view of the privacy-safe 90-day daily enquiry counters (`scripts/measurement/report.sql`) once enabled.

---

### 4. Technical SEO, Brand & Reading Polish
*High-signal finishing touches noted as open items in `README.md` and `PRODUCT.md`.*

13. **Favicon Set, Web Manifest & One-Color Mark**
    - Generate crisp SVG/ICO/PNG favicons, Apple touch icon, and a single-color mark from `public/brand/` and wire them in `Base.astro` (currently listed under *"Not included yet"* in `README.md`).
14. **Truthful JSON-LD Structured Data**
    - Emit schema.org JSON-LD from CMS fields (`ProfessionalService` / `Organization` with Chicago base + US area served, `Article` on `/blog/[slug]`, and `BreadcrumbList`) to strengthen organic search and AI search extraction.
15. **Blog Reading Enhancements**
    - Add estimated reading time, an auto-generated jump-link TOC for longer SEO guides (works without JS), and category-aware related guides.

---

Which direction sounds most valuable right now—expanding **Model Studio**, improving **public conversion & content blocks**, building **admin/founder workflow tools**, or knocking out **SEO & brand polish**? Pick 1–2 and we can flesh out a concrete spec and implementation plan.

---

## User

Lets focus on Model Studio ideas.

---

## Assistant

Focusing on **Model Studio (`plugins/emdash-studio`)**, one of its biggest strengths is its clean architecture: least-privilege capabilities (`hooks.page-fragments:register` only), review-before-write patching, versioned KV/settings, and a unified Ability Registry.

Here are the highest-leverage features to add next, grouped by surface—all fitting cleanly into EmDash 1.8 and that security model.

---

### 1. Editor Sidebar (`editor.jsx`) — *Biggest day-to-day editorial payoff*

1. **Draft-Aware Editing Modes (Read existing `editorDraft.get().fields`)** *(Small–Medium)*
   - Today the sidebar ignores the entry's current content and generates a full `title` + `excerpt` + `body` from scratch, which forces authors to leave `body` unchecked on posts with inline images.
   - Because `editorDraft.get()` already exposes `snapshot.fields`, Studio can extract plain text from the existing Portable Text body without adding any new plugin capabilities and offer targeted actions:
     - **Write excerpt from current body** (never touches `body` or inline media)
     - **Suggest 3–5 title options** (pick one radio option, then patch only `title`)
     - **Tighten / rewrite draft** (with a short instruction like *"shorten to 500 words"*, showing a before/after preview before patching)
2. **Page Search & SEO Metadata Panel (`pages` + `posts`)** *(Small–Medium)*
   - Since page blocks aren't indexed by full-text or AI search, `summary` and `keywords` have to be maintained by hand.
   - Extend `createEditorPanels` to attach to `pages` too: read text out of the draft's blocks and generate suggested `summary` and `keywords` (review-before-patch), plus a zero-AI **pre-publish checklist** (missing `summary`/`keywords`, length limits, heading checks).
3. **Append-Section Mode + Richer Plain-Text Portable Text (`content.mjs`)** *(Small)*
   - Add an **"Append to body"** option so generated sections (e.g., an FAQ, takeaway, or outline) append Portable Text blocks to the end of `content` instead of replacing inline images.
   - Extend `portableText()` to support `### ` headings, `- ` bullet lists, and `1. ` numbered lists (which Lakefront's blog already styles with teal dashes and numbered tiles) while keeping the strict no-HTML guarantee.

---

### 2. Theme Studio (`admin.jsx` + `theme.mjs`) — *Better design workflow*

4. **Multi-Page Preview, Live Contrast Ratios & Copy Preview Link** *(Small)*
   - Let the Preview iframe switch routes (`/`, `/services`, `/hosting`, `/blog`) instead of only `/`.
   - Show exact WCAG contrast ratios (`ink/canvas`, `link/canvas`) live beside the color pickers instead of only pass/fail banners.
   - Add a **"Copy preview link"** button—`themeFromLink()` and `?studioPreview=` already work, so this is pure UI polish with zero backend risk.
5. **Saved Theme Presets & Previous-Theme Rollback** *(Small–Medium)*
   - Store a small list of named theme presets (plus the previously active theme) in private plugin KV so you can bookmark AI suggestions, switch between them in the preview, and roll back to the last live theme without wiping overrides completely.

---

### 3. Workers AI Settings & Observability (`settings.jsx` + `ai-settings.mjs`)

6. **Side-by-Side Model Comparison** *(Medium)*
   - Pick two candidate models (or two reasoning efforts on the same model, e.g., `high` vs `max`) and run the same synthetic task brief side by side—displaying elapsed ms, reported token usage (`result.usage`), format mode, and parsed output preview, with a one-click **"Select model"** action.
7. **Dashboard Brand Voice & Writing Rules** *(Small–Medium)*
   - Right now `voice` is fixed in `astro.config.mjs`, so refining tone or "never say…" rules requires a code deploy.
   - Add an optional **Writing guidance** field in **Model Studio → Settings** (stored in versioned `ctx.settings` with fallback to the site descriptor's `voice`) so editorial guidelines can be tuned live.
8. **Recent Runs Telemetry (Metadata-Only Ring Buffer)** *(Small)*
   - Store the last ~30 inference runs in private plugin KV with **metadata only** (timestamp, task, model, reasoning effort, elapsed ms, `result.usage` token counts, outcome: `ok` / `length` / `refusal` / `timeout` / `error`—never prompts or outputs).
   - Display a compact table in **Settings** so production truncations, slowdowns, or quota spikes are immediately visible.

---

### 4. Read-Only Assistant & Abilities (`assistant.*`, `abilities.mjs`)

9. **Live Read-Only Media Library Audit (Production Adapter)** *(Medium)*
   - Today image browsing only works in dev against the 15 fictional example images.
   - Add an opt-in production read-only adapter backed by EmDash's native `ctx.media` (gated by `media:read`, keeping search/filter terms in the browser and never sending media metadata to AI) so you can actually audit live uploads for blank alt text and check 21:9 hero / 4:3 card dimensions.
10. **Host-Registered Ability Workspace** *(Medium)*
    - `createPlugin` already supports `registerAbilities(registry)`, but the admin UI only renders hardcoded tabs for `theme` and `post`.
    - Let custom abilities registered by a site (for example, a Lakefront **Enquiry reply drafter** or **Service copy drafter**) optionally appear in Model Studio with auto-generated form + review output using their existing Zod schemas, permissions, and configured Workers AI model.

---

### My top 3 picks to start with
1. **#1 Draft-Aware Editing Modes** + **#3 Richer Portable Text (`###`, bullets, numbered lists)** — turns the saved-post sidebar from a one-time blank-page generator into something you'll actually use on every post without risking inline media.
2. **#2 Page Search & SEO Metadata Panel** — directly solves the "blocks aren't indexed, maintain `summary` & `keywords`" workflow in EmDash.
3. **#4 Multi-Page Preview + Contrast Ratios + Copy Preview Link** (or **#6 Side-by-Side Model Comparison**) — very clean, self-contained wins.

Which of these excite you most? We can pick one (or combine a couple) and design the exact UX, contracts, and test plan before writing code.
