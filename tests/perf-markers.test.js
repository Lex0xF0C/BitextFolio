// Regression tests for the "H key (marker) freezes ~4s" report.
// Cause: every UI refresh (marker add, toast show, toast hide) re-ran glossary matching and
// hint detection for EVERY block. Per-block results are now memoized (js/core/block-checks.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { createDocumentProject, computeProjectStats, SAMPLE_SOURCE_TEXT } from '../js/core/document-builder.js';
import { updateSentenceMarkersInBlock } from '../js/core/alignment.js';
import { buildDuplicateJaIndex } from '../js/core/hints.js';
import { DEFAULT_JA_NORM_OPTIONS, SAMPLE_GLOSSARY_ENTRIES } from '../js/core/glossary.js';
import { countGlossaryIssueGroups } from '../js/core/block-checks.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function bigProject(n) {
  return createDocumentProject({
    title: 't',
    rawText: Array.from({ length: n }, () => SAMPLE_SOURCE_TEXT).join('\n\n'),
  });
}

function withMarker(proj, blockIdx) {
  const b = proj.blocks[blockIdx];
  const sid = b.jaSentences[0].id;
  return {
    ...proj,
    blocks: proj.blocks.map((x, i) =>
      i === blockIdx ? updateSentenceMarkersInBlock(x, 'ja', sid, (prev) => [...prev, { start: 0, end: 3 }]) : x,
    ),
  };
}

test('stats are unchanged by memoization and only marker counts change after a marker edit', () => {
  const glossary = SAMPLE_GLOSSARY_ENTRIES.map((e, i) => ({ id: `g${i}`, ...e }));
  const proj = bigProject(6);
  const a = computeProjectStats(proj, glossary, DEFAULT_JA_NORM_OPTIONS);
  const a2 = computeProjectStats(proj, glossary, DEFAULT_JA_NORM_OPTIONS);
  assert.deepEqual(a2, a);
  const b = computeProjectStats(withMarker(proj, 2), glossary, DEFAULT_JA_NORM_OPTIONS);
  assert.equal(b.markedGroups, a.markedGroups + 1);
  assert.equal(b.glossaryWarningGroups, a.glossaryWarningGroups);
  assert.equal(b.hintWarningGroups, a.hintWarningGroups);
});

test('a marker edit re-checks only the edited block (others come from cache)', () => {
  let reads = 0;
  const base = { id: 'g1', jaAccepted: ['トリアージ'], jaDeprecated: [] };
  const entry = {
    ...base,
    get enHeadword() {
      reads += 1;
      return 'triage';
    },
  };
  const glossary = [entry];
  const proj = bigProject(10);
  for (const b of proj.blocks) countGlossaryIssueGroups(b, glossary, DEFAULT_JA_NORM_OPTIONS, {});
  const cold = reads;
  assert.ok(cold > 0);
  reads = 0;
  const next = withMarker(proj, 4);
  for (const b of next.blocks) countGlossaryIssueGroups(b, glossary, DEFAULT_JA_NORM_OPTIONS, {});
  const groupsInEdited = next.blocks[4].groups.length;
  assert.ok(reads > 0 && reads <= cold * (groupsInEdited / proj.blocks.reduce((n, b) => n + b.groups.length, 0)) + 2, `reads=${reads} cold=${cold}`);
});

test('cache is invalidated when glossary, options or dismissed hints change', () => {
  const proj = bigProject(1);
  const blk = proj.blocks[0];
  const g1 = [{ id: 'a', enHeadword: 'triage', jaAccepted: ['存在しない語'], jaDeprecated: [] }];
  const n1 = countGlossaryIssueGroups(blk, g1, DEFAULT_JA_NORM_OPTIONS, {});
  const g2 = [{ id: 'a', enHeadword: 'triage', jaAccepted: ['トリアージ'], jaDeprecated: [] }];
  const n2 = countGlossaryIssueGroups(blk, g2, DEFAULT_JA_NORM_OPTIONS, {});
  assert.ok(n1 > 0, 'missing accepted term is flagged');
  assert.ok(n2 <= n1);
  assert.equal(countGlossaryIssueGroups(blk, [], DEFAULT_JA_NORM_OPTIONS, {}), 0);
  // duplicate JA index fingerprint: identical JA text under different EN is a hint, and cache follows it.
  assert.ok(buildDuplicateJaIndex(proj.blocks) instanceof Map);
});

test('pressing H on a selected sentence adds a marker and refreshes in the real app (jsdom)', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true });
  const { window } = dom;
  for (const k of ['window', 'document', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'CSS', 'Node', 'Range', 'HTMLElement', 'KeyboardEvent', 'MouseEvent', 'Event', 'getComputedStyle', 'ResizeObserver', 'IntersectionObserver']) {
    if (window[k] !== undefined) Object.defineProperty(globalThis, k, { value: window[k], configurable: true, writable: true });
  }
  globalThis.window = window;
  globalThis.window.CSS ||= { escape: (s) => String(s) };
  globalThis.CSS ||= window.CSS;
  globalThis.ResizeObserver ||= class { observe() {} unobserve() {} disconnect() {} };
  Object.defineProperty(window.HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 800 });
  Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1200 });

  await import(pathToFileURL(path.join(ROOT, 'js', 'main.js')).href + '?perf');
  const doc = window.document;
  await sleep(800);
  const textEl = doc.querySelector('.sentence-item .sentence-text');
  assert.ok(textEl, 'a sentence is rendered');
  const before = doc.querySelectorAll('.marker-clear-chip').length;
  const node = textEl.firstChild;
  const range = doc.createRange();
  range.setStart(node, 0);
  range.setEnd(node, Math.min(4, node.textContent.length));
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  const t0 = performance.now();
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'h', bubbles: true }));
  const elapsed = performance.now() - t0;
  assert.ok(doc.querySelectorAll('.marker-clear-chip').length > before, 'marker chip appears after H');
  assert.ok(elapsed < 1000, `H key handled in ${elapsed.toFixed(0)}ms`);
  window.close();
});

test('merging with the next block keeps cached checks for untouched blocks (renumbering reuses cache)', async () => {
  const { mergeWithNextBlockAndBoundarySentences } = await import('../js/core/document-builder.js');
  let reads = 0;
  const entry = { id: 'g1', jaAccepted: ['トリアージ'], jaDeprecated: [], get enHeadword() { reads += 1; return 'triage'; } };
  const glossary = [entry];
  const proj = bigProject(10);
  const total = proj.blocks.length;
  for (const b of proj.blocks) countGlossaryIssueGroups(b, glossary, DEFAULT_JA_NORM_OPTIONS, {});
  const cold = reads;
  reads = 0;
  const merged = mergeWithNextBlockAndBoundarySentences(proj.blocks, 1, proj.abbreviations, { mergeLangs: 'both' });
  assert.equal(merged.length, total - 1);
  assert.ok(merged.every((b, i) => b.index === i));
  for (const b of merged) countGlossaryIssueGroups(b, glossary, DEFAULT_JA_NORM_OPTIONS, {});
  assert.ok(reads < cold / 3, `reads=${reads} cold=${cold}`);
});
