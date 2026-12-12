/**
 * Pure, DOM-free undo/redo history of document snapshots.
 *
 * Documents are updated immutably, so a snapshot is just a reference to the previous
 * project object: unchanged blocks are shared, which keeps memory small and lets
 * per-block check caches (block-checks.js) hit again after an undo.
 *
 * Linear history (like a text editor): any new change clears the redo list.
 * Rapid edits of the same text field (same `coalesceKey` within `coalesceMs`) are
 * merged into one step so undo does not walk back one keystroke at a time.
 */

/** Number of steps kept per document. Enough for a review session's recent edits; old steps are dropped first. */
export const UNDO_LIMIT = 100;
/** Typing pauses longer than this start a new undo step for the same field. */
export const COALESCE_MS = 1500;

/**
 * @typedef {{ past: any[], future: any[], lastKey: string | null, lastAt: number }} UndoHistory
 */

/** @returns {UndoHistory} */
export function createUndoHistory() {
  return { past: [], future: [], lastKey: null, lastAt: 0 };
}

/**
 * Records that `previous` was replaced by a new state.
 * @param {UndoHistory} history
 * @param {any} previous snapshot before the change
 * @param {{ coalesceKey?: string | null, now?: number, limit?: number, coalesceMs?: number }} [opts]
 * @returns {UndoHistory}
 */
export function recordUndoStep(history, previous, opts = {}) {
  const { coalesceKey = null, now = Date.now(), limit = UNDO_LIMIT, coalesceMs = COALESCE_MS } = opts;
  const h = history || createUndoHistory();
  const merges =
    coalesceKey !== null &&
    h.lastKey === coalesceKey &&
    now - h.lastAt <= coalesceMs &&
    h.past.length > 0 &&
    h.future.length === 0;
  if (merges) {
    // Keep the snapshot from before the typing burst started.
    return { ...h, lastAt: now };
  }
  const past = [...h.past, previous];
  return {
    past: past.length > limit ? past.slice(past.length - limit) : past,
    future: [],
    lastKey: coalesceKey,
    lastAt: now,
  };
}

/**
 * @param {UndoHistory} history
 * @param {any} current the state being undone
 * @returns {{ history: UndoHistory, snapshot: any } | null}
 */
export function undoStep(history, current) {
  if (!history || history.past.length === 0) return null;
  const snapshot = history.past[history.past.length - 1];
  return {
    snapshot,
    history: { past: history.past.slice(0, -1), future: [current, ...history.future], lastKey: null, lastAt: 0 },
  };
}

/**
 * @param {UndoHistory} history
 * @param {any} current the state being replaced by the redo
 * @returns {{ history: UndoHistory, snapshot: any } | null}
 */
export function redoStep(history, current) {
  if (!history || history.future.length === 0) return null;
  const [snapshot, ...rest] = history.future;
  return {
    snapshot,
    history: { past: [...history.past, current], future: rest, lastKey: null, lastAt: 0 },
  };
}
