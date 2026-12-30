/**
 * Export and import as text (表示してコピー / 貼り付けて読み込み), next to the file
 * download and file upload in the JSON / XLIFF dialog.
 *
 * Why: in some environments a download cannot be retrieved (remote or sandboxed
 * browsers used for automation, locked-down PCs), and a file picker cannot always be
 * used. Showing the same content as text lets it be copied, and pasting lets it be read
 * back. The content is exactly what the download would contain.
 * P4: nothing leaves the browser; the clipboard is local. P5: el() only.
 */

import { exportProjectToXliff21 } from '../core/xliff.js';
import {
  buildAllProjectsExportPayload,
  buildProjectExportPayload,
  parseImportedJson,
} from '../storage/json-io.js';
import { uniqueId } from './dialog-a11y.js';
import { el } from './render-helpers.js';

/**
 * @param {string} text
 * @returns {'json'|'xliff'|null}
 */
export function detectInterchangeFormat(text) {
  const t = String(text || '').replace(/^\uFEFF/, '').trimStart();
  if (t.startsWith('{')) return 'json';
  if (t.startsWith('<')) return 'xliff';
  return null;
}

/**
 * @param {any} activeProj
 * @param {any} store
 * @returns {HTMLElement}
 */
export function renderTextInterchangeSection(activeProj, store) {
  const outputId = uniqueId('export-text');
  const pasteId = uniqueId('import-text');
  const outputLabel = el('label', {
    className: 'form-label',
    for: outputId,
    textContent: '書き出し内容（未表示）',
  });
  const output = el('textarea', {
    id: outputId,
    className: 'source-textarea interchange-output',
    readonly: true,
    placeholder: '「表示」を押すと、ここに内容が出ます。',
  });
  const copyBtn = el('button', {
    type: 'button',
    className: 'btn btn-sm',
    disabled: true,
    textContent: 'コピー',
    onClick: async () => {
      output.focus();
      output.select();
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(output.value);
          store.showToast('書き出し内容をクリップボードにコピーしました');
          return;
        }
      } catch {
        // fall through: the text is selected so it can be copied by hand
      }
      store.showToast('内容を選択しました。Ctrl+C（Mac は ⌘C）でコピーしてください');
    },
  });

  /**
   * @param {string} label
   * @param {() => string} build
   */
  const show = (label, build) => {
    try {
      output.value = build();
      outputLabel.textContent = `書き出し内容: ${label}（${output.value.length.toLocaleString()}文字）`;
      copyBtn.disabled = false;
    } catch (err) {
      store.showToast(err.message || '書き出し内容を作れませんでした', true);
    }
  };

  const pasteArea = el('textarea', {
    id: pasteId,
    className: 'source-textarea interchange-paste',
    placeholder: 'BitextFolio の JSON、または XLIFF 2.1 の内容をここに貼り付けてください',
  });
  const pasteBtn = el('button', {
    type: 'button',
    className: 'btn btn-sm',
    textContent: '貼り付けた内容を読み込む',
    onClick: async () => {
      const text = pasteArea.value;
      const format = detectInterchangeFormat(text);
      try {
        if (format === 'json') {
          await store.importProjectsFromJson(parseImportedJson(text));
        } else if (format === 'xliff') {
          await store.importProjectFromXliff(text, '貼り付けた XLIFF');
        } else {
          store.showToast('JSON（{ で始まる）または XLIFF（< で始まる）の内容を貼り付けてください', true);
        }
      } catch (err) {
        store.showToast(err.message || '読み込みに失敗しました', true);
      }
    },
  });

  return el('div', { className: 'form-field text-interchange' }, [
    el('span', {
      className: 'form-label',
      textContent: 'テキストで書き出す・読み込む（ダウンロードやファイル選択が使えない環境向け）',
    }),
    el('div', { className: 'toolbar-group', role: 'group', 'aria-label': '書き出し内容を表示' }, [
      el('button', {
        type: 'button',
        className: 'btn btn-sm',
        disabled: !activeProj,
        textContent: '現在の文書の JSON を表示',
        onClick: () =>
          show('現在の文書の JSON', () => JSON.stringify(buildProjectExportPayload(activeProj), null, 2)),
      }),
      el('button', {
        type: 'button',
        className: 'btn btn-sm',
        disabled: store.state.projects.length === 0,
        textContent: '全ドキュメントの JSON を表示',
        onClick: () =>
          show('全ドキュメントの JSON', () =>
            JSON.stringify(
              buildAllProjectsExportPayload(
                store.state.projects,
                { abbreviations: store.state.abbreviations, jaNormOptions: store.state.jaNormOptions },
                store.state.glossary,
                [],
              ),
              null,
              2,
            ),
          ),
      }),
      el('button', {
        type: 'button',
        className: 'btn btn-sm',
        disabled: !activeProj,
        textContent: '現在の文書の XLIFF 2.1 を表示',
        onClick: () => show('現在の文書の XLIFF 2.1', () => exportProjectToXliff21(activeProj)),
      }),
    ]),
    outputLabel,
    output,
    el('div', { className: 'toolbar-group' }, [copyBtn]),
    el('label', { className: 'form-label', for: pasteId, textContent: '貼り付けて読み込む（JSON / XLIFF 2.1）' }),
    pasteArea,
    el('div', { className: 'toolbar-group' }, [pasteBtn]),
  ]);
}
