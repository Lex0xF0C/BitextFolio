import test from 'node:test';
import assert from 'node:assert/strict';

import {
  sliceTokensByRange,
  splitTokensByHighlights,
} from '../js/core/markers.js';
import {
  buildAlignmentBlock,
  parseDocumentBlocks,
} from '../js/core/document-builder.js';
import {
  buildGlossaryTypoHintId,
  checkGroupGlossary,
  collectGroupHighlightSpans,
  findEnglishGlossaryMatches,
  findEnglishGlossarySpans,
  findJapaneseFuzzyTermSpans,
  findJapaneseTermSpans,
  matchJapaneseTerm,
  normalizeJapaneseText,
  parseGlossaryDelimited,
  reverseLookupJapanese,
  serializeGlossaryDelimited,
} from '../js/core/glossary.js';
import {
  tokenizeInlineMarkup,
} from '../js/core/markup.js';
import {
  exportTmAsTmx,
} from '../js/core/tm.js';


test('Glossary matches English inflections, manual variants, and case-sensitivity setting', () => {
  const entry = {
    enHeadword: 'log',
    enVariants: ['recorded'],
    caseSensitive: false,
  };
  assert.ok(findEnglishGlossaryMatches('Operators logged events.', entry).length > 0);
  assert.ok(findEnglishGlossaryMatches('System logging is active.', entry).length > 0);
  assert.ok(findEnglishGlossaryMatches('Security logs were checked.', entry).length > 0);
  assert.ok(findEnglishGlossaryMatches('An entry was recorded.', entry).length > 0);

  const policyEntry = { enHeadword: 'policy', enVariants: [], caseSensitive: false };
  assert.ok(findEnglishGlossaryMatches('Multiple policies apply.', policyEntry).length > 0);

  const caseEntry = { enHeadword: 'NIST', enVariants: [], caseSensitive: true };
  assert.equal(findEnglishGlossaryMatches('Refer to nist guide.', caseEntry).length, 0);
  assert.equal(findEnglishGlossaryMatches('Refer to NIST guide.', caseEntry).length, 1);
});

test('Japanese normalization absorbs width, katakana long vowel, and okurigana variants', () => {
  assert.equal(matchJapaneseTerm('引き継ぎ手順を確認する。', '引継ぎ'), true);
  assert.equal(matchJapaneseTerm('引継手順を確認する。', '引き継ぎ'), true);
  assert.equal(matchJapaneseTerm('アドバイザリーを公開する。', 'アドバイザリ'), true);
  assert.equal(matchJapaneseTerm('ＮＩＳＴ基準に準拠。', 'NIST'), true);
  assert.equal(
    matchJapaneseTerm('アドバイザリーを公開する。', 'アドバイザリ', {
      normalizeWidth: true,
      normalizeLongVowel: false,
      normalizeOkurigana: true,
    }),
    false,
  );
});

test('Glossary consistency check detects accepted, missing, and deprecated terms', () => {
  const glossary = [
    {
      id: 'g1',
      enHeadword: 'triage',
      enVariants: [],
      jaAccepted: ['トリアージ'],
      jaDeprecated: ['選別'],
      caseSensitive: false,
    },
  ];

  const okRes = checkGroupGlossary('Teams triage reports.', 'チームがトリアージを行う。', glossary);
  assert.equal(okRes.hasIssues, false);
  assert.equal(okRes.matchedOk.length, 1);

  const missingRes = checkGroupGlossary('Teams triaged reports.', 'チームが報告を分類した。', glossary);
  assert.equal(missingRes.hasIssues, true);
  assert.equal(missingRes.missingAccepted.length, 1);

  const depRes = checkGroupGlossary('Teams triage reports.', 'チームが選別を行う。', glossary);
  assert.equal(depRes.hasIssues, true);
  assert.equal(depRes.deprecatedUsed.length, 1);
});

