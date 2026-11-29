/* ==========================================================================
   Bonsole · Acciones globales (delegación de eventos de la interfaz)
   Gestiona los botones de añadir al carrito y el stepper de cantidades
   allí donde aparezcan (tarjetas, detalle, cajón, carrito).
   ========================================================================== */
import { State } from './state.js';
import { api, Auth } from '../api.js';
import { toast } from './toast.js';
import { closeDrawer } from './drawer.js';
import { logout } from '../views/account.js';
import { addToCart, changeQty } from '../services/cart.js';

export function initActions() {
  document.addEventListener('click', async (e) => {
    const t = e.target;

    if (t.closest('[data-close-drawer]')) closeDrawer();

    // Cerrar sesión (admin y cualquier botón [data-logout])
    if (t.closest('[data-logout]')) {
      e.preventDefault();
      logout();
      return;
    }

    // Añadir al carrito
    const add = t.closest('[data-add]');
    if (add) {
      e.preventDefault();
      const id = +add.dataset.add;

      let product = State.products.get(id);
      if (!product && Auth.isAuth) product = { id, name: 'Producto' };
      if (!product) {
        try {
          product = await api.product(id);
        } catch {
          /* producto no cacheado y sin conexión */
        }
      }
      try {
        await addToCart(product);
      } catch (err) {
        toast(err.message, 'err');
      }
      return;
    }

    // Eliminar
    const rem = t.closest('[data-remove]');
    if (rem) {
      changeQty(+rem.dataset.remove, 0);
      return;
    }
  });
}
