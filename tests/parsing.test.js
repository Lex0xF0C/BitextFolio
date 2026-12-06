import test from 'node:test';
import assert from 'node:assert/strict';

import {
  pairClassifiedBlocks,
  splitIntoRawBlocks,
} from '../js/core/block-parser.js';
import {
  buildAlignmentBlock,
  parseDocumentBlocks,
  SAMPLE_SOURCE_TEXT,
  updateBlockJapaneseText,
  updateSentenceTextInBlock,
} from '../js/core/document-builder.js';
import {
  reconcileReloadedBlocks,
} from '../js/core/hash-diff.js';
import {
  classifyLanguage,
} from '../js/core/lang-classifier.js';
import {
  stripInlineMarkup,
  tokenizeInlineMarkup,
} from '../js/core/markup.js';
import {
  splitEnglishSentences,
  splitJapaneseSentences,
} from '../js/core/sentence-splitter.js';


test('English splitter preserves abbreviations, decimals, versions, and quotes', () => {
  const input =
    'See Fig. 2 and SP 800-61r3, ver. 2.0 (e.g., Smith et al. and No. 5 vs. approx. 3.14% loss). He said "Wait." and left. Next sentence starts here!';
  const sentences = splitEnglishSentences(input);
  assert.equal(sentences.length, 3);
  assert.match(sentences[0], /^See Fig\. 2/);
  assert.equal(sentences[1], 'He said "Wait." and left.');
  assert.equal(sentences[2], 'Next sentence starts here!');
});

test('English splitter respects user-defined custom abbreviations', () => {
  const input = 'Refer to Doc. 12 for details. Then apply the patch.';
  const withoutCustom = splitEnglishSentences(input, { abbreviations: ['e.g.'] });
  assert.equal(withoutCustom.length, 3);

  const withCustom = splitEnglishSentences(input, { abbreviations: ['Doc.'] });
  assert.equal(withCustom.length, 2);
  assert.equal(withCustom[0], 'Refer to Doc. 12 for details.');
});

test('Japanese splitter keeps trailing closing brackets with the preceding sentence', () => {
  const input = '担当者は「記録を開始する。」と報告した。次の手順に移る！『本当に？』最後の文（補足。）';
  const sentences = splitJapaneseSentences(input);
  assert.deepEqual(sentences, [
    '担当者は「記録を開始する。」',
    'と報告した。',
    '次の手順に移る！',
    '『本当に？』',
    '最後の文（補足。）',
  ]);
});

test('List blocks split one item per line for bullets and numbered items', () => {
  const enList = `- First item (e.g., check logs).\n* Second item with 2.0 threshold.\n1. Third item.\n(1) Fourth item.`;
  const jaList = `・最初の項目。\n- 次の項目（2.0基準）。\n1. 三番目の項目。\n(1) 四番目の項目。`;

  assert.equal(splitEnglishSentences(enList).length, 4);
  assert.equal(splitJapaneseSentences(jaList).length, 4);
});

test('Inline markup is preserved for display tokens and stripped for comparison', () => {
  const raw = 'During incident handling, *triage* (トリアージ) is **critical** and uses `UTC`.';
  assert.equal(
    stripInlineMarkup(raw),
    'During incident handling, triage (トリアージ) is critical and uses UTC.',
  );
  const tokens = tokenizeInlineMarkup(raw);
  assert.ok(tokens.some((t) => t.type === 'em' && t.value === 'triage'));
  assert.ok(tokens.some((t) => t.type === 'strong' && t.value === 'critical'));
  assert.ok(tokens.some((t) => t.type === 'code' && t.value === 'UTC'));
});

test('Language classifier and block pairing detect anomalies and trailing EN', () => {
  const text = [
    'First English paragraph.',
    'Second English paragraph without Japanese.',
    '最初の日本語段落。',
    '続く日本語段落。',
    'Trailing English paragraph at EOF.',
  ].join('\n\n');

  const rawBlocks = splitIntoRawBlocks(text);
  assert.equal(rawBlocks.length, 5);
  assert.equal(classifyLanguage(rawBlocks[0].rawText).lang, 'en');
  assert.equal(classifyLanguage(rawBlocks[2].rawText).lang, 'ja');

  const pairs = pairClassifiedBlocks(rawBlocks);
  assert.equal(pairs.length, 4);
  assert.ok(pairs[0].warnings.includes('CONSECUTIVE_EN'));
  assert.ok(pairs[2].warnings.includes('CONSECUTIVE_JA'));
  assert.ok(pairs[3].warnings.includes('TRAILING_EN'));
});