test('Reverse lookup finds Japanese occurrences with variant tolerance and exports/imports CSV & TSV', () => {
  const blocks = parseDocumentBlocks(
    'Coordinate handover procedures.\n\n引き継ぎ手順を調整する。\n\nPublish the advisory.\n\nアドバイザリーを公開する。',
  );
  const hits = reverseLookupJapanese(blocks, '引継ぎ');
  assert.equal(hits.length, 1);
  assert.match(hits[0].enText, /handover/);

  const sample = [
    {
      id: 'g1',
      enHeadword: 'advisory',
      enVariants: ['advisories'],
      jaAccepted: ['アドバイザリ', 'アドバイザリー'],
      jaDeprecated: ['勧告書'],
      caseSensitive: false,
      notes: '標準表記',
    },
  ];
  const tsv = serializeGlossaryDelimited(sample, '\t');
  const parsedTsv = parseGlossaryDelimited(tsv, 'auto');
  assert.equal(parsedTsv.length, 1);
  assert.equal(parsedTsv[0].enHeadword, 'advisory');
  assert.deepEqual(parsedTsv[0].jaAccepted, ['アドバイザリ', 'アドバイザリー']);
  assert.deepEqual(parsedTsv[0].jaDeprecated, ['勧告書']);
});

test('Unified TM/Glossary span highlighters resolve exact EN/JA offsets, overlaps, token slicing, and phrase TMX export', () => {
  // 1. English inflections & variants return exact offsets
  const enText = 'Teams triaged coordinated vulnerability disclosure advisories.';
  const triageSpans = findEnglishGlossarySpans(enText, {
    enHeadword: 'triage',
    enVariants: [],
    caseSensitive: false,
  });
  assert.deepEqual(triageSpans, [{ start: 6, end: 13, text: 'triaged' }]);

  // 2. Japanese span mapper preserves exact source offsets across width, long vowel, and okurigana normalization
  const jaText1 = '脆弱性アドバイザリーと引き継ぎ手順を確認する。';
  const advSpans = findJapaneseTermSpans(jaText1, 'アドバイザリ');
  assert.deepEqual(advSpans, [{ start: 3, end: 10, text: 'アドバイザリー' }]);
  const handSpans = findJapaneseTermSpans(jaText1, '引継手順');
  assert.deepEqual(handSpans, [{ start: 11, end: 17, text: '引き継ぎ手順' }]);

  const jaText2 = 'ＮＩＳＴの引継を確認。';
  const nistSpans = findJapaneseTermSpans(jaText2, 'NIST');
  assert.deepEqual(nistSpans, [{ start: 0, end: 4, text: 'ＮＩＳＴ' }]);
  const okuriSpans = findJapaneseTermSpans(jaText2, '引き継ぎ');
  assert.deepEqual(okuriSpans, [{ start: 5, end: 7, text: '引継' }]);

  // 3. collectGroupHighlightSpans underlines EN matches, corresponding JA matches, deprecated JA warnings, and resolves overlaps
  const entries = [
    {
      id: 'g_cvd',
      enHeadword: 'coordinated vulnerability disclosure',
      enVariants: ['CVD'],
      jaAccepted: ['協調的な脆弱性情報開示'],
      jaDeprecated: [],
      caseSensitive: false,
      notes: '正式訳',
    },
    {
      id: 'g_vuln',
      enHeadword: 'vulnerability',
      enVariants: [],
      jaAccepted: ['脆弱性'],
      jaDeprecated: [],
      caseSensitive: false,
      notes: '',
    },
    {
      id: 'g_triage',
      enHeadword: 'triage',
      enVariants: [],
      jaAccepted: ['トリアージ'],
      jaDeprecated: ['選別'],
      caseSensitive: false,
      notes: '',
    },
    {
      id: 'g_unused',
      enHeadword: 'quarantine',
      enVariants: [],
      jaAccepted: ['隔離'],
      jaDeprecated: [],
      caseSensitive: false,
      notes: '',
    },
  ];

  // Note: "隔離" appears in JA even though "quarantine" does NOT appear in EN -> should NOT be underlined as matched
  const blk = buildAlignmentBlock(
    'We follow coordinated vulnerability disclosure rules.',
    '協調的な脆弱性情報開示の方針に従い、隔離せず選別する。',
    0,
  );
  const { enSpansBySentenceId, jaSpansBySentenceId } = collectGroupHighlightSpans(
    blk.enSentences,
    blk.jaSentences,
    entries,
  );
  const enSpans = enSpansBySentenceId.get(blk.enSentences[0].id);
  const jaSpans = jaSpansBySentenceId.get(blk.jaSentences[0].id);

  // Longer "coordinated vulnerability disclosure" wins over nested "vulnerability"
  assert.equal(enSpans.length, 1);
  assert.equal(
    blk.enSentences[0].plainText.slice(enSpans[0].start, enSpans[0].end),
    'coordinated vulnerability disclosure',
  );
  assert.equal(enSpans[0].status, 'matched');

  // Longer "協調的な脆弱性情報開示" wins over nested "脆弱性"; "選別" is deprecated; "隔離" is omitted (not matched on EN)
  assert.equal(jaSpans.length, 2);
  assert.equal(
    blk.jaSentences[0].plainText.slice(jaSpans[0].start, jaSpans[0].end),
    '協調的な脆弱性情報開示',
  );
  assert.equal(jaSpans[0].status, 'matched');
  assert.equal(blk.jaSentences[0].plainText.slice(jaSpans[1].start, jaSpans[1].end), '選別');
  assert.equal(jaSpans[1].status, 'deprecated');

  // 4. splitTokensByHighlights & sliceTokensByRange preserve term underlines across inline markup
  const tokens = tokenizeInlineMarkup('Verify *triage* status.');
  const segs = splitTokensByHighlights(tokens, {
    markers: [{ start: 0, end: 13 }],
    terms: [{ start: 7, end: 13, status: 'matched', title: '登録済: triage ⇔ トリアージ' }],
  });
  const triageSeg = segs.find((s) => s.value === 'triage');
  assert.ok(triageSeg);
  assert.equal(triageSeg.type, 'em');
  assert.equal(triageSeg.marked, true);
  assert.equal(triageSeg.termState, 'matched');
  assert.match(triageSeg.termTitle, /トリアージ/);

  const sliced = sliceTokensByRange(
    tokens,
    [{ start: 0, end: 13 }],
    4,
    15,
    [{ start: 7, end: 13, status: 'matched', title: '登録済: triage ⇔ トリアージ' }],
  );
  assert.equal(sliced.map((s) => s.value).join(''), 'fy triage s');
  const slicedTerm = sliced.find((s) => s.value === 'triage');
  assert.ok(slicedTerm);
  assert.equal(slicedTerm.termState, 'matched');
  assert.equal(slicedTerm.marked, true);

  // 5. exportTmAsTmx exports unified phrase glossary entries cleanly
  const tmx = exportTmAsTmx([
    {
      id: 'g1',
      enHeadword: 'incident response & recovery',
      jaAccepted: ['インシデント対応と復旧'],
      notes: '統一表現',
    },
  ]);
  assert.match(tmx, /segtype="phrase"/);
  assert.match(tmx, /<tuv xml:lang="en"><seg>incident response &amp;amp; recovery<\/seg><\/tuv>|<tuv xml:lang="en"><seg>incident response &amp; recovery<\/seg><\/tuv>/);
  assert.match(tmx, /<tuv xml:lang="ja"><seg>インシデント対応と復旧<\/seg><\/tuv>/);
});

