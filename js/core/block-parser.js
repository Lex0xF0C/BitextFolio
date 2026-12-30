/**
 * Deterministic blank-line block splitter, list block detector, and EN->JA pair builder.
 * Zero DOM dependencies.
 */

import { classifyLanguage } from './lang-classifier.js';

const LIST_LINE_RE =
  /^\s*(?:[-*+]\s+|[・•●■▪▫◆◇▶▷※\u2460-\u2473]\s*|(?:(?:\d{1,3}|[A-Za-z])[.)])\s+|(?:[（(]\d{1,3}[）)]|\d{1,3}）)\s*|\d{1,3}．(?![\d０-９]+(?:\s|$|[%％.,．]))\s*)/;

/**
 * Checks whether a single line starts with a bullet or numbered list marker.
 * @param {string} line
 * @returns {boolean}
 */
export function isListLine(line) {
  return LIST_LINE_RE.test(line);
}

/**
 * Determines whether a multi-line block should be treated as a list block
 * where each item line becomes a separate sentence unit.
 * @param {string} rawText
 * @returns {boolean}
 */
export function isListBlock(rawText) {
  const lines = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return false;
  if (lines.length === 1) return isListLine(lines[0]);
  let listCount = 0;
  for (const line of lines) {
    if (isListLine(line)) listCount += 1;
  }
  return listCount >= 2 || (listCount >= 1 && isListLine(lines[0]));
}

/**
 * Splits UTF-8 input text by blank lines into classified raw blocks.
 * @param {string} inputText
 * @returns {Array<{
 *   rawIndex: number,
 *   rawText: string,
 *   langInfo: ReturnType<typeof classifyLanguage>,
 *   effectiveLang: 'en'|'ja'|'ambiguous',
 *   isList: boolean
 * }>}
 */
export function splitIntoRawBlocks(inputText) {
  const normalized = String(inputText || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!normalized) return [];

  const chunks = normalized.split(/\n(?:[ \t]*\n)+/);
  return chunks
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0)
    .map((rawText, rawIndex) => {
      const langInfo = classifyLanguage(rawText);
      return {
        rawIndex,
        rawText,
        langInfo,
        effectiveLang: langInfo.lang,
        isList: isListBlock(rawText),
      };
    });
}

/**
 * Pairs raw blocks expecting alternating EN -> JA order.
 * Preserves anomalies by creating provisional pairs with explicit structural warnings.
 * @param {Array<{
 *   rawIndex: number,
 *   rawText: string,
 *   langInfo: ReturnType<typeof classifyLanguage>,
 *   effectiveLang: 'en'|'ja'|'ambiguous',
 *   isList: boolean
 * }>} rawBlocks
 * @returns {Array<{
 *   enRawIndex?: number|null,
 *   jaRawIndex?: number|null,
 *   enRaw: string,
 *   jaRaw: string,
 *   enLang: 'en'|'ja'|'ambiguous'|null,
 *   jaLang: 'en'|'ja'|'ambiguous'|null,
 *   enConfidence: number,
 *   jaConfidence: number,
 *   warnings: string[]
 * }>}
 */
