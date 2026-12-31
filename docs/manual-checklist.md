# Manual UI checklist

Run after any change under `js/ui/` (AGENTS.md section 6, item 4). Serve over HTTP (`npm run dev` or `python -m http.server 8080`); `file://` does not load ES Modules.

Automated safety net: `node --test tests/*.test.js` (includes jsdom smoke tests). It does **not** replace this list: jsdom has no layout, drag-and-drop, or real text selection.

- [ ] Open the sample document; move between groups with `j` / `k`; set verified / read / needs-review with `v` / `r` / `f`.
- [ ] Select text and apply / remove a marker (`h`, `Shift+h`, context menu).
- [ ] Split, merge, and move a sentence (buttons and drag-and-drop); use "edit sentence".
- [ ] Open the clause workbench, create a pair with `c`, toggle "整合OK" for a pair.
- [ ] Type in a memo, the Japanese-paragraph editor, and the sentence editor; confirm values are shown and focus survives a re-render.
- [ ] Register a term from the context menu and from the quick-register bar; confirm the underline and warning strips appear, and that "許容・非表示" / "元に戻す" work.
- [ ] Import dialog, replace-source dialog, JSON export/import, XLIFF export/import, theme toggle, search and filters.
- [ ] Delete a document / clear the glossary: a confirmation dialog appears (Escape cancels, backup checkbox downloads a file). Header shows 保存済み after an edit.
- [ ] Undo / redo: split a sentence, press Ctrl+Z (outside text fields) and Ctrl+Shift+Z; the ↶ / ↷ buttons follow.
- [ ] Click a group: its sentence actions appear and the text does not jump; status buttons 未読 / 読了 / 確認済 / 要確認 work. At ≤960px width the sidebar starts closed and 目次切替 opens it over a backdrop; at ≤1280px the header links are under 「メニュー ▾」.
- [ ] Fold the top area with 「▲ 上部を畳む」 (or Shift+T): header and toolbar shrink, the 確認ポイント bar hides, the button shows ⚠ while warnings exist, and the choice survives a reload.
- [ ] Import dialog: focus starts in ドキュメント名; Tab stays inside; Escape returns focus to 新規読込. Paste text with a Latin-only Japanese paragraph: the preview says 「#n から英→和の交互の並びが崩れています」; 「位置で対応に切替」 fixes the pairing; 2列（TSV） reads `英文<Tab>和文` rows.
- [ ] JSON / XLIFF dialog: 「現在の文書の JSON を表示」 fills the text box and 「コピー」 copies it; pasting it into 「貼り付けて読み込む」 imports it.
- [ ] Open `?mode=agent`: the banner shows, status buttons / すべて確認済 / 訳漏れなし(仮) / 許容・非表示 are disabled, `v` does nothing, a new memo starts with 「[自動] 」. Reload without the parameter: normal screen.
- [ ] Open `#block=5`: block #05 is selected and scrolled into view; moving with `j` updates the address.
- [ ] DevTools: no CSP errors in the Console, zero external requests in the Network tab.
- [ ] Reload the page: previously saved documents and glossary are still there.