test('Fuzzy Japanese typo detector catches 1-char substitutions, omissions, insertions, adjacent swaps, and respects boundary guards', () => {
  // 1. 6-char word, 4th char substitution (セキュリティ -> セキュラティ)
  const subHits = findJapaneseFuzzyTermSpans('セキュラティ対策を実施する。', 'セキュリティ');
  assert.equal(subHits.length, 1);
  assert.equal(subHits[0].text, 'セキュラティ');
  assert.match(subHits[0].diffSummary, /誤記/);

  // 2. 6-char word with 1 char missing (アドバイザリ -> アドバザリー) with long vowel offset preserved
  const delHits = findJapaneseFuzzyTermSpans('脆弱性アドバザリーを公開する。', 'アドバイザリ');
  assert.equal(delHits.length, 1);
  assert.equal(delHits[0].text, 'アドバザリー');
  assert.match(delHits[0].diffSummary, /欠落/);

  // 3. 1 extra char insertion (セキュリティ -> セキュウリティ)
  const insHits = findJapaneseFuzzyTermSpans('セキュウリティ要件を確認。', 'セキュリティ');
  assert.equal(insHits.length, 1);
  assert.equal(insHits[0].text, 'セキュウリティ');
  assert.match(insHits[0].diffSummary, /余分/);

  // 4. Adjacent swap / transposition (インシデント -> インデシント)
  const swapHits = findJapaneseFuzzyTermSpans('インデシント対応を開始。', 'インシデント');
  assert.equal(swapHits.length, 1);
  assert.equal(swapHits[0].text, 'インデシント');
  assert.match(swapHits[0].diffSummary, /入れ替え/);

  // 5. Particle/punctuation boundary is trimmed cleanly (アドバイザを -> アドバイザ, not including を)
  const particleHits = findJapaneseFuzzyTermSpans('最新のアドバイザを公開する。', 'アドバイザリ');
  assert.equal(particleHits.length, 1);
  assert.equal(particleHits[0].text, 'アドバイザ');

  // 6. 9+ char phrase allows up to 2 edits (協調的な脆弱性情報開示 -> 協調的な脆性情報開始)
  const longHits = findJapaneseFuzzyTermSpans(
    '協調的な脆性情報開始の手順に従う。',
    '協調的な脆弱性情報開示',
  );
  assert.equal(longHits.length, 1);
  assert.equal(longHits[0].edits, 2);

  // 7. Exact matches are never flagged as typos
  assert.equal(findJapaneseFuzzyTermSpans('セキュリティアドバイザリーを公開する。', 'アドバイザリ').length, 0);
});

