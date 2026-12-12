/**
 * Narrow-screen behavior of the app shell (width <= NARROW_MAX_PX):
 * - the sidebar becomes a drawer: closed at start, opened with 目次切替, closed by the
 *   backdrop or after jumping to a block;
 * - the header menu collapses behind a 「メニュー」 button (width <= MENU_MAX_PX).
 * Breakpoints match the @media rules in styles/app.css.
 */

import { el } from './render-helpers.js';

export const NARROW_MAX_PX = 960; // same as the existing single-column @media rule
export const MENU_MAX_PX = 1280; // below this the six header links no longer fit beside the document selector

function matches(maxPx) {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(`(max-width: ${maxPx}px)`).matches
    : false;
}

/**
 * @returns {{ sync: (state: { sidebarOpen: boolean }) => void }}
 */
export function setupNarrowSidebar({ store, workspaceBody, sidebarList }) {
  if (matches(NARROW_MAX_PX) && store.state.sidebarOpen) {
    store.toggleSidebar();
  }
  const backdrop = el('div', {
    className: 'sidebar-backdrop',
    'aria-hidden': 'true',
    onClick: () => {
      if (store.state.sidebarOpen) store.toggleSidebar();
    },
  });
  workspaceBody.appendChild(backdrop);
  sidebarList.addEventListener('click', (e) => {
    const item = e.target instanceof Element ? e.target.closest('.sidebar-block-item') : null;
    if (item && matches(NARROW_MAX_PX) && store.state.sidebarOpen) store.toggleSidebar();
  });
  return {
    sync(state) {
      workspaceBody.classList.toggle('is-sidebar-open', Boolean(state.sidebarOpen));
    },
  };
}

/** Adds the 「メニュー」 toggle in front of the header nav. */
export function attachHeaderMenu(navEl) {
  const btn = el('button', {
    type: 'button',
    className: 'btn btn-sm header-menu-toggle',
    textContent: 'メニュー ▾',
    'aria-expanded': 'false',
    'aria-label': '主要メニューを開く',
  });
  const setOpen = (open) => {
    // Drop the menu down right under the button (CSSOM assignment, allowed under P5).
    if (open) navEl.style.left = `${btn.offsetLeft}px`;
    navEl.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
  };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(!navEl.classList.contains('is-open'));
  });
  navEl.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('.nav-action-btn')) setOpen(false);
  });
  document.addEventListener('click', (e) => {
    if (navEl.classList.contains('is-open') && e.target instanceof Node && !navEl.contains(e.target)) setOpen(false);
  });
  navEl.before(btn);
  return btn;
}
