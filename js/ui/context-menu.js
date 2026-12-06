/**
 * Floating context menu (DOM utility, holds no app state).
 * Extracted from workspace.js (AGENTS.md section 5.3 step 2); behavior unchanged.
 * CSP-safe (P5): builds DOM with el(); positions via CSSOM only.
 */

import { el } from './render-helpers.js';

/**
 * @param {{ ariaLabel: string }} opts
 * @returns {{ element: HTMLElement, show: (e: {clientX:number, clientY:number}, items: Node[]) => void, close: () => void }}
 */
export function createContextMenu({ ariaLabel }) {
  const element = el('div', {
    className: 'context-menu is-hidden',
    role: 'menu',
    'aria-label': ariaLabel,
  });

  function close() {
    element.classList.add('is-hidden');
    element.textContent = '';
  }

  function show(e, items) {
    element.textContent = '';
    for (const item of items) element.appendChild(item);
    element.classList.remove('is-hidden');

    const rect = element.getBoundingClientRect();
    const menuW = rect.width || 320;
    const menuH = rect.height || 280;
    const left = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 12));
    const top = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 12));
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
  }

  // Close when pressing outside the menu.
  document.addEventListener('mousedown', (e) => {
    if (!element.classList.contains('is-hidden') && !element.contains(e.target)) close();
  });

  return { element, show, close };
}
