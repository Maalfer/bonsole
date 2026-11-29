/* ==========================================================================
   Bonsole · Vista: Carrito
   ========================================================================== */
import { $, mount } from '../core/dom.js';
import { esc, posCss, money } from '../core/format.js';
import { State } from '../core/state.js';
import { FREE_SHIPPING, EVENTS } from '../core/config.js';
import { bus } from '../core/bus.js';
import { clearCart } from '../services/cart.js';

function cartPageHTML() {
  const cart = State.cart;
  if (!cart || !cart.items.length) {
    return `<div class="container page"><div class="cart-empty"><p style="font-size:3rem;margin:0">🛍️</p><h2>Tu carrito está vacío</h2><p class="muted">Aún no has añadido ningún bolso.</p><a class="btn btn-gold" href="#/tienda">Ir a la tienda</a></div></div>`;
  }

  const lines = cart.items
    .map(
      (i) => `
      <div class="mini-line" style="grid-template-columns:72px 1fr auto">
        <img src="${esc(i.product.image)}" alt="${esc(i.product.name)}" style="width:72px;height:88px;object-fit:cover;${posCss(i.product)}">
        <div>
          <div style="font-family:var(--serif);font-size:1.05rem"><a href="#/producto/${esc(i.product.slug)}">${esc(i.product.name)}</a></div>
          <div class="muted small">${money(i.product.price)} · ${esc(i.product.category)}</div>
        </div>
        <div style="text-align:right">
          <div class="price">${money(i.product.price * i.quantity)}</div>
          <button class="cl-remove" data-remove="${i.id}">Quitar</button>
        </div>
      </div>`
    )
    .join('');

  const freeMsg =
    cart.subtotal >= FREE_SHIPPING
      ? `<div class="free-ship-note">🎉 ¡Envío gratis incluido!</div>`
      : `<div class="free-ship-note" style="background:#fbf3e6;color:#8a6d1b">Añade ${money(FREE_SHIPPING - cart.subtotal)} más para conseguir envío gratis.</div>`;

  return `<div class="container page">
    <h1 class="page-title">Tu carrito</h1>
    <div class="checkout-layout">
      <div class="card">${lines}<button class="btn btn-ghost btn-sm" id="clear-cart" style="margin-top:1rem">Vaciar carrito</button></div>
      <aside class="card">
        ${freeMsg}
        <h3>Resumen</h3>
        <div class="summary-line"><span>Subtotal</span><span>${money(cart.subtotal)}</span></div>
        <div class="summary-line"><span>Envío</span><span>${cart.shipping === 0 ? 'Gratis' : money(cart.shipping)}</span></div>
        <div class="summary-line total"><span>Total</span><span>${money(cart.total)}</span></div>
        <a class="btn btn-block" href="#/checkout" style="margin-top:1rem">Tramitar pedido</a>
        <a class="btn btn-outline btn-block" href="#/tienda" style="margin-top:.5rem">Seguir comprando</a>
      </aside>
    </div>
  </div>`;
}

function bindCartPage() {
  $('#clear-cart')?.addEventListener('click', clearCart);
}

/** Repinta la página del carrito (tras cambios de cantidad). */
export function renderCartPage() {
  if (!location.hash.startsWith('#/carrito')) return;
  mount(cartPageHTML(), bindCartPage);
}

export function viewCart() {
  mount(cartPageHTML(), bindCartPage);
}

// Refresca la vista si el carrito cambia mientras está abierta.
bus.on(EVENTS.CART_UPDATED, renderCartPage);
