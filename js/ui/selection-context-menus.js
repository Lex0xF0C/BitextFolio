/**
 * Context-menu handlers for selected text in sentence cells and clause boxes
 * (register term, create clause pair, marker actions).
 * Extracted from workspace.js (AGENTS.md section 5.3 step 3); behavior unchanged.
 *
 * `ctx` = { store, contextMenu, openQuickRegister, selectionMemo } where
 * `selectionMemo.rememberedJa` ({ groupId, text } | null) is UI state owned by workspace.js.
 */

import { findWaitingClausePairId } from '../core/clauses.js';
import { hasMarkerOverlap, isRangeFullyMarked } from '../core/markers.js';
import { extractJapaneseCandidateTerms } from '../core/tm.js';
import { el } from './render-helpers.js';
import {
  clearBrowserSelection,
  getSelectedTextInsideCell,
  getSelectionOffsetsInSentence,
  truncateLabel,
} from './selection-utils.js';

export function handleCellContextMenu(ctx, e, block, group, lang, enPlain, jaPlain) {
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') {
    return;
  }
  e.preventDefault();
  ctx.contextMenu.close();

  const cellEl = e.currentTarget;
  const sentenceItemEl = e.target.closest?.('.sentence-item');
  const sentenceId = sentenceItemEl?.dataset?.sentenceId || null;
  const sentenceList = lang === 'en' ? block.enSentences : block.jaSentences;
  const sentenceObj = sentenceId ? sentenceList.find((s) => s.id === sentenceId) || null : null;
  const sentenceTextEl = sentenceItemEl?.querySelector?.('.sentence-text') || null;
  const selRange = getSelectionOffsetsInSentence(sentenceTextEl);

  const picked = getSelectedTextInsideCell(cellEl, sentenceItemEl);
  const jaSuggestions = extractJapaneseCandidateTerms(jaPlain).slice(0, 6);
  const rememberedForGroup =
    ctx.selectionMemo.rememberedJa && ctx.selectionMemo.rememberedJa.groupId === group.id
      ? ctx.selectionMemo.rememberedJa.text
      : '';

  const items = [];
  const headerLabel = selRange
    ? `${lang === 'en' ? '選択英文' : '選択和文'}: 「${truncateLabel(selRange.text, 30)}」`
    : lang === 'en'
      ? `${picked.fromSelection ? '選択英文' : '対象英文'}: 「${truncateLabel(picked.text || enPlain, 30)}」`
      : `${picked.fromSelection ? '選択和文' : '対象和文'}: 「${truncateLabel(picked.text || jaPlain, 30)}」`;

  items.push(
    el('div', {
      className: 'context-menu-header',
      textContent: headerLabel,
    }),
  );

  if (sentenceObj && selRange) {
    items.push(
      el('button', {
        type: 'button',
        className: 'context-menu-item is-primary',
        textContent: '選択範囲をマーカ（確認済の目印） [H]',
        onClick: () => {
          ctx.contextMenu.close();
          clearBrowserSelection();
          ctx.store.addSentenceMarker(
            block.id,
            lang,
            sentenceObj.id,
            selRange.start,
            selRange.end,
            '選択範囲にマーカを付けました',
          );
        },
      }),
    );
    items.push(
      el('button', {
        type: 'button',
        className: 'context-menu-item',
        textContent: '文頭〜選択末尾までをマーカ [Shift+H]',
        onClick: () => {
          ctx.contextMenu.close();
          clearBrowserSelection();
          ctx.store.addSentenceMarker(
            block.id,
            lang,
            sentenceObj.id,
            0,
            selRange.end,
            '文頭〜選択位置までマーカを付けました',
          );
        },
      }),
    );
    if (hasMarkerOverlap(sentenceObj.markers, selRange.start, selRange.end)) {
      items.push(
        el('button', {
          type: 'button',
          className: 'context-menu-item',
          textContent: '選択範囲のマーカを解除',
          onClick: () => {
            ctx.contextMenu.close();
            clearBrowserSelection();
            ctx.store.removeSentenceMarker(
              block.id,
              lang,
              sentenceObj.id,
              selRange.start,
              selRange.end,
            );
          },
        }),
      );
    }
  }

  if (sentenceObj && (sentenceObj.markers || []).length > 0) {
    items.push(
      el('button', {
        type: 'button',
        className: 'context-menu-item',
        textContent: 'この文のマーカをすべて解除',
        onClick: () => {
          ctx.contextMenu.close();
          clearBrowserSelection();
          ctx.store.clearSentenceMarkers(block.id, lang, sentenceObj.id);
        },
      }),
    );
  }

  if (sentenceObj && selRange) {
    const spanPayload = {
      sentenceId: sentenceObj.id,
      start: selRange.start,
      end: selRange.end,
      text: selRange.text,
    };
    const waitingPairId = findWaitingClausePairId(group, lang);
    const waitingIdx = waitingPairId
      ? (group.clausePairs || []).findIndex((p) => p.id === waitingPairId) + 1
      : 0;
    if (waitingPairId) {
      items.push(
        el('button', {
          type: 'button',
          className: 'context-menu-item',
          textContent: `文節対比：ペア #${waitingIdx} の${lang === 'en' ? '英文' : '和文'}にセット [C]`,
          onClick: () => {
            ctx.contextMenu.close();
            clearBrowserSelection();
            ctx.store.attachSpanToClausePair(block.id, group.id, waitingPairId, lang, spanPayload);
          },
        }),
      );
    }
    items.push(
      el('button', {
        type: 'button',
        className: 'context-menu-item',
        textContent: '文節対比：新しい確認ペアを作成 [C]',
        onClick: () => {
          ctx.contextMenu.close();
          clearBrowserSelection();
          ctx.store.addClausePair(
            block.id,
            group.id,
            lang === 'en' ? { enSpan: spanPayload } : { jaSpan: spanPayload },
          );
        },
      }),
    );
    items.push(el('div', { className: 'context-menu-divider', role: 'separator' }));
  } else if (sentenceObj && (sentenceObj.markers || []).length > 0) {
    items.push(el('div', { className: 'context-menu-divider', role: 'separator' }));
  }

  items.push(
    el('button', {
      type: 'button',
      className: 'context-menu-item',
      textContent: group.tempNoOmission
        ? '✓ 訳漏れなし（一時記録）を解除'
        : '✓ 一時記録：この枠は訳漏れなし',
      onClick: () => {
        ctx.contextMenu.close();
        ctx.store.toggleGroupTempNoOmission(block.id, group.id);
      },
    }),
  );

  items.push(el('div', { className: 'context-menu-divider', role: 'separator' }));

  if (lang === 'en') {
    const selectedEn = selRange ? selRange.text.trim() : '';
    const defaultEn = selectedEn || (enPlain.length <= 48 ? enPlain : '');
    const targetJa = rememberedForGroup || (jaSuggestions.length > 0 ? jaSuggestions[0] : '');

    if (selectedEn && rememberedForGroup) {
      items.push(
        el('button', {
          type: 'button',
          className: 'context-menu-item is-primary',
          textContent: `TM・用語集に即登録 ⇔ 「${truncateLabel(rememberedForGroup, 20)}」`,
          onClick: async () => {
            ctx.contextMenu.close();
            clearBrowserSelection();
            await ctx.store.registerTermPair({
              enHeadword: selectedEn,
              jaAccepted: [rememberedForGroup],
              caseSensitive: /^[A-Z0-9-]+$/.test(selectedEn),
              notes: '本文右クリックより登録',
            });
          },
        }),
      );
    }

    items.push(
      el('button', {
        type: 'button',
        className: `context-menu-item${selectedEn && !rememberedForGroup ? ' is-primary' : ''}`,
        textContent: selectedEn
          ? '選択英語語句をTM・用語集に登録（対訳を調整）…'
          : '単語・語句をTM・用語集に新規登録…',
        onClick: () => {
          ctx.contextMenu.close();
          ctx.openQuickRegister({
            blockId: block.id,
            groupId: group.id,
            enText: defaultEn,
            jaText: targetJa,
            jaSuggestions,
          });
        },
      }),
    );
  } else {
    const selectedJa = selRange ? selRange.text.trim() : '';
    if (selectedJa) {
      items.push(
        el('button', {
          type: 'button',
          className: 'context-menu-item',
          textContent: 'この和文語句を対訳ペア用に記憶（次に英文側で右クリック）',
          onClick: () => {
            ctx.contextMenu.close();
            ctx.selectionMemo.rememberedJa = { groupId: group.id, text: selectedJa };
            ctx.store.showToast(`和文語句を記憶しました: 「${truncateLabel(selectedJa, 24)}」`);
          },
        }),
      );
    }
    items.push(
      el('button', {
        type: 'button',
        className: 'context-menu-item',
        textContent: selectedJa
          ? '選択和文をTM・用語集に登録（英語を入力）…'
          : '単語・語句をTM・用語集に新規登録…',
        onClick: () => {
          ctx.contextMenu.close();
          ctx.openQuickRegister({
            blockId: block.id,
            groupId: group.id,
            enText: enPlain.length <= 48 ? enPlain : '',
            jaText: selectedJa,
            jaSuggestions,
          });
        },
      }),
    );
  }

  ctx.contextMenu.show(e, items);
}

