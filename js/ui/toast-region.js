/**
 * Toast rendering. Info toasts disappear by themselves (store.showToast); error toasts
 * stay until closed, carry role="alert", and have a 閉じる button, so an error is not
 * missed by someone who looks away (or by a script that reads the page a moment later).
 * CSP-safe (P5): el() only.
 */

import { el } from './render-helpers.js';

/**
 * @param {HTMLElement} region
 * @param {Array<{ id: string, message: string, isError: boolean }>} toastQueue
 * @param {(toastId: string) => void} onDismiss
 */
export function renderToasts(region, toastQueue, onDismiss) {
  region.textContent = '';
  for (const toast of toastQueue) {
    region.appendChild(
      el(
        'div',
        {
          className: `toast${toast.isError ? ' is-error' : ''}`,
          role: toast.isError ? 'alert' : null,
        },
        [
          el('span', { textContent: toast.message }),
          toast.isError
            ? el('button', {
                type: 'button',
                className: 'toast-close',
                textContent: '閉じる',
                'aria-label': 'このエラー表示を閉じる',
                onClick: () => onDismiss(toast.id),
              })
            : null,
        ],
      ),
    );
  }
}
