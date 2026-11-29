/* ==========================================================================
   Bonsole · Servicio de carrito
   Carrito en servidor para usuarias autenticadas; localStorage para invitadas.
   Emite EVENTS.CART_UPDATED en cada mutación.
   ========================================================================== */
import { api, Auth } from '../api.js';
import { State } from '../core/state.js';
import { bus } from '../core/bus.js';
import { EVENTS, FREE_SHIPPING, SHIPPING_FLAT } from '../core/config.js';
import { toast } from '../core/toast.js';
import { openDrawer } from '../core/drawer.js';

const LocalCart = {
  read() {
    try {
      return JSON.parse(localStorage.getItem('bonsole_cart') || '[]');
    } catch {
      return [];
    }
  },
  write(items) {
    localStorage.setItem('bonsole_cart', JSON.stringify(items));
  },
  clear() {
    localStorage.removeItem('bonsole_cart');
  },
};

/** Construye un objeto de carrito con la misma forma que devuelve la API. */
export function localCartObject() {
  const raw = LocalCart.read();
  const items = raw.map((i) => ({
    id: i.product.id,
    product_id: i.product.id,
    quantity: 1,
    product: i.product,
  }));
  const subtotal = items.reduce((s, i) => s + i.product.price * i.quantity, 0);
  const count = items.reduce((s, i) => s + i.quantity, 0);
  const shipping = subtotal <= 0 || subtotal >= FREE_SHIPPING ? 0 : SHIPPING_FLAT;
  return {
    items,
    subtotal: +subtotal.toFixed(2),
    shipping: +shipping.toFixed(2),
    total: +(subtotal + shipping).toFixed(2),
    count,
    free_shipping_threshold: FREE_SHIPPING,
  };
}

function commit() {
  bus.emit(EVENTS.CART_UPDATED);
}

/** Carga el carrito (servidor o local) en el estado. */
export async function loadCart() {
  if (Auth.isAuth) {
    try {
      State.cart = await api.cart();
    } catch (e) {
      if (e.status === 401) {
        Auth.clear();
        bus.emit(EVENTS.AUTH_CHANGED);
        State.cart = localCartObject();
      } else {
        State.cart = localCartObject();
      }
    }
  } else {
    State.cart = localCartObject();
  }
  commit();
  return State.cart;
}

/**
 * Añade un producto al carrito.
 * @param {{id:number,name?:string}} product
 * @param {number} [qty]
 * @param {{ openDrawer?: boolean }} [opts]
 */
export async function addToCart(product, qty = 1, { openDrawer: showDrawer = true } = {}) {
  if (!product) return;
  if (Auth.isAuth) {
    State.cart = await api.cartAdd(product.id, 1);
  } else {
    const items = LocalCart.read();
    const found = items.find((i) => i.product.id === product.id);
    if (!found) items.push({ product, quantity: 1 });
    LocalCart.write(items);
    State.cart = localCartObject();
  }
  commit();
  toast(`${product.name || 'Producto'} añadido al carrito`, 'ok');
  if (showDrawer) openDrawer();
}

/**
 * Cambia la cantidad de una línea (qty<=0 la elimina).
 * @param {number} itemId id de la línea (servidor) o del producto (local)
 * @param {number} qty
 */
export async function changeQty(itemId, qty) {
  if (Auth.isAuth) {
    State.cart = qty <= 0 ? await api.cartRemove(itemId) : await api.cartUpdate(itemId, qty);
  } else {
    const items = LocalCart.read();
    const it = items.find((i) => i.product.id === itemId);
    if (it) {
      if (qty <= 0) {
        const next = items.filter((i) => i.product.id !== itemId);
        LocalCart.write(next);
      } else {
        it.quantity = qty;
        LocalCart.write(items);
      }
    }
    State.cart = localCartObject();
  }
  commit();
}

/** Vacía el carrito. */
export async function clearCart() {
  if (Auth.isAuth) State.cart = await api.cartClear();
  else {
    LocalCart.clear();
    State.cart = localCartObject();
  }
  commit();
}

/** Fusiona el carrito local con el del servidor tras iniciar sesión.
 * Idempotente y a prueba de llamadas concurrentes: consume el carrito local
 * una sola vez para no duplicar cantidades en el servidor. */
let syncing = null;
export function syncLocalCart() {
  if (syncing) return syncing;
  syncing = (async () => {
    const local = LocalCart.read();
    if (local.length && Auth.isAuth) {
      LocalCart.clear(); // se consume antes de la petición para evitar dobles fusiones
      try {
        State.cart = await api.cartSync(local.map((i) => ({ product_id: i.product.id, quantity: i.quantity })));
      } catch {
        LocalCart.write(local); // si falla, se conserva para reintentar
      }
    }
    await loadCart();
    syncing = null;
  })();
  return syncing;
}

/** Busca una línea del carrito por id de línea o de producto. */
export function findItem(id) {
  return State.cart ? State.cart.items.find((i) => i.id === id || i.product_id === id) : null;
}
