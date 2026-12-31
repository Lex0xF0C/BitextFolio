/**
 * Central application state store with IndexedDB auto-persistence and subscriber notifications.
 */

import {
  nextLocalId,
  mergeSentenceWithNextInBlock,
  moveSentenceToGroup,
  splitSentenceInBlock,
  syncBlockMeta,
  updateSentenceMarkersInBlock,
} from '../core/alignment.js';
import { addMarkerRange, removeMarkerRange } from '../core/markers.js';
import {
  addClausePairInGroup,
  attachSpanToClausePairInGroup,
  clearClausePairsInGroup,
  removeClausePairInGroup,
  toggleClausePairCheckedInGroup,
  updateClausePairNoteInGroup,
} from '../core/clauses.js';
import {
  buildAlignmentBlock,
  computeProjectStats,
  createDocumentProject,
  insertTextIntoGroup,
  mergeWithNextBlock,
  mergeWithNextBlockAndBoundarySentences,
  parseDocumentBlocks,
  realignBlockWithHints,
  SAMPLE_SOURCE_TEXT,
  swapBlockSides,
  updateBlockJapaneseText,
  updateSentenceTextInBlock,
} from '../core/document-builder.js';
import { DEFAULT_JA_NORM_OPTIONS, SAMPLE_GLOSSARY_ENTRIES } from '../core/glossary.js';
import { planLegacyTmMerge } from '../core/glossary-entry.js';
import { reconcileReloadedBlocks } from '../core/hash-diff.js';
import { migrateProject } from '../core/schema.js';
import { recordUndoStep, redoStep, undoStep } from '../core/undo-history.js';
import { DEFAULT_ABBREVIATIONS } from '../core/sentence-splitter.js';
import { parseXliff21ToProject } from '../core/xliff.js';
import {
  clearAllGlossaryEntries,
  clearAllTmRecords,
  deleteGlossaryEntry,
  deleteProject,
  deleteTmRecord,
  getSetting,
  listGlossaryEntries,
  listProjects,
  listTmRecords,
  saveGlossaryEntry as writeGlossaryEntry,
  saveProject as writeProject,
  saveTmRecord,
  setSetting,
} from '../storage/indexed-db.js';
import { createSaveTracker } from './save-tracker.js';
import { AUTOMATION_BLOCKED_MESSAGE, withAutomationMemoPrefix } from '../core/automation.js';

const SAVE_DEBOUNCE_MS = 280;

/**
 * @param {{ automationMode?: boolean }} [options]
 *   automationMode: see js/ui/automation-mode.js. Operations that record a human judgment
 *   are refused while it is on.
 */