test('Fuzzy typo check honors ON/OFF toggle, 3-char minLength option, highlight spans, and dismissal state', () => {
  const glossary = [
    {
      id: 'g_adv',
      enHeadword: 'advisory',
      enVariants: [],
      jaAccepted: ['アドバイザリ'],
      jaDeprecated: [],
      caseSensitive: false,
    },
    {
      id: 'g_vuln',
      enHeadword: 'vulnerability',
      enVariants: [],
      jaAccepted: ['脆弱性'], // 3 chars
      jaDeprecated: [],
      caseSensitive: false,
    },
  ];

  // Default: fuzzyTypoCheck = true, fuzzyMinLength = 4 -> catches アドバザリー (6 chars), ignores 脆弱生 (3 chars)
  const resDefault = checkGroupGlossary(
    'Publish the vulnerability advisory.',
    '脆弱生のアドバザリーを公開する。',
    glossary,
  );
  assert.equal(resDefault.fuzzyTypos.length, 1);
  assert.equal(resDefault.fuzzyTypos[0].span.text, 'アドバザリー');
  assert.equal(resDefault.missingAccepted.length, 1); // 脆弱性 falls back to missingAccepted when minLen=4

  // Min length = 3 -> catches both
  const resMin3 = checkGroupGlossary(
    'Publish the vulnerability advisory.',
    '脆弱生のアドバザリーを公開する。',
    glossary,
    { normalizeWidth: true, normalizeLongVowel: true, normalizeOkurigana: true, fuzzyTypoCheck: true, fuzzyMinLength: 3 },
  );
  assert.equal(resMin3.fuzzyTypos.length, 2);
  assert.equal(resMin3.missingAccepted.length, 0);

  // OFF toggle disables fuzzy detection completely
  const resOff = checkGroupGlossary(
    'Publish the vulnerability advisory.',
    '脆弱生のアドバザリーを公開する。',
    glossary,
    { normalizeWidth: true, normalizeLongVowel: true, normalizeOkurigana: true, fuzzyTypoCheck: false, fuzzyMinLength: 4 },
  );
  assert.equal(resOff.fuzzyTypos.length, 0);
  assert.equal(resOff.missingAccepted.length, 2);

  // Highlight spans mark 'typo' and respect dismissedHints
  const blk = buildAlignmentBlock('Read the advisory.', '最新のアドバザリーを読む。', 0);
  const hintId = buildGlossaryTypoHintId(blk.groups[0].id, 'g_adv', 'アドバザリー', 'アドバイザリ');

  const activeHighlights = collectGroupHighlightSpans(
    blk.enSentences,
    blk.jaSentences,
    glossary,
    undefined,
    { groupId: blk.groups[0].id, dismissedHints: {} },
  );
  const jaActive = activeHighlights.jaSpansBySentenceId.get(blk.jaSentences[0].id);
  assert.equal(jaActive.length, 1);
  assert.equal(jaActive[0].status, 'typo');

  const dismissedHighlights = collectGroupHighlightSpans(
    blk.enSentences,
    blk.jaSentences,
    glossary,
    undefined,
    { groupId: blk.groups[0].id, dismissedHints: { [hintId]: true } },
  );
  assert.equal((dismissedHighlights.jaSpansBySentenceId.get(blk.jaSentences[0].id) || []).length, 0);

  // Token splitter preserves 'typo' termState
  const segs = splitTokensByHighlights(tokenizeInlineMarkup('最新のアドバザリーを読む。'), {
    terms: jaActive,
  });
  assert.ok(segs.some((s) => s.value === 'アドバザリー' && s.termState === 'typo'));
});

