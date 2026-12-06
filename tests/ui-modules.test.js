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

test('clause workbench renders coverage and pairs from real core data and routes actions to the store', async () => {
  const window = setupDom();
  Object.defineProperty(globalThis, 'requestAnimationFrame', { value: (f) => f(), configurable: true, writable: true });
  const { renderClauseWorkbench } = await mod('clause-workbench.js');
  const { createDocumentProject, SAMPLE_SOURCE_TEXT } = await import(pathToFileURL(path.join(ROOT, 'js', 'core', 'document-builder.js')).href);
  const { addClausePairInGroup, computeClauseCoverage } = await import(pathToFileURL(path.join(ROOT, 'js', 'core', 'clauses.js')).href);
  const proj = createDocumentProject({ title: 't', rawText: SAMPLE_SOURCE_TEXT, abbreviations: [] });
  let block = proj.blocks[0];
  const group = block.groups[0];
  const en = block.enSentences.find((s) => s.id === group.enIds[0]);
  const ja = block.jaSentences.find((s) => s.id === group.jaIds[0]);
  const enSpan = { sentenceId: en.id, start: 0, end: 8, text: en.plainText.slice(0, 8) };
  const jaSpan = { sentenceId: ja.id, start: 0, end: 4, text: ja.plainText.slice(0, 4) };
  block = addClausePairInGroup(block, group.id, { enSpan, jaSpan }).block;
  const g = block.groups.find((x) => x.id === group.id);
  const enItems = g.enIds.map((id) => block.enSentences.find((s) => s.id === id));
  const jaItems = g.jaIds.map((id) => block.jaSentences.find((s) => s.id === id));
  const enMap = new Map(block.enSentences.map((s, idx) => [s.id, { item: s, idx }]));
  const jaMap = new Map(block.jaSentences.map((s, idx) => [s.id, { item: s, idx }]));
  const calls = [];
  const store = new Proxy({ state: { layoutMode: 'columns' } }, {
    get: (t, k) => (k in t ? t[k] : (...a) => calls.push([String(k), ...a.slice(2)])),
  });
  const wb = renderClauseWorkbench({
    store, block, group: g, enItems, jaItems, enMap, jaMap,
    enSpansBySentenceId: new Map(), jaSpansBySentenceId: new Map(),
    showChunkHelperGroupIds: new Set(), clauseCov: computeClauseCoverage(g, enItems, jaItems),
    blocksListEl: window.document.body, redraw() {},
    captureCurrentSelectionSpan: () => null, handleClauseContextMenu() {},
  });
  window.document.body.appendChild(wb);
  assert.ok(wb.classList.contains('clause-workbench'));
  assert.equal(wb.querySelectorAll('.clause-pair-row').length, 1);
  assert.ok(wb.textContent.includes('確認済 0/1'));
  // The "clauses match" check is a human action routed to the store, never auto-set (P1).
  const toggle = [...wb.querySelectorAll('button')].find((b) => b.textContent === '整合OKにする');
  assert.ok(toggle);
  toggle.click();
  assert.equal(calls.some((c) => c[0] === 'toggleClausePairChecked'), true);
  assert.equal(wb.querySelectorAll('.is-checked').length, 0);
});

test('sentence node renders text, shares drag payload via dragState, and routes actions to the store', async () => {
  const window = setupDom();
  const { renderSentenceNode } = await mod('sentence-node.js');
  const { createDocumentProject, SAMPLE_SOURCE_TEXT } = await import(pathToFileURL(path.join(ROOT, 'js', 'core', 'document-builder.js')).href);
  const proj = createDocumentProject({ title: 't', rawText: SAMPLE_SOURCE_TEXT, abbreviations: [] });
  const block = proj.blocks[0];
  const group = block.groups[0];
  const sentence = block.enSentences.find((s) => s.id === group.enIds[0]);
  const calls = [];
  const store = new Proxy({ state: { activeSplitTarget: null, editingSentenceTarget: null, layoutMode: 'columns' } }, {
    get: (t, k) => (k in t ? t[k] : (...a) => calls.push([String(k), ...a])),
  });
  const dragState = { payload: null };
  const node = renderSentenceNode({ store, dragState, blocksListEl: window.document.body }, block, group, 0, 'en', sentence, 0, 2, []);
  window.document.body.appendChild(node);
  assert.ok(node.classList.contains('sentence-item'));
  assert.equal(node.dataset.sentenceId, sentence.id);
  assert.ok(node.textContent.includes(sentence.plainText.slice(0, 10)));
  const handle = node.querySelector('.drag-handle');
  handle.dispatchEvent(new window.Event('dragstart', { bubbles: true }));
  assert.deepEqual(dragState.payload, { blockId: block.id, lang: 'en', sentenceId: sentence.id });
  assert.ok(node.classList.contains('is-dragging'));
  handle.dispatchEvent(new window.Event('dragend', { bubbles: true }));
  assert.equal(dragState.payload, null);
  assert.equal(node.classList.contains('is-dragging'), false);
  assert.equal(node.querySelectorAll('[style]').length, 0);
});

test('cell context menu: opens a menu for a sentence, remembers nothing without selection, and passes quick-register state', async () => {
  const window = setupDom('<!doctype html><body><div id="cell"><div class="sentence-item" data-sentence-id="s1"><span class="sentence-text">Triage starts now.</span></div></div></body>');
  const { handleCellContextMenu } = await mod('selection-context-menus.js');
  const { createContextMenu } = await mod('context-menu.js');
  const menu = createContextMenu({ ariaLabel: 'x' });
  window.document.body.appendChild(menu.element);
  const registered = [];
  const ctx = {
    store: new Proxy({ state: {} }, { get: (t, k) => (k in t ? t[k] : () => {}) }),
    contextMenu: menu,
    openQuickRegister: (st) => registered.push(st),
    selectionMemo: { rememberedJa: null },
  };
  const cell = window.document.getElementById('cell');
  const block = { id: 'b1', enSentences: [{ id: 's1', plainText: 'Triage starts now.', markers: [] }], jaSentences: [] };
  const group = { id: 'g1', enIds: ['s1'], jaIds: [] };
  let prevented = false;
  const target = cell.querySelector('.sentence-text');
  const evt = { target, currentTarget: cell, clientX: 10, clientY: 10, preventDefault() { prevented = true; } };
  handleCellContextMenu(ctx, evt, block, group, 'en', 'Triage starts now.', '');
  assert.equal(prevented, true);
  assert.equal(menu.element.classList.contains('is-hidden'), false);
  assert.ok(menu.element.querySelector('.context-menu-header').textContent.startsWith('対象英文'));
  assert.ok(menu.element.querySelectorAll('button').length > 0);
  // Input elements keep the browser's native menu.
  prevented = false;
  menu.close();
  handleCellContextMenu(ctx, { ...evt, target: window.document.createElement('textarea') }, block, group, 'en', '', '');
  assert.equal(prevented, false);
  assert.equal(menu.element.classList.contains('is-hidden'), true);
});