export function createAppStore(options = {}) {
  const automationMode = Boolean(options.automationMode);
  const listeners = new Set();
  let saveTimer = null;
  let pendingSaveProject = null;
  /** projectId -> UndoHistory (in memory only; not saved, cleared on reload). */
  const undoHistories = new Map();
  const saveTracker = createSaveTracker({
    onError: () =>
      showToast(
        '保存に失敗しました。ブラウザの保存領域が不足しているか、利用できない可能性があります。「JSON / XLIFF入出力」からバックアップを保存してください。',
        true,
      ),
  });

  // Wrapped writes: never throw into UI flows, but report failures via saveTracker
  // (header indicator + error toast) instead of silently losing data.
  function saveProject(project) {
    return saveTracker.track(writeProject(project), project);
  }
  function saveGlossaryEntry(entry) {
    return saveTracker.track(writeGlossaryEntry(entry), entry);
  }

  const state = {
    initialized: false,
    projects: [],
    activeProjectId: null,
    theme: 'light', // 'light' | 'dark'
    layoutMode: 'columns', // 'columns' | 'stacked'
    compactChrome: false, // true: header/warning bar/toolbar folded to give the text more room
    sidebarOpen: true,
    filterStatus: 'all', // 'all' | 'unread' | 'read' | 'verified' | 'needs_review' | 'source_changed' | 'warnings'
    searchQuery: '',
    selectedGroupId: null,
    openMemoGroupIds: new Set(),
    openClauseGroupIds: new Set(),
    editingJaBlockIds: new Set(),
    editingSentenceTarget: null, // { blockId, lang, sentenceId }
    activeSplitTarget: null, // { blockId, lang, sentenceId, offset }
    activeModal: null, // null | 'import' | 'json' | 'settings' | 'shortcuts' | 'glossary'
    glossaryTab: 'list', // 'list' | 'candidates' | 'lookup' | 'csv'
    importModalMode: 'new', // 'new' | 'replace'
    abbreviations: [...DEFAULT_ABBREVIATIONS],
    glossary: [],
    glossaryRevision: 0,
    jaNormOptions: { ...DEFAULT_JA_NORM_OPTIONS },
    tmRecords: [], // legacy sentence-level records if any remain in IndexedDB
    tmRevision: 0,
    toastQueue: [],
    automationMode,
  };

  /**
   * Refuses an operation that records a human judgment while automation mode is on.
   * @returns {boolean} true when the caller must stop.
   */
  function blockedInAutomationMode() {
    if (!automationMode) return false;
    showToast(AUTOMATION_BLOCKED_MESSAGE, true);
    return true;
  }

  function notify() {
    for (const fn of listeners) {
      fn(state);
    }
  }

  // Error toasts stay until the user closes them (an error read only for 3.4 s is easy to
  // miss, for people and for scripts alike). The same error message is shown once.
  // At most MAX_ERROR_TOASTS errors are kept; the oldest is dropped first.
  const MAX_ERROR_TOASTS = 3;
  function showToast(message, isError = false) {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (isError) {
      const others = state.toastQueue.filter((t) => !(t.isError && t.message === message));
      const errors = others.filter((t) => t.isError);
      const dropIds = new Set(
        errors.slice(0, Math.max(0, errors.length - (MAX_ERROR_TOASTS - 1))).map((t) => t.id),
      );
      state.toastQueue = [...others.filter((t) => !dropIds.has(t.id)), { id, message, isError: true }];
      notify();
      return;
    }
    state.toastQueue = [...state.toastQueue, { id, message, isError: false }];
    notify();
    setTimeout(() => {
      state.toastQueue = state.toastQueue.filter((t) => t.id !== id);
      notify();
    }, 3400);
  }

  function dismissToast(toastId) {
    const next = state.toastQueue.filter((t) => t.id !== toastId);
    if (next.length === state.toastQueue.length) return;
    state.toastQueue = next;
    notify();
  }

  function getActiveProject() {
    return state.projects.find((p) => p.id === state.activeProjectId) || null;
  }

  function scheduleSaveActiveProject() {
    const proj = getActiveProject();
    if (!proj) return;
    clearTimeout(saveTimer);
    pendingSaveProject = proj;
    saveTracker.markDirty();
    saveTimer = setTimeout(flushPendingSave, SAVE_DEBOUNCE_MS);
  }

  /** Writes a debounced save now (also called on pagehide / tab hidden). */
  async function flushPendingSave() {
    clearTimeout(saveTimer);
    saveTimer = null;
    const proj = pendingSaveProject;
    pendingSaveProject = null;
    if (!proj) return;
    saveTracker.clearDirty();
    // updateActiveProject already stamped updatedAt in memory. Do not swap in the
    // returned copy: edits made while the write was in flight would be overwritten.
    await saveProject(proj);
  }

  /**
   * @param {(p: any) => any} updater
   * @param {boolean} [immediateSave]
   * @param {{ undo?: boolean, coalesceKey?: string }} [undoOpts] undo:false for changes
   *   that are not edits (e.g. remembering the focused group); coalesceKey merges rapid
   *   typing in one field into a single undo step.
   */
  function updateActiveProject(updater, immediateSave = false, undoOpts = {}) {
    const proj = getActiveProject();
    if (!proj) return;
    const updated = updater(proj);
    if (updated === proj) return;
    if (undoOpts.undo !== false) {
      undoHistories.set(
        proj.id,
        recordUndoStep(undoHistories.get(proj.id), proj, { coalesceKey: undoOpts.coalesceKey ?? null }),
      );
    }
    updated.updatedAt = new Date().toISOString();
    state.projects = state.projects.map((p) => (p.id === updated.id ? updated : p));
    notify();
    if (immediateSave) {
      clearTimeout(saveTimer);
      pendingSaveProject = null;
      saveTracker.clearDirty();
      saveProject(updated);
    } else {
      scheduleSaveActiveProject();
    }
  }

  function mutateBlock(blockId, blockUpdater, immediateSave = false, undoOpts = {}) {
    updateActiveProject((proj) => {
      const blocks = proj.blocks.map((blk) =>
        blk.id === blockId ? blockUpdater(blk) : blk,
      );
      return { ...proj, blocks };
    }, immediateSave, undoOpts);
  }

  /** Applies an undo or redo step to the active document. */
  function applyHistoryStep(stepFn, kind) {
    const proj = getActiveProject();
    if (!proj) return false;
    const res = stepFn(undoHistories.get(proj.id), proj);
    if (!res) {
      showToast(kind === 'undo' ? '元に戻せる操作はありません' : 'やり直せる操作はありません');
      return false;
    }
    undoHistories.set(proj.id, res.history);
    const restored = { ...res.snapshot, updatedAt: new Date().toISOString() };
    const exists = (gid) => gid && restored.blocks.some((b) => b.groups.some((g) => g.id === gid));
    if (!exists(state.selectedGroupId)) {
      state.selectedGroupId = exists(restored.lastFocusedGroupId)
        ? restored.lastFocusedGroupId
        : restored.blocks[0]?.groups[0]?.id || null;
    }
    // Sentence edit / split targets may point at sentences that no longer exist.
    state.editingSentenceTarget = null;
    state.activeSplitTarget = null;
    state.projects = state.projects.map((p) => (p.id === restored.id ? restored : p));
    clearTimeout(saveTimer);
    pendingSaveProject = null;
    saveTracker.clearDirty();
    saveProject(restored);
    showToast(kind === 'undo' ? '直前の操作を元に戻しました（Ctrl+Shift+Z でやり直し）' : '操作をやり直しました');
    return true;
  }

  async function init() {
    const [
      savedProjects,
      savedTheme,
      savedLayout,
      savedActiveId,
      savedAbbrs,
      savedGlossary,
      glossarySeeded,
      savedJaNorm,
      savedTm,
    ] = await Promise.all([
      listProjects(),
      getSetting('theme', 'light'),
      getSetting('layoutMode', 'columns'),
      getSetting('activeProjectId', null),
      getSetting('abbreviations', DEFAULT_ABBREVIATIONS),
      listGlossaryEntries(),
      getSetting('glossarySeeded', false),
      getSetting('jaNormOptions', DEFAULT_JA_NORM_OPTIONS),
      listTmRecords(),
    ]);
    state.compactChrome = (await getSetting('compactChrome', false)) === true;

    state.theme = savedTheme === 'dark' ? 'dark' : 'light';
    state.layoutMode = savedLayout === 'stacked' ? 'stacked' : 'columns';
    state.abbreviations =
      Array.isArray(savedAbbrs) && savedAbbrs.length > 0
        ? savedAbbrs
        : [...DEFAULT_ABBREVIATIONS];
    state.jaNormOptions = { ...DEFAULT_JA_NORM_OPTIONS, ...(savedJaNorm || {}) };
    state.tmRecords = Array.isArray(savedTm) ? savedTm : [];

    if (savedGlossary.length > 0 || glossarySeeded) {
      state.glossary = savedGlossary;
    } else {
      for (const entry of SAMPLE_GLOSSARY_ENTRIES) {
        await saveGlossaryEntry(entry);
      }
      await setSetting('glossarySeeded', true);
      state.glossary = [...SAMPLE_GLOSSARY_ENTRIES];
    }

    // One-time migration: merge legacy short phrase TM entries into unified glossary/TM store
    const tmMigrated = await getSetting('tmMigratedToUnified', false);
    if (!tmMigrated && state.tmRecords.length > 0) {
      const { upserts, consumedRecordIds } = planLegacyTmMerge(state.glossary, state.tmRecords, {
        newEntryNotes: (rec) => (rec.sourceDocTitle ? `旧TMより統合 (${rec.sourceDocTitle})` : '旧TMより統合'),
        idFactory: () => nextLocalId('glo'),
      });
      for (const entry of upserts) await saveGlossaryEntry(entry);
      for (const id of consumedRecordIds) await deleteTmRecord(id);
      const migratedCount = consumedRecordIds.length;
      if (migratedCount > 0) {
        state.glossary = await listGlossaryEntries();
        state.tmRecords = await listTmRecords();
      }
      await setSetting('tmMigratedToUnified', true);
    } else if (!tmMigrated) {
      await setSetting('tmMigratedToUnified', true);
    }

    if (savedProjects.length > 0) {
      state.projects = savedProjects.map((p) => migrateProject(p));
      const found = state.projects.find((p) => p.id === savedActiveId) || state.projects[0];
      state.activeProjectId = found.id;
      state.selectedGroupId = found.lastFocusedGroupId || found.blocks[0]?.groups[0]?.id || null;
    } else {
      // Seed initial sample project on first visit so user can immediately explore
      const sample = createDocumentProject({
        title: 'サンプル対訳（インシデント対応・脆弱性調整）',
        rawText: SAMPLE_SOURCE_TEXT,
        abbreviations: state.abbreviations,
      });
      await saveProject(sample);
      state.projects = [sample];
      state.activeProjectId = sample.id;
      state.selectedGroupId = sample.lastFocusedGroupId;
      await setSetting('activeProjectId', sample.id);
    }

    state.initialized = true;
    notify();
  }

  return {
    state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    init,
    showToast,
    dismissToast,
    getActiveProject,
    flushPendingSave,
    undo: () => applyHistoryStep(undoStep, 'undo'),
    redo: () => applyHistoryStep(redoStep, 'redo'),
    canUndo: () => (undoHistories.get(state.activeProjectId)?.past.length || 0) > 0,
    canRedo: () => (undoHistories.get(state.activeProjectId)?.future.length || 0) > 0,
    getSaveStatus: () => saveTracker.status,
    onSaveStatusChange: (fn) => saveTracker.subscribe(fn),
    getStats() {
      return computeProjectStats(getActiveProject(), state.glossary, state.jaNormOptions);
    },
    async setTheme(theme) {
      state.theme = theme === 'dark' ? 'dark' : 'light';
      await setSetting('theme', state.theme);
      notify();
    },
    async setLayoutMode(mode) {
      state.layoutMode = mode === 'stacked' ? 'stacked' : 'columns';
      await setSetting('layoutMode', state.layoutMode);
      notify();
    },
    async setCompactChrome(on) {
      state.compactChrome = Boolean(on);
      notify();
      await setSetting('compactChrome', state.compactChrome);
    },
    toggleSidebar() {
      state.sidebarOpen = !state.sidebarOpen;
      notify();
    },
    setFilterStatus(filterStatus) {
      state.filterStatus = filterStatus;
      notify();
    },
    setSearchQuery(searchQuery) {
      state.searchQuery = searchQuery;
      notify();
    },
    openModal(modalName, subOption = null) {
      if (modalName === 'tm') {
        state.activeModal = 'glossary';
        state.glossaryTab = subOption === 'candidates' ? 'candidates' : 'list';
      } else {
        state.activeModal = modalName;
        if (modalName === 'import' && subOption) {
          state.importModalMode = subOption;
        }
        if (modalName === 'glossary' && subOption) {
          state.glossaryTab = subOption;
        }
      }
      notify();
    },
    closeModal() {
      state.activeModal = null;
      notify();
    },
    selectGroup(groupId) {
      state.selectedGroupId = groupId;
      updateActiveProject((proj) => ({ ...proj, lastFocusedGroupId: groupId }), false, { undo: false });
    },
    toggleMemo(groupId, forceOpen = null) {
      const next = new Set(state.openMemoGroupIds);
      const shouldOpen = forceOpen !== null ? forceOpen : !next.has(groupId);
      if (shouldOpen) next.add(groupId);
      else next.delete(groupId);
      state.openMemoGroupIds = next;
      notify();
    },
    async selectProject(projectId) {
      const found = state.projects.find((p) => p.id === projectId);
      if (!found) return;
      state.activeProjectId = found.id;
      state.selectedGroupId = found.lastFocusedGroupId || found.blocks[0]?.groups[0]?.id || null;
      state.activeSplitTarget = null;
      state.filterStatus = 'all';
      state.searchQuery = '';
      await setSetting('activeProjectId', found.id);
      notify();
    },
    async createNewProject({
      title,
      rawText,
      rawBlocks,
      inputMode = 'alternating',
      splitInsideList = false,
    }) {
      const proj = createDocumentProject({
        title,
        rawText,
        rawBlocks,
        inputMode,
        splitInsideList,
        abbreviations: state.abbreviations,
      });
      await saveProject(proj);
      state.projects = [proj, ...state.projects];
      state.activeProjectId = proj.id;
      state.selectedGroupId = proj.lastFocusedGroupId;
      state.filterStatus = 'all';
      state.searchQuery = '';
      state.activeModal = null;
      await setSetting('activeProjectId', proj.id);
      showToast(`「${proj.title}」を読み込みました（${proj.blocks.length}ブロック）`);
      notify();
    },
    async replaceActiveProjectSource({
      title,
      rawText,
      rawBlocks,
      inputMode = 'alternating',
      splitInsideList = false,
    }) {
      const current = getActiveProject();
      if (!current) return;
      const newBlocks = parseDocumentBlocks(rawText, {
        abbreviations: state.abbreviations,
        rawBlocks,
        inputMode,
        splitInsideList,
      });
      const { blocks: reconciled, summary } = reconcileReloadedBlocks(current.blocks, newBlocks);
      const updated = {
        ...current,
        title: (title || '').trim() || current.title,
        rawSourceText: rawText,
        splitInsideList: Boolean(splitInsideList),
        blocks: reconciled,
        lastFocusedGroupId: reconciled[0]?.groups[0]?.id || null,
      };
      undoHistories.set(current.id, recordUndoStep(undoHistories.get(current.id), current));
      await saveProject(updated);
      state.projects = state.projects.map((p) => (p.id === updated.id ? updated : p));
      state.selectedGroupId = updated.lastFocusedGroupId;
      state.activeModal = null;
      showToast(
        `原文を差し替えました（継承: ${summary.inheritedCount} / 変更検知: ${summary.changedCount} / 新規: ${summary.addedCount}）`,
      );
      notify();
    },
    async renameProject(projectId, newTitle) {
      const clean = (newTitle || '').trim();
      if (!clean) return;
      const target = state.projects.find((p) => p.id === projectId);
      if (!target) return;
      const updated = await saveProject({ ...target, title: clean });
      state.projects = state.projects.map((p) => (p.id === updated.id ? updated : p));
      showToast('ドキュメント名を更新しました');
      notify();
    },
    async removeProject(projectId) {
      await deleteProject(projectId);
      undoHistories.delete(projectId);
      state.projects = state.projects.filter((p) => p.id !== projectId);
      if (state.activeProjectId === projectId) {
        const next = state.projects[0] || null;
        state.activeProjectId = next ? next.id : null;
        state.selectedGroupId = next ? next.lastFocusedGroupId || next.blocks[0]?.groups[0]?.id || null : null;
        await setSetting('activeProjectId', state.activeProjectId);
      }
      showToast('ドキュメントを削除しました');
      notify();
    },
    async importProjectsFromJson({
      projects,
      settings,
      glossary,
      tmRecords,
      migrated = false,
      migratedFromVersion = null,
    }) {
      if (settings && Array.isArray(settings.abbreviations) && settings.abbreviations.length > 0) {
        state.abbreviations = settings.abbreviations;
        await setSetting('abbreviations', state.abbreviations);
      }
      if (settings && settings.jaNormOptions && typeof settings.jaNormOptions === 'object') {
        state.jaNormOptions = { ...DEFAULT_JA_NORM_OPTIONS, ...settings.jaNormOptions };
        await setSetting('jaNormOptions', state.jaNormOptions);
      }
      if (Array.isArray(glossary) && glossary.length > 0) {
        for (const entry of glossary) {
          if (entry && entry.id && entry.enHeadword) {
            await saveGlossaryEntry(entry);
          }
        }
        state.glossary = await listGlossaryEntries();
        state.glossaryRevision += 1;
      }
      if (Array.isArray(tmRecords) && tmRecords.length > 0) {
        const { upserts } = planLegacyTmMerge(state.glossary, tmRecords, {
          newEntryNotes: () => 'JSONバックアップより取込',
          idFactory: () => nextLocalId('glo'),
        });
        for (const entry of upserts) await saveGlossaryEntry(entry);
        const mergedFromBackup = upserts.length > 0;
        if (mergedFromBackup) {
          state.glossary = await listGlossaryEntries();
          state.glossaryRevision += 1;
        }
      }
      const existingMap = new Map(state.projects.map((p) => [p.id, p]));
      const migratedProjects = (projects || []).map((p) => migrateProject(p));
      for (const proj of migratedProjects) {
        const saved = await saveProject(proj);
        existingMap.set(saved.id, saved);
        undoHistories.delete(saved.id); // imported version replaces the document's history
      }
      state.projects = [...existingMap.values()].sort((a, b) =>
        (b.updatedAt || '').localeCompare(a.updatedAt || ''),
      );
      if (migratedProjects[0]) {
        state.activeProjectId = migratedProjects[0].id;
        state.selectedGroupId =
          migratedProjects[0].lastFocusedGroupId ||
          migratedProjects[0].blocks[0]?.groups[0]?.id ||
          null;
        await setSetting('activeProjectId', state.activeProjectId);
      }
      state.activeModal = null;
      const migNote = migrated && migratedFromVersion
        ? `（Schema v${migratedFromVersion} → v2 にマイグレーション済）`
        : '';
      showToast(`${migratedProjects.length}件のドキュメントをインポートしました${migNote}`);
      notify();
    },
    async importProjectFromXliff(xliffText, filename = '') {
      const baseTitle = filename.replace(/\.(xlf|xliff|xml)$/i, '').trim() || 'XLIFFインポート文書';
      const { project, summary } = parseXliff21ToProject(xliffText, {
        defaultTitle: baseTitle,
        abbreviations: state.abbreviations,
      });
      const saved = await saveProject(project);
      state.projects = [saved, ...state.projects];
      state.activeProjectId = saved.id;
      state.selectedGroupId = saved.lastFocusedGroupId || saved.blocks[0]?.groups[0]?.id || null;
      state.filterStatus = 'all';
      state.searchQuery = '';
      state.activeModal = null;
      await setSetting('activeProjectId', saved.id);
      showToast(
        `XLIFF 2.1「${saved.title}」を読み込みました（${summary.blocksCount}ブロック / ${summary.groupsCount}グループ）`,
      );
      if (summary.droppedFeatures && summary.droppedFeatures.length > 0) {
        showToast(
          `注意（非可逆要素）: ${summary.droppedFeatures.join('、')} は BitextFolio 形式では保持されません`,
        );
      }
      notify();
    },
    async registerTermPair({
      enHeadword,
      jaAccepted = [],
      jaDeprecated = [],
      enVariants = [],
      caseSensitive = false,
      exactMatch = false,
      notes = '',
      mergeIfExists = true,
    }) {
      const cleanEn = String(enHeadword || '').trim();
      const accList = (Array.isArray(jaAccepted) ? jaAccepted : [jaAccepted])
        .map((s) => String(s || '').trim())
        .filter(Boolean);
      const depList = (Array.isArray(jaDeprecated) ? jaDeprecated : [jaDeprecated])
        .map((s) => String(s || '').trim())
        .filter(Boolean);
      if (!cleanEn || (accList.length === 0 && depList.length === 0)) {
        showToast('英語語句と日本語訳の両方を入力してください', true);
        return false;
      }

      const existing = mergeIfExists
        ? state.glossary.find((g) => (g.enHeadword || '').trim().toLowerCase() === cleanEn.toLowerCase())
        : null;

      const entry = existing
        ? {
            ...existing,
            enVariants: [...new Set([...(existing.enVariants || []), ...enVariants])],
            jaAccepted: [...new Set([...(existing.jaAccepted || []), ...accList])],
            jaDeprecated: [...new Set([...(existing.jaDeprecated || []), ...depList])],
            exactMatch: Boolean(existing.exactMatch || exactMatch),
            notes: existing.notes || String(notes || '').trim(),
          }
        : {
            id: nextLocalId('glo'),
            enHeadword: cleanEn,
            enVariants: enVariants.map((s) => String(s || '').trim()).filter(Boolean),
            jaAccepted: [...new Set(accList)],
            jaDeprecated: [...new Set(depList)],
            caseSensitive: Boolean(caseSensitive),
            exactMatch: Boolean(exactMatch),
            notes: String(notes || '').trim(),
          };

      await saveGlossaryEntry(entry);
      state.glossary = await listGlossaryEntries();
      state.glossaryRevision += 1;
      showToast(
        existing
          ? `翻訳メモリ・用語集を更新しました: 「${entry.enHeadword}」`
          : `翻訳メモリ・用語集に登録しました: 「${entry.enHeadword}」`,
      );
      notify();
      return true;
    },
    async saveCustomTmPair({ enPlain, jaPlain }) {
      return this.registerTermPair({
        enHeadword: enPlain,
        jaAccepted: [jaPlain],
        caseSensitive: /^[A-Z0-9-]+$/.test(String(enPlain || '').trim()),
        notes: '本文から登録',
        mergeIfExists: true,
      });
    },
    setGroupStatus(blockId, groupId, status) {
      if (blockedInAutomationMode()) return;
      state.selectedGroupId = groupId;
      updateActiveProject((proj) => {
        const blocks = proj.blocks.map((blk) => {
          if (blk.id !== blockId) return blk;
          const groups = blk.groups.map((g) => {
            if (g.id !== groupId) return g;
            return {
              ...g,
              status,
              confirmedAlignment: status === 'verified' ? true : g.confirmedAlignment,
            };
          });
          return syncBlockMeta({ ...blk, groups });
        });
        return { ...proj, lastFocusedGroupId: groupId, blocks };
      });
      if (status === 'needs_review') {
        const nextOpenMemoIds = new Set(state.openMemoGroupIds);
        nextOpenMemoIds.add(groupId);
        state.openMemoGroupIds = nextOpenMemoIds;
        notify();
      }
    },
    setGroupMemo(blockId, groupId, rawMemo) {
      mutateBlock(blockId, (blk) => {
        const groups = blk.groups.map((g) => {
          if (g.id !== groupId) return g;
          const memo = automationMode ? withAutomationMemoPrefix(rawMemo, g.memo) : rawMemo;
          return { ...g, memo };
        });
        return { ...blk, groups };
      }, false, { coalesceKey: `memo:${groupId}` });
    },
    toggleGroupTempNoOmission(blockId, groupId, forceValue = null) {
      if (blockedInAutomationMode()) return;
      state.selectedGroupId = groupId;
      let nextChecked = false;
      updateActiveProject((proj) => {
        const blocks = proj.blocks.map((blk) => {
          if (blk.id !== blockId) return blk;
          const groups = blk.groups.map((g) => {
            if (g.id !== groupId) return g;
            nextChecked = forceValue !== null ? Boolean(forceValue) : !Boolean(g.tempNoOmission);
            return {
              ...g,
              tempNoOmission: nextChecked,
              tempNoOmissionAt: nextChecked ? new Date().toISOString() : '',
            };
          });
          return { ...blk, groups };
        });
        return { ...proj, lastFocusedGroupId: groupId, blocks };
      });
      showToast(
        nextChecked
          ? '一時記録：この枠に「訳漏れなし」を記録しました'
          : '「訳漏れなし」の一時記録を解除しました',
      );
    },
    addSentenceMarker(blockId, lang, sentenceId, start, end, toastMsg = 'マーカを付けました') {
      mutateBlock(blockId, (blk) =>
        updateSentenceMarkersInBlock(blk, lang, sentenceId, (prev, maxLen) =>
          addMarkerRange(prev, start, end, maxLen),
        ),
      );
      if (toastMsg) showToast(toastMsg);
    },
    removeSentenceMarker(blockId, lang, sentenceId, start, end) {
      mutateBlock(blockId, (blk) =>
        updateSentenceMarkersInBlock(blk, lang, sentenceId, (prev, maxLen) =>
          removeMarkerRange(prev, start, end, maxLen),
        ),
      );
      showToast('選択範囲のマーカを解除しました');
    },
    clearSentenceMarkers(blockId, lang, sentenceId) {
      mutateBlock(blockId, (blk) =>
        updateSentenceMarkersInBlock(blk, lang, sentenceId, () => []),
      );
      showToast('この文のマーカをすべて解除しました');
    },
    toggleClauseWorkbench(groupId, forceOpen = null) {
      const next = new Set(state.openClauseGroupIds);
      const shouldOpen = forceOpen !== null ? forceOpen : !next.has(groupId);
      if (shouldOpen) next.add(groupId);
      else next.delete(groupId);
      state.openClauseGroupIds = next;
      notify();
    },
    addClausePair(blockId, groupId, { enSpan = null, jaSpan = null } = {}) {
      let createdId = null;
      const nextOpen = new Set(state.openClauseGroupIds);
      nextOpen.add(groupId);
      state.openClauseGroupIds = nextOpen;
      state.selectedGroupId = groupId;
      mutateBlock(blockId, (blk) => {
        const res = addClausePairInGroup(blk, groupId, { enSpan, jaSpan });
        createdId = res.pairId;
        return res.block;
      });
      if (createdId) {
        showToast('文節対比ペアを追加しました（対になる文節を選んで見比べできます）');
      }
      return createdId;
    },
    attachSpanToClausePair(blockId, groupId, pairId, lang, span) {
      const nextOpen = new Set(state.openClauseGroupIds);
      nextOpen.add(groupId);
      state.openClauseGroupIds = nextOpen;
      state.selectedGroupId = groupId;
      mutateBlock(blockId, (blk) => attachSpanToClausePairInGroup(blk, groupId, pairId, lang, span));
      showToast(lang === 'ja' ? '和文の文節をペアに紐付けました' : '英文の文節をペアに紐付けました');
    },
    toggleClausePairChecked(blockId, groupId, pairId, forceVal = null) {
      if (blockedInAutomationMode()) return;
      mutateBlock(blockId, (blk) =>
        toggleClausePairCheckedInGroup(blk, groupId, pairId, forceVal),
      );
    },
    updateClausePairNote(blockId, groupId, pairId, note) {
      mutateBlock(blockId, (blk) => updateClausePairNoteInGroup(blk, groupId, pairId, note), false, {
        coalesceKey: `clauseNote:${pairId}`,
      });
    },
    removeClausePair(blockId, groupId, pairId) {
      mutateBlock(blockId, (blk) => removeClausePairInGroup(blk, groupId, pairId));
    },
    clearClausePairs(blockId, groupId) {
      mutateBlock(blockId, (blk) => clearClausePairsInGroup(blk, groupId));
      const nextOpen = new Set(state.openClauseGroupIds);
      nextOpen.delete(groupId);
      state.openClauseGroupIds = nextOpen;
      notify();
      showToast('文節対比の一時分割をクリアしました');
    },
    startEditSentence(blockId, lang, sentenceId) {
      state.editingSentenceTarget = { blockId, lang, sentenceId };
      notify();
    },
    cancelEditSentence() {
      state.editingSentenceTarget = null;
      notify();
    },
    saveEditedSentenceText(blockId, lang, sentenceId, newRawText) {
      const clean = String(newRawText || '').trim();
      if (!clean) {
        showToast('空文にはできません（削除する場合は文の結合等をご利用ください）', true);
        return;
      }
      mutateBlock(blockId, (blk) => updateSentenceTextInBlock(blk, lang, sentenceId, clean), true);
      state.editingSentenceTarget = null;
      showToast('文のテキストを更新しました（他の対応関係はそのまま維持されています）');
    },
    async setBlockAllStatus(blockId, status) {
      if (blockedInAutomationMode()) return;
      mutateBlock(
        blockId,
        (blk) => {
          const groups = blk.groups.map((g) => ({
            ...g,
            status,
            confirmedAlignment: status === 'verified' ? true : g.confirmedAlignment,
          }));
          return syncBlockMeta({ ...blk, groups });
        },
        true,
      );
      showToast('ブロック内の全グループの状態を更新しました');
    },
    startSplitSentence(blockId, lang, sentenceId, rawLength) {
      state.activeSplitTarget = {
        blockId,
        lang,
        sentenceId,
        offset: Math.max(1, Math.floor(rawLength / 2)),
      };
      notify();
    },
    updateSplitOffset(offset) {
      if (!state.activeSplitTarget) return;
      state.activeSplitTarget = { ...state.activeSplitTarget, offset };
      notify();
    },
    cancelSplitSentence() {
      state.activeSplitTarget = null;
      notify();
    },
    confirmSplitSentence() {
      if (!state.activeSplitTarget) return;
      const { blockId, lang, sentenceId, offset } = state.activeSplitTarget;
      mutateBlock(blockId, (blk) => splitSentenceInBlock(blk, lang, sentenceId, offset), true);
      state.activeSplitTarget = null;
      showToast('文を分割しました');
    },
    mergeSentenceWithNext(blockId, lang, sentenceId) {
      mutateBlock(blockId, (blk) => mergeSentenceWithNextInBlock(blk, lang, sentenceId), true);
      showToast('次の文と結合しました');
    },
    moveSentence(blockId, lang, sentenceId, targetGroupId) {
      mutateBlock(blockId, (blk) => moveSentenceToGroup(blk, lang, sentenceId, targetGroupId), true);
    },
    swapBlockLanguages(blockId) {
      const projSplit = Boolean(getActiveProject()?.splitInsideList);
      mutateBlock(
        blockId,
        (blk) => swapBlockSides(blk, state.abbreviations, { splitInsideList: blk.splitInsideList ?? projSplit }),
        true,
      );
      showToast('ブロックの英語・日本語を入れ替えました');
    },
    mergeBlockWithFollowing(blockIndex) {
      updateActiveProject((proj) => {
        const blocks = mergeWithNextBlock(proj.blocks, blockIndex, state.abbreviations, {
          splitInsideList: Boolean(proj.splitInsideList),
        });
        return { ...proj, blocks };
      }, true);
      showToast('次のブロックと結合しました');
    },
    mergeBlockAndBoundarySentences(blockIndex, mergeLangs = 'both') {
      const projBefore = getActiveProject();
      if (!projBefore || blockIndex < 0 || blockIndex + 1 >= projBefore.blocks.length) return;
      const fallbackGroupId =
        projBefore.blocks[blockIndex]?.groups?.at(-1)?.id ||
        projBefore.blocks[blockIndex]?.groups?.[0]?.id ||
        null;

      updateActiveProject((proj) => {
        const blocks = mergeWithNextBlockAndBoundarySentences(
          proj.blocks,
          blockIndex,
          state.abbreviations,
          {
            splitInsideList: Boolean(proj.splitInsideList),
            mergeLangs,
          },
        );
        return { ...proj, blocks };
      }, true);

      const projAfter = getActiveProject();
      if (state.selectedGroupId && projAfter) {
        const stillExists = projAfter.blocks.some((b) =>
          b.groups.some((g) => g.id === state.selectedGroupId),
        );
        if (!stillExists) {
          const mergedBlock = projAfter.blocks[blockIndex];
          const hasFallback = mergedBlock?.groups?.some((g) => g.id === fallbackGroupId);
          state.selectedGroupId = hasFallback
            ? fallbackGroupId
            : mergedBlock?.groups?.[0]?.id || null;
          notify();
        }
      }

      if (mergeLangs === 'en') {
        showToast('次ブロックと結合し、境界の英文を1文にまとめました');
      } else if (mergeLangs === 'ja') {
        showToast('次ブロックと結合し、境界の和文を1文にまとめました');
      } else {
        showToast('次ブロックと結合し、境界の文を1文にまとめました');
      }
    },
    realignBlock(blockId, useHintDp = true, splitInsideList = null) {
      const projSplit = Boolean(getActiveProject()?.splitInsideList);
      mutateBlock(
        blockId,
        (blk) =>
          realignBlockWithHints(blk, state.abbreviations, useHintDp, {
            splitInsideList:
              splitInsideList !== null ? Boolean(splitInsideList) : blk.splitInsideList ?? projSplit,
          }),
        true,
      );
      if (splitInsideList !== null) {
        showToast(
          splitInsideList
            ? '番号・箇条書き行内も文末（。/.）で再分割しました'
            : '番号・箇条書きを行単位の分割に戻しました',
        );
      } else {
        showToast(useHintDp ? 'ヒントを使って自動整列しました' : '先頭から1対1に再整列しました');
      }
    },
    toggleBlockJaEditor(blockId, forceOpen = null) {
      const next = new Set(state.editingJaBlockIds);
      const shouldOpen = forceOpen !== null ? forceOpen : !next.has(blockId);
      if (shouldOpen) next.add(blockId);
      else next.delete(blockId);
      state.editingJaBlockIds = next;
      notify();
    },
    updateBlockJapanese(blockId, jaText, splitInsideList = null) {
      const projSplit = Boolean(getActiveProject()?.splitInsideList);
      mutateBlock(
        blockId,
        (blk) =>
          updateBlockJapaneseText(blk, jaText, {
            splitInsideList:
              splitInsideList !== null ? Boolean(splitInsideList) : blk.splitInsideList ?? projSplit,
          }),
        true,
      );
      const next = new Set(state.editingJaBlockIds);
      next.delete(blockId);
      state.editingJaBlockIds = next;
      showToast('日本語訳を反映して文分割しました');
      notify();
    },
    insertGroupSentenceText(blockId, groupId, lang, rawText) {
      const clean = String(rawText || '').trim();
      if (!clean) {
        showToast('テキストを入力またはペーストしてください', true);
        return;
      }
      const projSplit = Boolean(getActiveProject()?.splitInsideList);
      mutateBlock(
        blockId,
        (blk) =>
          insertTextIntoGroup(blk, groupId, lang, clean, state.abbreviations, {
            splitInsideList: blk.splitInsideList ?? projSplit,
          }),
        true,
      );
      showToast(lang === 'ja' ? '日本語文を対訳枠へ反映しました' : '英文を対訳枠へ反映しました');
    },
    async saveAbbreviations(newList, resplitCurrentDoc = false) {
      const cleaned = [...new Set(newList.map((s) => s.trim()).filter(Boolean))];
      state.abbreviations = cleaned;
      await setSetting('abbreviations', cleaned);
      if (resplitCurrentDoc) {
        updateActiveProject((proj) => {
          const blocks = proj.blocks.map((blk, idx) =>
            buildAlignmentBlock(blk.enRaw, blk.jaRaw, idx, {
              id: blk.id,
              abbreviations: cleaned,
              splitInsideList: blk.splitInsideList ?? Boolean(proj.splitInsideList),
              warnings: (blk.warnings || []).filter(
                (w) => w !== 'UNMATCHED_COUNT' && w !== 'UNCONFIRMED_GROUP',
              ),
            }),
          );
          return { ...proj, abbreviations: cleaned, blocks };
        }, true);
        showToast('略語リストを保存し、現在の文書を再分割しました');
      } else {
        showToast('略語リストを保存しました');
      }
      state.activeModal = null;
      notify();
    },
    async saveGlossaryItem(entryInput) {
      const enHeadword = String(entryInput.enHeadword || '').trim();
      if (!enHeadword) {
        showToast('英語見出し語を入力してください', true);
        return;
      }
      const entry = {
        id: entryInput.id || nextLocalId('glo'),
        enHeadword,
        enVariants: (entryInput.enVariants || []).map((s) => s.trim()).filter(Boolean),
        jaAccepted: (entryInput.jaAccepted || []).map((s) => s.trim()).filter(Boolean),
        jaDeprecated: (entryInput.jaDeprecated || []).map((s) => s.trim()).filter(Boolean),
        caseSensitive: Boolean(entryInput.caseSensitive),
        exactMatch: Boolean(entryInput.exactMatch),
        notes: String(entryInput.notes || '').trim(),
      };
      await saveGlossaryEntry(entry);
      state.glossary = await listGlossaryEntries();
      state.glossaryRevision += 1;
      showToast(`用語「${entry.enHeadword}」を保存しました`);
      notify();
    },
    async removeGlossaryItem(entryId) {
      await deleteGlossaryEntry(entryId);
      state.glossary = state.glossary.filter((e) => e.id !== entryId);
      state.glossaryRevision += 1;
      showToast('用語を削除しました');
      notify();
    },
    async importGlossaryList(entries, replaceAll = false) {
      if (replaceAll) {
        await clearAllGlossaryEntries();
      }
      for (const entry of entries) {
        await saveGlossaryEntry(entry);
      }
      state.glossary = await listGlossaryEntries();
      state.glossaryRevision += 1;
      showToast(`${entries.length}件の用語をインポートしました`);
      notify();
    },
    async seedSampleGlossary() {
      for (const entry of SAMPLE_GLOSSARY_ENTRIES) {
        await saveGlossaryEntry(entry);
      }
      state.glossary = await listGlossaryEntries();
      state.glossaryRevision += 1;
      showToast('サンプル用語を登録しました');
      notify();
    },
    async clearGlossary() {
      await clearAllGlossaryEntries();
      state.glossary = [];
      state.glossaryRevision += 1;
      showToast('用語集を空にしました');
      notify();
    },
    async setJaNormOptions(nextOptions) {
      state.jaNormOptions = { ...state.jaNormOptions, ...nextOptions };
      await setSetting('jaNormOptions', state.jaNormOptions);
      notify();
    },
    dismissHint(hintId) {
      if (blockedInAutomationMode()) return;
      updateActiveProject((proj) => ({
        ...proj,
        dismissedHints: { ...(proj.dismissedHints || {}), [hintId]: true },
      }), true);
      showToast('ヒントを許容・非表示にしました');
    },
    restoreHints(hintIds) {
      updateActiveProject((proj) => {
        const next = { ...(proj.dismissedHints || {}) };
        for (const id of hintIds) delete next[id];
        return { ...proj, dismissedHints: next };
      }, true);
      showToast('非表示にしたヒントを復元しました');
    },
    restoreAllHints() {
      updateActiveProject((proj) => ({ ...proj, dismissedHints: {} }), true);
      showToast('すべての非表示ヒントを復元しました');
    },
    async removeTmRecord(recordId) {
      await deleteTmRecord(recordId);
      state.tmRecords = state.tmRecords.filter((r) => r.id !== recordId);
      state.tmRevision += 1;
      showToast('旧翻訳メモリ記録を削除しました');
      notify();
    },
    async clearTm() {
      await clearAllTmRecords();
      state.tmRecords = [];
      state.tmRevision += 1;
      showToast('旧・文単位TM記録を削除しました');
      notify();
    },
  };
}