export function pairClassifiedBlocks(rawBlocks) {
  const pairs = [];
  let i = 0;

  while (i < rawBlocks.length) {
    const current = rawBlocks[i];
    const next = i + 1 < rawBlocks.length ? rawBlocks[i + 1] : null;
    const warnings = [];

    if (current.effectiveLang === 'en') {
      if (next && next.effectiveLang === 'ja') {
        if (current.langInfo.confidence < 0.72 || next.langInfo.confidence < 0.72) {
          warnings.push('AMBIGUOUS_LANG');
        }
        pairs.push({
          enRawIndex: current.rawIndex,
          jaRawIndex: next.rawIndex,
          enRaw: current.rawText,
          jaRaw: next.rawText,
          enLang: current.effectiveLang,
          jaLang: next.effectiveLang,
          enConfidence: current.langInfo.confidence,
          jaConfidence: next.langInfo.confidence,
          warnings,
        });
        i += 2;
      } else if (next && next.effectiveLang === 'en') {
        warnings.push('CONSECUTIVE_EN');
        pairs.push({
          enRawIndex: current.rawIndex,
          jaRawIndex: null,
          enRaw: current.rawText,
          jaRaw: '',
          enLang: current.effectiveLang,
          jaLang: null,
          enConfidence: current.langInfo.confidence,
          jaConfidence: 0,
          warnings,
        });
        i += 1;
      } else if (next && next.effectiveLang === 'ambiguous') {
        warnings.push('AMBIGUOUS_LANG');
        pairs.push({
          enRawIndex: current.rawIndex,
          jaRawIndex: next.rawIndex,
          enRaw: current.rawText,
          jaRaw: next.rawText,
          enLang: current.effectiveLang,
          jaLang: next.effectiveLang,
          enConfidence: current.langInfo.confidence,
          jaConfidence: next.langInfo.confidence,
          warnings,
        });
        i += 2;
      } else {
        warnings.push('TRAILING_EN');
        pairs.push({
          enRawIndex: current.rawIndex,
          jaRawIndex: null,
          enRaw: current.rawText,
          jaRaw: '',
          enLang: current.effectiveLang,
          jaLang: null,
          enConfidence: current.langInfo.confidence,
          jaConfidence: 0,
          warnings,
        });
        i += 1;
      }
    } else if (current.effectiveLang === 'ja') {
      warnings.push(pairs.length === 0 ? 'LEADING_JA' : 'CONSECUTIVE_JA');
      pairs.push({
        enRawIndex: null,
        jaRawIndex: current.rawIndex,
        enRaw: '',
        jaRaw: current.rawText,
        enLang: null,
        jaLang: current.effectiveLang,
        enConfidence: 0,
        jaConfidence: current.langInfo.confidence,
        warnings,
      });
      i += 1;
    } else {
      // current is ambiguous
      warnings.push('AMBIGUOUS_LANG');
      if (next && next.effectiveLang === 'ja') {
        pairs.push({
          enRawIndex: current.rawIndex,
          jaRawIndex: next.rawIndex,
          enRaw: current.rawText,
          jaRaw: next.rawText,
          enLang: current.effectiveLang,
          jaLang: next.effectiveLang,
          enConfidence: current.langInfo.confidence,
          jaConfidence: next.langInfo.confidence,
          warnings,
        });
        i += 2;
      } else {
        pairs.push({
          enRawIndex: current.rawIndex,
          jaRawIndex: null,
          enRaw: current.rawText,
          jaRaw: '',
          enLang: current.effectiveLang,
          jaLang: null,
          enConfidence: current.langInfo.confidence,
          jaConfidence: 0,
          warnings,
        });
        i += 1;
      }
    }
  }

  return pairs;
}

/**
 * Treats every non-empty raw block as an independent English paragraph
 * with an empty Japanese side to be filled incrementally later.
 * @param {Array<{
 *   rawIndex: number,
 *   rawText: string,
 *   langInfo: ReturnType<typeof classifyLanguage>,
 *   effectiveLang: 'en'|'ja'|'ambiguous',
 *   isList: boolean
 * }>} rawBlocks
 */
export function buildEnglishOnlyPairs(rawBlocks) {
  return rawBlocks.map((blk) => ({
    enRaw: blk.rawText,
    jaRaw: '',
    enLang: 'en',
    jaLang: null,
    enConfidence: blk.langInfo.confidence,
    jaConfidence: 0,
    warnings: [],
  }));
}

/**
 * Pairs raw blocks strictly by position: 1st = English, 2nd = Japanese, 3rd = English, ...
 * Language detection is NOT used to decide the pairing (see docs/decisions.md 2026-12-31),
 * so a Japanese paragraph made only of Latin letters (references, names, "NIS2") no longer
 * shifts every later pair. An odd trailing paragraph becomes an English block with an
 * empty Japanese side and the existing TRAILING_EN warning.
 * @param {Array<{
 *   rawIndex: number,
 *   rawText: string,
 *   langInfo: ReturnType<typeof classifyLanguage>,
 *   effectiveLang: 'en'|'ja'|'ambiguous',
 *   isList: boolean
 * }>} rawBlocks
 */
export function pairBlocksByPosition(rawBlocks) {
  const pairs = [];
  for (let i = 0; i < rawBlocks.length; i += 2) {
    const en = rawBlocks[i];
    const ja = i + 1 < rawBlocks.length ? rawBlocks[i + 1] : null;
    pairs.push({
      enRawIndex: en.rawIndex,
      jaRawIndex: ja ? ja.rawIndex : null,
      enRaw: en.rawText,
      jaRaw: ja ? ja.rawText : '',
      enLang: 'en',
      jaLang: ja ? 'ja' : null,
      enConfidence: en.langInfo.confidence,
      jaConfidence: ja ? ja.langInfo.confidence : 0,
      warnings: ja ? [] : ['TRAILING_EN'],
    });
  }
  return pairs;
}

