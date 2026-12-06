// Tests for the centralized machine-hint renderers (P1 / AGENTS.md section 4, P2 dismissal path).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function load() {
  const { window } = new JSDOM('<!doctype html><body></body>');
  Object.defineProperty(globalThis, 'document', { value: window.document, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'window', { value: window, configurable: true, writable: true });
  return import(pathToFileURL(path.join(ROOT, 'js', 'ui', 'machine-hints.js')).href);
}

const empty = { deprecatedUsed: [], fuzzyTypos: [], missingAccepted: [], matchedOk: [], dismissedFuzzyTypos: [] };

test('renderGlossaryStrip returns null when there is nothing to show', async () => {
  const { renderGlossaryStrip } = await load();
  assert.equal(renderGlossaryStrip(empty, { onDismiss() {}, onRestore() {} }), null);
});

test('glossary strip: machine matches use neutral info line (not human-verified look); typos can be dismissed and restored', async () => {
  const { renderGlossaryStrip } = await load();
  const dismissed = [];
  const restored = [];
  const check = {
    ...empty,
    matchedOk: [{ entry: { enHeadword: 'triage' }, matchedAccepted: ['トリアージ'] }],
    missingAccepted: [{ entry: { jaAccepted: ['脆弱性'] }, enHits: ['vulnerability'] }],
    fuzzyTypos: [{ hintId: 'h1', span: { text: 'トリアジ', diffSummary: '1文字脱落', term: 'トリアージ' }, entry: { enHeadword: 'triage' } }],
    dismissedFuzzyTypos: [{ hintId: 'h2' }, { hintId: 'h3' }],
  };
  const strip = renderGlossaryStrip(check, { onDismiss: (id) => dismissed.push(id), onRestore: (ids) => restored.push(ids) });
  const ok = strip.querySelector('.glossary-ok-line');
  assert.ok(ok.textContent.startsWith('ℹ 登録訳語を検出'));
  assert.equal(strip.querySelectorAll('.is-verified, [data-status="verified"]').length, 0);
  assert.ok(strip.querySelector('.glossary-warning-line').textContent.includes('未検出'));
  const buttons = [...strip.querySelectorAll('button')];
  buttons.find((b) => b.textContent === '許容・非表示').click();
  buttons.find((b) => b.textContent === '元に戻す').click();
  assert.deepEqual(dismissed, ['h1']);
  assert.deepEqual(restored, [['h2', 'h3']]);
  // §4: no bare conclusions like "OK" / "問題なし" in machine wording
  assert.ok(!/問題(あり|な)|正しい|\bOK\b/.test(strip.textContent));
});

test('hints strip: severity badges, dismissal and restore callbacks', async () => {
  const { renderHintsStrip } = await load();
  assert.equal(renderHintsStrip({ activeHints: [], dismissedList: [] }, { onDismiss() {}, onRestore() {} }), null);
  const calls = [];
  const strip = renderHintsStrip(
    {
      activeHints: [
        { id: 'a', severity: 'warning', title: '数値不一致の疑い', detail: '原文に 5 があります' },
        { id: 'b', severity: 'info', title: 'URL', detail: 'x' },
      ],
      dismissedList: [{ id: 'c' }],
    },
    { onDismiss: (id) => calls.push(['d', id]), onRestore: (ids) => calls.push(['r', ids]) },
  );
  assert.ok(strip.querySelector('.hint-badge-warn').textContent.startsWith('⚠'));
  assert.ok(strip.querySelector('.hint-badge-info').textContent.startsWith('ℹ'));
  [...strip.querySelectorAll('button')].forEach((b) => b.click());
  assert.deepEqual(calls, [['d', 'a'], ['d', 'b'], ['r', ['c']]]);
});
