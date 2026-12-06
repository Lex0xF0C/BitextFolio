import test from 'node:test';
import assert from 'node:assert/strict';

import { parseDocumentBlocks } from '../js/core/document-builder.js';
import { detectGroupHints } from '../js/core/hints.js';
import { extractEnglishMonthNumbers } from '../js/core/months.js';

function types(en, ja) {
  const blocks = parseDocumentBlocks(`${en}\n\n${ja}`);
  return detectGroupHints(blocks[0].groups[0], blocks[0], {}).activeHints.map((h) => h.type);
}

test('English month names are not reported as extra Japanese numbers', () => {
  assert.ok(!types('Released on January 5, 2025.', '2025年1月5日に公開された。').includes('EXTRA_JA_NUMBER'));
  assert.ok(!types('Due Sept. 30.', '9月30日が期限である。').includes('EXTRA_JA_NUMBER'));
  assert.ok(!types('From March to May.', '3月から5月まで。').includes('EXTRA_JA_NUMBER'));
  assert.ok(!types('Held in Oct.', '10月に開催された。').includes('EXTRA_JA_NUMBER'));
  assert.ok(!types('January-March results.', '1～3月の結果。').includes('EXTRA_JA_NUMBER'));
});

test('month exemption is narrow: wrong month or non-month number still warns', () => {
  assert.ok(types('Released in January.', '2月に公開された。').includes('EXTRA_JA_NUMBER'));
  assert.ok(types('Released in January.', '1年に公開された。').includes('EXTRA_JA_NUMBER'));
  assert.ok(types('You may leave.', '1月に退出してよい。').includes('EXTRA_JA_NUMBER'));
});

test('extractEnglishMonthNumbers ignores lowercase modal "may"', () => {
  assert.deepEqual([...extractEnglishMonthNumbers('It may rain. In May, Dec. and Sept')].sort((a, b) => a - b), [5, 9, 12]);
});
