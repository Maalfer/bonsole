/* ==========================================================================
   Bonsole · Punto de entrada de la aplicación
   ========================================================================== */
import { initHeader } from './core/header.js';
import { initShell } from './core/shell.js';
import { initDrawer } from './core/drawer.js';
import { initActions } from './core/actions.js';
import { initRouter } from './core/router.js';
import { loadCart } from './services/cart.js';
import { registerPWA } from './pwa.js';

function ready(fn) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', fn, { once: true });
  } else {
    fn();
  }
}

ready(async () => {
  initHeader();
  initShell();
  initDrawer();
  initActions();

  registerPWA();

  const router = initRouter();
  await loadCart();
  router();
});
