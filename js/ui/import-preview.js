/**
 * Import dialog: input-mode choices and the paragraph preview.
 * Extracted from modals.js so the dialog stays readable (AGENTS.md section 5 spirit).
 *
 * The preview names every paragraph by its number (#n) — in warnings, in the language
 * toggle buttons, and in the "where the pairing first departs from EN, JA, EN, JA" line —
 * so a person (or a script) can find the paragraph to fix without counting rows.
 * Machine findings here are neutral information (P1/P2): they describe what was observed.
 * CSP-safe (P5): el() only.
 */

import {
  buildEnglishOnlyPairs,
  findFirstAlternationBreak,
  findPositionLanguageNotes,
  pairBlocksByPosition,
  pairClassifiedBlocks,
  parseTsvBitext,
} from '../core/block-parser.js';
import { el, WARNING_LABELS } from './render-helpers.js';

/** Input modes offered in the import dialog, in display order. */
export const IMPORT_MODES = [
  {
    id: 'alternating',
    label: '交互対訳（言語を自動判定）',
    title: '空行区切りの段落を文字の種類で英語・日本語と判定し、英→和の順に対にします（標準）',
  },
  {
    id: 'alternating_position',
    label: '交互対訳（位置で対応）',
    title:
      '1つ目の段落を英語、2つ目を日本語…と順番だけで対にします。和文側が英字だけの段落（参考文献・人名など）があってもずれません',
  },
  {
    id: 'tsv',
    label: '2列（英文<Tab>和文）',
    title: '1行に「英文」「タブ」「和文」を並べた形式です。表計算ソフトからの貼り付けに使えます',
  },
  {
    id: 'english_only',
    label: '英語原文のみ',
    title: '英語段落だけを読み込み、後から段落ごとに日本語訳を入力します',
  },
];

const LANG_LABEL = { en: '英語', ja: '日本語', ambiguous: '判定曖昧' };
const MAX_PREVIEW_ROWS = 400;

/** @param {number} rawIndex */
export function paragraphNo(rawIndex) {
  return `#${rawIndex + 1}`;
}

/** @param {string} text */
function snippet(text, n = 64) {
  return String(text || '').slice(0, n).replace(/\s+/g, ' ');
}

/**
 * @param {{ enRawIndex?: number|null, jaRawIndex?: number|null }} pair
 * @param {'para'|'row'} unit
 */
function pairPlace(pair, unit) {
  const parts = [];
  if (typeof pair.enRawIndex === 'number') parts.push(unit === 'row' ? `行${pair.enRawIndex}` : paragraphNo(pair.enRawIndex));
  if (typeof pair.jaRawIndex === 'number' && pair.jaRawIndex !== pair.enRawIndex) {
    parts.push(unit === 'row' ? `行${pair.jaRawIndex}` : paragraphNo(pair.jaRawIndex));
  }
  return parts.join('・') || '—';
}

/**
 * Renders the mode buttons into `container` (a role=group element).
 * @param {HTMLElement} container
 * @param {string} activeMode
 * @param {(mode: string) => void} onPick
 */
export function renderImportModeButtons(container, activeMode, onPick) {
  container.textContent = '';
  for (const mode of IMPORT_MODES) {
    const active = mode.id === activeMode;
    container.appendChild(
      el('button', {
        type: 'button',
        className: `segmented-btn${active ? ' is-active' : ''}`,
        'aria-pressed': active ? 'true' : 'false',
        'data-import-mode': mode.id,
        textContent: mode.label,
        title: mode.title,
        onClick: () => onPick(mode.id),
      }),
    );
  }
}

/**
 * @param {HTMLElement} previewBox
 * @param {{
 *   mode: string,
 *   text: string,
 *   rawBlocks: Array<any>,
 *   onToggleLang: (rawIndex: number) => void,
 *   onSwitchMode: (mode: string) => void,
 * }} opts
 */