test('Sample document parses cleanly and detects 4 EN vs 5 JA mismatch in block 1', () => {
  const blocks = parseDocumentBlocks(SAMPLE_SOURCE_TEXT);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].enSentences.length, 4);
  assert.equal(blocks[0].jaSentences.length, 5);
  assert.ok(blocks[0].warnings.includes('UNMATCHED_COUNT'));
  assert.equal(blocks[1].enSentences.length, 2);
  assert.equal(blocks[1].jaSentences.length, 2);
});

test('Reconcile reloaded blocks inherits unchanged blocks and flags changed ones', () => {
  const oldBlocks = parseDocumentBlocks(
    'Alpha sentence.\n\nアルファ文。\n\nBeta sentence.\n\nベータ文。',
  );
  oldBlocks[0].groups[0].status = 'verified';
  oldBlocks[0].groups[0].memo = '確認完了メモ';
  oldBlocks[1].groups[0].status = 'verified';
  oldBlocks[1].groups[0].memo = '変更前チェック済み';

  const newBlocks = parseDocumentBlocks(
    'Alpha sentence.\n\nアルファ文。\n\nBeta sentence updated.\n\nベータ文。',
  );

  const { blocks, summary } = reconcileReloadedBlocks(oldBlocks, newBlocks);
  assert.equal(summary.inheritedCount, 1);
  assert.equal(summary.changedCount, 1);
  assert.equal(blocks[0].groups[0].status, 'verified');
  assert.equal(blocks[0].groups[0].memo, '確認完了メモ');
  assert.equal(blocks[1].groups[0].status, 'source_changed');
  assert.match(blocks[1].groups[0].previousMemoNote, /変更前チェック済み/);
});

test('English-only mode creates blocks without warnings and supports incremental Japanese entry', () => {
  const enOnly = [
    'First English paragraph. Second sentence here.',
    'Second English paragraph.',
  ].join('\n\n');

  const blocks = parseDocumentBlocks(enOnly, { inputMode: 'english_only' });
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].jaSentences.length, 0);
  assert.ok(!blocks[0].warnings.includes('CONSECUTIVE_EN'));
  assert.ok(!blocks[1].warnings.includes('TRAILING_EN'));

  const updated = updateBlockJapaneseText(
    blocks[0],
    '最初の英語段落です。2つ目の文はこちらです。',
  );
  assert.equal(updated.jaSentences.length, 2);
  assert.equal(updated.groups.length, 2);
  assert.ok(!updated.warnings.includes('UNMATCHED_COUNT'));
});

