/**
 * Confirmation dialog for destructive actions (delete a document, clear the glossary, ...).
 *
 * Self-contained: it renders its own overlay on top of any open modal and does not
 * touch store.activeModal, so it can be used from inside other dialogs.
 * CSP-safe (P5): built with el(), no inline styles or handlers.
 */

import { uniqueId } from './dialog-a11y.js';
import { el } from './render-helpers.js';

/**
 * @param {{
 *   title: string,
 *   message: string,
 *   confirmLabel?: string,
 *   cancelLabel?: string,
 *   backupLabel?: string | null,   // when set, shows a checkbox (checked by default)
 *   doc?: Document,
 * }} options
 * @returns {Promise<{ confirmed: boolean, backup: boolean }>}
 */
export function openConfirmDialog({
  title,
  message,
  confirmLabel = '削除する',
  cancelLabel = 'キャンセル',
  backupLabel = null,
  doc = document,
}) {
  return new Promise((resolve) => {
    const previousFocus = doc.activeElement;
    let done = false;

    const backupCheck = backupLabel
      ? el('input', { type: 'checkbox', checked: true, 'data-confirm-backup': 'true' })
      : null;

    const finish = (confirmed) => {
      if (done) return;
      done = true;
      backdrop.remove();
      if (previousFocus && typeof previousFocus.focus === 'function' && previousFocus.isConnected) {
        previousFocus.focus();
      }
      resolve({ confirmed, backup: Boolean(confirmed && backupCheck && backupCheck.checked) });
    };

    const cancelBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm',
      textContent: cancelLabel,
      'data-confirm-cancel': 'true',
      onClick: () => finish(false),
    });
    const confirmBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm btn-danger',
      textContent: confirmLabel,
      'data-confirm-ok': 'true',
      onClick: () => finish(true),
    });

    const titleId = uniqueId('confirm-title');
    const messageId = uniqueId('confirm-message');
    const dialog = el(
      'div',
      {
        className: 'modal-dialog is-confirm',
        role: 'alertdialog',
        'aria-modal': 'true',
        'aria-labelledby': titleId,
        'aria-describedby': messageId,
      },
      [
        el('div', { className: 'modal-header' }, [el('h2', { id: titleId, textContent: title })]),
        el('div', { className: 'modal-body' }, [
          el('p', { className: 'confirm-message', id: messageId, textContent: message }),
          backupCheck
            ? el('label', { className: 'confirm-backup' }, [backupCheck, doc.createTextNode(` ${backupLabel}`)])
            : null,
        ]),
        el('div', { className: 'modal-footer' }, [cancelBtn, confirmBtn]),
      ],
    );

    const backdrop = el('div', { className: 'modal-backdrop is-confirm-layer' }, [dialog]);

    // Keep keys inside the dialog: Escape cancels, and global shortcuts (v, j, ...) or the
    // outer modal's Escape handler must not react while the dialog is open.
    backdrop.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      } else if (e.key === 'Tab') {
        const focusables = [backupCheck, cancelBtn, confirmBtn].filter(Boolean);
        const idx = focusables.indexOf(doc.activeElement);
        const next = e.shiftKey ? idx - 1 : idx + 1;
        e.preventDefault();
        focusables[(next + focusables.length) % focusables.length].focus();
      }
    });
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) finish(false);
    });

    doc.body.appendChild(backdrop);
    // Safe default: focus "cancel" so an accidental Enter does not delete.
    cancelBtn.focus();
  });
}