test('Per-entry exactMatch disables automatic inflection matching to separate singular and plural entries', () => {
  const entries = [
    {
      id: 'g_sg',
      enHeadword: 'policy',
      enVariants: [],
      jaAccepted: ['方針'],
      jaDeprecated: [],
      caseSensitive: false,
      exactMatch: true,
    },
    {
      id: 'g_pl',
      enHeadword: 'policies',
      enVariants: [],
      jaAccepted: ['諸方針'],
      jaDeprecated: [],
      caseSensitive: false,
      exactMatch: true,
    },
  ];

  // Singular sentence matches ONLY singular entry without triggering false missing on plural entry
  const sgRes = checkGroupGlossary('Review the policy.', '方針を確認する。', entries);
  assert.equal(sgRes.hasIssues, false);
  assert.equal(sgRes.matchedOk.length, 1);
  assert.equal(sgRes.matchedOk[0].entry.id, 'g_sg');
  assert.equal(sgRes.missingAccepted.length, 0);

  // Plural sentence matches ONLY plural entry without triggering false missing on singular entry
  const plRes = checkGroupGlossary('Review the policies.', '諸方針を確認する。', entries);
  assert.equal(plRes.hasIssues, false);
  assert.equal(plRes.matchedOk.length, 1);
  assert.equal(plRes.matchedOk[0].entry.id, 'g_pl');
  assert.equal(plRes.missingAccepted.length, 0);

  // Highlight spans respect exactMatch
  const blk = buildAlignmentBlock('Review the policy.', '方針を確認する。', 0);
  const hl = collectGroupHighlightSpans(blk.enSentences, blk.jaSentences, entries);
  const enSpans = hl.enSpansBySentenceId.get(blk.enSentences[0].id) || [];
  assert.equal(enSpans.length, 1);
  assert.match(enSpans[0].title, /policy ⇔ 方針/);

  // Legacy entries without exactMatch keep automatic inflection matching
  const legacyRes = checkGroupGlossary('Review the policies.', '方針を確認する。', [
    {
      id: 'g_legacy',
      enHeadword: 'policy',
      enVariants: [],
      jaAccepted: ['方針'],
      jaDeprecated: [],
      caseSensitive: false,
    },
  ]);
  assert.equal(legacyRes.hasIssues, false);
  assert.equal(legacyRes.matchedOk.length, 1);

  // CSV/TSV round-trip preserves exactMatch, and legacy 6-column CSV defaults exactMatch to false
  const tsv = serializeGlossaryDelimited(entries, '\t');
  const parsed = parseGlossaryDelimited(tsv, 'auto');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].exactMatch, true);
  assert.equal(parsed[1].exactMatch, true);

  const legacyCsv =
    'enHeadword,jaAccepted,jaDeprecated,enVariants,caseSensitive,notes\ntriage,トリアージ,選別,triaged,false,メモ';
  const parsedLegacy = parseGlossaryDelimited(legacyCsv, ',');
  assert.equal(parsedLegacy.length, 1);
  assert.equal(parsedLegacy[0].exactMatch, false);
  assert.equal(parsedLegacy[0].notes, 'メモ');
});

