// Core tests for the automation-friendly changes (2026-12-31): position-based pairing,
// two-column TSV import, preview helpers, automation mode helpers, and the address fragment.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findFirstAlternationBreak,
  findPositionLanguageNotes,
  pairBlocksByPosition,
  pairClassifiedBlocks,
  parseTsvBitext,
  splitIntoRawBlocks,
} from '../js/core/block-parser.js';
import { parseDocumentBlocks } from '../js/core/document-builder.js';
import {
  AUTOMATION_MEMO_PREFIX,
  isAutomationModeRequested,
  isKeyAllowedInAutomationMode,
  withAutomationMemoPrefix,
} from '../js/core/automation.js';
import { buildLocationHash, parseLocationHash, resolveLocationTarget } from '../js/core/location-hash.js';

// The failure seen on 2026-12-30: a Japanese paragraph made only of Latin letters
// (a reference kept in English) was classified as English and shifted every later pair.
const SHIFTING_TEXT = [
  'Introduction.',
  'はじめに。',
  '[1] Smith J. Security research. 2020.',
  '[1] Smith J. Security research. 2020 (untranslated copy differs).',
  'Conclusion.',
  '結論。',
].join('\n\n');

test('language-based pairing shifts after a Latin-only Japanese paragraph; the first break is reported by paragraph', () => {
  const raw = splitIntoRawBlocks(SHIFTING_TEXT);
  const pairs = pairClassifiedBlocks(raw);
  assert.ok(pairs.some((p) => p.warnings.includes('CONSECUTIVE_EN')), 'auto mode is thrown off');
  assert.equal(findFirstAlternationBreak(pairs), 2, 'break starts at #3 (raw index 2)');
  assert.equal(pairs[0].enRawIndex, 0);
  assert.equal(pairs[0].jaRawIndex, 1);
});

test('findFirstAlternationBreak returns null for a clean EN/JA document', () => {
  const raw = splitIntoRawBlocks('One.\n\n一。\n\nTwo.\n\n二。');
  assert.equal(findFirstAlternationBreak(pairClassifiedBlocks(raw)), null);
});

test('position-based pairing pairs by order only and never shifts', () => {
  const raw = splitIntoRawBlocks(SHIFTING_TEXT);
  const pairs = pairBlocksByPosition(raw);
  assert.equal(pairs.length, 3);
  assert.deepEqual(pairs.map((p) => p.warnings), [[], [], []]);
  assert.equal(pairs[2].enRaw, 'Conclusion.');
  assert.equal(pairs[2].jaRaw, '結論。');
  const blocks = parseDocumentBlocks(SHIFTING_TEXT, { inputMode: 'alternating_position' });
  assert.equal(blocks.length, 3);
  assert.equal(blocks[1].jaRaw, '[1] Smith J. Security research. 2020 (untranslated copy differs).');
});

test('position-based pairing: an odd last paragraph keeps the TRAILING_EN warning', () => {
  const pairs = pairBlocksByPosition(splitIntoRawBlocks('A.\n\nあ。\n\nB.'));
  assert.equal(pairs.length, 2);
  assert.deepEqual(pairs[1].warnings, ['TRAILING_EN']);
  assert.equal(pairs[1].jaRaw, '');
});

test('position notes: Japanese text in an English position, and a Japanese position without Japanese characters', () => {
  const raw = splitIntoRawBlocks(SHIFTING_TEXT);
  const notes = findPositionLanguageNotes(raw);
  assert.deepEqual(notes, [{ rawIndex: 3, side: 'ja', reason: 'no_ja_chars_on_ja_side' }]);
  // An untranslated paragraph identical to its English side is not reported.
  assert.deepEqual(findPositionLanguageNotes(splitIntoRawBlocks('NIS2\n\nNIS2')), []);
  // Swapped order is reported on the English side.
  const swapped = findPositionLanguageNotes(splitIntoRawBlocks('日本語の段落です。\n\nAn English paragraph.'));
  assert.equal(swapped[0].reason, 'ja_text_on_en_side');
  assert.equal(swapped[1].reason, 'no_ja_chars_on_ja_side');
});

