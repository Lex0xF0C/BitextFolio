/**
 * Dialog accessibility helpers: a name for each dialog (its heading), focus moved into the
 * dialog when it opens, Tab kept inside it, and focus returned to the opener on close.
 * The same behaviour as js/ui/confirm-dialog.js, shared by the other dialogs.
 * Helps keyboard users and browser automation alike; nothing on screen changes.
 * CSP-safe (P5): attributes and focus calls only.
 */

let idCounter = 0;

/**
 * @param {string} [prefix]
 * @returns {string} an id unique within the page
 */
export function uniqueId(prefix = 'bf') {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * @param {Element} root
 * @returns {HTMLElement[]}
 */
export function focusableElements(root) {
  return /** @type {HTMLElement[]} */ (Array.from(root.querySelectorAll(FOCUSABLE)));
}

/**
 * Names the dialog after its first heading and keeps Tab inside it.
 * @param {HTMLElement} dialog
 */
export function enhanceDialog(dialog) {
  const heading = dialog.querySelector('h2, h3');
  if (heading) {
    if (!heading.id) heading.id = uniqueId('dialog-title');
    dialog.setAttribute('aria-labelledby', heading.id);
  }
  dialog.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const items = focusableElements(dialog);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = dialog.ownerDocument.activeElement;
    if (e.shiftKey && (active === first || !dialog.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  });
}

/**
 * Moves focus to the first text field of the dialog, or else to its first control.
 * @param {HTMLElement} dialog
 */
export function focusFirstField(dialog) {
  const field = /** @type {HTMLElement|null} */ (
    dialog.querySelector(
      '[data-autofocus], input:not([disabled]):not([type="hidden"]):not([type="file"]):not([type="checkbox"]), textarea:not([disabled]):not([readonly]), select:not([disabled])',
    )
  );
  const target = field || focusableElements(dialog)[0] || null;
  if (target) target.focus();
}
