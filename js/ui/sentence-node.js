/**
 * One sentence row (drag handle, text, marker/split/merge/move/edit controls) of an alignment group.
 * Extracted from workspace.js (AGENTS.md section 5.3 step 3); behavior unchanged.
 * Takes explicit context + data; the only shared mutable piece is `dragState`
 * ({ payload }) owned by workspace.js, which also reads it for drop zones.
 */

import { collectSentenceClauseHighlights } from '../core/clauses.js';
import { computeMarkerCoveragePercent } from '../core/markers.js';
import { el, renderRichSentenceFragment } from './render-helpers.js';

export function renderSentenceNode(
  { store, dragState, blocksListEl },
  block,
  group,
  groupIdx,
  lang,
  sentence,
  listIdx,
  totalInLang,
  termSpans = [],
) {
  const isSplitting =
    store.state.activeSplitTarget &&
    store.state.activeSplitTarget.blockId === block.id &&
    store.state.activeSplitTarget.lang === lang &&
    store.state.activeSplitTarget.sentenceId === sentence.id;

  const isEditingText =
    store.state.editingSentenceTarget &&
    store.state.editingSentenceTarget.blockId === block.id &&
    store.state.editingSentenceTarget.lang === lang &&
    store.state.editingSentenceTarget.sentenceId === sentence.id;

  const itemEl = el('div', {
    className: 'sentence-item',
    dataset: { sentenceId: sentence.id, lang },
  });

  const handle = el('span', {
    className: 'drag-handle',
    draggable: 'true',
    title: 'ドラッグして別グループへ移動',
    textContent: '⋮⋮',
    onDragstart: (e) => {
      dragState.payload = { blockId: block.id, lang, sentenceId: sentence.id };
      itemEl.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', sentence.id);
      }
    },
    onDragend: () => {
      dragState.payload = null;
      itemEl.classList.remove('is-dragging');
    },
  });

  const idBadge = el('span', {
    className: 'sentence-id tabular-nums',
    textContent: `${lang.toUpperCase()}-${listIdx + 1}`,
  });

  const clauseHighlights = collectSentenceClauseHighlights(group, lang, sentence.id);
  const textEl = el('p', { className: 'sentence-text' });
  textEl.appendChild(
    renderRichSentenceFragment(sentence.rawText, sentence.markers, clauseHighlights, termSpans, {
      literalText: Boolean(sentence.literalText),
    }),
  );

  itemEl.appendChild(el('div', { className: 'sentence-top-row' }, [handle, idBadge, textEl]));

  if (isEditingText) {
    const editInput = el('textarea', {
      className: 'sentence-edit-textarea',
      value: sentence.rawText,
      dataset: { editSentenceId: sentence.id },
      'aria-label': '文テキストを修正',
      onKeydown: (ev) => {
        if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
          ev.preventDefault();
          store.saveEditedSentenceText(block.id, lang, sentence.id, editInput.value);
        } else if (ev.key === 'Escape') {
          ev.preventDefault();
          store.cancelEditSentence();
        }
      },
    });
    itemEl.appendChild(
      el('div', { className: 'split-editor' }, [
        el('div', {
          className: 'split-editor-hint',
          textContent: 'この文だけを修正します（他の文との対応関係や確認状態は保持されます）。',
        }),
        editInput,
        el('div', { className: 'toolbar-group' }, [
          el('button', {
            type: 'button',
            className: 'btn btn-primary btn-xs',
            textContent: '保存 (Ctrl+Enter)',
            onClick: () =>
              store.saveEditedSentenceText(block.id, lang, sentence.id, editInput.value),
          }),
          el('button', {
            type: 'button',
            className: 'btn btn-xs',
            textContent: 'キャンセル',
            onClick: () => store.cancelEditSentence(),
          }),
        ]),
      ]),
    );
  }

  if (isSplitting) {
    const maxOffset = Math.max(1, sentence.rawText.length - 1);
    const offset = Math.max(1, Math.min(maxOffset, store.state.activeSplitTarget.offset));
    const leftText = sentence.rawText.slice(0, offset);
    const rightText = sentence.rawText.slice(offset);

    const leftPreview = el('div', { className: 'split-preview-part' }, [
      el('span', { className: 'split-preview-label', textContent: '前半' }),
      document.createTextNode(leftText),
    ]);
    const rightPreview = el('div', { className: 'split-preview-part' }, [
      el('span', { className: 'split-preview-label', textContent: '後半' }),
      document.createTextNode(rightText),
    ]);

    const slider = el('input', {
      type: 'range',
      className: 'split-range-input',
      min: 1,
      max: maxOffset,
      value: offset,
      'aria-label': '文分割位置',
      onInput: (e) => {
        const val = Number(e.target.value);
        store.state.activeSplitTarget.offset = val;
        leftPreview.lastChild.textContent = sentence.rawText.slice(0, val);
        rightPreview.lastChild.textContent = sentence.rawText.slice(val);
      },
    });

    const splitEditor = el('div', { className: 'split-editor' }, [
      el('div', {
        className: 'split-editor-hint',
        textContent: 'スライダーで分割位置を指定して「この位置で分割」を押してください。',
      }),
      slider,
      el('div', { className: 'split-preview-box' }, [leftPreview, rightPreview]),
      el('div', { className: 'toolbar-group' }, [
        el('button', {
          type: 'button',
          className: 'btn btn-primary btn-xs',
          textContent: 'この位置で分割',
          onClick: () => store.confirmSplitSentence(),
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-xs',
          textContent: 'キャンセル',
          onClick: () => store.cancelSplitSentence(),
        }),
      ]),
    ]);
    itemEl.appendChild(splitEditor);
  }

  const allBlocks = store.getActiveProject()?.blocks || [];
  const nextBlockForMerge =
    block.index + 1 < allBlocks.length ? allBlocks[block.index + 1] : null;
  const nextHasSameLang = Boolean(
    nextBlockForMerge &&
      (nextBlockForMerge[lang === 'en' ? 'enSentences' : 'jaSentences'] || []).length > 0,
  );

  const markerPct = computeMarkerCoveragePercent(sentence.markers, sentence.plainText.length);
  const actions = el('div', { className: 'sentence-actions' }, [
    el('button', {
      type: 'button',
      className: 'btn btn-ghost btn-xs',
      textContent: '文を修正',
      title: '訳漏れや誤訳を見つけたときに、この文のテキストだけを直接修正します',
      onClick: () => {
        store.startEditSentence(block.id, lang, sentence.id);
        requestAnimationFrame(() => {
          const ta = blocksListEl.querySelector(
            `textarea[data-edit-sentence-id="${CSS.escape(sentence.id)}"]`,
          );
          if (ta) ta.focus();
        });
      },
    }),
    el('button', {
      type: 'button',
      className: 'btn btn-ghost btn-xs',
      textContent: '文を分割',
      title: '1つの文を途中の位置で2文に分けます（英語1文が日本語2文に訳されている場合や、コロン等で分けたいとき）',
      disabled: sentence.rawText.length < 4,
      onClick: () =>
        store.startSplitSentence(block.id, lang, sentence.id, sentence.rawText.length),
    }),
    el('button', {
      type: 'button',
      className: 'btn btn-ghost btn-xs',
      textContent: '次文と結合↓',
      title: 'この文と直後の文をつなげて1文にします（略語や小数点などで誤って途中で文が切れたとき）',
      disabled: listIdx + 1 >= totalInLang,
      onClick: () => store.mergeSentenceWithNext(block.id, lang, sentence.id),
    }),
    listIdx + 1 >= totalInLang && nextHasSameLang
      ? el('button', {
          type: 'button',
          className: 'btn btn-ghost btn-xs',
          textContent: '次ブロック＋次文結合↓',
          title: '次のブロックと結合したうえで、この文と次ブロックの先頭文を1文につなげます（空行で1文が途中で分断されたとき）',
          onClick: () => store.mergeBlockAndBoundarySentences(block.index, lang),
        })
      : null,
    el('button', {
      type: 'button',
      className: 'btn btn-ghost btn-xs',
      textContent: '↑上のペアへ',
      title: 'この文を1つ上の対訳枠へ移動してまとめます（例：英語1文⇔日本語2文、英語2文⇔日本語1文にしたいとき）',
      disabled: groupIdx === 0,
      onClick: () =>
        store.moveSentence(block.id, lang, sentence.id, block.groups[groupIdx - 1].id),
    }),
    el('button', {
      type: 'button',
      className: 'btn btn-ghost btn-xs',
      textContent: '↓下のペアへ',
      title: 'この文を1つ下の対訳枠へ送り出します（同じ枠にまとめすぎた文を次の枠へ移したいとき）',
      disabled: groupIdx + 1 >= block.groups.length,
      onClick: () =>
        store.moveSentence(block.id, lang, sentence.id, block.groups[groupIdx + 1].id),
    }),
    el('button', {
      type: 'button',
      className: 'btn btn-ghost btn-xs',
      textContent: '対応なし枠へ',
      title: '同じ枠内の相手と切り離し、この文だけの独立した枠（対応なし）を作ります（意図的な補足・省略があるとき）',
      disabled: group.enIds.length + group.jaIds.length <= 1,
      onClick: () => store.moveSentence(block.id, lang, sentence.id, '__NEW__'),
    }),
    markerPct > 0
      ? el('button', {
          type: 'button',
          className: 'btn btn-xs marker-clear-chip',
          textContent: `マーカ済 ${markerPct}% ×`,
          title: 'クリックすると、この文に付けたマーカをすべて解除します',
          onClick: () => store.clearSentenceMarkers(block.id, lang, sentence.id),
        })
      : null,
  ]);
  itemEl.appendChild(actions);
  return itemEl;
}
