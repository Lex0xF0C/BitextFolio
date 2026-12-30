/**
 * Keeps the address fragment in step with the selected group (`#block=12&group=…`) and
 * jumps there when a page is opened with such an address or the fragment changes.
 * People can bookmark or share a place; scripts can reach a block that the virtual
 * window has not drawn yet. The address bar is updated with history.replaceState, so the
 * Back button history is not filled with every j / k step.
 */

import { buildLocationHash, parseLocationHash, resolveLocationTarget } from '../core/location-hash.js';

/**
 * @param {{ store: any, workspace: any, win?: Window }} deps
 * @returns {{ applyFromLocation: () => boolean }}
 */
export function installLocationHash({ store, workspace, win = window }) {
  let lastWritten = '';

  function applyFromLocation() {
    const target = resolveLocationTarget(store.getActiveProject(), parseLocationHash(win.location.hash));
    if (!target) return false;
    if (store.state.filterStatus !== 'all') store.setFilterStatus('all');
    if (target.groupId) store.selectGroup(target.groupId);
    workspace.scrollToBlockOrGroup(target.blockId, target.groupId, { smooth: false });
    return true;
  }

  function writeFromState(state) {
    const proj = store.getActiveProject();
    if (!proj || !state.selectedGroupId) return;
    const idx = proj.blocks.findIndex((b) => b.groups.some((g) => g.id === state.selectedGroupId));
    if (idx < 0) return;
    const next = buildLocationHash(idx + 1, state.selectedGroupId);
    if (next === lastWritten || next === win.location.hash) {
      lastWritten = next;
      return;
    }
    lastWritten = next;
    try {
      win.history.replaceState(win.history.state, '', next);
    } catch {
      // Some environments (e.g. file: URLs) refuse replaceState; the app works without it.
    }
  }

  win.addEventListener('hashchange', () => {
    if (win.location.hash !== lastWritten) applyFromLocation();
  });
  store.subscribe((state) => {
    if (state.initialized) writeFromState(state);
  });

  return { applyFromLocation };
}
