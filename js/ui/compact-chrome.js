/**
 * "Fold the top area" toggle: shrinks the header and toolbar and hides the
 * 確認ポイント warning bar so more of the bilingual text fits on screen.
 * The choice is saved as a setting (compactChrome). While folded, the toggle shows
 * "⚠" when the hidden warning bar has items, so warnings are not silently hidden;
 * the 警告・不一致 filter and the per-group strips stay visible.
 * Shortcut: Shift+T (outside text fields).
 */

import { el } from './render-helpers.js';

export function createCompactChromeToggle(store) {
  const btn = el('button', {
    type: 'button',
    className: 'btn btn-sm compact-chrome-toggle',
    'data-compact-toggle': 'true',
    onClick: () => store.setCompactChrome(!store.state.compactChrome),
  });
  let last = '';
  return {
    node: btn,
    /**
     * @param {{ compactChrome: boolean }} state
     * @param {boolean} hasHiddenWarnings the warning bar has items (hidden while folded)
     */
    sync(state, hasHiddenWarnings) {
      const compact = Boolean(state.compactChrome);
      const sig = `${compact}:${hasHiddenWarnings}`;
      if (sig === last) return;
      last = sig;
      btn.textContent = compact ? `▼ 上部を表示${hasHiddenWarnings ? ' ⚠' : ''}` : '▲ 上部を畳む';
      btn.setAttribute('aria-pressed', String(compact));
      btn.title = compact
        ? `ヘッダー・確認ポイント・ツールバーを元の大きさに戻します（Shift+T）${hasHiddenWarnings ? '。⚠ 確認ポイント（警告の集計）が隠れています' : ''}`
        : 'ヘッダーとツールバーを細くし、確認ポイントの帯を隠して本文の表示領域を広げます（Shift+T）';
    },
  };
}
