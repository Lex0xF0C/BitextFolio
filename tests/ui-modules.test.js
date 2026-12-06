// jsdom tests for UI modules extracted from workspace.js (AGENTS.md section 5.3).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mod = (f) => import(pathToFileURL(path.join(ROOT, 'js', 'ui', f)).href);

function setupDom(html = '<!doctype html><body></body>') {
  const { window } = new JSDOM(html);
  for (const k of ['document', 'window', 'Node', 'Range']) {
    Object.defineProperty(globalThis, k, { value: k === 'window' ? window : window[k] ?? globalThis[k], configurable: true, writable: true });
  }
  Object.defineProperty(globalThis, 'document', { value: window.document, configurable: true, writable: true });
  return window;
}

test('quick-register bar: validation toast, Enter submits with parsed JA list, success callback, chips and Escape', async () => {
  const window = setupDom();
  const { renderQuickRegisterBar } = await mod('quick-register-bar.js');
  const calls = { toast: [], reg: [], closed: 0, done: [] };
  const q = { enText: 'triage', jaText: '', exactMatch: false, jaSuggestions: ['トリアージ', '選別'] };
  const bar = renderQuickRegisterBar(q, 'grp1', {
    registerTermPair: async (x) => { calls.reg.push(x); return true; },
    showToast: (m, err) => calls.toast.push([m, err]),
    onClose: () => { calls.closed += 1; },
    onRegistered: (ok) => calls.done.push(ok),
  });
  window.document.body.appendChild(bar);
  const [enIn, jaIn] = bar.querySelectorAll('input[type="text"]');
  assert.equal(jaIn.dataset.quickRegJa, 'grp1');
  const key = (el, k) => el.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true }));
  key(enIn, 'Enter'); // JA empty -> validation toast only
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls.reg.length, 0);
  assert.equal(calls.toast[0][1], true);
  bar.querySelector('.candidate-chip-btn').click(); // fills JA draft
  assert.equal(q.jaText, 'トリアージ');
  jaIn.value = 'トリアージ|選別、仕分け';
  key(jaIn, 'Enter');
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(calls.reg[0].jaAccepted, ['トリアージ', '選別', '仕分け']);
  assert.equal(calls.reg[0].enHeadword, 'triage');
  assert.equal(calls.reg[0].notes, '本文から登録');
  assert.deepEqual(calls.done, [true]);
  key(enIn, 'Escape');
  assert.equal(calls.closed, 1);
});

test('selection-utils: offsets within a sentence element, clamped when selection spills outside', async () => {
  const window = setupDom('<!doctype html><body><p id="o">before </p><div id="s">Hello <em>big</em> world</div></body>');
  const { getSelectionOffsetsInSentence, getSelectedTextInsideCell, clearBrowserSelection } = await mod('selection-utils.js');
  const s = window.document.getElementById('s');
  const sel = window.getSelection();
  assert.equal(getSelectionOffsetsInSentence(s), null); // no selection
  const r = window.document.createRange();
  r.setStart(s.firstChild, 2); // "llo "
  r.setEnd(s.querySelector('em').firstChild, 2); // "bi"
  sel.removeAllRanges(); sel.addRange(r);
  assert.deepEqual(getSelectionOffsetsInSentence(s), { start: 2, end: 8, text: 'llo bi' });
  assert.equal(getSelectedTextInsideCell(s, null).fromSelection, true);
  // selection starting before the element is clamped to start 0
  const r2 = window.document.createRange();
  r2.setStart(window.document.getElementById('o').firstChild, 0);
  r2.setEnd(s.firstChild, 5);
  sel.removeAllRanges(); sel.addRange(r2);
  assert.deepEqual(getSelectionOffsetsInSentence(s), { start: 0, end: 5, text: 'Hello' });
  clearBrowserSelection();
  assert.equal(sel.rangeCount, 0);
});
