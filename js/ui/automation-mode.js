/**
 * Automation mode (自動操作モード) for browser agents and scripted tests.
 *
 * Entered only by opening the page with `?mode=agent`. It is not saved: a reload without
 * the parameter returns to the normal screen. While it is on:
 *   - a permanent banner says so;
 *   - operations that record a human judgment are refused (status buttons, 「すべて確認済」,
 *     「✓ 文節一致」, 「訳漏れなし(仮)」, and 「許容・非表示」 on hints) — enforced in the store;
 *   - single-key shortcuts (j / k / v / r / f / h / c / t / m / Shift+T / ?) are ignored, so
 *     text sent to the wrong element cannot change anything (Escape and Ctrl+Z / Ctrl+Y stay);
 *   - memos written in this mode start with 「[自動] 」 so a human can tell them apart.
 *
 * Limits (docs/decisions.md 2026-12-31): a page cannot tell a person's click from an
 * agent's click (both are trusted events), so this mode prevents mistakes by an agent
 * that opts in; it is not access control. P1 is strengthened, not changed.
 * CSP-safe (P5): built with el(), no inline styles or handlers. No network use (P4).
 */

import { el } from './render-helpers.js';
import { AUTOMATION_MEMO_PREFIX, withAutomationMemoPrefix } from '../core/automation.js';

export { AUTOMATION_MEMO_PREFIX };

const LOCK_TITLE = '自動操作モード中は使えません（人の判断にあたる操作です）';
let automationActive = false;

/** @param {boolean} on */
export function setAutomationActive(on) {
  automationActive = Boolean(on);
}

/** @returns {boolean} */
export function isAutomationActive() {
  return automationActive;
}

/**
 * Wraps the attributes of a button that records a human judgment. In automation mode the
 * button is disabled and its title says why; otherwise the attributes are unchanged.
 * The store refuses the operation as well, so this is the visible half of the guard.
 * @template {Record<string, any>} T
 * @param {T} attrs
 * @returns {T}
 */
export function lockIfAutomation(attrs) {
  if (!automationActive) return attrs;
  return { ...attrs, disabled: true, title: LOCK_TITLE, 'data-automation-locked': 'true' };
}

/**
 * The permanent banner shown at the top of the app shell.
 * @returns {HTMLElement}
 */
export function renderAutomationBanner() {
  return el('div', { className: 'automation-banner', role: 'note', 'aria-label': '自動操作モード' }, [
    el('strong', { textContent: '自動操作モード中' }),
    el('span', {
      textContent:
        '確認状態の変更・許容・非表示など、人の判断にあたる操作は止めています。新しく書いたメモは先頭に「[自動]」が付きます。通常の画面に戻すには URL から ?mode=agent を外して開き直してください。',
    }),
  ]);
}

/**
 * Keeps the caret in place when the prefix is added while someone types a memo.
 * Runs in the capture phase, before the memo textarea's own input handler.
 * @param {Document} doc
 */
export function installMemoPrefixer(doc) {
  /** @type {WeakMap<HTMLTextAreaElement, string>} memo text when the field got focus */
  const valueAtFocus = new WeakMap();
  const isMemo = (t) => Boolean(t && t.classList && t.classList.contains('memo-textarea'));
  doc.addEventListener(
    'focusin',
    (e) => {
      const target = /** @type {HTMLTextAreaElement} */ (e.target);
      if (isMemo(target) && !valueAtFocus.has(target)) valueAtFocus.set(target, target.value);
    },
    true,
  );
  doc.addEventListener(
    'input',
    (e) => {
      const target = /** @type {HTMLTextAreaElement} */ (e.target);
      if (!isMemo(target)) return;
      const before = target.value;
      const after = withAutomationMemoPrefix(before, valueAtFocus.get(target) ?? '');
      if (after === before) return;
      const caret = typeof target.selectionStart === 'number' ? target.selectionStart : before.length;
      target.value = after;
      const shift = after.length - before.length;
      try {
        target.setSelectionRange(caret + shift, caret + shift);
      } catch {
        // Some environments do not support selection on this element; the value is still right.
      }
    },
    true,
  );
}

