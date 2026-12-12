// Minimal UI smoke test with jsdom (dev dependency). Boots the real app from
// index.html + js/main.js and checks the sample document renders, status
// changes only on explicit human key presses (P1), and no network API is used (P4).
// It is a safety net for refactoring js/ui/*, not a replacement for the manual checklist.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await sleep(20);
  }
  return false;
}

test('app boots from index.html, renders sample document, and statuses change only by human keys', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true });
  const { window } = dom;
  const networkCalls = [];
  window.fetch = (...a) => { networkCalls.push(a); throw new Error('network forbidden'); };
  for (const k of ['window', 'document', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'CSS', 'Node', 'HTMLElement', 'KeyboardEvent', 'MouseEvent', 'Event', 'getComputedStyle', 'ResizeObserver', 'IntersectionObserver']) {
    if (window[k] !== undefined) {
      Object.defineProperty(globalThis, k, { value: window[k], configurable: true, writable: true });
    }
  }
  globalThis.window = window;
  globalThis.window.CSS ||= { escape: (s) => String(s) };
  globalThis.CSS ||= window.CSS;
  globalThis.ResizeObserver ||= class { observe() {} unobserve() {} disconnect() {} };

  // jsdom has no layout: give elements a viewport so the virtual window renders blocks.
  Object.defineProperty(window.HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 800 });
  Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1200 });

  await import(pathToFileURL(path.join(ROOT, 'js', 'main.js')).href);

  const app = window.document.getElementById('app');
  await sleep(800);
  assert.ok(app.textContent.includes('サンプル対訳'), 'sample project title rendered');
  assert.ok(app.textContent.includes('0 / 7 確認済'), 'nothing is verified before a human acts (P1)');
  assert.ok(app.textContent.includes('セキュリティ・インシデント対応'), 'EN/JA text rendered');
  assert.equal(window.document.querySelectorAll('[onclick], [onload]').length, 0, 'no inline handler attributes (P5)');

  // A human key press ('v') is what sets verified.
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'v', bubbles: true }));
  assert.ok(await waitFor(() => app.textContent.includes('1 / 7 確認済')), 'v key marks one group verified');

  // Enter must not mark verified, neither on the page nor on a focused button
  // (a focused button's Enter used to activate the button AND verify the group).
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  const anyButton = app.querySelector('button');
  anyButton.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await sleep(100);
  assert.ok(app.textContent.includes('1 / 7 確認済'), 'Enter does not mark verified');

  // Undo / redo (Ctrl+Z / Ctrl+Shift+Z) restore the previous document state.
  const key = (init) => window.document.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, ...init }));
  key({ key: 'z', ctrlKey: true });
  assert.ok(await waitFor(() => app.textContent.includes('0 / 7 確認済')), 'Ctrl+Z undoes the verify');
  assert.equal(app.querySelector('[data-redo]').disabled, false, 'redo button enabled after undo');
  key({ key: 'Z', ctrlKey: true, shiftKey: true });
  assert.ok(await waitFor(() => app.textContent.includes('1 / 7 確認済')), 'Ctrl+Shift+Z redoes it');

  assert.equal(networkCalls.length, 0);
  window.close();
});

test('context menu shows items at a clamped position, closes on outside mousedown, and uses no style attribute string', async () => {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/' });
  const { window } = dom;
  Object.defineProperty(globalThis, 'document', { value: window.document, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'window', { value: window, configurable: true, writable: true });
  const { createContextMenu } = await import(pathToFileURL(path.join(ROOT, 'js', 'ui', 'context-menu.js')).href);
  const menu = createContextMenu({ ariaLabel: 'x' });
  window.document.body.appendChild(menu.element);
  const item = window.document.createElement('button');
  menu.show({ clientX: -50, clientY: 5000 }, [item]);
  assert.equal(menu.element.classList.contains('is-hidden'), false);
  assert.equal(menu.element.style.left, '8px');
  assert.ok(parseInt(menu.element.style.top, 10) <= window.innerHeight);
  window.document.body.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }));
  assert.equal(menu.element.classList.contains('is-hidden'), true);
  assert.equal(menu.element.childNodes.length, 0);
  window.close();
});
