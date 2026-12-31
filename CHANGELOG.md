# Changelog

All notable changes to BitextFolio are recorded in this file (newest first). Release procedure: `docs/releasing.md`.

## Unreleased

- Disabled buttons (including the ones locked in automation mode `?mode=agent`) now show the not-allowed cursor instead of the pointer, and no longer react to hover. Test: `tests/disabled-cursor.test.js`.

- Automation-friendly changes (people's screen and steps unchanged; guide: `docs/automation.md`). New import modes 「交互対訳（位置で対応）」 (pairs by order, so a Latin-only Japanese paragraph no longer shifts later pairs) and 「2列（英文<Tab>和文）」 (TSV, `.tsv` accepted); the import preview names paragraphs `#n` and shows where the EN/JA order first breaks. 「JSON / XLIFF入出力」 can show the export as text (with copy) and read pasted JSON / XLIFF. Automation mode `?mode=agent` (not saved): status changes, 「すべて確認済」, 「整合OK」, 「訳漏れなし(仮)」 and 「許容・非表示」 are locked, single-key shortcuts are ignored, new memos start with 「[自動] 」. Dialogs are named and keep focus; labels are tied to fields; segmented buttons report `aria-pressed`; blocks, groups, status buttons, hint buttons and document rows have names; the selected sidebar item has `aria-current`; error toasts stay until closed; `#block=12` opens a block and the address follows the selection. Saved data format unchanged. Tests: `tests/automation.test.js`, `tests/ui-a11y.test.js`, `tests/ui-automation.test.js`.

- New 「▲ 上部を畳む」 toggle in the header (Shift+T): folds the header and toolbar and hides the 確認ポイント bar to give the text about 80px more height; shows ⚠ while the hidden bar has items. Saved as a setting. Tests: `tests/ui-shell.test.js`.

- Review screen is denser: sentence actions (文を修正, 文を分割, ...) appear only in the selected group; the group status is one row of buttons (未読 / 読了 / 確認済 / 要確認) instead of a label + dropdown + 「確認済にする」, with 変更あり as a read-only badge. On narrow screens the sidebar starts closed and opens as a drawer with a backdrop (≤960px), and the header links move into a 「メニュー ▾」 dropdown (≤1280px). Saved data format unchanged. Tests: `tests/ui-shell.test.js`.

- Undo / redo for document edits: Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y) and ↶ / ↷ toolbar buttons. Covers sentence split/merge/move/edit, block operations, statuses, markers, clause pairs, memos (typing merged into one step), hint dismissals, and source replacement. History is kept in memory per document (up to 100 steps) and is not saved. Saved data format unchanged. Tests: `tests/undo-history.test.js`, `tests/ui-smoke.test.js`.

- Only the `v` key marks a group 確認済 (`Enter` removed; it also fired when a button had focus and silently verified the group). Deleting a document, clearing/replacing the glossary, deleting a glossary entry, and deleting legacy TM records now ask for confirmation, with an optional backup download for document delete and glossary clear/replace. Save failures are no longer silent: the header shows 保存済み / 保存中… / ⚠ 保存に失敗 with an error toast; pending saves are written when the tab is hidden or closed. Saved data format unchanged. Tests: `tests/data-safety.test.js`, `tests/ui-smoke.test.js`.

- Number check rewritten as one-to-one matching (`js/core/numbers.js`, used by `detectGroupHints`): numbers on both sides are paired and cancelled out, instead of testing substring presence in the other text. Fixes: English `89` no longer satisfied by the `89` in `1898年`; repeated numbers are counted; `2024/12/07` vs `2024年12月7日` (leading zero) and `10-20` vs `10〜20` / `10から20` / `03(1234)5678` no longer false-warn; letter-glued codes (`COVID-19`, `v2.0`) are not reported as numbers. New `NUMBER_ORDER` hint (info): the same numbers appear in a different order (e.g. `89 and 98` vs `98と89`, `3/4` vs `4/3`). Tests: `tests/numbers.test.js`. Saved data format unchanged.

- Number check: when the English text names a month (`January`, `Jan.`, `Sept.` ...) and the Japanese writes it as `N月` (e.g. `1月`, `1～3月`), the Japanese number is no longer reported as `EXTRA_JA_NUMBER` ("英文にない数値の混入疑い"). Backed by a fixed 12-month table in `js/core/months.js`. Only the matching month number is exempt; saved data format unchanged. Tests: `tests/months.test.js`.

- "Merge with next block + boundary sentence" (and plain block merge) renumbered every block with a fresh copy, which discarded all cached checks and forced a full recompute. Renumbering now copies only blocks whose index changed and carries their cached results over (`renumberBlocks` in `js/core/block-checks.js`). Results unchanged.

