/**
 * Memoized per-block "how many groups have glossary issues / active hints" counters.
 *
 * Why: these checks (glossary matching, fuzzy typo search, hint detection) are the most
 * expensive part of every UI refresh. Blocks are immutable (every edit replaces the block
 * object), so results are cached per block object in a WeakMap and invalidated only when the
 * block, the glossary, the normalization options, the dismissed hints, or (for hints) the
 * cross-block duplicate-JA index actually change. Adding one sentence marker therefore
 * re-checks one block instead of the whole document. Results are identical to the uncached
 * computation; only the amount of recomputation differs.
 */

import { checkGroupGlossary, DEFAULT_JA_NORM_OPTIONS } from './glossary.js';
import { detectGroupHints, inheritDuplicateEntries } from './hints.js';

const EMPTY_DISMISSED = Object.freeze({});
const normDismissed = (d) => (d && Object.keys(d).length > 0 ? d : EMPTY_DISMISSED);

const glossaryCache = new WeakMap();
const hintCache = new WeakMap();
const fpCache = new WeakMap();

/** Number of groups in `block` that have glossary issues. */
export function countGlossaryIssueGroups(
  block,
  glossary = [],
  jaNormOptions = DEFAULT_JA_NORM_OPTIONS,
  dismissedHints = {},
) {
  if (!glossary || glossary.length === 0) return 0;
  const dismissed = normDismissed(dismissedHints);
  const hit = glossaryCache.get(block);
  if (hit && hit.glossary === glossary && hit.opts === jaNormOptions && hit.dismissed === dismissed) {
    return hit.count;
  }
  const enMap = new Map((block.enSentences || []).map((s) => [s.id, s]));
  const jaMap = new Map((block.jaSentences || []).map((s) => [s.id, s]));
  let count = 0;
  for (const g of block.groups || []) {
    const enPlain = (g.enIds || []).map((id) => enMap.get(id)?.plainText || '').join(' ');
    const jaPlain = (g.jaIds || []).map((id) => jaMap.get(id)?.plainText || '').join(' ');
    const literalText =
      (g.enIds || []).some((id) => Boolean(enMap.get(id)?.literalText)) ||
      (g.jaIds || []).some((id) => Boolean(jaMap.get(id)?.literalText));
    if (
      checkGroupGlossary(enPlain, jaPlain, glossary, jaNormOptions, {
        groupId: g.id,
        dismissedHints: dismissed,
        literalText,
      }).hasIssues
    ) {
      count += 1;
    }
  }
  glossaryCache.set(block, { glossary, opts: jaNormOptions, dismissed, count });
  return count;
}

/** Number of groups in `block` that have active (non-dismissed) hints. */
export function countActiveHintGroups(block, duplicateJaIndex = null, dismissedHints = {}) {
  const dismissed = normDismissed(dismissedHints);
  // Only duplicated-JA keys can change a group's hints, so their fingerprint is the cache key.
  const fp = duplicateJaIndex ? duplicateFingerprint(duplicateJaIndex) : '';
  const hit = hintCache.get(block);
  if (hit && hit.dismissed === dismissed && hit.fp === fp) return hit.count;
  let count = 0;
  for (const g of block.groups || []) {
    if (detectGroupHints(g, block, { duplicateJaIndex, dismissedHints: dismissed }).hasActiveHints) {
      count += 1;
    }
  }
  hintCache.set(block, { dismissed, fp, count });
  return count;
}

function duplicateFingerprint(index) {
  let fp = fpCache.get(index);
  if (fp === undefined) {
    const parts = [];
    for (const [key, list] of index) {
      if (list.length < 2) continue;
      parts.push(
        `${key}\u0001${list.map((o) => `${o.groupId}@${o.blockIndex}:${o.enPlain}`).join('\u0002')}`,
      );
    }
    fp = parts.join('\u0003');
    fpCache.set(index, fp);
  }
  return fp;
}

/**
 * Returns `blocks` with `index` renumbered, copying only blocks whose index changed and carrying
 * their cached check results over (the checks do not depend on `index`), so a merge/split
 * does not invalidate every later block.
 */
export function renumberBlocks(blocks) {
  return blocks.map((b, idx) => {
    if (b.index === idx) return b;
    const copy = { ...b, index: idx };
    const g = glossaryCache.get(b);
    if (g) glossaryCache.set(copy, g);
    const h = hintCache.get(b);
    if (h) hintCache.set(copy, h);
    inheritDuplicateEntries(b, copy);
    return copy;
  });
}
