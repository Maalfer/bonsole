/* ==========================================================================
   Bonsole · Notificaciones tipo toast
   ========================================================================== */
import { $ } from './dom.js';
import { esc } from './format.js';

/**
 * Muestra una notificación temporal.
 * @param {string} msg
 * @param {'' | 'ok' | 'err'} [kind]
 */
export function toast(msg, kind = '') {
  const wrap = $('#toast-wrap');
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(msg)}</span>`;
  wrap.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }, 3200);
}