- Fixed multi-second freeze when pressing H (marker) on large documents. Cause: every UI refresh (marker add, toast show, toast hide = 3 per keypress) recomputed glossary matching and hint detection for every block via `computeProjectStats` and the sidebar. These per-block results are now memoized by block identity (`js/core/block-checks.js`), and `buildDuplicateJaIndex` caches per-block entries, so a marker edit re-checks only that block. Warning results are unchanged; saved data format unchanged. Tests: `tests/perf-markers.test.js`.

## v0.1.0 — 2026-12-06 (baseline after the improvement plan, phases 0-5)

- Added `docs/releasing.md` (tagging convention, pre-release checks, saved-data change rules, rollback). Convention from now: new entries go under `## Unreleased`; renamed to `## vX.Y.Z — date` when tagged.

## 2026-12-06

- Removed unused `normalizeTmSentence`, `createTmRecord`, `findTmMatches` from `js/core/tm.js` (owner approved; no app behavior change; `tm` store and legacy-TM migration kept). `metadata.json` is intentionally kept for now (owner: AI Studio behavior unknown).

- Phase 4: `npm run lint` now type-checks `js/core/` via JSDoc (`tsconfig.core.json`, `checkJs`, non-strict) and CI runs it; fixed inaccurate JSDoc types only (no runtime change; e.g. term status `'typo'` was missing from the documented type). Added `docs/manual-checklist.md` and a PR template mirroring the AGENTS.md section 7 report format.

- Phase 3 (UI) step 6: extracted the cell/clause context-menu handlers (`js/ui/selection-context-menus.js`, `truncateLabel` moved to `selection-utils.js`) from `js/ui/workspace.js`; remembered JA selection is now an explicit `selectionMemo` object. Behavior unchanged; jsdom test added. `workspace.js` 2,062 -> 1,679 lines (from 2,998 at the start of Phase 3).

- Phase 3 (UI) step 5: extracted the sentence row (`js/ui/sentence-node.js`) from `js/ui/workspace.js`; the drag payload is now an explicit shared `dragState` object. Behavior unchanged; jsdom test added. `workspace.js` 2,308 -> 2,062 lines.

- Phase 3 (UI) step 4: extracted the clause comparison workbench (`js/ui/clause-workbench.js`, takes explicit data and callbacks) from `js/ui/workspace.js` (behavior unchanged; jsdom test with real core data). `workspace.js` 2,686 -> 2,308 lines.

- Phase 3 (UI) step 3: extracted the quick-register bar (`js/ui/quick-register-bar.js`) and browser-selection helpers (`js/ui/selection-utils.js`) from `js/ui/workspace.js` (behavior unchanged; jsdom tests added). `workspace.js` 2,891 -> 2,686 lines.

- Phase 3 (UI) step 2: extracted the glossary strip and hint strip rendering from `js/ui/workspace.js` into `js/ui/machine-hints.js` (centralizes machine-hint wording/looks for P1 / section 4; behavior unchanged) with jsdom tests for wording, neutral info styling, and dismiss/restore callbacks. `workspace.js` 2,998 -> 2,891 lines.

- Phase 3 (UI) step 1: added jsdom (pinned ^26 so it runs on Node 20; jsdom 31 does not) as a dev-only dependency (owner approved 2026-12-06) and `tests/ui-smoke.test.js`, which boots the real app and checks the sample document renders and that statuses change only on human key presses. CI now runs `npm ci` first. Extracted the context menu from `js/ui/workspace.js` into `js/ui/context-menu.js` (behavior unchanged). Not shipped: jsdom is dev-only.

- Phase 2 (extraction 2): moved the glossary list search filter out of `js/ui/modals.js` into pure `filterGlossaryEntries` (`js/core/glossary-entry.js`) with tests; behavior unchanged.

- Phase 2 (extraction): moved the duplicated legacy-TM-to-glossary merge out of `js/state/store.js` into pure `planLegacyTmMerge` in new `js/core/glossary-entry.js` (behavior unchanged, now tested), and added `normalizeGlossaryEntry`, applied when glossary entries are read from storage, so old entries missing `jaAccepted`/`exactMatch`/etc. no longer risk a crash. `store.js` shrank by ~55 lines. Stored data is not rewritten.

- Split `tests/core.test.js` into per-topic files (no test content changed; 44 tests before and after) and removed its duplicate imports. Added `tests/compat.test.js` with old-format fixtures (`tests/fixtures/`): v1 backup migration, idempotent re-import, future-version rejection, legacy glossary/CSV, and a contract test pinning IndexedDB/localStorage names. Test-only; no app behavior change.