/**
 * Character-type notes for position-based pairing, shown only in the import preview
 * (neutral information for the human, never stored as a block warning).
 * - 'ja_text_on_en_side': a paragraph in an English position is classified as Japanese.
 * - 'no_ja_chars_on_ja_side': a paragraph in a Japanese position contains no Japanese
 *   characters and differs from its English paragraph (identical text, e.g. an
 *   untranslated reference, is not reported).
 * @param {ReturnType<typeof splitIntoRawBlocks>} rawBlocks
 * @returns {Array<{ rawIndex: number, side: 'en'|'ja', reason: 'ja_text_on_en_side'|'no_ja_chars_on_ja_side' }>}
 */
export function findPositionLanguageNotes(rawBlocks) {
  /** @type {Array<{ rawIndex: number, side: 'en'|'ja', reason: 'ja_text_on_en_side'|'no_ja_chars_on_ja_side' }>} */
  const notes = [];
  for (let i = 0; i < rawBlocks.length; i += 1) {
    const blk = rawBlocks[i];
    if (i % 2 === 0) {
      if (blk.langInfo.lang === 'ja') {
        notes.push({ rawIndex: blk.rawIndex, side: 'en', reason: 'ja_text_on_en_side' });
      }
    } else {
      const enText = rawBlocks[i - 1].rawText.trim();
      if (blk.langInfo.jaCount === 0 && blk.rawText.trim() !== enText) {
        notes.push({ rawIndex: blk.rawIndex, side: 'ja', reason: 'no_ja_chars_on_ja_side' });
      }
    }
  }
  return notes;
}

/**
 * Returns the raw index of the first paragraph where language-based pairing departs from
 * the simple EN, JA, EN, JA order (the point from which later pairs may be shifted),
 * or null when every pair is EN followed by JA.
 * @param {ReturnType<typeof pairClassifiedBlocks>} pairs
 * @returns {number|null}
 */
export function findFirstAlternationBreak(pairs) {
  let expected = 0;
  for (const p of pairs) {
    const structural = p.warnings.some((w) =>
      ['CONSECUTIVE_EN', 'CONSECUTIVE_JA', 'TRAILING_EN', 'LEADING_JA'].includes(w),
    );
    const first = p.enRawIndex ?? p.jaRawIndex;
    if (structural || first !== expected) {
      return typeof first === 'number' ? first : expected;
    }
    expected += 2;
  }
  return null;
}

/**
 * Parses two-column tab-separated text (English<TAB>Japanese per row) into pairs.
 * Spreadsheet-style quoting is supported: a cell that starts with a double quote may
 * contain tabs, line breaks, and "" for a literal quote. Blank rows are skipped.
 * Rows are paired by position only; no language detection is used.
 * @param {string} inputText
 * @returns {{ pairs: Array<{ enRawIndex: number, jaRawIndex: number|null, enRaw: string, jaRaw: string,
 *   enLang: 'en', jaLang: 'ja'|null, enConfidence: number, jaConfidence: number, warnings: string[] }>,
 *   rows: Array<{ rowNumber: number, cells: string[] }>,
 *   extraColumnRows: number[] }}
 */
export function parseTsvBitext(inputText) {
  const text = String(inputText || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n');
  /** @type {string[][]} */
  const rawRows = [];
  /** @type {number[]} */
  const rowStartLines = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  let atCellStart = true;
  let line = 1;
  let rowStartLine = 1;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') line += 1;
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && atCellStart) {
      inQuotes = true;
      atCellStart = false;
    } else if (ch === '\t') {
      row.push(cell);
      cell = '';
      atCellStart = true;
    } else if (ch === '\n') {
      row.push(cell);
      rawRows.push(row);
      rowStartLines.push(rowStartLine);
      row = [];
      cell = '';
      atCellStart = true;
      line += 1;
      rowStartLine = line;
    } else {
      cell += ch;
      atCellStart = false;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rawRows.push(row);
    rowStartLines.push(rowStartLine);
  }

  const rows = [];
  const extraColumnRows = [];
  const pairs = [];
  rawRows.forEach((cells, idx) => {
    const trimmed = cells.map((c) => c.trim());
    if (trimmed.every((c) => c === '')) return;
    const rowNumber = rowStartLines[idx];
    rows.push({ rowNumber, cells: trimmed });
    if (trimmed.slice(2).some((c) => c !== '')) extraColumnRows.push(rowNumber);
    const enRaw = trimmed[0] || '';
    const jaRaw = trimmed[1] || '';
    pairs.push({
      enRawIndex: rowNumber,
      jaRawIndex: jaRaw ? rowNumber : null,
      enRaw,
      jaRaw,
      enLang: 'en',
      jaLang: jaRaw ? 'ja' : null,
      enConfidence: 1,
      jaConfidence: jaRaw ? 1 : 0,
      warnings: [],
    });
  });
  return { pairs, rows, extraColumnRows };
}
