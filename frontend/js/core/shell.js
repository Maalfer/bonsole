/* ==========================================================================
   Bonsole · "Shell" de la aplicación
   Enlaza los elementos estáticos de index.html: anuncios, menú móvil,
   buscador, newsletter, año del footer y atajos de teclado.
   ========================================================================== */
import { $ } from './dom.js';
import { debounce } from './format.js';
import { toast } from './toast.js';
import { closeModal } from './modal.js';
import { closeDrawer } from './drawer.js';
import { ANNOUNCE } from './config.js';

export function initShell() {
  const year = $('#year');
  if (year) year.textContent = new Date().getFullYear();

  const announce = $('#announce');
  if (announce) announce.textContent = ANNOUNCE;

  const mobileNav = $('#mobile-nav');
  $('#menu-btn')?.addEventListener('click', () => { if (mobileNav) mobileNav.hidden = false; });
  $('#mobile-close')?.addEventListener('click', () => { if (mobileNav) mobileNav.hidden = true; });
  mobileNav?.addEventListener('click', (e) => {
    if (e.target.tagName === 'A') mobileNav.hidden = true;
  });

  // Buscador
  const searchBar = $('#search-bar');
  const searchInput = $('#search-input');
  $('#search-btn')?.addEventListener('click', () => {
    if (!searchBar) return;
    searchBar.hidden = !searchBar.hidden;
    if (!searchBar.hidden) searchInput?.focus();
  });
  $('#search-close')?.addEventListener('click', () => { if (searchBar) searchBar.hidden = true; });
  searchInput?.addEventListener(
    'input',
    debounce((e) => {
      const q = e.target.value.trim();
      location.hash = q ? '#/tienda?q=' + encodeURIComponent(q) : '#/tienda';
    }, 450)
  );

  // Newsletter
  $('#newsletter-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    toast('¡Gracias! Te has suscrito a la newsletter', 'ok');
    e.target.reset();
  });

  // Escape cierra overlay/menú
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    closeModal();
    closeDrawer();
    if (mobileNav) mobileNav.hidden = true;
  });
}
