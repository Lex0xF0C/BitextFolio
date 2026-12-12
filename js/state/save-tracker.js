/**
 * Tracks whether user content has been written to storage.
 * status: 'saved' | 'saving' | 'error'. 'error' stays until a later write succeeds,
 * so a failure cannot be hidden by the next status change.
 * DOM-free; the header indicator (js/ui/save-indicator.js) subscribes to it.
 */
export function createSaveTracker({ onError = () => {} } = {}) {
  const listeners = new Set();
  let status = 'saved';
  let inFlight = 0;
  let dirty = false;
  let failedSinceLastSuccess = false;

  function compute() {
    if (failedSinceLastSuccess) return 'error';
    return inFlight > 0 || dirty ? 'saving' : 'saved';
  }

  function update() {
    const next = compute();
    if (next === status) return;
    const prev = status;
    status = next;
    for (const fn of listeners) fn(status);
    if (next === 'error' && prev !== 'error') onError();
  }

  return {
    get status() {
      return status;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** A change is waiting for a debounced write. */
    markDirty() {
      dirty = true;
      update();
    },
    /** The pending change is being written now (or was dropped in favor of a direct write). */
    clearDirty() {
      dirty = false;
      update();
    },
    /**
     * Wraps a write promise. Resolves to the write's value, or to `fallbackValue`
     * when it fails (callers keep working with in-memory data).
     * @template T
     * @param {Promise<T>} writePromise
     * @param {T} fallbackValue
     * @returns {Promise<T>}
     */
    async track(writePromise, fallbackValue) {
      inFlight += 1;
      update();
      try {
        const value = await writePromise;
        inFlight -= 1;
        failedSinceLastSuccess = false;
        update();
        return value;
      } catch {
        inFlight -= 1;
        failedSinceLastSuccess = true;
        update();
        return fallbackValue;
      }
    },
  };
}
