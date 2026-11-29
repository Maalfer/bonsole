/* ==========================================================================
   Bonsole · Cajón lateral del carrito
   ========================================================================== */
import { $ } from './dom.js';
import { esc, imgPos, money } from './format.js';
import { State } from './state.js';

/** Pinta el contenido del cajón a partir del carrito actual. */
export function renderDrawer() {
  const body = $('#drawer-body');
  const cart = State.cart;
  if (!body) return;

  if (!cart || !cart.items.length) {
    body.innerHTML = `<div class="cart-empty"><p style="font-size:2.4rem;margin:0">🛍️</p><h3>Tu carrito está vacío</h3><p class="muted">Descubre nuestros bolsos artesanales.</p><a class="btn btn-gold" href="#/tienda" data-close-drawer>Ver la tienda</a></div>`;
    return;
  }

  const lines = cart.items
    .map(
      (i) => `
      <div class="cart-line">
        <img src="${esc(i.product.image)}" alt="${esc(i.product.name)}"${imgPos(i.product)}>
        <div>
          <div class="cl-name"><a href="#/producto/${esc(i.product.slug)}" data-close-drawer>${esc(i.product.name)}</a></div>
          <div class="muted small">${money(i.product.price)}</div>
        </div>
        <div style="text-align:right">
          <div class="cl-price">${money(i.product.price * i.quantity)}</div>
          <button class="cl-remove" data-remove="${i.id}">Quitar</button>
        </div>
      </div>`
    )
    .join('');

  const freeMsg =
    cart.shipping === 0 && cart.subtotal > 0
      ? `<div class="free-ship-note">🎉 ¡Envío gratis conseguido!</div>`
      : cart.subtotal > 0
        ? `<div class="free-ship-note" style="background:#fbf3e6;color:#8a6d1b">Te faltan ${money(cart.free_shipping_threshold - cart.subtotal)} para el envío gratis.</div>`
        : '';

  body.innerHTML = `${lines}
    <div class="drawer-foot" style="margin:1.2rem -1.4rem -1.2rem">
      ${freeMsg}
      <div class="totals">
        <div class="row"><span>Subtotal</span><span>${money(cart.subtotal)}</span></div>
        <div class="row"><span>Envío</span><span>${cart.shipping === 0 ? 'Gratis' : money(cart.shipping)}</span></div>
        <div class="row total"><span>Total</span><span>${money(cart.total)}</span></div>
      </div>
      <a class="btn btn-block" href="#/checkout" data-close-drawer>Finalizar compra</a>
      <a class="btn btn-outline btn-block" href="#/carrito" data-close-drawer style="margin-top:.5rem">Ver carrito</a>
    </div>`;
}

export function openDrawer() {
  const drawer = $('#cart-drawer');
  const overlay = $('#drawer-overlay');
  if (!drawer || !overlay) return;
  renderDrawer();
  drawer.hidden = false;
  overlay.hidden = false;
  requestAnimationFrame(() => {
    drawer.classList.add('open');
    overlay.classList.add('open');
  });
}

export function closeDrawer() {
  const drawer = $('#cart-drawer');
  const overlay = $('#drawer-overlay');
  if (!drawer || !overlay) return;
  drawer.classList.remove('open');
  overlay.classList.remove('open');
  setTimeout(() => {
    drawer.hidden = true;
    overlay.hidden = true;
  }, 300);
}

export function initDrawer() {
  $('#cart-btn')?.addEventListener('click', openDrawer);
  $('#drawer-close')?.addEventListener('click', closeDrawer);
  $('#drawer-overlay')?.addEventListener('click', closeDrawer);
}
