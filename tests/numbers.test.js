import test from 'node:test';
import assert from 'node:assert/strict';

import { compareNumbers, extractNumberTokens } from '../js/core/numbers.js';

const cmp = (en, ja) => compareNumbers(en.normalize('NFKC'), ja.normalize('NFKC'));

test('identical numbers in any notation family pass', () => {
  for (const [en, ja] of [
    ['Pay 1,234 yen', '1234円'],
    ['Pi is 3.14', '円周率は３．１４'],
    ['Rate 5% up', '5％上昇'],
    ['Time 10:30', '10時30分'],
    ['1st place', '1位'],
    ['Version v2.0', 'v2.0'],
    ['ISO 9001', 'ISO9001'],
  ]) {
    assert.deepEqual(cmp(en, ja), { missing: [], extra: [], swapped: [] }, `${en} | ${ja}`);
  }
});

test('leading zeros and range/date separators are equivalent', () => {
  assert.deepEqual(cmp('On 2024/12/07', '2024年12月7日').missing, []);
  assert.deepEqual(cmp('On 2024-12-07', '2024年12月7日').missing, []);
  for (const ja of ['10〜20個', '10～20個', '10–20個', '10から20個', '10-20個']) {
    const r = cmp('Range 10-20 units', ja);
    assert.deepEqual([r.missing, r.extra], [[], []], ja);
  }
  assert.deepEqual(cmp('Call 03-1234-5678', '03(1234)5678').missing, []);
});

test('a matched number is consumed: 89 is not satisfied by the 89 inside 1898', () => {
  const r = cmp('In 1898, 89 people came.', '1898年に来た。');
  assert.deepEqual(r.missing, ['89']);
  assert.deepEqual(cmp('Total 89', '989').missing, ['89']);
  assert.deepEqual(cmp('Total 89', '989').extra, ['989']);
});

test('occurrence counts are matched', () => {
  assert.deepEqual(cmp('5 and 5', '5').missing, ['5']);
  assert.deepEqual(cmp('5', '5と5').extra, ['5']);
});

test('swapped numbers are reported as order differences only', () => {
  const r = cmp('Values 89 and 98.', '値は98と89です。');
  assert.deepEqual([r.missing, r.extra], [[], []]);
  assert.deepEqual(r.swapped.sort(), ['89', '98']);
  assert.deepEqual(cmp('Values 89 and 98.', '値は89と98です。').swapped, []);
  assert.deepEqual(cmp('The value is 89.', '値は98です。').missing, ['89']);
});

test('real differences still warn', () => {
  assert.deepEqual(cmp('Ratio 3/4', '3/5'), { missing: ['4'], extra: ['5'], swapped: [] });
  assert.deepEqual(cmp('Range 10-20', '10～30').extra, ['30']);
  assert.deepEqual(cmp('In 1999', '2000年').missing, ['1999']);
});

test('Japanese counters and month names are matchable but never extra', () => {
  assert.deepEqual(cmp('1 item', '1つ'), { missing: [], extra: [], swapped: [] });
  assert.deepEqual(cmp('Two items', '1つ').extra, []);
  const ja = extractNumberTokens('1月に1つ', { ja: true, enMonths: new Set([1]) });
  assert.deepEqual(ja.map((t) => t.exempt), [true, true]);
});