test('Japanese translation splitting and import handle bullets without spaces, fullwidth periods, halfwidth !/?, blank-line paragraphs, URLs, and BOM', () => {
  assert.deepEqual(
    splitJapaneseSentences('・最初の項目\n・2番目の項目\n・3番目の項目'),
    ['・最初の項目', '・2番目の項目', '・3番目の項目'],
  );
  assert.deepEqual(
    splitJapaneseSentences('（1）最初の項目\n（2）2番目の項目'),
    ['（1）最初の項目', '（2）2番目の項目'],
  );
  assert.deepEqual(
    splitJapaneseSentences('①最初の項目\n②2番目の項目'),
    ['①最初の項目', '②2番目の項目'],
  );
  assert.deepEqual(
    splitJapaneseSentences('1．最初の項目\n2．2番目の項目'),
    ['1．最初の項目', '2．2番目の項目'],
  );

  // Fullwidth periods (not decimals), safe halfwidth !/?, and multi-paragraph headings
  assert.deepEqual(
    splitJapaneseSentences('第2．0版の説明です．次の文です．'),
    ['第2．0版の説明です．', '次の文です．'],
  );
  assert.deepEqual(
    splitJapaneseSentences('本当に実行しますか? はい、実行します。Yahoo! JAPANも保持する。'),
    ['本当に実行しますか?', 'はい、実行します。', 'Yahoo! JAPANも保持する。'],
  );
  assert.deepEqual(
    splitJapaneseSentences('第1章 概要\n\nシステムは異常を検知する。通知を送信する。'),
    ['第1章 概要', 'システムは異常を検知する。', '通知を送信する。'],
  );

  // Language classifier ignores URLs and classifies short JA headings accurately
  assert.equal(
    classifyLanguage('URLは https://example.com/search?q=test&lang=ja です。次の文。').lang,
    'ja',
  );
  assert.equal(classifyLanguage('TLS/HTTP2 の設定').lang, 'ja');

  // BOM stripping on block import & preserving list newlines on group insertion
  const bomBlocks = splitIntoRawBlocks('\uFEFFFirst English item.\nSecond English item.\n\n\uFEFF・最初の項目\n・2番目の項目');
  assert.equal(bomBlocks.length, 2);
  assert.equal(bomBlocks[0].rawText.startsWith('\uFEFF'), false);
  assert.equal(bomBlocks[1].effectiveLang, 'ja');

  const enOnly = parseDocumentBlocks('First bullet.\nSecond bullet.', { inputMode: 'english_only' });
  const filled = updateBlockJapaneseText(enOnly[0], '\uFEFF・1つ目の項目\n・2つ目の項目');
  assert.equal(filled.jaSentences.length, 2);
  assert.ok(!filled.warnings.includes('UNMATCHED_COUNT'));

  const editedList = updateSentenceTextInBlock(filled, 'ja', filled.jaSentences[0].id, '・1つ目の項目（修正）');
  assert.equal(editedList.jaRaw, '・1つ目の項目（修正）\n・2つ目の項目');
});

test('Single numbered clauses split sentences automatically and splitInsideList handles multi-clause legal paragraphs', () => {
  // Single (1) paragraph with multiple sentences always splits on sentence boundaries
  assert.deepEqual(
    splitJapaneseSentences('（1）事業者は当局へ通知しなければならない。報告書には影響範囲を含めなければならない。'),
    ['（1）事業者は当局へ通知しなければならない。', '報告書には影響範囲を含めなければならない。'],
  );
  assert.deepEqual(
    splitEnglishSentences('(1) The operator shall notify the authority. The report shall include details.'),
    ['(1) The operator shall notify the authority.', 'The report shall include details.'],
  );

  // Leading item number "1." / "1．" is preserved with its sentence instead of splitting into "1." alone
  assert.deepEqual(
    splitEnglishSentences('1. First requirement applies immediately. Additional logs are required.'),
    ['1. First requirement applies immediately.', 'Additional logs are required.'],
  );
  assert.deepEqual(
    splitJapaneseSentences('1．最初の要件は直ちに適用される。追加ログが必要となる。'),
    ['1．最初の要件は直ちに適用される。', '追加ログが必要となる。'],
  );

  // Multi-clause legal block toggles cleanly between line-based items and sentence-level splitting
  const legalEn = '(1) First clause begins. First clause continues.\n(2) Second clause begins. Second clause continues.';
  const legalJa = '（1）第1項の文A。第1項の文B。\n（2）第2項の文A。第2項の文B。';
  assert.equal(splitEnglishSentences(legalEn, { splitInsideList: false }).length, 2);
  assert.equal(splitJapaneseSentences(legalJa, { splitInsideList: false }).length, 2);
  assert.deepEqual(splitEnglishSentences(legalEn, { splitInsideList: true }), [
    '(1) First clause begins.',
    'First clause continues.',
    '(2) Second clause begins.',
    'Second clause continues.',
  ]);
  assert.deepEqual(splitJapaneseSentences(legalJa, { splitInsideList: true }), [
    '（1）第1項の文A。',
    '第1項の文B。',
    '（2）第2項の文A。',
    '第2項の文B。',
  ]);

  const blk = buildAlignmentBlock(legalEn, legalJa, 0, { splitInsideList: true });
  assert.equal(blk.enSentences.length, 4);
  assert.equal(blk.jaSentences.length, 4);
  assert.equal(blk.groups.length, 4);
});
