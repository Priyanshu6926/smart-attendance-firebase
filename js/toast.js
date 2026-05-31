// ============================================================
// js/toast.js  –  Shared Toast Notification Utility
// Import this in any page: import { showToast } from './toast.js'
// ============================================================

/**
 * Show a toast notification.
 * @param {string} message  - Text to display
 * @param {'success'|'error'|'warning'|'info'} type
 * @param {number} duration - Auto-dismiss in ms (default 4000)
 */
export function showToast(message, type = 'info', duration = 4000) {
  const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };

  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <span class="toast-icon">${icons[type] || 'ℹ️'}</span>
    <span class="toast-msg">${message}</span>
    <button class="toast-close" aria-label="Close notification">✕</button>
    <div class="toast-progress" style="animation-duration:${duration}ms"></div>
  `;

  toast.querySelector('.toast-close').addEventListener('click', () => dismissToast(toast));
  container.appendChild(toast);

  setTimeout(() => dismissToast(toast), duration);
}

function dismissToast(toast) {
  if (!toast || !toast.parentElement) return;
  toast.classList.add('toast-hide');
  setTimeout(() => toast.remove(), 320);
}
