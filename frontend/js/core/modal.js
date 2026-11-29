/* ==========================================================================
   Bonsole · Modal genérico
   ========================================================================== */
import { $ } from './dom.js';

/**
 * Abre un modal con el HTML indicado.
 * @param {string} html
 * @param {{ wide?: boolean }} [opts]
 * @returns {HTMLElement | null} el nodo `.modal`
 */
export function openModal(html, { wide = false } = {}) {
  const root = $('#modal-root');
  if (!root) return null;
  root.innerHTML = `<div class="modal-overlay"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
  root.querySelector('.modal-overlay').addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-overlay')) closeModal();
  });
  return root.querySelector('.modal');
}

export function closeModal() {
  const root = $('#modal-root');
  if (root) root.innerHTML = '';
}
