/**
 * Group status as one row of toggle buttons (未読 / 読了 / 確認済 / 要確認), replacing the
 * former label + dropdown + "確認済にする" button that showed the same state twice.
 *
 * - Every button is a human action (P1): pressing 確認済 is how a human verifies.
 * - The active state is shown by icon + text + pressed style, never by color alone.
 * - 変更あり (source_changed) is set by the source-replacement diff, not by a person,
 *   so it is shown as a read-only badge while it applies, never as a button.
 */

import { el, STATUS_META } from './render-helpers.js';
import { lockIfAutomation } from './automation-mode.js';

export const HUMAN_STATUSES = ['unread', 'read', 'verified', 'needs_review'];

const KEY_HINT = { read: 'R', verified: 'V', needs_review: 'F' };

/**
 * @param {string} currentStatus
 * @param {(status: string) => void} onSet
 * @param {string} [groupName] e.g. "ブロック #03 グループ 1（EN-1 ↔ JA-1）": names the
 *   button group so repeated buttons can be told apart (screen readers, automation).
 */
export function renderStatusButtons(currentStatus, onSet, groupName = '') {
  const group = el('div', {
    className: 'status-toggle',
    role: 'group',
    'aria-label': groupName ? `${groupName}の確認状態` : 'グループの確認状態',
  });
  if (currentStatus === 'source_changed') {
    const meta = STATUS_META.source_changed;
    group.appendChild(
      el('span', {
        className: `status-badge ${meta.className}`,
        textContent: `${meta.icon} ${meta.label}`,
        title: '原文差し替えで内容の変更を検出しました。読み直して状態を選んでください。',
      }),
    );
  }
  for (const status of HUMAN_STATUSES) {
    const meta = STATUS_META[status];
    const active = currentStatus === status;
    const key = KEY_HINT[status];
    group.appendChild(
      el('button', lockIfAutomation({
        type: 'button',
        className: `status-toggle-btn ${meta.className}${active ? ' is-active' : ''}`,
        'aria-pressed': active ? 'true' : 'false',
        'data-status': status,
        textContent: `${meta.icon} ${meta.label}`,
        title: key ? `「${meta.label}」にする（${key} キー）` : `「${meta.label}」に戻す`,
        onClick: () => {
          if (!active) onSet(status);
        },
      })),
    );
  }
  return group;
}
