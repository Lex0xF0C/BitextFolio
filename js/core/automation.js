/**
 * Pure helpers for automation mode (自動操作モード). Zero DOM dependencies.
 * The UI side (banner, memo caret handling) lives in js/ui/automation-mode.js.
 */

export const AUTOMATION_MEMO_PREFIX = '[自動] ';

export const AUTOMATION_BLOCKED_MESSAGE =
  '自動操作モード中は、確認状態など人の判断にあたる操作はできません（URL から ?mode=agent を外して開き直すと通常の画面に戻ります）';

/**
 * @param {{ search?: string } | null | undefined} loc
 * @returns {boolean}
 */
export function isAutomationModeRequested(loc) {
  try {
    const search = loc && typeof loc.search === 'string' ? loc.search : '';
    return new URLSearchParams(search).get('mode') === 'agent';
  } catch {
    return false;
  }
}

/**
 * Prefixes a memo written in automation mode. Empty memos stay empty.
 * Only a memo that was empty (or already marked) before the edit is marked: a memo a
 * human wrote earlier is never relabelled as automatic.
 * @param {string} memo
 * @param {string} [previousMemo] the memo before this edit
 * @returns {string}
 */
export function withAutomationMemoPrefix(memo, previousMemo = '') {
  const text = String(memo ?? '');
  const prev = String(previousMemo ?? '');
  if (prev.trim() && !prev.startsWith(AUTOMATION_MEMO_PREFIX.trimEnd())) return text;
  if (!text.trim() || text.startsWith(AUTOMATION_MEMO_PREFIX)) return text;
  if (text.startsWith(AUTOMATION_MEMO_PREFIX.trimEnd())) {
    return AUTOMATION_MEMO_PREFIX + text.slice(AUTOMATION_MEMO_PREFIX.trimEnd().length).trimStart();
  }
  return AUTOMATION_MEMO_PREFIX + text;
}

/**
 * Keys that still work in automation mode (everything else in the global shortcut
 * handler is ignored).
 * @param {KeyboardEvent} e
 * @returns {boolean}
 */
export function isKeyAllowedInAutomationMode(e) {
  if (e.key === 'Escape') return true;
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    const k = String(e.key || '').toLowerCase();
    return k === 'z' || k === 'y';
  }
  return false;
}