export function renderImportPreview(previewBox, opts) {
  const { mode, text, rawBlocks, onToggleLang, onSwitchMode } = opts;
  previewBox.textContent = '';
  if (!String(text || '').trim()) {
    previewBox.appendChild(
      el('div', {
        className: 'meta-sep',
        textContent: 'テキストを入力すると、ブロック分割と言語判定のプレビューが表示されます。',
      }),
    );
    return;
  }

  if (mode === 'tsv') {
    renderTsvPreview(previewBox, text);
    return;
  }

  if (mode === 'english_only') {
    const pairs = buildEnglishOnlyPairs(rawBlocks);
    previewBox.appendChild(
      el('div', {
        textContent: `英語原文のみモード: ${pairs.length}個の英語段落を作成します（読み込み後、各ブロック内で日本語訳を入力できます）`,
      }),
    );
    appendRows(previewBox, rawBlocks, (blk) => [
      el('span', { className: 'tabular-nums', textContent: `${paragraphNo(blk.rawIndex)} [英語]` }),
      el('span', { textContent: snippet(blk.rawText, 72) }),
    ]);
    return;
  }

  if (mode === 'alternating_position') {
    const pairs = pairBlocksByPosition(rawBlocks);
    const notes = findPositionLanguageNotes(rawBlocks);
    previewBox.appendChild(
      el('div', {
        textContent: `位置で対応: ${rawBlocks.length}段落 → ${pairs.length}組（言語判定は対応づけに使いません）`,
      }),
    );
    if (rawBlocks.length % 2 === 1) {
      previewBox.appendChild(
        el('div', {
          className: 'status-needs_review',
          textContent: `段落数が奇数です。最後の段落（${paragraphNo(rawBlocks[rawBlocks.length - 1].rawIndex)}）は対応する日本語段落のない英語ブロックになります。`,
        }),
      );
    }
    if (notes.length > 0) {
      previewBox.appendChild(
        el('div', {
          className: 'preview-note',
          textContent: `参考（文字の種類から見たもので、対応づけには使っていません）: ${notes.length}段落`,
        }),
      );
      for (const n of notes.slice(0, 50)) {
        previewBox.appendChild(
          el('div', {
            className: 'preview-note',
            textContent:
              n.reason === 'ja_text_on_en_side'
                ? `${paragraphNo(n.rawIndex)}（英語の位置）: 日本語の文字が多い段落です。英日の順番が入れ替わっていないか確認してください。`
                : `${paragraphNo(n.rawIndex)}（日本語の位置）: 日本語の文字がなく、直前の英語段落とも内容が異なります。`,
          }),
        );
      }
    }
    appendRows(previewBox, rawBlocks, (blk, idx) => [
      el('span', {
        className: 'tabular-nums',
        textContent: `${paragraphNo(blk.rawIndex)} [${idx % 2 === 0 ? '英' : '和'}]`,
      }),
      el('span', { textContent: snippet(blk.rawText) }),
    ]);
    return;
  }

  // 'alternating': pairing by detected language (default)
  const pairs = pairClassifiedBlocks(rawBlocks);
  const warningPairs = pairs.filter((p) => p.warnings.length > 0);
  previewBox.appendChild(
    el('div', {
      textContent: `検出ブロック数: ${rawBlocks.length}段落 → ペア数: ${pairs.length}組（警告: ${warningPairs.length}件）`,
    }),
  );

  const allEn = rawBlocks.length >= 2 && rawBlocks.every((b) => b.effectiveLang === 'en');
  if (allEn) {
    previewBox.appendChild(
      el('div', { className: 'toolbar-group' }, [
        el('span', {
          className: 'status-needs_review',
          textContent: 'すべて英語段落として検出されました。後から日本語を入力する場合は「英語原文のみ」に切り替えてください。',
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-xs',
          textContent: '英語原文のみに切替',
          onClick: () => onSwitchMode('english_only'),
        }),
      ]),
    );
  }

  const breakAt = findFirstAlternationBreak(pairs);
  if (breakAt !== null && !allEn) {
    const breakBlock = rawBlocks.find((b) => b.rawIndex === breakAt);
    previewBox.appendChild(
      el('div', { className: 'toolbar-group preview-break' }, [
        el('span', {
          className: 'status-needs_review',
          textContent: `${paragraphNo(breakAt)} から英→和の交互の並びが崩れています（以降の対がずれている可能性があります）${breakBlock ? `: ${snippet(breakBlock.rawText, 40)}` : ''}`,
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-xs',
          textContent: 'この段落を表示',
          onClick: () => {
            const row = previewBox.querySelector(`[data-preview-para="${breakAt}"]`);
            if (row) {
              row.scrollIntoView({ block: 'nearest' });
              /** @type {HTMLElement|null} */ (row.querySelector('button'))?.focus();
            }
          },
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-xs',
          textContent: '位置で対応に切替',
          title: '英→和の順に並んでいることが分かっている場合は、位置で対応させるとずれません',
          onClick: () => onSwitchMode('alternating_position'),
        }),
      ]),
    );
  }

  for (const [wIdx, p] of warningPairs.entries()) {
    previewBox.appendChild(
      el('div', {
        className: 'status-needs_review',
        textContent: `警告 ${wIdx + 1}（${pairPlace(p, 'para')}）: ${p.warnings.map((w) => WARNING_LABELS[w] || w).join(' / ')}`,
      }),
    );
  }

  appendRows(previewBox, rawBlocks, (blk) => {
    const langLabel = LANG_LABEL[blk.effectiveLang] || '判定曖昧';
    return [
      el('span', { className: 'tabular-nums', textContent: paragraphNo(blk.rawIndex) }),
      el('button', {
        type: 'button',
        className: 'btn btn-xs',
        textContent: `言語: ${langLabel}（切替）`,
        'aria-label': `${paragraphNo(blk.rawIndex)} の言語を切替（現在: ${langLabel}）`,
        onClick: () => onToggleLang(blk.rawIndex),
      }),
      el('span', { textContent: snippet(blk.rawText) }),
    ];
  });
}

