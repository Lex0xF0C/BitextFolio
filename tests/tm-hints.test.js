import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseDocumentBlocks,
} from '../js/core/document-builder.js';
import {
  buildDuplicateJaIndex,
  detectGroupHints,
} from '../js/core/hints.js';
import {
  createTmRecord,
  exportTmAsTmx,
  extractTermCandidates,
  findTmMatches,
} from '../js/core/tm.js';


test('Translation Memory computes n-gram similarity, flags past translation discrepancies, and exports valid TMX', () => {
  const rec1 = createTmRecord({
    enPlain: 'Teams must triage incoming security reports within 24 hours.',
    jaPlain: 'チームは受領したセキュリティ報告を24時間以内にトリアージしなければならない。',
    sourceDocId: 'doc1',
    sourceDocTitle: 'Guide A',
    groupId: 'grp1',
  });
  const rec2 = createTmRecord({
    enPlain: 'Publish the vulnerability advisory & notify vendors.',
    jaPlain: '脆弱性アドバイザリを公開し、ベンダーに通知する。',
    sourceDocId: 'doc1',
    sourceDocTitle: 'Guide A',
    groupId: 'grp2',
  });

  const matches = findTmMatches(
    'Teams must triage incoming security reports within 24 hours.',
    [rec1, rec2],
    {
      threshold: 0.45,
      excludeGroupId: 'grp_other',
      currentJaPlain: 'チームは24時間以内に受信報告を選別する必要がある。',
    },
  );
  assert.equal(matches.length, 1);
  assert.equal(matches[0].isExactEn, true);
  assert.equal(matches[0].hasDiscrepancy, true);

  const sameMatches = findTmMatches(
    'Teams must triage incoming security reports within 24 hours.',
    [rec1, rec2],
    {
      threshold: 0.45,
      excludeGroupId: 'grp_other',
      currentJaPlain: 'チームは受領したセキュリティ報告を24時間以内にトリアージしなければならない。',
    },
  );
  assert.equal(sameMatches[0].hasDiscrepancy, false);

  const tmx = exportTmAsTmx([rec2]);
  assert.match(tmx, /<tmx version="1\.4">/);
  assert.match(tmx, /Publish the vulnerability advisory &amp; notify vendors\./);
});

test('Deterministic hint detector flags missing numbers/URLs/acronyms, extra JA tokens, copy-paste duplication, and supports dismissal', () => {
  const blocks = parseDocumentBlocks(
    'In 2025, NIST published https://example.org/guide with a 0.5% threshold.\n\nガイドが公開された。\n\nUnrelated second paragraph discussing recovery timelines.\n\nまったく同じコピペ文章がここに入っている。\n\nAnother completely distinct English sentence about audits.\n\nまったく同じコピペ文章がここに入っている。\n\nClean sentence with 2026 and ISO.\n\n2026年のISO基準に準拠する清潔な文。',
  );
  const dupIdx = buildDuplicateJaIndex(blocks);

  const h0 = detectGroupHints(blocks[0].groups[0], blocks[0], { duplicateJaIndex: dupIdx });
  const types0 = h0.activeHints.map((h) => h.type);
  assert.ok(types0.includes('MISSING_NUMBER'));
  assert.ok(types0.includes('MISSING_URL_OR_ID'));
  assert.ok(types0.includes('MISSING_ACRONYM'));

  // Dismiss one hint and verify it moves to dismissedList
  const firstId = h0.activeHints[0].id;
  const h0AfterDismiss = detectGroupHints(blocks[0].groups[0], blocks[0], {
    duplicateJaIndex: dupIdx,
    dismissedHints: { [firstId]: true },
  });
  assert.equal(h0AfterDismiss.dismissedList.length, 1);
  assert.equal(h0AfterDismiss.activeHints.length, h0.activeHints.length - 1);

  const h1 = detectGroupHints(blocks[1].groups[0], blocks[1], { duplicateJaIndex: dupIdx });
  assert.ok(h1.activeHints.some((h) => h.type === 'DUPLICATE_JA_TEXT'));

  // Clean block should produce 0 hints
  const h3 = detectGroupHints(blocks[3].groups[0], blocks[3], { duplicateJaIndex: dupIdx });
  assert.equal(h3.hasActiveHints, false);
});

test('Term candidate extractor identifies frequent English n-grams and co-occurring Japanese terms', () => {
  const blocks = parseDocumentBlocks(
    'Incident response requires rapid triage.\n\nインシデント対応には迅速なトリアージが必要である。\n\nProper incident response reduces recovery cost.\n\n適切なインシデント対応は復旧コストを削減する。',
  );
  const candidates = extractTermCandidates(blocks, [
    { enHeadword: 'triage', enVariants: [], jaAccepted: ['トリアージ'], jaDeprecated: [] },
  ]);
  const ir = candidates.find((c) => c.enTerm.toLowerCase() === 'incident response');
  assert.ok(ir);
  assert.equal(ir.count, 2);
  assert.equal(ir.alreadyInGlossary, false);
  assert.ok(ir.jaCandidates.some((j) => j.jaTerm.includes('インシデント対応')));
});

test('extractTermCandidates supports up to 7-grams, >40 maxResults, minN filtering, and full-span glossary matching', () => {
  const longPhrase = 'United Nations Framework Convention on Climate Change';
  const blocks = parseDocumentBlocks(
    `${longPhrase} applies broadly.\n\n国連気候変動枠組条約は広く適用される。\n\n${longPhrase} guides reporting.\n\n国連気候変動枠組条約は報告の指針となる。`,
  );

  // Extract 4-7 grams and check 7-gram candidate
  const longOnly = extractTermCandidates(
    blocks,
    [{ enHeadword: 'convention', enVariants: [], jaAccepted: ['条約'], jaDeprecated: [] }],
    { minFreq: 2, minN: 4, maxN: 7, maxResults: 200 },
  );
  const sevenGram = longOnly.find((c) => c.enTerm === longPhrase);
  assert.ok(sevenGram);
  assert.equal(sevenGram.wordCount, 7);
  assert.equal(sevenGram.count, 2);
  // Single-word glossary entry "convention" must NOT falsely mark the 7-gram phrase as already registered
  assert.equal(sevenGram.alreadyInGlossary, false);
  assert.ok(sevenGram.jaCandidates.some((j) => j.jaTerm.includes('国連気候変動枠組条約')));

  // Registered 1-word entry itself should still be marked alreadyInGlossary: true
  const allN = extractTermCandidates(
    blocks,
    [{ enHeadword: 'convention', enVariants: [], jaAccepted: ['条約'], jaDeprecated: [] }],
    { minFreq: 2, minN: 1, maxN: 7, maxResults: 200 },
  );
  const singleRegistered = allN.find((c) => c.enTerm.toLowerCase() === 'convention');
  assert.ok(singleRegistered);
  assert.equal(singleRegistered.alreadyInGlossary, true);
  assert.ok(allN.every((c) => c.wordCount >= 1 && c.wordCount <= 7));

  // Verify >40 results can be returned
  const manyWords = Array.from({ length: 55 }, (_, i) => `termword${String(i).padStart(2, '0')}`).join(' ');
  const manyBlocks = parseDocumentBlocks(
    `${manyWords}.\n\nテスト文一。\n\n${manyWords}.\n\nテスト文二。`,
  );
  const overForty = extractTermCandidates(manyBlocks, [], {
    minFreq: 2,
    minN: 1,
    maxN: 7,
    maxResults: 200,
  });
  assert.ok(overForty.length > 40);
});
