/* ==========================================================================
   Bonsole · Router SPA (enrutado por hash)
   ========================================================================== */
import { $, mount, beginNav } from './dom.js';
import { esc } from './format.js';
import { closeDrawer } from './drawer.js';
import { closeModal } from './modal.js';
import { viewHome } from '../views/home.js';
import { viewCatalog } from '../views/catalog.js';
import { viewProduct } from '../views/product.js';
import { viewLogin, viewRegister, viewForgotPassword, viewResetPassword } from '../views/auth.js';
import { viewCart } from '../views/cart.js';
import { viewCheckout } from '../views/checkout.js';
import { viewOrders, viewOrder } from '../views/orders.js';
import { viewAccount } from '../views/account.js';
import { viewShipping, viewContact, viewNotFound } from '../views/static.js';
import { viewAdminHome } from '../views/admin/home.js';
import { viewAdminProducts } from '../views/admin/products.js';
import { viewAdminOrders } from '../views/admin/orders.js';
import { viewAdminUsers, viewAdminUserDetail } from '../views/admin/users.js';
import { viewAdminParameters } from '../views/admin/parameters.js';
import { viewAdminApiDocs } from '../views/admin/api-docs.js';

/** Tabla de rutas: [expresión, manejador(params, match)]. */
const routes = [
  [/^\/?$/, () => viewHome()],
  [/^\/tienda$/, (q) => viewCatalog(q)],
  [/^\/producto\/(.+)$/, (q, m) => viewProduct(decodeURIComponent(m[1]))],
  [/^\/login$/, () => viewLogin()],
  [/^\/registro$/, () => viewRegister()],
  [/^\/olvide-password$/, () => viewForgotPassword()],
  [/^\/reset-password$/, (q) => viewResetPassword(q)],
  [/^\/carrito$/, () => viewCart()],
  [/^\/checkout$/, () => viewCheckout()],
  [/^\/pedidos$/, () => viewOrders()],
  [/^\/pedido\/(.+)$/, (q, m) => viewOrder(q, m)],
  [/^\/cuenta$/, () => viewAccount()],
  [/^\/admin$/, () => viewAdminHome()],
  [/^\/admin\/productos$/, () => viewAdminProducts()],
  [/^\/admin\/pedidos$/, () => viewAdminOrders()],
  [/^\/admin\/usuarios$/, () => viewAdminUsers()],
  [/^\/admin\/usuarios\/(.+)$/, (q, m) => viewAdminUserDetail(decodeURIComponent(m[1]))],
  [/^\/admin\/parametros$/, () => viewAdminParameters()],
  [/^\/admin\/api$/, () => viewAdminApiDocs()],
  [/^\/envios$/, () => viewShipping()],
  [/^\/contacto$/, () => viewContact()],
];

/** Marca el enlace activo en la navegación principal. */
function highlightNav() {
  const path = location.hash.slice(1).split('?')[0];
  $('#main-nav')
    ?.querySelectorAll('a')
    .forEach((a) => {
      const href = a.getAttribute('href').slice(1).split('?')[0];
      a.classList.toggle('active', href === path && (a.dataset.nav !== 'cat' || href !== '/'));
    });
}

/**
 * Inicializa el router. Devuelve la función `router()` para el primer render.
 * @returns {() => Promise<void>}
 */
export function initRouter() {
  async function router() {
    // Nueva navegación: invalida cualquier render asíncrono pendiente.
    const navToken = beginNav();

    // Cierra cualquier overlay abierto antes de pintar la nueva vista,
    // para que no capture clics ni quede "colgado" al cambiar de ruta.
    closeDrawer();
    closeModal();
    document.getElementById('mobile-nav')?.setAttribute('hidden', '');

    const raw = location.hash.slice(1) || '/';
    const [path, query = ''] = raw.split('?');
    const params = Object.fromEntries(new URLSearchParams(query));

    let matched = false;
    for (const [re, handler] of routes) {
      const m = path.match(re);
      if (!m) continue;
      matched = true;
      try {
        await handler(params, m);
      } catch (e) {
        mount(
          `<div class="container page"><div class="cart-empty"><h2>Algo ha ido mal</h2><p class="muted">${esc(e.message || 'Error')}</p><a class="btn" href="#/">Volver al inicio</a></div></div>`,
          undefined,
          navToken
        );
        if (!e.status) console.error(e);
      }
      break;
    }

    if (!matched) viewNotFound(navToken);
    highlightNav();
    window.scrollTo(0, 0);
  }

  window.addEventListener('hashchange', router);
  return router;
}
