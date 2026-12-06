/**
 * Small fixed rule table: English month names/abbreviations -> month number (1-12).
 * Used only by the numeric consistency hints so that "January" vs "1月" is not
 * reported as an extra Japanese number. Not a dictionary (P3): 12 months plus
 * common abbreviations, user-approved 2026-12-06. Not persisted anywhere.
 */

const MONTH_FORMS = [
  ['jan', 'january'],
  ['feb', 'february'],
  ['mar', 'march'],
  ['apr', 'april'],
  ['may'],
  ['jun', 'june'],
  ['jul', 'july'],
  ['aug', 'august'],
  ['sep', 'sept', 'september'],
  ['oct', 'october'],
  ['nov', 'november'],
  ['dec', 'december'],
];

const MONTH_LOOKUP = new Map();
MONTH_FORMS.forEach((forms, i) => forms.forEach((f) => MONTH_LOOKUP.set(f, i + 1)));

/**
 * Month numbers whose English name appears in the text. Requires a capitalized
 * (or all-caps) word to avoid the modal verb "may" and the verb "march".
 * @param {string} text
 * @returns {Set<number>}
 */
export function extractEnglishMonthNumbers(text) {
  const found = new Set();
  const re = /\b([A-Z][A-Za-z]{2,8})\b\.?/g;
  let m;
  while ((m = re.exec(String(text || ''))) !== null) {
    const n = MONTH_LOOKUP.get(m[1].toLowerCase());
    if (n && (m[1] === m[1].toUpperCase() || /^[A-Z][a-z]+$/.test(m[1]))) found.add(n);
  }
  return found;
}

/**
 * True when `token` (a number string) at `index` in `jaNorm` is a month number
 * written as "N月" (also the first half of a range like "1～3月") whose month
 * is named in English in `enMonths`.
 * @param {string} token
 * @param {string} afterText text following the token in the Japanese string
 * @param {Set<number>} enMonths
 */
export function isJaMonthCoveredByEnglish(token, afterText, enMonths) {
  if (!enMonths || enMonths.size === 0 || !/^\d{1,2}$/.test(token)) return false;
  const n = Number(token);
  if (n < 1 || n > 12 || !enMonths.has(n)) return false;
  return /^(?:[~～〜\-–]\d{1,2})?月/.test(afterText);
}
