/**
 * Header indicator for the storage save state ("保存済み" / "保存中…" / "保存に失敗").
 * Subscribes to the store's save tracker directly, so a status change does not
 * trigger a full workspace re-render. Neutral look when saved: green is reserved
 * for human-set states (P1 / AGENTS.md section 4). State is never shown by color alone.
 */

import { el } from './render-helpers.js';

const LABELS = {
  saved: { icon: '', text: '保存済み', title: 'このブラウザ内（IndexedDB）に保存されています。外部には送信されません。' },
  saving: { icon: '', text: '保存中…', title: '変更をこのブラウザ内に保存しています。' },
  error: {
    icon: '⚠ ',
    text: '保存に失敗',
    title: '直近の変更を保存できませんでした。「JSON / XLIFF入出力」からバックアップを保存してください。次の保存が成功すると表示は戻ります。',
  },
};

export function createSaveIndicator(store) {
  const node = el('span', { className: 'save-indicator', role: 'status', 'aria-live': 'polite' });
  const apply = (status) => {
    const meta = LABELS[status] || LABELS.saved;
    node.textContent = `${meta.icon}${meta.text}`;
    node.title = meta.title;
    node.dataset.saveStatus = status;
  };
  apply(store.getSaveStatus());
  store.onSaveStatusChange(apply);
  return node;
}
