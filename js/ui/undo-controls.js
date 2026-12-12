/**
 * Toolbar buttons for undo / redo of document edits (Ctrl+Z / Ctrl+Shift+Z).
 * Updates its own disabled state from store notifications, so workspace.js only
 * mounts it. Disabled buttons say why in their title (no dead buttons, §3).
 */

import { el } from './render-helpers.js';

export function createUndoControls(store) {
  const undoBtn = el('button', {
    type: 'button',
    className: 'btn btn-sm undo-btn',
    textContent: '↶',
    'aria-label': '元に戻す',
    'data-undo': 'true',
    onClick: () => store.undo(),
  });
  const redoBtn = el('button', {
    type: 'button',
    className: 'btn btn-sm undo-btn',
    textContent: '↷',
    'aria-label': 'やり直す',
    'data-redo': 'true',
    onClick: () => store.redo(),
  });
  const group = el('div', { className: 'undo-controls', role: 'group', 'aria-label': '取り消し・やり直し' }, [
    undoBtn,
    redoBtn,
  ]);

  let last = '';
  const sync = () => {
    const canUndo = store.canUndo();
    const canRedo = store.canRedo();
    const sig = `${canUndo}:${canRedo}`;
    if (sig === last) return;
    last = sig;
    undoBtn.disabled = !canUndo;
    redoBtn.disabled = !canRedo;
    undoBtn.title = canUndo
      ? '直前の編集を元に戻す（Ctrl+Z）。履歴はこのタブを開いている間だけ保持されます。'
      : '元に戻せる編集はまだありません（Ctrl+Z）';
    redoBtn.title = canRedo ? '元に戻した編集をやり直す（Ctrl+Shift+Z / Ctrl+Y）' : 'やり直せる操作はありません';
  };
  sync();
  store.subscribe(sync);
  return group;
}
