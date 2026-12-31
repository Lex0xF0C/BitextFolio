/**
 * Clause comparison workbench (文節対比) for one alignment group.
 * Extracted from workspace.js (AGENTS.md section 5.3 step 3); behavior unchanged.
 * Takes explicit data and callbacks; closes over no shared UI state.
 */

import { lockIfAutomation } from './automation-mode.js';
import {
  findWaitingClausePairId,
  suggestDeterministicClauseChunks,
} from '../core/clauses.js';
import { isRangeFullyMarked } from '../core/markers.js';
import { clearBrowserSelection, getSelectionOffsetsInSentence } from './selection-utils.js';
import { el, renderClauseFragment } from './render-helpers.js';

/**
 * @param {object} ctx
 * @param {object} ctx.store app store (actions + state)
 * @param {object} ctx.block
 * @param {object} ctx.group
 * @param {object[]} ctx.enItems
 * @param {object[]} ctx.jaItems
 * @param {Map} ctx.enMap
 * @param {Map} ctx.jaMap
 * @param {Map} ctx.enSpansBySentenceId
 * @param {Map} ctx.jaSpansBySentenceId
 * @param {Set<string>} ctx.showChunkHelperGroupIds mutable UI set owned by workspace.js
 * @param {object} ctx.clauseCov result of computeClauseCoverage()
 * @param {HTMLElement} ctx.blocksListEl container used to find the memo textarea for focus
 * @param {() => void} ctx.redraw re-render the visible window
 * @param {Function} ctx.captureCurrentSelectionSpan
 * @param {Function} ctx.handleClauseContextMenu
 * @returns {HTMLElement}
 */
