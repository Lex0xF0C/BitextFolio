/**
 * Accessible names and data attributes for the review screen, so screen readers,
 * keyboard users, and browser automation can tell repeated controls apart.
 * Nothing here changes what is drawn on screen.
 * CSP-safe (P5): attribute values only.
 */

/** @param {number} index zero-based block index */
export function blockNumberLabel(index) {
  return `#${String(index + 1).padStart(2, '0')}`;
}

/** @param {{ id: string }} block */
export function blockTitleId(block) {
  return `block-title-${block.id}`;
}

/**
 * Text such as "ブロック #03 グループ 1（EN-1 ↔ JA-1, JA-2）".
 * @param {{ index: number }} block
 * @param {{ enIds?: string[], jaIds?: string[] }} group
 * @param {number} groupIdx
 * @param {Map<string, { idx: number }>} enMap
 * @param {Map<string, { idx: number }>} jaMap
 */
export function groupLabel(block, group, groupIdx, enMap, jaMap) {
  const names = (ids, map, prefix) =>
    (ids || [])
      .map((id) => map.get(id))
      .filter(Boolean)
      .map((v) => `${prefix}-${v.idx + 1}`)
      .join(', ') || 'なし';
  return `ブロック ${blockNumberLabel(block.index)} グループ ${groupIdx + 1}（${names(group.enIds, enMap, 'EN')} ↔ ${names(group.jaIds, jaMap, 'JA')}）`;
}

/** Maximum characters of the sidebar preview kept in the button text (full text in title). */
export const SIDEBAR_PREVIEW_CHARS = 40;

/**
 * Shortens the sidebar preview. The sidebar already shows it with an ellipsis, so the
 * screen looks the same; the accessible name stays short (with 274 blocks the full text
 * made the accessibility tree about 110,000 characters long).
 * @param {string} text
 * @returns {{ text: string, title: string | null }}
 */
export function shortenSidebarPreview(text) {
  const t = String(text || '');
  if (t.length <= SIDEBAR_PREVIEW_CHARS) return { text: t, title: null };
  return { text: `${t.slice(0, SIDEBAR_PREVIEW_CHARS)}…`, title: t };
}
