import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mergeSentenceWithNextInBlock,
  moveSentenceToGroup,
  splitSentenceInBlock,
  suggestHintedGroups,
  updateSentenceMarkersInBlock,
} from '../js/core/alignment.js';
import {
  addMarkerRange,
  computeMarkerCoveragePercent,
  hasMarkerOverlap,
  isRangeFullyMarked,
  removeMarkerRange,
  splitTokensByMarkers,
} from '../js/core/markers.js';
import {
  buildAlignmentBlock,
  insertTextIntoGroup,
  mergeWithNextBlockAndBoundarySentences,
  parseDocumentBlocks,
} from '../js/core/document-builder.js';
import {
  tokenizeInlineMarkup,
} from '../js/core/markup.js';


test('Supports 2 English sentences paired with 1 Japanese sentence and manual split/merge/move', () => {
  const block = buildAlignmentBlock(
    'The system logs events in 2025. Operators review *triage* alerts daily.',
    'システムは2025年にイベントを記録し、運用担当者が日々トリアージ（triage）アラートを確認する。',
    0,
  );

  assert.equal(block.enSentences.length, 2);
  assert.equal(block.jaSentences.length, 1);
  assert.ok(block.warnings.includes('UNMATCHED_COUNT'));

  // Move 2nd EN sentence into Group 1 so 2 EN sentences pair with 1 JA sentence
  const g1 = block.groups[0].id;
  const secondEnId = block.enSentences[1].id;
  const aligned = moveSentenceToGroup(block, 'en', secondEnId, g1);

  assert.equal(aligned.groups.length, 1);
  assert.equal(aligned.groups[0].enIds.length, 2);
  assert.equal(aligned.groups[0].jaIds.length, 1);

  // Split Japanese sentence at comma into 2 sentences
  const jaId = aligned.jaSentences[0].id;
  const splitIdx = aligned.jaSentences[0].rawText.indexOf('、') + 1;
  const afterSplit = splitSentenceInBlock(aligned, 'ja', jaId, splitIdx);
  assert.equal(afterSplit.jaSentences.length, 2);

  // Merge back
  const afterMerge = mergeSentenceWithNextInBlock(afterSplit, 'ja', jaId);
  assert.equal(afterMerge.jaSentences.length, 1);

  // Hint-based DP alignment pairs 2 EN sentences with 1 JA sentence cleanly
  const hinted = suggestHintedGroups(block.enSentences, block.jaSentences, block.id);
  assert.equal(hinted.length, 1);
  assert.equal(hinted[0].enIds.length, 2);
  assert.equal(hinted[0].jaIds.length, 1);
});

test('insertTextIntoGroup allows pasting Japanese directly into an unmatched group in order', () => {
  const blocks = parseDocumentBlocks(
    'First sentence.\nSecond sentence.\nThird sentence.',
    { inputMode: 'english_only' },
  );
  let blk = blocks[0];
  assert.equal(blk.groups.length, 3);
  assert.equal(blk.groups[1].jaIds.length, 0);

  // Paste into group 2 first, then group 1, then group 3
  blk = insertTextIntoGroup(blk, blk.groups[1].id, 'ja', '2番目の文です。');
  assert.equal(blk.groups[1].jaIds.length, 1);
  assert.equal(blk.jaSentences[0].rawText, '2番目の文です。');

  blk = insertTextIntoGroup(blk, blk.groups[0].id, 'ja', '1番目の文です。');
  assert.equal(blk.jaSentences[0].rawText, '1番目の文です。');
  assert.equal(blk.jaSentences[1].rawText, '2番目の文です。');

  blk = insertTextIntoGroup(blk, blk.groups[2].id, 'ja', '3番目の文です。');
  assert.equal(blk.jaSentences.length, 3);
  assert.equal(blk.jaSentences[2].rawText, '3番目の文です。');
  assert.ok(!blk.warnings.includes('UNMATCHED_COUNT'));
});

