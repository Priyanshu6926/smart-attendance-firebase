// ============================================================
// js/utils.js  –  Shared UI & Utility Functions
// ============================================================

/**
 * Escapes HTML characters in a string to prevent XSS.
 * @param {any} str
 * @returns {string}
 */
export function escHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Formats YYYY-MM-DD string to localized display string.
 * @param {string} dateStr
 * @returns {string}
 */
export function formatDateDisplay(dateStr) {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('en-IN', {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } catch (e) {
    return dateStr;
  }
}

/**
 * Formats Timestamp or Date object to string.
 * @param {any} ts
 * @returns {string}
 */
export function formatTimestamp(ts) {
  if (!ts) return '—';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' });
}

/**
 * Today's date string in YYYY-MM-DD format.
 * @returns {string}
 */
export function todayString() {
  return new Date().toLocaleDateString('en-CA');
}

/**
 * Renders an inline alert box into a target container element.
 * @param {HTMLElement} el
 * @param {string} msg
 * @param {'success'|'error'|'info'|'warning'} type
 * @param {number} timeoutMs
 */
export function showAlert(el, msg, type = 'info', timeoutMs = 5000) {
  if (!el) return;
  const icons = { success: '✅', error: '⚠️', info: 'ℹ️', warning: '⚠️' };
  el.innerHTML = `<div class="alert alert-${type}">${icons[type] || ''} ${msg}</div>`;
  if (timeoutMs > 0) {
    setTimeout(() => {
      if (el && el.innerHTML.includes(msg)) el.innerHTML = '';
    }, timeoutMs);
  }
}

/**
 * Clears an element's inner HTML.
 * @param {HTMLElement} el
 */
export function clearAlert(el) {
  if (el) el.innerHTML = '';
}

/**
 * Escapes values for CSV output.
 * @param {any} val
 * @returns {string}
 */
export function csvEsc(val) {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