export function handleClauseContextMenu(ctx, e, block, group, lang, span, sentenceObj) {
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') {
    return;
  }
  e.preventDefault();
  ctx.contextMenu.close();

  const boxEl = e.currentTarget;
  const clauseTextEl = boxEl?.querySelector?.('.clause-side-text') || null;
  const selRange = getSelectionOffsetsInSentence(clauseTextEl);
  const spanStart = Number(span.start) || 0;
  const spanEnd = Number(span.end) || spanStart + String(span.text || '').length;

  const items = [];
  const headerLabel = selRange
    ? `選択部分: 「${truncateLabel(selRange.text, 28)}」`
    : `${lang === 'en' ? '英文節' : '和文節'}: 「${truncateLabel(span.text, 28)}」`;

  items.push(el('div', { className: 'context-menu-header', textContent: headerLabel }));

  if (selRange) {
    const absStart = spanStart + selRange.start;
    const absEnd = spanStart + selRange.end;
    items.push(
      el('button', {
        type: 'button',
        className: 'context-menu-item is-primary',
        textContent: '選択範囲をマーカ（確認済の目印） [H]',
        onClick: () => {
          ctx.contextMenu.close();
          clearBrowserSelection();
          ctx.store.addSentenceMarker(
            block.id,
            lang,
            sentenceObj.id,
            absStart,
            absEnd,
            '選択範囲にマーカを付けました [H]',
          );
        },
      }),
    );
    items.push(
      el('button', {
        type: 'button',
        className: 'context-menu-item',
        textContent: '文頭〜選択末尾までをマーカ [Shift+H]',
        onClick: () => {
          ctx.contextMenu.close();
          clearBrowserSelection();
          ctx.store.addSentenceMarker(
            block.id,
            lang,
            sentenceObj.id,
            0,
            absEnd,
            '文頭〜選択位置までマーカを付けました [Shift+H]',
          );
        },
      }),
    );
    if (hasMarkerOverlap(sentenceObj.markers, absStart, absEnd)) {
      items.push(
        el('button', {
          type: 'button',
          className: 'context-menu-item',
          textContent: '選択範囲のマーカを解除',
          onClick: () => {
            ctx.contextMenu.close();
            clearBrowserSelection();
            ctx.store.removeSentenceMarker(block.id, lang, sentenceObj.id, absStart, absEnd);
          },
        }),
      );
    }
    items.push(el('div', { className: 'context-menu-divider', role: 'separator' }));
  }

  const wholeMarked = isRangeFullyMarked(sentenceObj.markers, spanStart, spanEnd);
  items.push(
    el('button', {
      type: 'button',
      className: `context-menu-item${!selRange ? ' is-primary' : ''}`,
      textContent: wholeMarked ? 'この文節のマーカを解除' : 'この文節全体をマーカ',
      onClick: () => {
        ctx.contextMenu.close();
        clearBrowserSelection();
        if (wholeMarked) {
          ctx.store.removeSentenceMarker(block.id, lang, sentenceObj.id, spanStart, spanEnd);
        } else {
          ctx.store.addSentenceMarker(
            block.id,
            lang,
            sentenceObj.id,
            spanStart,
            spanEnd,
            '文節全体にマーカを付けました',
          );
        }
      },
    }),
  );

  if ((sentenceObj.markers || []).length > 0) {
    items.push(
      el('button', {
        type: 'button',
        className: 'context-menu-item',
        textContent: 'この文のマーカをすべて解除',
        onClick: () => {
          ctx.contextMenu.close();
          clearBrowserSelection();
          ctx.store.clearSentenceMarkers(block.id, lang, sentenceObj.id);
        },
      }),
    );
  }

  ctx.contextMenu.show(e, items);
}
