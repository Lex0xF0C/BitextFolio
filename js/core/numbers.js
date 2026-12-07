/**
 * Deterministic numeric consistency check between an English and a Japanese group text.
 * Numbers are extracted from both sides and matched one-to-one ("cancelled out"), so a
 * number already paired with an identical number on the other side is not available to
 * match anything else (e.g. English `89` is no longer satisfied by the `89` inside `1898`).
 * Zero DOM dependencies. Inputs are expected to be NFKC-normalized already.
 */

import { isJaMonthCoveredByEnglish } from './months.js';

// Digit runs glued to a preceding Latin letter (`v2.0`, `H2O`, `MP3`, `COVID-19`) are codes,
// handled by the acronym/ID checks: they may pair with a number but are never reported.
const NUMBER_RE = /([A-Za-z]-?)?(\d+(?:[.,-]\d+)*(?:[a-zA-Z]\d+)?%?)/g;
const JA_COUNTER_RE = /^(?:つ目|つ|個目|個|点目|点|回目|番目)/;

/** Comparison key: commas and a trailing % are ignored; pure digit runs lose leading zeros. */
function keyOf(token) {
  const t = token.replace(/,/g, '').replace(/%$/, '');
  return /^\d+$/.test(t) ? t.replace(/^0+(?=\d)/, '') : t;
}

/**
 * @param {string} norm
 * @param {{ ja?: boolean, enMonths?: Set<number> }} [opts]
 * @returns {Array<{ text: string, key: string, exempt: boolean }>} in order of appearance
 */
export function extractNumberTokens(norm, { ja = false, enMonths = new Set() } = {}) {
  const out = [];
  NUMBER_RE.lastIndex = 0;
  let m;
  while ((m = NUMBER_RE.exec(norm)) !== null) {
    const text = m[2];
    // Letter-glued codes (`ISO9001`) may pair with a number but are never reported.
    let exempt = Boolean(m[1]);
    if (ja) {
      const after = norm.slice(m.index + m[0].length);
      // Harmless single-digit counters ("1つ", "2点") and English month name vs "N月":
      // may pair with an English number but are never reported as extra.
      exempt ||=
        (/^\d$/.test(text) && JA_COUNTER_RE.test(after)) ||
        isJaMonthCoveredByEnglish(text, after, enMonths);
    }
    out.push({ text, key: keyOf(text), exempt });
  }
  return out;
}

function pairUp(enList, jaList, pairs) {
  const used = new Set();
  for (const e of enList) {
    if (e.done) continue;
    const j = jaList.find((x) => !x.done && !used.has(x) && x.key === e.key);
    if (j) {
      e.done = true;
      j.done = true;
      used.add(j);
      pairs.push([e, j]);
    }
  }
}

/** Splits unresolved hyphen compounds ("10-20", "2024-12-07") into their numeric parts. */
function expandCompounds(list) {
  const out = [];
  for (const t of list) {
    if (t.done) continue;
    if (!t.text.includes('-')) {
      out.push(t);
      continue;
    }
    const parts = t.text.split('-').map((p) => ({ text: p, key: keyOf(p), exempt: t.exempt, parent: t }));
    t.parts = parts;
    out.push(...parts);
  }
  return out;
}

function unresolved(list) {
  const res = [];
  for (const t of list) {
    if (t.done) continue;
    if (t.parts) {
      if (t.parts.every((p) => p.done)) continue;
      const left = t.parts.filter((p) => !p.done);
      if (!t.exempt) res.push(left.length === t.parts.length ? t.text : left.map((p) => p.text).join(','));
    } else if (!t.exempt) {
      res.push(t.text);
    }
  }
  return res;
}

/**
 * @param {string} enNorm
 * @param {string} jaNorm
 * @param {Set<number>} [enMonths]
 * @returns {{ missing: string[], extra: string[], swapped: string[] }}
 *   missing: English numbers with no Japanese counterpart; extra: Japanese numbers with no
 *   English counterpart; swapped: paired numbers whose order differs between the two sides.
 */
export function compareNumbers(enNorm, jaNorm, enMonths = new Set()) {
  const en = extractNumberTokens(enNorm);
  const ja = extractNumberTokens(jaNorm, { ja: true, enMonths });
  const pairs = [];
  pairUp(en, ja, pairs);
  // Second pass: ranges / dates written differently ("10-20" vs "10～20", "2024-12-07").
  const enRest = expandCompounds(en);
  const jaRest = expandCompounds(ja);
  pairUp(enRest, jaRest, pairs);

  const uniq = (a) => [...new Set(a)];
  const missing = uniq(unresolved(en));
  const extra = uniq(unresolved(ja));

  // Order check on paired numbers (by position in each text; exempt Japanese tokens ignored).
  const posMap = (list) => {
    const m = new Map();
    list.forEach((t, i) => {
      m.set(t, i);
      (t.parts || []).forEach((p) => m.set(p, i));
    });
    return m;
  };
  const enPos = posMap(en);
  const jaPos = posMap(ja);
  const seq = pairs
    .filter(([e, j]) => !j.exempt && !e.exempt)
    .map(([e, j]) => ({ e, j, ei: enPos.get(e), ji: jaPos.get(j) }))
    .sort((a, b) => a.ei - b.ei);
  const swapped = new Set();
  for (let i = 1; i < seq.length; i++) {
    if (seq[i].ji < seq[i - 1].ji && seq[i].e.key !== seq[i - 1].e.key) {
      swapped.add(seq[i - 1].e.text);
      swapped.add(seq[i].e.text);
    }
  }
  return { missing, extra, swapped: [...swapped] };
}