test('EN glossary: possessives, typographic apostrophes, irregular forms, spelling variants', () => {
  assert.deepEqual(findEnglishGlossaryMatches("The user's account", { enHeadword: 'user' }), ["user's"]);
  assert.deepEqual(findEnglishGlossaryMatches('The user\u2019s account', { enHeadword: 'user' }), ['user\u2019s']);
  assert.deepEqual(findEnglishGlossaryMatches('He made changes', { enHeadword: 'make' }), ['made']);
  assert.deepEqual(findEnglishGlossaryMatches('organisation policy', { enHeadword: 'organization' }), ['organisation']);
  assert.deepEqual(findEnglishGlossaryMatches('Mice are small', { enHeadword: 'mouse' }), ['Mice']);
});

test('EN glossary: hyphen/space equivalence without cutting compounds', () => {
  assert.deepEqual(findEnglishGlossaryMatches('log in to the system', { enHeadword: 'log-in' }), ['log in']);
  assert.deepEqual(findEnglishGlossaryMatches('state-of-the-art tools', { enHeadword: 'state of the art' }), ['state-of-the-art']);
  assert.deepEqual(findEnglishGlossaryMatches('back-end only', { enHeadword: 'back' }), []);
  assert.deepEqual(findEnglishGlossaryMatches('We run e-mails daily', { enHeadword: 'e-mail' }), ['e-mails']);
});

test('JA glossary: half-width kana with dakuten, decomposed dakuten, spaces next to Japanese', () => {
  assertSpan('\uFF76\uFF9E\uFF72\uFF84\uFF9E', 'ガイド', '\uFF76\uFF9E\uFF72\uFF84\uFF9E');
  assertSpan('\u304B\u3099\u304F', 'がく', '\u304B\u3099\u304F');
  assertSpan('Web サイト', 'Webサイト', 'Web サイト');
  assertSpan('Webサイト', 'Web サイト', 'Webサイト');
  assert.equal(normalizeJapaneseText('Web サイト'), normalizeJapaneseText('Webサイト'));
});

test('JA glossary: サ変動詞 conjugations match the registered 〜する term', () => {
  assertSpan('速やかに対応した。', '対応する', '対応し');
  assertSpan('確認されない', '確認する', '確認さ');
  assert.deepEqual(findJapaneseTermSpans('確認の結果', '確認する'), []);
});

function assertSpan(text, term, expected) {
  assert.deepEqual(findJapaneseTermSpans(text, term).map((s) => s.text), [expected]);
}
