/**
 * Parsing and building the address fragment that points at a place in the document,
 * e.g. `#block=12` (12th block) or `#block=12&group=grp_abc`. Zero DOM dependencies.
 * The fragment never leaves the browser (it is not sent to the server), so P4 holds.
 */

/**
 * @param {string} hash e.g. location.hash
 * @returns {{ blockNumber: number | null, groupId: string | null }}
 */
export function parseLocationHash(hash) {
  const raw = String(hash || '').replace(/^#/, '');
  const result = { blockNumber: null, groupId: null };
  if (!raw) return result;
  let params;
  try {
    params = new URLSearchParams(raw);
  } catch {
    return result;
  }
  const block = params.get('block');
  if (block !== null && /^\d{1,6}$/.test(block.trim())) {
    const n = Number(block.trim());
    if (n >= 1) result.blockNumber = n;
  }
  const group = params.get('group');
  if (group && group.trim()) result.groupId = group.trim();
  return result;
}

/**
 * @param {number} blockNumber 1-based
 * @param {string | null} [groupId]
 * @returns {string} e.g. "#block=12&group=grp_abc"
 */
export function buildLocationHash(blockNumber, groupId = null) {
  const params = new URLSearchParams();
  params.set('block', String(blockNumber));
  if (groupId) params.set('group', groupId);
  return `#${params.toString()}`;
}

/**
 * Finds the block and group the fragment points at. A group id wins over a block number;
 * a block number selects that block's first group.
 * @param {{ blocks: Array<{ id: string, groups: Array<{ id: string }> }> } | null} project
 * @param {{ blockNumber: number | null, groupId: string | null }} target
 * @returns {{ blockId: string, groupId: string | null, blockIndex: number } | null}
 */
export function resolveLocationTarget(project, target) {
  if (!project || !Array.isArray(project.blocks)) return null;
  if (target.groupId) {
    for (let i = 0; i < project.blocks.length; i += 1) {
      const blk = project.blocks[i];
      if (blk.groups.some((g) => g.id === target.groupId)) {
        return { blockId: blk.id, groupId: target.groupId, blockIndex: i };
      }
    }
  }
  if (target.blockNumber !== null) {
    const blk = project.blocks[target.blockNumber - 1];
    if (blk) return { blockId: blk.id, groupId: blk.groups[0]?.id || null, blockIndex: target.blockNumber - 1 };
  }
  return null;
}