/**
 * @param {HTMLElement} box
 * @param {Array<any>} rawBlocks
 * @param {(blk: any, idx: number) => Array<HTMLElement>} cells
 */
function appendRows(box, rawBlocks, cells) {
  rawBlocks.slice(0, MAX_PREVIEW_ROWS).forEach((blk, idx) => {
    box.appendChild(
      el('div', { className: 'toolbar-group', dataset: { previewPara: String(blk.rawIndex) } }, cells(blk, idx)),
    );
  });
  if (rawBlocks.length > MAX_PREVIEW_ROWS) {
    box.appendChild(
      el('div', {
        className: 'meta-sep',
        textContent: `（プレビューは先頭${MAX_PREVIEW_ROWS}段落まで表示しています。全${rawBlocks.length}段落を読み込みます）`,
      }),
    );
  }
}

/**
 * @param {HTMLElement} box
 * @param {string} text
 */
function renderTsvPreview(box, text) {
  const { pairs, rows, extraColumnRows } = parseTsvBitext(text);
  const missingJa = pairs.filter((p) => !p.jaRaw).map((p) => p.enRawIndex);
  const missingEn = pairs.filter((p) => !p.enRaw).map((p) => p.enRawIndex);
  box.appendChild(el('div', { textContent: `2列（TSV）: ${rows.length}行 → ${pairs.length}組` }));
  if (rows.length > 0 && rows.every((r) => r.cells.length < 2)) {
    box.appendChild(
      el('div', {
        className: 'status-needs_review',
        textContent: 'タブ区切りの列が見つかりません。英文と和文の間をタブで区切ってください。',
      }),
    );
  }
  const listRows = (nums) => nums.slice(0, 20).map((n) => `行${n}`).join('、') + (nums.length > 20 ? ' ほか' : '');
  if (missingJa.length > 0) {
    box.appendChild(
      el('div', {
        className: 'preview-note',
        textContent: `和文が空の行: ${missingJa.length}行（${listRows(missingJa)}）。読み込み後に日本語を入力できます。`,
      }),
    );
  }
  if (missingEn.length > 0) {
    box.appendChild(
      el('div', {
        className: 'status-needs_review',
        textContent: `英文が空の行: ${missingEn.length}行（${listRows(missingEn)}）`,
      }),
    );
  }
  if (extraColumnRows.length > 0) {
    box.appendChild(
      el('div', {
        className: 'status-needs_review',
        textContent: `3列目以降がある行: ${extraColumnRows.length}行（${listRows(extraColumnRows)}）。3列目以降は読み込みません。`,
      }),
    );
  }
  for (const p of pairs.slice(0, MAX_PREVIEW_ROWS)) {
    box.appendChild(
      el('div', { className: 'toolbar-group', dataset: { previewRow: String(p.enRawIndex) } }, [
        el('span', { className: 'tabular-nums', textContent: `行${p.enRawIndex}` }),
        el('span', { textContent: `英: ${snippet(p.enRaw, 48)}` }),
        el('span', { textContent: `和: ${snippet(p.jaRaw, 48) || '（空）'}` }),
      ]),
    );
  }
}