test('Sentence marker ranges normalize, subtract, split tokens, and survive sentence split/merge', () => {
  // Overlapping and adjacent intervals merge cleanly
  let ranges = addMarkerRange([], 0, 12, 50);
  ranges = addMarkerRange(ranges, 10, 25, 50);
  assert.deepEqual(ranges, [{ start: 0, end: 25 }]);
  assert.equal(hasMarkerOverlap(ranges, 20, 30), true);
  assert.equal(isRangeFullyMarked(ranges, 5, 20), true);
  assert.equal(isRangeFullyMarked(ranges, 20, 30), false);
  assert.equal(computeMarkerCoveragePercent(ranges, 50), 50);

  // Subtracting a middle range splits the interval cleanly
  ranges = removeMarkerRange(ranges, 8, 15, 50);
  assert.deepEqual(ranges, [
    { start: 0, end: 8 },
    { start: 15, end: 25 },
  ]);

  // Token splitting across inline markup
  const tokens = tokenizeInlineMarkup('Check *critical* events.');
  const segs = splitTokensByMarkers(tokens, [{ start: 0, end: 10 }]);
  assert.deepEqual(segs, [
    { type: 'text', value: 'Check ', marked: true },
    { type: 'em', value: 'crit', marked: true },
    { type: 'em', value: 'ical', marked: false },
    { type: 'text', value: ' events.', marked: false },
  ]);

  // Block-level marker add + sentence split + merge preservation
  let blk = buildAlignmentBlock(
    'First long clause continues here and ends.',
    '最初の長い節がここで続き、終わります。',
    0,
  );
  const sid = blk.enSentences[0].id;
  blk = updateSentenceMarkersInBlock(blk, 'en', sid, (prev, maxLen) =>
    addMarkerRange(prev, 0, 22, maxLen),
  );
  assert.deepEqual(blk.enSentences[0].markers, [{ start: 0, end: 22 }]);

  // Split around char 18 ("First long clause " / "continues here and ends.")
  blk = splitSentenceInBlock(blk, 'en', sid, 18);
  assert.equal(blk.enSentences.length, 2);
  assert.deepEqual(blk.enSentences[0].markers, [{ start: 0, end: 17 }]);
  assert.deepEqual(blk.enSentences[1].markers, [{ start: 0, end: 4 }]);

  // Merge back and verify contiguous marker restores
  blk = mergeSentenceWithNextInBlock(blk, 'en', sid);
  assert.equal(blk.enSentences.length, 1);
  assert.deepEqual(blk.enSentences[0].markers, [{ start: 0, end: 22 }]);
});

test('mergeWithNextBlockAndBoundarySentences merges block and boundary sentences in one step', () => {
  // 1) 'both': Block 0 and Block 1 split mid-sentence across a blank line
  const b0 = buildAlignmentBlock('The first half', '前半の和文', 0);
  b0.enSentences[0].markers = [{ start: 0, end: 3, color: 'yellow' }];
  b0.groups[0].status = 'read';
  b0.groups[0].memo = 'メモA';

  const b1 = buildAlignmentBlock('of the sentence. Next sentence.', '後半の和文。次の和文です。', 1);
  b1.enSentences[0].markers = [{ start: 0, end: 2, color: 'green' }];
  b1.groups[0].memo = 'メモB';
  b1.groups[1].status = 'verified';

  const b2 = buildAlignmentBlock('Third block.', '第3ブロック。', 2);

  const mergedBoth = mergeWithNextBlockAndBoundarySentences([b0, b1, b2], 0, [], {
    mergeLangs: 'both',
  });
  assert.equal(mergedBoth.length, 2);
  assert.equal(mergedBoth[0].index, 0);
  assert.equal(mergedBoth[1].index, 1);

  const m = mergedBoth[0];
  assert.equal(m.enRaw, 'The first half of the sentence. Next sentence.');
  assert.equal(m.jaRaw, '前半の和文後半の和文。次の和文です。');
  assert.equal(m.enSentences.length, 2);
  assert.equal(m.jaSentences.length, 2);
  assert.equal(m.enSentences[0].plainText, 'The first half of the sentence.');
  assert.equal(m.jaSentences[0].plainText, '前半の和文後半の和文。');
  assert.equal(m.enSentences[1].plainText, 'Next sentence.');
  assert.equal(m.jaSentences[1].plainText, '次の和文です。');

  // Preserves markers, status, and merges boundary memos cleanly
  assert.equal(m.enSentences[0].markers.length, 2);
  assert.equal(m.groups.length, 2);
  assert.equal(m.groups[0].status, 'read');
  assert.equal(m.groups[0].memo, 'メモA\nメモB');
  assert.equal(m.groups[1].status, 'verified');

  // 2) 'en' only with orphan bridging: EN-only tail in Block 0 + paired head in Block 1
  const eOnly0 = buildAlignmentBlock('Split start', '', 0);
  const pair1 = buildAlignmentBlock('split end.', '対応する和文。', 1);
  const mergedEnOnly = mergeWithNextBlockAndBoundarySentences([eOnly0, pair1], 0, [], {
    mergeLangs: 'en',
  });
  assert.equal(mergedEnOnly.length, 1);
  assert.equal(mergedEnOnly[0].enSentences.length, 1);
  assert.equal(mergedEnOnly[0].enSentences[0].plainText, 'Split start split end.');
  assert.equal(mergedEnOnly[0].jaSentences.length, 1);
  assert.equal(mergedEnOnly[0].groups.length, 1);
  assert.deepEqual(mergedEnOnly[0].groups[0].jaIds, [mergedEnOnly[0].jaSentences[0].id]);

  // 3) Disjoint blocks fallback (EN-only + JA-only): falls back to standard structural merge
  const enOrphan = buildAlignmentBlock('Only English.', '', 0);
  const jaOrphan = buildAlignmentBlock('', '日本語のみ。', 1);
  const fallbackMerged = mergeWithNextBlockAndBoundarySentences([enOrphan, jaOrphan], 0, [], {
    mergeLangs: 'both',
  });
  assert.equal(fallbackMerged.length, 1);
  assert.equal(fallbackMerged[0].enSentences.length, 1);
  assert.equal(fallbackMerged[0].jaSentences.length, 1);
  assert.equal(fallbackMerged[0].groups.length, 1);
});
