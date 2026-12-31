# Design Decisions (`docs/decisions.md`)

Architectural and algorithmic decisions for BitextFolio, including rationale, numeric thresholds, false-positive trade-offs, and rejected alternatives.

---

## 2026-12-31 — Automation-friendly changes (owner approved the proposal "BitextFolio 自動操作に向けた改善提案", E1–E14)

- **Automation mode (`?mode=agent`)**: opt-in by URL only, not saved. Disables and refuses (in the store) every operation that records a human judgment: status changes, 「すべて確認済」, 「整合OK」 on clause pairs, 「訳漏れなし(仮)」, and 「許容・非表示」. Single-key shortcuts are ignored (Escape and Ctrl+Z / Ctrl+Y stay). New memos start with 「[自動] 」; a memo a person wrote earlier is never relabelled. Owner decisions (2026-12-31): stop all four status buttons (未読 / 読了 / 確認済 / 要確認, because 読了 and 要確認 also read as a person's mark); mark memos with a prefix instead of a new data field; enter by URL only.
  - **Limit**: a page cannot tell a person's click from an agent's click (both are trusted events). The mode prevents mistakes by an agent that opts in; it is not access control. P1 is strengthened, not changed.
  - **Rejected**: detecting automation (`navigator.webdriver` etc.; unreliable and would penalise assistive tools); a saved setting (a person could stay locked out without noticing); a new `setBy` field on statuses (schema change for a guard that cannot be enforced anyway).
- **Position-based pairing (「交互対訳（位置で対応）」)**: pairs paragraphs by order only. Reason: on 2026-12-30 an agent import of a paper shifted every pair after a Japanese paragraph made only of Latin letters (references, names, `NIS2`), because the default pairing follows the character-ratio language detection. Language detection is not used for pairing in this mode. Character-type notes (an English position classified as Japanese; a Japanese position with no Japanese characters that differs from its English paragraph) are shown in the import preview only, never stored as block warnings, so no dismissal path is needed (P2). The automatic mode stays the default (owner decision).
- **Import preview by paragraph number**: warnings show `#n`, language toggles are named 「#n の言語を切替（現在: …）」, and the first place where the EN, JA, EN, JA order breaks is shown with buttons to jump there or switch to position-based pairing. The preview lists at most 400 paragraphs (all are imported); beyond that the DOM gets slow and the list is not useful to read.
- **Two-column TSV import (「2列（英文<Tab>和文）」)**: one row per pair, spreadsheet-style quoting. Rows are paired by position; extra columns are reported and ignored.
- **Text export / import**: the JSON / XLIFF dialog can show the same content as the download in a read-only textarea and copy it, and can read pasted JSON or XLIFF. Reason: downloads cannot always be retrieved (remote browsers used for automation, locked-down PCs). The clipboard is local (P4).
- **Names and states**: blocks are named regions, groups are named groups with `data-status`, status button groups and hint dismiss buttons name their target, document rows in the JSON / XLIFF dialog name the document, segmented buttons report `aria-pressed` (the status filter was a `tablist` without tabs; now a button group), the selected sidebar item has `aria-current`, the main area is named 「対訳本文」. Sidebar previews keep the first 40 characters in the button (the full text is in `title`); the screen already showed them with an ellipsis, but with 274 blocks the full texts made the accessibility tree about 110,000 characters long.
- **Dialogs**: named after their heading, focus moves to the first field when opened, Tab stays inside, focus returns to the opener on close (same behaviour as the confirmation dialog). Labels are tied to their fields.
- **Error toasts stay until closed** (role="alert", 「閉じる」), at most 3, the same message once. Info toasts still disappear after 3.4 s.
- **Address fragment**: `#block=12` or `#block=12&group=<id>` selects and scrolls there on load and on `hashchange`; the fragment follows the selected group via `history.replaceState` (no history entry per j / k step). The fragment is not sent to the server (P4).
- **Not done**: Playwright (a new dev dependency needs owner approval); jsdom tests cover the new behaviour instead (`tests/ui-a11y.test.js`, `tests/ui-automation.test.js`, `tests/automation.test.js`).

---

## 2026-12-12 — Fold the top area to enlarge the text area (owner request)

- **Decision**: a header toggle 「▲ 上部を畳む」 / 「▼ 上部を表示」 (also Shift+T outside text fields) folds the top area: header 56px -> 40px, toolbar padding and control heights reduced, and the 確認ポイント warning bar hidden. At 1440x800 the text viewport starts at 75px instead of 153px; at 1100px at 109px instead of 198px. The choice is saved as the `compactChrome` setting (absent in old data = not folded).
- **Why the warning bar may be hidden**: the owner asked for more room for the text. To avoid silently hiding machine findings, the toggle reads 「▼ 上部を表示 ⚠」 while the hidden bar has items, and the per-group warning strips, the sidebar ⚠ marks, and the 警告・不一致 filter stay visible.
- **Rejected**: auto-hiding the header on scroll (moves the layout while reading, and the virtual window would have to recompute on every direction change); hiding the toolbar entirely (filters and undo/redo are used often).
- Pushed directly to main at the owner's request (2026-12-12).

---

## 2026-12-12 — Denser review screen: actions on the selected group, status toggle, narrow-screen shell

- **Sentence actions (B1)**: the six links under every sentence (文を修正, 文を分割, 次文と結合, ↑/↓ ペア, 対応なし枠へ) took about 40% of the reading area, so only 2-3 pairs fit on screen. They are now shown only in the selected group (click a group or use j / k) or while keyboard focus is inside the sentence. The marker chip (マーカ済 n% ×) stays visible because it reports state. Hover does not reveal them, because showing/hiding on hover would move the text while reading. When the selection changes, the newly selected group is kept at the same screen position (`js/ui/selection-anchor.js`) so the clicked text does not jump; at the very top of the document this is not possible (scrollTop cannot go below 0).
- **Status toggle (B2)**: the label, dropdown, and 「確認済にする」 button showed the same state up to three times. Replaced with one row of buttons 未読 / 読了 / 確認済 / 要確認 (`js/ui/status-buttons.js`), active state shown by icon + text + pressed style. 変更あり is set by the source-replacement diff, not by a person, so it is a read-only badge, not a button (P1: no control lets a human "choose" a machine state, and it disappears once a human picks a status).
- **Narrow screens (B3)**: at ≤960px the sidebar (already an overlay there) starts closed, opens with 目次切替 over a backdrop, and closes on backdrop click or after jumping to a block. At ≤1280px the six header links move into a 「メニュー ▾」 dropdown; before, they were cut off at 1280px and overlapped the document selector below ~1000px. Breakpoints: 960px reuses the existing single-column rule; 1280px is where the links stopped fitting beside the selector in testing.
- **Also**: filter tabs in the workspace toolbar use 7px side padding (was 10px) so the toolbar with ↶ / ↷ stays on one row at 1440px.
- **Rejected**: an "always show actions" setting (adds a toggle before anyone asked for it; can be added later), a "⋯" overflow menu per sentence (one more click for the most frequent edits).

---

## 2026-12-12 — Undo / redo of document edits (`js/core/undo-history.js`)

- **Decision**: one linear undo/redo history per document, in memory only (lost on reload; not saved to IndexedDB or JSON). Every change that goes through the store's `updateActiveProject` is one step: sentence split/merge/move, sentence edit, Japanese-paragraph edit, block merge/swap/realign, statuses, temporary "訳漏れなし", markers, clause pairs, memos, hint dismissals, and source replacement. Remembering the focused group is not a step. Keys: Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z or Ctrl+Y (outside text fields, where the browser's own undo applies); toolbar buttons ↶ / ↷.
- **Why linear and not a separate history for statuses (as first suggested in the plan)**: each step is a whole-document snapshot. With two histories, undoing a structural edit would also roll back statuses set after it, or a status undo could target a group that a later split removed. One linear history behaves like any text editor and is predictable.
- **Thresholds**: `UNDO_LIMIT = 100` steps per document (enough for a session's recent edits; snapshots share unchanged blocks, so memory stays small). `COALESCE_MS = 1500`: keystrokes in the same memo / clause note within 1.5 s form one step, so undo does not walk back one character at a time.
- **P1**: undo can restore a 確認済 that a human set earlier, and redo can re-apply it. Both are explicit human actions restoring a human-set state; no machine path sets `verified`.
- **Not in the history**: glossary edits, settings, document delete (protected by a confirmation dialog instead), and JSON import (an imported document replaces its history).
- **Rejected**: persisting history (larger saved data, and old snapshots would need schema migration); per-block histories (cross-block merges would not fit).

---

## 2026-12-12 — Data-safety: `v`-only verify key, confirm before delete, visible save failures

- **Decision (verify key)**: only `v` sets a group to 確認済. `Enter` is no longer bound (owner decision 2026-12-12). Reason: the global shortcut handler ignored keys only in INPUT/TEXTAREA/SELECT, so pressing Enter on a focused button both activated the button and silently marked the group verified (reproduced in Chromium). An unintended human-looking `verified` is as harmful as an automatic one (P1). Letter shortcuts still work while a button has focus, because after a mouse click focus stays on the button and blocking `j`/`k`/`v` there would break the keyboard workflow.
- **Decision (destructive actions)**: deleting a document, clearing the glossary, deleting a glossary entry, deleting legacy TM records, and replacing the glossary on CSV/TSV import now ask first in a dialog (`js/ui/confirm-dialog.js`, wrappers in `js/ui/destructive-actions.js`). Document delete and glossary clear/replace offer a backup download (checked by default; JSON for documents, CSV for the glossary, both re-importable). Focus starts on "キャンセル" so an accidental Enter does not delete. Backups are local downloads only (P4).
- **Decision (saving)**: `saveProject` / `saveGlossaryEntry` now throw `StorageWriteError` when nothing was stored; the store wraps them (`js/state/save-tracker.js`) so UI flows keep working with in-memory data while the header shows 保存済み / 保存中… / ⚠ 保存に失敗 and an error toast appears once. The error state is sticky until a later write succeeds. IndexedDB writes resolve on transaction `complete` instead of request `success`. The localStorage fallback is used only when IndexedDB is unavailable: when IndexedDB opens but a write fails, the fallback would never be read back on load, so it only hid the loss. Debounced saves are flushed on `visibilitychange`/`pagehide`; closing the tab while the last write failed shows the browser's leave-page prompt. `navigator.storage.persist()` is requested once (local only).
- **Also fixed**: after a debounced save, the store replaced the in-memory project with the copy taken when the save started, which could drop edits made while the write was in flight. It now keeps the in-memory project.
- **Not changed**: settings writes (`setSetting`) still fall back silently; they hold preferences, not review work. "Saved" uses a neutral grey, not green (green is reserved for human-set states, §4).
- **Rejected**: `window.confirm()` (not styleable, blocks the page, and cannot offer the backup option); automatic backup downloads without asking (surprising downloads); an undo history for deletes (planned separately as A4 for editing).

---

## 2026-12-06 — Removed unused sentence-level TM matching (`js/core/tm.js`)

- **Decision**: delete `normalizeTmSentence`, `createTmRecord`, `findTmMatches` (owner approved). They were only referenced by a test; the app stopped auto-saving whole sentences as TM records when TM and glossary were unified (2026-11-21).
- **Kept**: `buildCharNgrams` / `jaccardSimilarity` (used by hints), `exportTmAsTmx`, term-candidate extraction, and the `tm` IndexedDB store plus the load/import-time migration of legacy short-phrase TM records into the glossary (`planLegacyTmMerge`), so data saved by older versions still loads.
- **Reason**: dead code adds reading cost and suggests a TM feature that does not exist (P2: nothing in the UI explains such matches).
- **Rejected**: removing the `tm` object store (would orphan data of older versions; DB_VERSION must not go down).

---

## 2026-12-06 — jsdom as a dev-only dependency; UI smoke test

- **Decision**: add `jsdom` to `devDependencies` and a smoke test (`tests/ui-smoke.test.js`) that boots `index.html` + `js/main.js`. CI runs `npm ci` before `node --test`.
- **Reason**: `workspace.js` / `modals.js` had no automated tests, which made extraction (AGENTS.md section 5) risky. The smoke test catches broken imports, boot errors, and regressions in rendering and in the P1 rule that `verified` is set only by a human key press.
- **Limits**: jsdom has no layout, so `clientHeight` is stubbed; it does not replace the manual UI checklist (AGENTS.md section 6, item 4).
- **Compatibility / principles**: not shipped (P6 unchanged: static delivery, no build). Owner approved on 2026-12-06 as required by AGENTS.md section 5 rule 7.
- **Rejected**: Playwright (heavier dependency, browser download).

---

## 2026-12-05 — Glossary / TM matching robustness (`js/core/glossary.js`)

- **Decision**: fix cases where registered terms were silently not matched (which then produced a false "登録訳語が未検出" warning):
  1. EN tokenizer folds typographic apostrophes/dashes and full-width alphanumerics to ASCII (length-preserving, so offsets stay valid). Previously `user’s` matched `user` but `user's` did not.
  2. Possessive stems (`user's`, `users'`), more irregular forms (`made`, `chose`, `mice`, ...), and rule-based British/American folding (`organisation`/`organization`, `analyse`/`analyze`, `colour`/`color`, `centre`/`center`).
  3. Hyphenated words are split into tokens flagged first/last-of-compound: `log-in` ⇔ `log in`, `state-of-the-art` ⇔ `state of the art`; a match may not start/end inside a compound, so `back` still does not match `back-end`.
  4. JA normalization is now ONE implementation (`normalizeJapaneseWithMap`; `normalizeJapaneseText` delegates to it). Before, the term used whole-string NFKC while the text used per-character NFKC, so half-width kana with dakuten (`ｶﾞｲﾄﾞ`) and decomposed dakuten never matched. Spaces touching Japanese characters are ignored (`Web サイト` = `Webサイト`).
  5. サ変動詞: a registered term ending in `する` (stem 2+ chars) also matches stem + `し/さ/す/せ` (`対応した`, `確認される`).
- **False positives**: irregular-table entries such as `left`→`leave`, `found`→`find`, `saw`→`see` are ambiguous words and can produce an extra underline; users dismiss via the existing allow/hide path or set `exactMatch`. The サ変 rule requires a conjugating char, so `確認の結果` does not match `確認する`.
- **Compatibility**: stored data format is unchanged. All changes only make matching more permissive in the cases above; no migration needed.
- **Rejected**: bundling a lemma dictionary or Japanese morphological analyzer (violates P3); generic godan/ichidan Japanese verb conjugation (too many false positives without a dictionary); hiragana⇔katakana equivalence.
- **Owner approval (2026-12-05)**: the ~75-entry irregular-form rule table was approved by the owner (P3 check). Godan/ichidan Japanese verb conjugation is deliberately left unsupported for now, per the owner.

---

## 2026-11-22 — XLIFF 2.1 Data Interchange, JSON Schema (`v2`), and Stepwise Migrations (`js/core/schema.js`, `js/core/xliff.js`)

- **Decision**:
  1. Add OASIS XLIFF 2.1 (`urn:oasis:names:tc:xliff:document:2.0`, `version="2.1"`) bilingual export and import via a DOM-free, DTD/ENTITY-rejecting XML parser in `js/core/xliff.js`. Enforce XLIFF 2.1 constraints: `state="initial"` on segments without `<target>` (§4.3.1.31), `canResegment="no"` + `bitextfolio:alignmentNote` for `n:m` groups (`enIds.length !== jaIds.length`, Option B as approved by owner), `<cp hex="..."/>` for XML-invalid chars including `U+FFFE`/`U+FFFF` (§4.2.3.1), custom annotation `type="bitextfolio:marker"` (§4.3.1.40 / §4.7.3.1.4), percent-encoded IRI `original` (§4.3.1.25), conditional `trgLang` (§4.2.2.1), `<target order>` reordering (§4.3.1.24), fresh unique group IDs across `<file>` elements, strict root `xmlns` and `en -> ja` direction validation, `xml:space` normalization (§4.3.2.2), and P2 toast notification for non-roundtrippable XLIFF features.
  2. Keep external XLIFF `state="final"` mapping to `'verified'` (reviewed and explicitly approved by owner on 2026-11-22).
  3. Set `literalText: true` on XLIFF-imported `SentenceItem`s (and preserve across split/merge/edit/schema normalization) so plain-text structured imports skip inline Markdown stripping (`stripInlineMarkup`) and inline tokenization (`tokenizeInlineMarkup`), protecting `snake_case` underscores and literal asterisks from corruption and marker offset drift (Option (b) approved by owner on 2026-11-22).
  4. Define `schemas/bitextfolio-export.schema.json` (`schemaVersion: 2`) and implement handwritten deterministic schema validation + stepwise `vN -> vN+1` migrations (`migrateProject`, `migrateExportPayload`, `parseAndValidateImportPayload`) in `js/core/schema.js`, applied on both JSON import and IndexedDB load.
- **Reason**:
  - Keeping per-sentence `<segment>`s with `canResegment="no"` and an explanatory `bitextfolio:alignmentNote` (Option B) preserves exact sentence granularity for BitextFolio round-trips while explicitly communicating `n:m` group boundaries to external CAT tools without leaking structural notes into user `memo`s.
  - Preserving `state="final"` → `'verified'` matches the owner's XLIFF CAT workflow expectations (`final` signifies completed review in external CAT tools), while `reviewed` and `translated` continue to map to `'read'`.
  - Using per-sentence `literalText: true` rather than changing global Markdown parsing avoids breaking existing Markdown-formatted `.txt`/`.md` documents while keeping XLIFF plain text exact.
  - Using a pure JS XML parser and handwritten schema validator satisfies `P4` (zero external network/DTD fetching), `P5` (zero `innerHTML`), `P6` (zero dependencies/build steps), and the DOM-free `js/core/` boundary.
- **Rejected options**: Switching to Option A single-`<segment>` `n:m` concatenation (loses direct segment-level mapping in CAT UIs), downgrading `state="final"` without `subState` to `'read'`, rewriting global `INLINE_TOKEN_RE` regex (Option (a)), adding `ajv`/`fast-xml-parser` npm dependencies (`P6`), or using `DOMParser` in `js/core/`.

---

## 2026-11-22 — 7-Gram Term Candidate Extraction & Configurable Display Limit (`40` / `200` / `500`)

- **Decision**: Extend `extractTermCandidates` in `js/core/tm.js` from 1–3 word n-grams to 1–7 word n-grams (`minN` / `maxN` configurable in UI as `1〜7語`, `2〜7語`, `4〜7語`), raise default `maxResults` from `40` to `200` (UI selectable: `40件` / `200件` / `500件`), tokenize English sentences individually within each alignment group, cache Japanese co-occurrence extraction after slicing `maxResults`, and require full-span glossary coverage (`sp.start === 0 && sp.end === bestDisplay.length`) for `alreadyInGlossary`.
- **Reason**:
  - Multi-word legal/technical terms frequently span 4–7 words; capping at 3-grams missed longer recurring phrases, while capping output at 40 items sorted by frequency caused 1-grams to crowd out multi-word terms and hid `1回以上出現` candidates whenever 40+ higher-frequency items existed.
  - Using substring glossary matching caused a registered 1-word entry to mark 2–7 word compound phrases containing it as "already registered", pushing them to the bottom of the list.
  - Computing Japanese co-occurrence terms lazily after sorting and slicing keeps `minFreq = 1` + 7-gram + `500件` responsive in the browser.
- **Rejected options**: Unbounded DOM rendering of all `1..7`-grams (would risk UI slowdowns on large documents when `minFreq = 1` produces thousands of unique 7-grams).

---

## 2026-11-22 — Per-Entry Inflection Opt-Out (`exactMatch`) for Glossary / TM Entries

- **Decision**: Add an optional boolean `exactMatch` (`単複・活用を区別する（厳密一致）`, default `false`) per glossary/TM entry, supported in the registration modal, inline quick-register bar, and CSV/TSV I/O (with 6-column legacy CSV fallback).
- **Reason**: Automatic bidirectional stem normalization (`-s`, `-ies` ↔ `-y`, `-ed`, `-ing`, etc.) is convenient for general vocabulary, but causes false missing-translation warnings when singular and plural forms carry distinct legal or technical translations and are registered as separate entries. Making opt-out explicit per entry preserves existing behavior for legacy entries while giving reviewers exact control when needed.
- **Rejected options**: Disabling automatic inflection globally (would break matching of regular verb/noun inflections for existing glossaries), or implicitly suppressing stem matches whenever another exact entry exists (harder for reviewers to predict and inspect).

---

## 2026-11-22 — Virtual-Window Pure Calculation Extraction (`js/core/virtual-window.js`)

- **Decision**: Extract `computeVirtualWindowRange` and `computeAnchoredScrollTop` from `js/ui/workspace.js` into a DOM-free `js/core/virtual-window.js` module with TDD unit tests in `tests/core.test.js` (§5.3 step 1).
- **Reason**: Isolating virtual-scroll indexing and anchor compensation into pure functions makes edge cases (empty lists, overscan bounds, jitter thresholds) testable without a browser DOM and begins shrinking `workspace.js` incrementally with minimal regression risk.
- **Rejected options**: Moving DOM-coupled rendering helpers out of `workspace.js` before extracting pure calculations (higher regression risk without DOM tests).

---

## 2026-11-22 — Owner Decisions on §8 Gaps (`confirmedAlignment`, Glossary Styling/Wording, `metadata.json`)

- **Decision (confirmedAlignment)**: Retain `confirmedAlignment` data model and initial 1:1 assignment behavior as-is (explicitly approved by owner).
- **Reason**: Changing `confirmedAlignment` semantics or renaming the field impacts existing `UNCONFIRMED_GROUP` warnings, block mismatch counters, and saved project compatibility; current behavior matches the reviewer's workflow expectations while `status === 'verified'` remains strictly human-only.
- **Decision (Glossary UI & Wording)**: Replace green/`✓` on `.glossary-ok-line` with neutral info blue (`--status-read-fg`) and `ℹ 登録訳語を検出`, and change warning headings (`用語注意` / `用語不統一`) to factual observation wording (`非推奨訳語の候補を検出` / `登録訳語が未検出` / `用語未一致・非推奨候補`).
- **Decision (`metadata.json`)**: Clear `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API` (`majorCapabilities: []`) to align manifest metadata with `P3` and `P4`.

---

## 2026-11-22 — Invariant Test Suite & Zero-Build Enforcement

- **Decision**: Enforce P1, P2, P4, P5, P6, and the DOM-free `js/core/` boundary via automated Node.js tests in `tests/invariants.test.js`, alongside `tests/core.test.js`.
- **Reason**: Automated verification catches regressions in CSP compliance, relative-path static delivery, and P1/P2 invariants before release without adding external test frameworks or build tools.
- **Rejected options**: Adding third-party linters or browser test runners (adds dev dependencies and contradicts the lightweight zero-build workflow unless explicitly approved).

---

## 2026-11-22 — Combined Block & Boundary Sentence Merge (`mergeWithNextBlockAndBoundarySentences`)

- **Decision**: Keep two separate user actions: existing `次ブロックと結合` (paragraph-preserving structural merge) and the new `次ブロック＋境界文結合` / `次ブロック＋次文結合↓` (merges adjacent blocks and collapses mid-sentence splits across blank lines for `'both'`, `'en'`, or `'ja'`).
- **Reason**: Blank lines in pasted documents sometimes split a single sentence in half across blocks. Combining both steps preserves existing sentence markers, statuses, and memos without forcing the user to click twice or lose alignment work.
- **Rejected options**: Replacing `次ブロックと結合` with boundary merging by default (would silently fuse distinct paragraphs' boundary sentences when users only want to join two paragraphs into one block).

---

## 2026-11-21 — Deterministic Fuzzy Japanese Typo / Omission / Insertion Check (`findJapaneseFuzzyTermSpans`)

- **Decision**: Detect 1–2 character substitutions, omissions (脱字), insertions (衍字), and adjacent swaps (Damerau-Levenshtein) against registered glossary/TM terms whenever an English term matches in the group and no exact Japanese match is found. Provide an explicit ON/OFF toggle (`fuzzyTypoCheck`), configurable minimum length (`fuzzyMinLength`: 4 default, optional 3), wavy red underline (`.is-typo`), and per-occurrence dismissal (`許容・非表示`).
- **Reason**:
  - **Minimum length (`fuzzyMinLength >= 4` default, optional `3`)**: 1–2 character Japanese words with 1 edit distance produce severe false positives (e.g., matching unrelated particles or common 2-kanji compounds). 4+ characters keep precision high for katakana/kanji technical terms, while offering 3 characters as an opt-in setting for strict terminology review.
  - **Edit budget (`maxEdits = termLen >= 9 ? 2 : 1`)**: Allows 1 edit for terms of length 3–8 and up to 2 edits only for long terms of 9+ normalized characters to avoid spurious matches on medium-length words.
  - **Boundary guards**: Leading/trailing hiragana particles (`は`, `が`, `を`, etc.) and punctuation are blocked from absorbing the edit budget unless they actually belong to the term, preventing unrelated words plus an adjacent particle from matching as a 1-character insertion.
- **How false positives appear & how users dismiss them (P2)**:
  - False positives can occur when a short/medium term shares characters with another phrase in the same sentence, or when an author intentionally paraphrases using a near-homograph.
  - Each warning displays `⚠ 誤記・脱字の疑い`, the detected text, the exact character-level operation (`diffSummary`), and the registered term pair, with a direct `許容・非表示` button (stored by deterministic `hintId` in `project.dismissedHints`, restorable individually or globally) plus a toolbar ON/OFF toggle.
- **Rejected options**:
  - Bundling a Japanese morphological dictionary or phonetic/embedding model (violates P3 and increases bundle size/opacity).
  - Running fuzzy search across all glossary entries regardless of English match (would cause alert fatigue on unrelated Japanese words).

---

## 2026-11-21 — Word/Phrase-Level Translation Memory Unified with Glossary

- **Decision**: Unify Translation Memory, Glossary consistency checking, and JA→EN reverse lookup into a single term/phrase store, and stop automatically saving whole sentences into TM when a group is marked `verified`. Highlight matched registered terms with dashed underlines on both English and Japanese text.
- **Reason**: Storing full sentences on every verification polluted TM with sentence-specific noise and slowed review. Phrase/word entries are reusable across documents and enable exact + fuzzy consistency checks.
- **Rejected options**: Retaining automatic sentence-level TM capture alongside phrase entries (caused redundant UI tabs and noisy suggestions).

---

## 2026-11-21 — Tier 1 Principles: Explainability, Verifiability, and No Automation Bias

- **Decision**: Never bundle dictionaries, corpora, LLMs, or ML models (`P3`); keep all processing 100% browser-local with `connect-src 'none'` (`P4`); use zero-build native ES Modules with relative paths (`P6`); reserve `verified`, green, and `✓` strictly for human actions (`P1`).
- **Reason**: Documents under review may be confidential, and human reviewers must be able to inspect why every warning appeared without being misled by machine-generated "OK" signals.
- **Rejected options**: Using client-side ML weights, external translation APIs, or build-step bundlers required for production deployment.

---

## 2026-12-06 — Memoize per-block glossary/hint checks by block identity

- **Decision**: Cache glossary-issue and active-hint counts per block object (WeakMap), keyed also on glossary array, `jaNormOptions`, dismissed hints, and a fingerprint of duplicated-JA index entries.
- **Reason**: H-key marker add froze the UI for seconds on large documents because each of ~3 refreshes recomputed all blocks. Blocks are immutable, so identity-keyed caching is exact; no thresholds or warning logic changed (P2 unaffected: no new rules, no new false positives).
- **Rejected options**: Skipping stats on marker-only changes (fragile special-casing); debouncing renders (hides the cost, leaves other edits slow).

---

## 2026-12-06 — Month-name table for the JA extra-number check

- **Decision**: Add a fixed 12-month table (full names and common abbreviations, `js/core/months.js`). In `EXTRA_JA_NUMBER`, a Japanese `N月` (also the first half of `N～M月`) is skipped when the English names month N. Capitalization is required so modal `may` / verb `march` do not count.
- **Reason**: `January` in English vs `1月` in Japanese made the Japanese digit look like contamination (false positive). `MISSING_NUMBER` is unaffected because month words are not extracted as numbers.
- **P3 check**: a rule table of 12 items (like the owner-approved irregular-form table), not a dictionary or corpus; owner requested "保有" of month data on 2026-12-06. Not persisted, so saved data and old versions are compatible.
- **False positives/negatives**: a capitalized `May`/`March` at sentence start can exempt a coincidental `5月`/`3月` in the Japanese (a missed warning, narrow). Wrong month (`January` vs `2月`) still warns.
- **Rejected**: exempting every `N月` regardless of English (hides real mismatches); kanji-numeral months (`十二月`) are not digits so were never flagged.

---

## 2026-12-07 — One-to-one number matching and order hint

- **Decision**: Replace the substring-presence number check with one-to-one matching (`js/core/numbers.js`). Exact-key pairs are cancelled first (commas, `%`, leading zeros ignored), then hyphen compounds (`10-20`, `2024-12-07`) are split and re-matched. Unmatched English numbers → `MISSING_NUMBER`, unmatched Japanese → `EXTRA_JA_NUMBER` (single-digit counters, month names, letter-glued codes stay matchable but are never reported). Paired numbers whose order differs → new `NUMBER_ORDER`, severity `info`.
- **Reason**: Substring presence hid real errors (`89` vs `1898`, swapped `89`/`98`, repeated numbers) and caused false warnings (`07` vs `7`, `10-20` vs `10〜20`). Owner requested the cancel-out approach.
- **P2/P3 check**: no dictionary or new rule table; `NUMBER_ORDER` is `info` because natural word-order changes (`3/4` vs `4分の3`, date order) will sometimes trigger it.
- **Not handled**: kanji numerals and unit conversion (`千二百`, `$5.5 million` vs `550万ドル`) still warn; would need a rule table (P3 discussion).