test('TSV: two columns, quoted cells with tabs and line breaks, blank rows skipped, extra columns reported', () => {
  const tsv = '\uFEFFHello.\tこんにちは。\r\n\r\n"Line one\nline two"\t"タブ\tを含む ""引用"""\nOnly English\t\nA\tあ\textra\n';
  const { pairs, rows, extraColumnRows } = parseTsvBitext(tsv);
  assert.equal(pairs.length, 4);
  assert.equal(pairs[0].enRaw, 'Hello.');
  assert.equal(pairs[0].jaRaw, 'こんにちは。');
  assert.equal(pairs[1].enRaw, 'Line one\nline two');
  assert.equal(pairs[1].jaRaw, 'タブ\tを含む "引用"');
  assert.equal(pairs[2].jaRaw, '');
  assert.equal(pairs[2].jaLang, null);
  assert.deepEqual(extraColumnRows, [rows[3].rowNumber]);
  assert.equal(rows[0].rowNumber, 1);
  assert.equal(rows[1].rowNumber, 3, 'row numbers follow the source lines');
  const blocks = parseDocumentBlocks(tsv, { inputMode: 'tsv' });
  assert.equal(blocks.length, 4);
  assert.equal(blocks[0].enSentences.length, 1);
  assert.equal(blocks[0].jaSentences.length, 1);
});

test('automation mode: requested only by ?mode=agent', () => {
  assert.equal(isAutomationModeRequested({ search: '?mode=agent' }), true);
  assert.equal(isAutomationModeRequested({ search: '?x=1&mode=agent' }), true);
  assert.equal(isAutomationModeRequested({ search: '?mode=Agent' }), false);
  assert.equal(isAutomationModeRequested({ search: '' }), false);
  assert.equal(isAutomationModeRequested(null), false);
});

test('automation mode: memo prefix only on new memos, never on a memo a human wrote', () => {
  assert.equal(withAutomationMemoPrefix('訳抜けの疑い'), `${AUTOMATION_MEMO_PREFIX}訳抜けの疑い`);
  assert.equal(withAutomationMemoPrefix(`${AUTOMATION_MEMO_PREFIX}x`), `${AUTOMATION_MEMO_PREFIX}x`);
  assert.equal(withAutomationMemoPrefix('[自動]x'), `${AUTOMATION_MEMO_PREFIX}x`);
  assert.equal(withAutomationMemoPrefix(''), '');
  assert.equal(withAutomationMemoPrefix('  '), '  ');
  assert.equal(withAutomationMemoPrefix('人のメモ 追記', '人のメモ'), '人のメモ 追記', 'human memo not relabelled');
  assert.equal(withAutomationMemoPrefix('[自動] a b', '[自動] a'), '[自動] a b');
});

test('automation mode: only Escape and Ctrl/Cmd+Z/Y pass the shortcut guard', () => {
  const k = (init) => isKeyAllowedInAutomationMode(/** @type {any} */ (init));
  assert.equal(k({ key: 'Escape' }), true);
  assert.equal(k({ key: 'z', ctrlKey: true }), true);
  assert.equal(k({ key: 'Z', metaKey: true, shiftKey: true }), true);
  assert.equal(k({ key: 'y', ctrlKey: true }), true);
  for (const key of ['v', 'j', 'k', 'r', 'f', 'h', 'c', 't', 'm', 'T', '?', 'Enter', 'ArrowDown']) {
    assert.equal(k({ key }), false, key);
  }
  assert.equal(k({ key: 'z', ctrlKey: true, altKey: true }), false);
});

test('address fragment: parse, build, resolve', () => {
  assert.deepEqual(parseLocationHash('#block=12'), { blockNumber: 12, groupId: null });
  assert.deepEqual(parseLocationHash('#block=3&group=grp_a'), { blockNumber: 3, groupId: 'grp_a' });
  assert.deepEqual(parseLocationHash('#block=0'), { blockNumber: null, groupId: null });
  assert.deepEqual(parseLocationHash('#block=abc'), { blockNumber: null, groupId: null });
  assert.deepEqual(parseLocationHash(''), { blockNumber: null, groupId: null });
  assert.equal(buildLocationHash(5, 'g 1'), '#block=5&group=g+1');
  assert.deepEqual(parseLocationHash(buildLocationHash(5, 'g 1')), { blockNumber: 5, groupId: 'g 1' });

  const project = {
    blocks: [
      { id: 'b1', groups: [{ id: 'g1' }] },
      { id: 'b2', groups: [{ id: 'g2' }, { id: 'g3' }] },
    ],
  };
  assert.deepEqual(resolveLocationTarget(project, { blockNumber: 2, groupId: null }), {
    blockId: 'b2',
    groupId: 'g2',
    blockIndex: 1,
  });
  assert.deepEqual(resolveLocationTarget(project, { blockNumber: 1, groupId: 'g3' }), {
    blockId: 'b2',
    groupId: 'g3',
    blockIndex: 1,
  });
  assert.equal(resolveLocationTarget(project, { blockNumber: 9, groupId: null }), null);
  assert.equal(resolveLocationTarget(null, { blockNumber: 1, groupId: null }), null);
});
