/**
 * Application bootstrap and global keyboard shortcut bindings.
 */

import { SAMPLE_SOURCE_TEXT } from './core/document-builder.js';
import { isAutomationModeRequested, isKeyAllowedInAutomationMode } from './core/automation.js';
import { createAppStore } from './state/store.js';
import { installLocationHash } from './ui/location-hash.js';
import {
  installMemoPrefixer,
  renderAutomationBanner,
  setAutomationActive,
} from './ui/automation-mode.js';
import { mountModals } from './ui/modals.js';
import { mountWorkspace } from './ui/workspace.js';

const rootEl = document.getElementById('app');
// Automation mode (?mode=agent): see js/ui/automation-mode.js. Not saved; a reload
// without the parameter returns to the normal screen.
const automationMode = isAutomationModeRequested(window.location);
setAutomationActive(automationMode);
const store = createAppStore({ automationMode });

const workspace = mountWorkspace(rootEl, store, async () => {
  await store.createNewProject({
    title: 'サンプル対訳（インシデント対応・脆弱性調整）',
    rawText: SAMPLE_SOURCE_TEXT,
  });
});

if (automationMode) {
  rootEl.classList.add('is-automation-mode');
  rootEl.prepend(renderAutomationBanner());
  installMemoPrefixer(document);
}

const modals = mountModals(workspace.modalRoot, store, (blockId, groupId) => {
  store.closeModal();
  if (store.state.filterStatus !== 'all') {
    store.setFilterStatus('all');
  }
  store.selectGroup(groupId);
  workspace.scrollToBlockOrGroup(blockId, groupId);
});

let lastRenderedModalKey = null;

store.subscribe((state) => {
  workspace.render(state);
  const modalKey = state.activeModal
    ? `${state.activeModal}:${state.importModalMode}:${state.glossaryTab}:${state.glossaryRevision}:${state.tmRevision}:${JSON.stringify(state.jaNormOptions)}:${Object.keys(store.getActiveProject()?.dismissedHints || {}).length}:${state.projects.map((p) => `${p.id}:${p.title}`).join('|')}`
    : null;
  if (modalKey !== lastRenderedModalKey) {
    lastRenderedModalKey = modalKey;
    modals.renderModal(state);
  }
});

// Keyboard-centric navigation when focus is outside editable inputs
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (store.state.activeModal) {
      store.closeModal();
      return;
    }
    if (store.state.activeSplitTarget) {
      store.cancelSplitSentence();
      return;
    }
    if (store.state.editingSentenceTarget) {
      store.cancelEditSentence();
      return;
    }
  }

  if (store.state.activeModal) return;

  // In automation mode, text sent to the wrong element must not act as a shortcut.
  if (automationMode && !isKeyAllowedInAutomationMode(e)) return;

  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return;
  }

  // Undo / redo of document edits. Inside text fields the browser's own undo applies
  // (handled by the early return above).
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) {
      e.preventDefault();
      store.undo();
    } else if ((k === 'z' && e.shiftKey) || k === 'y') {
      e.preventDefault();
      store.redo();
    }
    return;
  }

  if (e.altKey) {
    return;
  }

  const keyLower = e.key.toLowerCase();

  if (keyLower === 'h') {
    e.preventDefault();
    workspace.markCurrentSelection({ fromStart: e.shiftKey });
    return;
  }

  if (keyLower === 'c') {
    e.preventDefault();
    workspace.captureClauseFromSelection();
    return;
  }

  if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
    e.preventDefault();
    store.openModal('shortcuts');
    return;
  }

  if (e.key === 'T' && e.shiftKey) {
    e.preventDefault();
    store.setCompactChrome(!store.state.compactChrome);
    return;
  }

  if (e.key === 'ArrowDown') {
    e.preventDefault();
    workspace.scrollViewportBy(96);
    return;
  }

  if (e.key === 'ArrowUp') {
    e.preventDefault();
    workspace.scrollViewportBy(-96);
    return;
  }

  if (e.key === 'j') {
    e.preventDefault();
    workspace.stepSelectedGroup(1);
    return;
  }

  if (e.key === 'k') {
    e.preventDefault();
    workspace.stepSelectedGroup(-1);
    return;
  }

  const groupId = store.state.selectedGroupId;
  const proj = store.getActiveProject();
  if (!groupId || !proj) return;

  const ownerBlock = proj.blocks.find((b) => b.groups.some((g) => g.id === groupId));
  if (!ownerBlock) return;

  // Only 'v' marks verified. Enter is not bound: on a focused button Enter also
  // activates the button, which silently marked the group verified (P1).
  if (e.key === 'v') {
    e.preventDefault();
    store.setGroupStatus(ownerBlock.id, groupId, 'verified');
    workspace.stepSelectedGroup(1);
  } else if (e.key === 'r') {
    e.preventDefault();
    store.setGroupStatus(ownerBlock.id, groupId, 'read');
  } else if (e.key === 'f') {
    e.preventDefault();
    store.setGroupStatus(ownerBlock.id, groupId, 'needs_review');
    requestAnimationFrame(() => {
      const textarea = document.querySelector(
        `textarea[data-memo-group-id="${CSS.escape(groupId)}"]`,
      );
      if (textarea) textarea.focus();
    });
  } else if (e.key === 't') {
    e.preventDefault();
    store.toggleGroupTempNoOmission(ownerBlock.id, groupId);
  } else if (e.key === 'm') {
    e.preventDefault();
    store.toggleMemo(groupId, true);
    requestAnimationFrame(() => {
      const textarea = document.querySelector(
        `textarea[data-memo-group-id="${CSS.escape(groupId)}"]`,
      );
      if (textarea) textarea.focus();
    });
  }
});

// Write any debounced change before the tab is hidden or closed, and warn on close
// while the last write failed (the change exists only in memory).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') store.flushPendingSave();
});
window.addEventListener('pagehide', () => {
  store.flushPendingSave();
});
window.addEventListener('beforeunload', (e) => {
  store.flushPendingSave();
  if (store.getSaveStatus() === 'error') {
    e.preventDefault();
    e.returnValue = '';
  }
});

// Ask the browser not to evict this site's storage under pressure (local only, P4).
if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
  navigator.storage.persist().catch(() => {});
}

// After the saved documents are loaded, follow an address such as #block=12 (and keep the
// address in step with the selected group from then on).
store.init().then(() => {
  const locationHash = installLocationHash({ store, workspace });
  requestAnimationFrame(() => locationHash.applyFromLocation());
});