## 2026-12-05

- Added `.github/workflows/test.yml`: runs `node --test tests/*.test.js` on Node 20/22 for pushes to `main` and pull requests. Test-only; no build or deploy step (P6). Owner approved test-only Actions on 2026-12-05.

- Fixed glossary/TM matching misses: possessives and typographic apostrophes, hyphen/space compounds (`log-in` ⇔ `log in`), more irregular forms, British/American spelling folding, half-width kana with dakuten, decomposed dakuten, spaces next to Japanese, and サ変動詞 conjugations (`対応する` ⇒ `対応した`). Japanese term/text normalization now share one implementation. See `docs/decisions.md`.

## 2026-11-22

- Added OASIS XLIFF 2.1 bilingual export/import (`js/core/xliff.js`, `js/ui/interchange-panel.js`) with `state="initial"` enforcement when `<target>` is absent, `<cp hex="..."/>` invalid-XML encoding, `type="bitextfolio:marker"`, IRI-safe `original`, conditional `trgLang`, `canResegment="no"` + `bitextfolio:alignmentNote` for `n:m` groups (Option B), `<target order>`, multi-file unique group IDs, namespace & `en->ja` direction checks, `xml:space` normalization, `literalText` preservation for plain-text XLIFF imports (skipping inline Markdown stripping/tokenization), and P2 lossy-import notification, alongside `schemas/bitextfolio-export.schema.json` and stepwise `v1 -> v2` migration (`js/core/schema.js`).
- Extended deterministic term candidate extraction (`extractTermCandidates`) from 3-gram to 7-gram with per-sentence boundaries, full-span `alreadyInGlossary` checks, and UI controls for word-count range (`1〜7語` / `2〜7語` / `4〜7語`) and display limits (`40件` / `200件` / `500件`, default `200件`).
- Made the Translation Memory / Glossary list, candidate extraction results, and reverse-lookup boxes in `modals.js` taller (`420px` default with sticky table headers) and vertically resizable (`resize: vertical`) inside a wider modal (`is-wide`).
- Added per-entry `exactMatch` option (`単複・活用を区別する（厳密一致）`) in glossary/TM entries, quick-register bar, and CSV/TSV import/export to disable automatic plural/inflection stem matching when singular and plural forms require distinct translations.
- Extracted pure virtual-window range and scroll-anchoring math from `js/ui/workspace.js` into `js/core/virtual-window.js` with unit tests (§5.3 step 1).
- Fixed `el()` in `js/ui/render-helpers.js` to set `.value` directly for `<textarea>`, `<input>`, `<select>`, and `<option>` elements so existing memo, sentence-edit, Japanese-block, and abbreviations values populate properly.
- Separated machine glossary match styling and warning wording from human confirmation (`P1` / `§4`): changed `.glossary-ok-line` to neutral info blue (`--status-read-fg`) with `ℹ 登録訳語を検出`, and updated warning labels to factual phrasing (`非推奨訳語の候補を検出`, `登録訳語が未検出`, `用語未一致・非推奨候補`).
- Removed unused `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API` from `metadata.json` (`P3` / `P4`).
- Added `tests/invariants.test.js`, `tests/render-helpers.test.js`, `CHANGELOG.md`, and `docs/decisions.md` per `AGENTS.md`.
- Fixed in-place `Set` mutation on `state.openMemoGroupIds` in `js/state/store.js` and extracted shared term-wrapping helper `wrapTermHighlightNode` in `js/ui/render-helpers.js`.
- Added 1-click combined block + boundary sentence merge actions (`次ブロック＋境界文結合` on block headers and `次ブロック＋次文結合↓` on the last sentence of a block when the following block has sentences in that language).

## 2026-11-21

- Updated `AGENTS.md` to establish Tier 1 principles (P1–P6), §4 vocabulary/visual rules, UI refactoring constraints, verification checklist, and known gaps.
- Implemented deterministic fuzzy Japanese typo / omission / insertion / adjacent-swap detection (`findJapaneseFuzzyTermSpans` via semi-global Damerau-Levenshtein DP with particle/punctuation boundary guards), ON/OFF toggle, 3-character minimum-length option, wavy red highlight (`.is-typo`), and dismissal/restore support.
- Unified Translation Memory (word/phrase level) with Glossary & Reverse Lookup, stopped auto-saving whole sentences as TM records on `verified`, and added dashed underline highlighting for registered EN/JA terms.
- Added marker support inside Clause Comparison workbench cards and fixed auto-scroll triggering unexpectedly during manual scrolling.
