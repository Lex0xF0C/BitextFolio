# Operating BitextFolio from browser automation

This page is for browser agents (AI agents that drive a browser) and for scripted tests
(Playwright and similar). People do not need it. It is in English like the other files under
`docs/`; the UI text it quotes is Japanese.

## 1. Open the page in automation mode

Open the page with `?mode=agent`, for example
`https://<owner>.github.io/BitextFolio/?mode=agent`.

- A banner 「自動操作モード中」 stays at the top while the mode is on.
- The mode is not saved. Reloading without the parameter returns to the normal screen.
- The page cannot tell an agent's click from a person's click. The mode prevents mistakes by
  an agent that opts in; it is not access control.

While the mode is on:

| What | Behaviour |
| --- | --- |
| Status buttons 未読 / 読了 / 確認済 / 要確認, 「すべて確認済」 | Disabled. The store refuses the change too. |
| 「整合OKにする」 (clause pair), 「訳漏れなし(仮)」, 「許容・非表示」 | Disabled (each records a human judgment). |
| Single-key shortcuts (`j` `k` `v` `r` `f` `t` `m` `h` `c` `Shift+T` `?`) | Ignored, so text typed into the wrong element changes nothing. `Escape` and `Ctrl+Z` / `Ctrl+Y` still work. |
| Memos | A new memo starts with 「[自動] 」. A memo a person wrote earlier is not relabelled. |
| Editing text, splitting / merging / moving sentences, importing, exporting | Allowed. |

Why: 確認済 is a state only a human sets (AGENTS.md P1). Dismissing a warning or recording
"no omission" is also a human judgment. An agent can point things out in memos; a person
decides.

## 2. Getting text in

- **Paste** into 「新規読込」 → 「対訳テキスト」 (the textarea is labelled), or upload a
  `.txt` / `.md` / `.tsv` file with the labelled file field.
- Choose the input mode in 「取り込み形式」 (buttons report `aria-pressed`):
  - 「交互対訳（言語を自動判定）」 (default): pairs by the detected language. A Japanese
    paragraph made only of Latin letters (references, names, `NIS2`) is detected as English
    and shifts the following pairs. The preview then says
    「#n から英→和の交互の並びが崩れています」.
  - 「交互対訳（位置で対応）」: 1st paragraph = English, 2nd = Japanese, and so on. Use this
    when the text is known to alternate; it never shifts. Character-type notes are shown in
    the preview for information only.
  - 「2列（英文<Tab>和文）」: one row per pair, English and Japanese separated by a tab.
    Spreadsheet-style quoting (`"..."`, `""`) is supported.
  - 「英語原文のみ」: English paragraphs only.
- Warnings in the preview name paragraphs as `#n`; each language toggle button is named
  「#n の言語を切替（現在: …）」.

## 3. Getting results out

Downloads may not be retrievable from a remote or sandboxed browser. In
「JSON / XLIFF入出力」 → 「テキストで書き出す・読み込む」:

- 「現在の文書の JSON を表示」, 「全ドキュメントの JSON を表示」,
  「現在の文書の XLIFF 2.1 を表示」 put the same content the download would contain into a
  read-only textarea (labelled 「書き出し内容: …」). Read its value, or press 「コピー」.
- 「貼り付けて読み込む（JSON / XLIFF 2.1）」 reads pasted JSON (starts with `{`) or XLIFF
  (starts with `<`).

## 4. Finding things on the screen

Use roles and accessible names, not CSS classes:

| Target | How to find it |
| --- | --- |
| Main text area | `main` named 「対訳本文」 |
| A block | `region` named 「ブロック #03」 (the block's `section`) |
| A group | `group` named 「ブロック #03 グループ 1（EN-1 ↔ JA-1）」; its status is in `data-status` |
| A group's status buttons | `group` named 「ブロック #03 グループ 1（…）の確認状態」 |
| A hint's dismiss button | button named 「<hint title>を許容・非表示」 |
| Document rows in the JSON / XLIFF dialog | buttons named 「「<title>」を開く」, 「「<title>」を削除」 |
| Dialogs | `dialog` named after its heading; focus moves into it and returns to the opener on close |
| Selected block in the sidebar | `aria-current="true"` |
| Errors | `.toast.is-error` with `role="alert"`; it stays until 「閉じる」 is pressed |

The review screen draws only the blocks near the viewport (virtual scrolling). To reach a
block that is not drawn yet, use the sidebar button, or open an address such as
`#block=120` (or `#block=120&group=<id>`). The address follows the selected group.

## 5. Things not to do

- Do not set 確認済 or any status, do not dismiss warnings, and do not mark clause pairs as
  matching, even outside automation mode. Leave those to a person.
- Do not send single letters to the page outside a text field.
- Do not delete documents or the glossary unless the person asked for it; each asks for
  confirmation in a dialog.
