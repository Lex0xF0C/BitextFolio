// Shared jsdom boot for UI tests that load the real app (index.html + js/main.js).
// Not a test file itself (node --test runs tests/*.test.js only).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function waitFor(fn, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await sleep(20);
  }
  return false;
}

/**
 * Boots the app once per process (ES modules are cached, so one boot per test file).
 * @param {string} url
 */
export async function bootApp(url = 'http://localhost/') {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  const dom = new JSDOM(html, { url, pretendToBeVisual: true });
  const { window } = dom;
  const networkCalls = [];
  window.fetch = (...a) => {
    networkCalls.push(a);
    throw new Error('network forbidden');
  };
  for (const k of ['window', 'document', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'CSS', 'Node', 'Element', 'HTMLElement', 'KeyboardEvent', 'MouseEvent', 'Event', 'getComputedStyle', 'ResizeObserver', 'IntersectionObserver']) {
    if (window[k] !== undefined) {
      Object.defineProperty(globalThis, k, { value: window[k], configurable: true, writable: true });
    }
  }
  globalThis.window = window;
  globalThis.window.CSS ||= { escape: (s) => String(s) };
  globalThis.CSS ||= window.CSS;
  globalThis.ResizeObserver ||= class { observe() {} unobserve() {} disconnect() {} };
  Object.defineProperty(window.HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 800 });
  Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1200 });
  // jsdom has no scrolling: make the scroll calls no-ops instead of uncaught errors.
  window.Element.prototype.scrollTo ||= function scrollTo() {};
  window.Element.prototype.scrollIntoView ||= function scrollIntoView() {};

  await import(pathToFileURL(path.join(ROOT, 'js', 'main.js')).href);
  const app = window.document.getElementById('app');
  await waitFor(() => app.textContent.includes('確認済'), 3000);
  await sleep(300);
  const key = (init, target = window.document) =>
    target.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, ...init }));
  const buttonByText = (text, root = window.document) =>
    [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
  return { window, app, networkCalls, key, buttonByText };
}