export function renderClauseWorkbench({
  store,
  block,
  group,
  enItems,
  jaItems,
  enMap,
  jaMap,
  enSpansBySentenceId,
  jaSpansBySentenceId,
  showChunkHelperGroupIds,
  clauseCov,
  blocksListEl,
  redraw,
  captureCurrentSelectionSpan,
  handleClauseContextMenu,
}) {
  const clausePairs = group.clausePairs || [];
    const showChunks = showChunkHelperGroupIds.has(group.id);
    const wb = el('div', { className: 'clause-workbench' });

    const captureAndAttach = (pairId, targetLang) => {
      const picked = captureCurrentSelectionSpan(targetLang, group.id);
      if (!picked) {
        store.showToast(
          targetLang === 'en'
            ? 'この枠の英文をドラッグ選択してからクリックしてください'
            : targetLang === 'ja'
              ? 'この枠の和文をドラッグ選択してからクリックしてください'
              : 'この枠内の英文または和文をドラッグ選択してください',
          true,
        );
        return;
      }
      clearBrowserSelection();
      if (pairId) {
        store.attachSpanToClausePair(block.id, group.id, pairId, picked.lang, picked.span);
      } else {
        store.addClausePair(
          block.id,
          group.id,
          picked.lang === 'en' ? { enSpan: picked.span } : { jaSpan: picked.span },
        );
      }
    };

    wb.appendChild(
      el('div', { className: 'clause-workbench-header' }, [
        el('div', { className: 'clause-workbench-title-group' }, [
          el('strong', { textContent: '文節対比（一時チェック）' }),
          el('span', {
            className: 'meta-sep tabular-nums',
            textContent: `確認済 ${clauseCov.checkedPairs}/${clauseCov.totalPairs} · 英 ${clauseCov.enPercent}% / 和 ${clauseCov.jaPercent}%`,
          }),
        ]),
        el('div', { className: 'toolbar-group' }, [
          el('button', {
            type: 'button',
            className: 'btn btn-primary btn-xs',
            textContent: '+ 選択範囲から新規ペア [C]',
            title: '上の英文または和文をドラッグ選択してクリック（または C キー）すると、新しい対比ペアを作ります',
            onMousedown: (ev) => ev.preventDefault(),
            onClick: () => captureAndAttach(null, null),
          }),
          el('button', {
            type: 'button',
            className: `btn btn-xs${showChunks ? ' is-clause-active' : ''}`,
            textContent: showChunks ? '区切り候補を隠す' : '区切り候補を表示',
            title: '読点（、）やカンマ（,）・接続詞などで一時的な区切り候補を表示し、クリックだけでセットできるようにします',
            onClick: () => {
              if (showChunks) showChunkHelperGroupIds.delete(group.id);
              else showChunkHelperGroupIds.add(group.id);
              redraw();
            },
          }),
          clausePairs.length > 0
            ? el('button', {
                type: 'button',
                className: 'btn btn-xs',
                textContent: 'すべてクリア',
                onClick: () => store.clearClausePairs(block.id, group.id),
              })
            : null,
          el('button', {
            type: 'button',
            className: 'btn btn-xs',
            textContent: '折りたたむ',
            onClick: () => store.toggleClauseWorkbench(group.id, false),
          }),
        ]),
      ]),
    );

    if (clausePairs.length === 0) {
      wb.appendChild(
        el('div', {
          className: 'clause-guide-line',
          textContent:
            '手順: ① 上の英文から確認したい文節をドラッグ →「+ 選択範囲から新規ペア」(または C キー) → ② 対応する和文をドラッグ →「選択和文をセット」(または C キー) → ③ 隣り合わせで見比べて「✓ 整合OK」',
        }),
      );
    }

    if (showChunks) {
      const chunkWrap = el('div', { className: 'clause-chunk-helper' });
      const renderChunkColumn = (items, cLang, label) => {
        const col = el('div', { className: 'clause-chunk-col' }, [
          el('div', { className: 'clause-chunk-label', textContent: label }),
        ]);
        const chips = el('div', { className: 'clause-chunk-chips' });
        for (const sItem of items) {
          const chunks = suggestDeterministicClauseChunks(sItem.plainText, cLang);
          for (const ch of chunks) {
            chips.appendChild(
              el('button', {
                type: 'button',
                className: 'btn btn-xs candidate-chip-btn',
                textContent: ch.text,
                onClick: () => {
                  const sp = {
                    sentenceId: sItem.id,
                    start: ch.start,
                    end: ch.end,
                    text: ch.text,
                  };
                  const waitId = findWaitingClausePairId(group, cLang);
                  if (waitId) {
                    store.attachSpanToClausePair(block.id, group.id, waitId, cLang, sp);
                  } else {
                    store.addClausePair(
                      block.id,
                      group.id,
                      cLang === 'en' ? { enSpan: sp } : { jaSpan: sp },
                    );
                  }
                },
              }),
            );
          }
        }
        col.appendChild(chips);
        return col;
      };
      chunkWrap.appendChild(renderChunkColumn(enItems, 'en', '英語の区切り候補（クリックでセット）:'));
      chunkWrap.appendChild(renderChunkColumn(jaItems, 'ja', '日本語の区切り候補（クリックでセット）:'));
      wb.appendChild(chunkWrap);
    }

    const pairsGridClass =
      store.state.layoutMode === 'stacked'
        ? 'clause-pair-grid layout-stacked'
        : 'clause-pair-grid';

    clausePairs.forEach((pair, pIdx) => {
      const pairRow = el('div', {
        className: `clause-pair-row${pair.checked ? ' is-checked' : ''}`,
      });

      const noteInput = el('input', {
        type: 'text',
        className: 'clause-note-input',
        value: pair.note || '',
        dataset: { clauseNoteId: pair.id },
        placeholder: '差分・補足メモ（任意）',
        'aria-label': `文節ペア #${pIdx + 1} のメモ`,
        onInput: (ev) => store.updateClausePairNote(block.id, group.id, pair.id, ev.target.value),
      });

      pairRow.appendChild(
        el('div', { className: 'clause-pair-header' }, [
          el('div', { className: 'toolbar-group' }, [
            el('span', {
              className: 'sentence-id tabular-nums',
              textContent: `文節 #${pIdx + 1}`,
            }),
            el('button', lockIfAutomation({
              type: 'button',
              className: `btn btn-xs${pair.checked ? ' is-clause-ok' : ''}`,
              'aria-pressed': pair.checked ? 'true' : 'false',
              textContent: pair.checked ? '✓ 整合OK' : '整合OKにする',
              onClick: () => store.toggleClausePairChecked(block.id, group.id, pair.id),
            })),
          ]),
          el('div', { className: 'clause-pair-header-right' }, [
            noteInput,
            el('button', {
              type: 'button',
              className: 'btn btn-ghost btn-xs',
              textContent: '×',
              title: 'この文節ペアを削除',
              onClick: () => store.removeClausePair(block.id, group.id, pair.id),
            }),
          ]),
        ]),
      );

      const triggerClauseMarkerAction = (sideLang, span, sentenceObj, clauseTextEl) => {
        if (!sentenceObj) return;
        const selRange = getSelectionOffsetsInSentence(clauseTextEl);
        if (selRange) {
          const absStart = (Number(span.start) || 0) + selRange.start;
          const absEnd = (Number(span.start) || 0) + selRange.end;
          clearBrowserSelection();
          if (isRangeFullyMarked(sentenceObj.markers, absStart, absEnd)) {
            store.removeSentenceMarker(block.id, sideLang, sentenceObj.id, absStart, absEnd);
          } else {
            store.addSentenceMarker(
              block.id,
              sideLang,
              sentenceObj.id,
              absStart,
              absEnd,
              '選択範囲にマーカを付けました',
            );
          }
          return;
        }
        const spStart = Number(span.start) || 0;
        const spEnd = Number(span.end) || spStart + String(span.text || '').length;
        if (isRangeFullyMarked(sentenceObj.markers, spStart, spEnd)) {
          store.removeSentenceMarker(block.id, sideLang, sentenceObj.id, spStart, spEnd);
        } else {
          store.addSentenceMarker(
            block.id,
            sideLang,
            sentenceObj.id,
            spStart,
            spEnd,
            '文節全体にマーカを付けました',
          );
        }
      };

      const enSentenceObj = pair.enSpan ? enMap.get(pair.enSpan.sentenceId)?.item || null : null;
      const enBox = el('div', {
        className: 'clause-side-box',
        onContextmenu: (ev) => {
          if (pair.enSpan && enSentenceObj) {
            handleClauseContextMenu(ev, block, group, 'en', pair.enSpan, enSentenceObj);
          }
        },
      });
      if (pair.enSpan) {
        const enClauseTextEl = el('div', {
          className: 'clause-side-text',
          dataset: {
            blockId: block.id,
            groupId: group.id,
            sentenceId: pair.enSpan.sentenceId,
            lang: 'en',
            spanStart: pair.enSpan.start,
            spanEnd: pair.enSpan.end,
          },
        });
        if (enSentenceObj) {
          enClauseTextEl.appendChild(
            renderClauseFragment(
              enSentenceObj.rawText,
              enSentenceObj.markers,
              pair.enSpan.start,
              pair.enSpan.end,
              enSpansBySentenceId.get(enSentenceObj.id) || [],
              { literalText: Boolean(enSentenceObj.literalText) },
            ),
          );
        } else {
          enClauseTextEl.textContent = pair.enSpan.text;
        }
        const enClauseMarked = enSentenceObj
          ? isRangeFullyMarked(enSentenceObj.markers, pair.enSpan.start, pair.enSpan.end)
          : false;
        enBox.appendChild(enClauseTextEl);
        enBox.appendChild(
          el('div', { className: 'clause-side-actions' }, [
            enSentenceObj
              ? el('button', {
                  type: 'button',
                  className: `btn btn-xs${enClauseMarked ? ' is-marker-active' : ' btn-ghost'}`,
                  textContent: enClauseMarked ? '✓ 文節マーカ済 ×' : '文節マーカ [H]',
                  title: '文字をドラッグ選択していれば選択範囲を、未選択ならこの文節全体をマーカ／解除します（H / 右クリックも可）',
                  onMousedown: (ev) => ev.preventDefault(),
                  onClick: () =>
                    triggerClauseMarkerAction('en', pair.enSpan, enSentenceObj, enClauseTextEl),
                })
              : null,
            el('button', {
              type: 'button',
              className: 'btn btn-ghost btn-xs',
              textContent: '選択英文で上書',
              onMousedown: (ev) => ev.preventDefault(),
              onClick: () => captureAndAttach(pair.id, 'en'),
            }),
          ]),
        );
      } else {
        enBox.appendChild(
          el('div', {
            className: 'clause-empty-hint',
            textContent: '対応する英文をドラッグ選択してセット',
          }),
        );
        enBox.appendChild(
          el('button', {
            type: 'button',
            className: 'btn btn-xs',
            textContent: '選択英文をセット',
            onMousedown: (ev) => ev.preventDefault(),
            onClick: () => captureAndAttach(pair.id, 'en'),
          }),
        );
      }

      const jaSentenceObj = pair.jaSpan ? jaMap.get(pair.jaSpan.sentenceId)?.item || null : null;
      const jaBox = el('div', {
        className: 'clause-side-box',
        onContextmenu: (ev) => {
          if (pair.jaSpan && jaSentenceObj) {
            handleClauseContextMenu(ev, block, group, 'ja', pair.jaSpan, jaSentenceObj);
          }
        },
      });
      if (pair.jaSpan) {
        const jaClauseTextEl = el('div', {
          className: 'clause-side-text',
          dataset: {
            blockId: block.id,
            groupId: group.id,
            sentenceId: pair.jaSpan.sentenceId,
            lang: 'ja',
            spanStart: pair.jaSpan.start,
            spanEnd: pair.jaSpan.end,
          },
        });
        if (jaSentenceObj) {
          jaClauseTextEl.appendChild(
            renderClauseFragment(
              jaSentenceObj.rawText,
              jaSentenceObj.markers,
              pair.jaSpan.start,
              pair.jaSpan.end,
              jaSpansBySentenceId.get(jaSentenceObj.id) || [],
              { literalText: Boolean(jaSentenceObj.literalText) },
            ),
          );
        } else {
          jaClauseTextEl.textContent = pair.jaSpan.text;
        }
        const jaClauseMarked = jaSentenceObj
          ? isRangeFullyMarked(jaSentenceObj.markers, pair.jaSpan.start, pair.jaSpan.end)
          : false;
        jaBox.appendChild(jaClauseTextEl);
        const targetJaId = pair.jaSpan.sentenceId || jaItems[0]?.id;
        jaBox.appendChild(
          el('div', { className: 'clause-side-actions' }, [
            jaSentenceObj
              ? el('button', {
                  type: 'button',
                  className: `btn btn-xs${jaClauseMarked ? ' is-marker-active' : ' btn-ghost'}`,
                  textContent: jaClauseMarked ? '✓ 文節マーカ済 ×' : '文節マーカ [H]',
                  title: '文字をドラッグ選択していれば選択範囲を、未選択ならこの文節全体をマーカ／解除します（H / 右クリックも可）',
                  onMousedown: (ev) => ev.preventDefault(),
                  onClick: () =>
                    triggerClauseMarkerAction('ja', pair.jaSpan, jaSentenceObj, jaClauseTextEl),
                })
              : null,
            el('button', {
              type: 'button',
              className: 'btn btn-ghost btn-xs',
              textContent: '選択和文で上書',
              onMousedown: (ev) => ev.preventDefault(),
              onClick: () => captureAndAttach(pair.id, 'ja'),
            }),
            targetJaId
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-ghost btn-xs',
                  textContent: '和文を修正',
                  title: '不足や過剰が見つかったとき、元の日本語文を直接修正します',
                  onClick: () => {
                    store.startEditSentence(block.id, 'ja', targetJaId);
                    requestAnimationFrame(() => {
                      const ta = blocksListEl.querySelector(
                        `textarea[data-edit-sentence-id="${CSS.escape(targetJaId)}"]`,
                      );
                      if (ta) ta.focus();
                    });
                  },
                })
              : null,
          ]),
        );
      } else {
        jaBox.appendChild(
          el('div', {
            className: 'clause-empty-hint',
            textContent: '対応する和文をドラッグ選択して下のボタン（または C キー）',
          }),
        );
        jaBox.appendChild(
          el('button', {
            type: 'button',
            className: 'btn btn-primary btn-xs',
            textContent: '選択和文をセット',
            onMousedown: (ev) => ev.preventDefault(),
            onClick: () => captureAndAttach(pair.id, 'ja'),
          }),
        );
      }

      pairRow.appendChild(el('div', { className: pairsGridClass }, [enBox, jaBox]));
      wb.appendChild(pairRow);
    });

    return wb;
}
