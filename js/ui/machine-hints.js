/**
 * Rendering of machine-derived hints (glossary strips and deterministic hint strips).
 * Centralized here so P1 / AGENTS.md section 4 wording and visual rules are enforced in one place:
 *  - machine findings use neutral/warning looks, never the human-set "verified" green;
 *  - every warning has a dismissal path ("許容・非表示") that can be restored.
 * Extracted from workspace.js (AGENTS.md section 5.3 step 3 / rule 4); behavior unchanged.
 * Pure rendering: takes data plus callbacks, closes over no shared state.
 */

import { lockIfAutomation } from './automation-mode.js';
import { el } from './render-helpers.js';

/**
 * @param {object} glossaryCheck result of checkGroupGlossary()
 * @param {{ onDismiss: (hintId: string) => void, onRestore: (hintIds: string[]) => void }} cb
 * @returns {HTMLElement|null} null when there is nothing to show
 */
export function renderGlossaryStrip(glossaryCheck, { onDismiss, onRestore }) {
  if (
    glossaryCheck.deprecatedUsed.length === 0 &&
    glossaryCheck.fuzzyTypos.length === 0 &&
    glossaryCheck.missingAccepted.length === 0 &&
    glossaryCheck.matchedOk.length === 0 &&
    glossaryCheck.dismissedFuzzyTypos.length === 0
  ) {
    return null;
  }
  const glossaryStrip = el('div', { className: 'glossary-strip' });
  for (const item of glossaryCheck.deprecatedUsed) {
    const rec =
      item.entry.jaAccepted.length > 0 ? `（許容訳語: ${item.entry.jaAccepted.join(' / ')}）` : '';
    glossaryStrip.appendChild(
      el('div', {
        className: 'glossary-warning-line',
        textContent: `⚠ 非推奨訳語の候補を検出: 「${item.foundDeprecated.join(', ')}」が含まれています ${rec}`,
      }),
    );
  }
  for (const item of glossaryCheck.fuzzyTypos) {
    glossaryStrip.appendChild(
      el('div', { className: 'hint-item-row' }, [
        el('div', {
          className: 'glossary-typo-line',
          textContent: `⚠ 誤記・脱字の疑い: 「${item.span.text}」 (${item.span.diffSummary} / 登録: ${item.entry.enHeadword} ⇔ ${item.span.term})`,
        }),
        el('button', lockIfAutomation({
          type: 'button',
          className: 'btn btn-xs',
          textContent: '許容・非表示',
          'aria-label': `誤記・脱字の疑い「${item.span.text}」を許容・非表示`,
          title: '誤検出または意図的な表現として非表示にします（後で復元できます）',
          onClick: () => onDismiss(item.hintId),
        })),
      ]),
    );
  }
  for (const item of glossaryCheck.missingAccepted) {
    glossaryStrip.appendChild(
      el('div', {
        className: 'glossary-warning-line',
        textContent: `⚠ 登録訳語が未検出: 英語「${item.enHits.join(', ')}」に対応する許容訳語（${item.entry.jaAccepted.join(' / ')}）が和文に見当たりません`,
      }),
    );
  }
  if (glossaryCheck.matchedOk.length > 0) {
    const okSummary = glossaryCheck.matchedOk
      .map((m) => `${m.entry.enHeadword} ⇔ ${m.matchedAccepted.join('/') || '登録済'}`)
      .join(' · ');
    glossaryStrip.appendChild(
      el('div', {
        className: 'glossary-ok-line',
        textContent: `ℹ 登録訳語を検出: ${okSummary}`,
      }),
    );
  }
  if (glossaryCheck.dismissedFuzzyTypos.length > 0) {
    glossaryStrip.appendChild(
      el('div', { className: 'hint-dismissed-row' }, [
        el('span', {
          className: 'meta-sep',
          textContent: `非表示済みの誤記候補: ${glossaryCheck.dismissedFuzzyTypos.length}件`,
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-ghost btn-xs',
          textContent: '元に戻す',
          onClick: () => onRestore(glossaryCheck.dismissedFuzzyTypos.map((d) => d.hintId)),
        }),
      ]),
    );
  }
  return glossaryStrip;
}

/**
 * @param {{ activeHints: object[], dismissedList: object[] }} hintCheck result of detectGroupHints()
 * @param {{ onDismiss: (hintId: string) => void, onRestore: (hintIds: string[]) => void }} cb
 * @returns {HTMLElement|null}
 */
export function renderHintsStrip(hintCheck, { onDismiss, onRestore }) {
  if (hintCheck.activeHints.length === 0 && hintCheck.dismissedList.length === 0) return null;
  const hintsStrip = el('div', { className: 'hints-strip' });
  for (const h of hintCheck.activeHints) {
    hintsStrip.appendChild(
      el('div', { className: 'hint-item-row' }, [
        el('div', { className: 'hint-item-text' }, [
          el('span', {
            className: h.severity === 'warning' ? 'hint-badge-warn' : 'hint-badge-info',
            textContent: `${h.severity === 'warning' ? '⚠' : 'ℹ'} ${h.title}:`,
          }),
          el('span', { textContent: ` ${h.detail}` }),
        ]),
        el('button', lockIfAutomation({
          type: 'button',
          className: 'btn btn-xs',
          textContent: '許容・非表示',
          'aria-label': `${h.title}を許容・非表示`,
          title: 'このヒントを確認済みとして非表示にします（後で復元できます）',
          onClick: () => onDismiss(h.id),
        })),
      ]),
    );
  }
  if (hintCheck.dismissedList.length > 0) {
    hintsStrip.appendChild(
      el('div', { className: 'hint-dismissed-row' }, [
        el('span', {
          className: 'meta-sep',
          textContent: `非表示済みのヒント: ${hintCheck.dismissedList.length}件`,
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-ghost btn-xs',
          textContent: '元に戻す',
          onClick: () => onRestore(hintCheck.dismissedList.map((d) => d.id)),
        }),
      ]),
    );
  }
  return hintsStrip;
}
