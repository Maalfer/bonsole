/* ==========================================================================
   Bonsole · Utilidades del DOM y render de vistas
   ========================================================================== */

/** Selector simple. */
export const $ = (sel, root = document) => root.querySelector(sel);

/** Selector múltiple (siempre devuelve un array). */
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** Contenedor principal de las vistas. */
export const app = document.getElementById('app');

/** Hooks que se ejecutan tras cada `mount` (p. ej. actualizar el header). */
const mountHooks = [];

export function onMount(fn) {
  mountHooks.push(fn);
}

/* --------------------------------------------------------------------------
   Token de navegación
   Evita que una vista asíncrona "lenta" pinten encima de la ruta actual:
   si el usuario navega mientras una vista espera datos, el render tardío se
   descarta. Cada vista captura `activeNav()` al empezar y lo pasa a `mount`.
   -------------------------------------------------------------------------- */
let _activeNav = null;

/** Abre una nueva navegación y devuelve su token. */
export function beginNav() {
  _activeNav = { id: (_activeNav?.id || 0) + 1 };
  return _activeNav;
}

/** Token de la navegación en curso. */
export function activeNav() {
  return _activeNav;
}

/**
 * Renderiza una vista en el contenedor principal.
 * @param {string} html
 * @param {() => void} [setup] callback para enlazar eventos tras pintar
 * @param {{id:number}} [navToken] si se indica y ya no es la ruta actual, se ignora
 */
export function mount(html, setup, navToken) {
  if (!app) return;
  if (navToken && navToken !== _activeNav) return; // vista obsoleta
  app.innerHTML = html;
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  if (setup) setup();
  mountHooks.forEach((fn) => fn());
}

/** Plantilla de carga (spinner). */
export const loading = () => '<div class="page-loading"><div class="spinner"></div></div>';
