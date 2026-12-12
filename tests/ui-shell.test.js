// jsdom tests for the 2026-12-12 UI changes: status toggle buttons and header menu.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mod = (f) => import(pathToFileURL(path.join(ROOT, 'js', 'ui', f)).href);

function setupDom() {
  const { window } = new JSDOM('<!doctype html><body></body>');
  for (const k of ['document', 'Node', 'Element']) {
    Object.defineProperty(globalThis, k, { value: window[k] ?? window.document, configurable: true, writable: true });
  }
  Object.defineProperty(globalThis, 'document', { value: window.document, configurable: true, writable: true });
  return window;
}

test('status buttons: one pressed button per state, human statuses only, source_changed as a badge', async () => {
  setupDom();
  const { renderStatusButtons, HUMAN_STATUSES } = await mod('status-buttons.js');
  const calls = [];
  const g = renderStatusButtons('read', (s) => calls.push(s));
  const btns = [...g.querySelectorAll('button')];
  assert.deepEqual(btns.map((b) => b.dataset.status), HUMAN_STATUSES);
  assert.deepEqual(btns.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.status), ['read']);
  assert.ok(btns.every((b) => /[○◐✓!] /.test(b.textContent)), 'state is shown by icon + text, not color alone');
  btns.find((b) => b.dataset.status === 'read').click();
  btns.find((b) => b.dataset.status === 'verified').click();
  assert.deepEqual(calls, ['verified'], 'pressing the active state does nothing; others set it');

  const changed = renderStatusButtons('source_changed', () => {});
  assert.ok(changed.querySelector('.status-badge').textContent.includes('変更あり'));
  assert.equal(changed.querySelector('button[data-status="source_changed"]'), null, 'no button sets the machine-detected state');
  assert.equal(changed.querySelectorAll('button[aria-pressed="true"]').length, 0);
});

test('header menu: toggle opens/closes, picking an item or clicking outside closes', async () => {
  const window = setupDom();
  const { attachHeaderMenu } = await mod('responsive-shell.js');
  const nav = window.document.createElement('nav');
  const item = window.document.createElement('button');
  item.className = 'nav-action-btn';
  nav.appendChild(item);
  window.document.body.appendChild(nav);
  const btn = attachHeaderMenu(nav);
  assert.equal(nav.previousElementSibling, btn);
  btn.click();
  assert.ok(nav.classList.contains('is-open'));
  assert.equal(btn.getAttribute('aria-expanded'), 'true');
  item.click();
  assert.ok(!nav.classList.contains('is-open'), 'closes after choosing an item');
  btn.click();
  window.document.body.click();
  assert.ok(!nav.classList.contains('is-open'), 'closes on outside click');
});
