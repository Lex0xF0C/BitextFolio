import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeAnchoredScrollTop,
  computeVirtualWindowRange,
} from '../js/core/virtual-window.js';


test('virtual-window computes visible index range, spacer heights, and scroll anchoring deterministically', () => {
  const blocks = Array.from({ length: 10 }, (_, i) => ({ id: `b_${i}` }));
  const heights = new Map([
    ['b_0', 300],
    ['b_1', 300],
    ['b_2', 400],
    ['b_3', 200],
    ['b_4', 250],
  ]);

  // Empty list edge case
  assert.deepEqual(
    computeVirtualWindowRange([], heights, { viewTop: 500, clientHeight: 600 }),
    { startIdx: 0, endIdx: 0, topHeight: 0, bottomHeight: 0 },
  );

  // Scrolled near top with overscan covering first items
  const rTop = computeVirtualWindowRange(blocks, heights, {
    viewTop: 0,
    clientHeight: 500,
    defaultBlockHeight: 280,
    overscanPx: 300,
  });
  assert.equal(rTop.startIdx, 0);
  assert.equal(rTop.topHeight, 0);
  assert.ok(rTop.endIdx >= 3 && rTop.endIdx <= 5);
  assert.ok(rTop.bottomHeight > 0);

  // Scrolled to middle: items above viewTop - overscan contribute to topHeight
  // Cumulative heights: b_0(300), b_1(600), b_2(1000), b_3(1200), b_4(1450), b_5(1730), b_6(2010)...
  const rMid = computeVirtualWindowRange(blocks, heights, {
    viewTop: 1200,
    clientHeight: 400,
    defaultBlockHeight: 280,
    overscanPx: 200,
  });
  // viewTop - overscan = 1000 -> b_0(300 < 1000), b_1(600 < 1000), b_2(1000 is not < 1000) => startIdx = 2
  assert.equal(rMid.startIdx, 2);
  assert.equal(rMid.topHeight, 600);
  // viewBottom + overscan = 1800 -> b_6 starts at 1730 <= 1800, b_7 starts at 2010 > 1800 => endIdx = 7
  assert.equal(rMid.endIdx, 7);
  assert.equal(rMid.bottomHeight, 280 * 3);

  // Scroll anchoring ignores tiny jitter (< 2px) and top=0
  assert.equal(computeAnchoredScrollTop(0, 10, 50), null);
  assert.equal(computeAnchoredScrollTop(500, 100, 101.5), null);
  assert.equal(computeAnchoredScrollTop(500, 100, 140), 540);
  assert.equal(computeAnchoredScrollTop(20, 100, 50), 0);
});
