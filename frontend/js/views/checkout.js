/* ==========================================================================
   Bonsole · Vista: Checkout (finalizar compra)
   Flujo de pago agnóstico: si hay pasarela (Stripe) redirige al pago online;
   si no, registra el pedido con pago pendiente (contra reembolso/transferencia).
   ========================================================================== */
import { api, Auth } from '../api.js';
import { $, mount, activeNav } from '../core/dom.js';
import { esc, imgPos, money } from '../core/format.js';
import { State } from '../core/state.js';
import { EVENTS } from '../core/config.js';
import { bus } from '../core/bus.js';
import { toast } from '../core/toast.js';
import { loadCart, syncLocalCart } from '../services/cart.js';

/** Última config de pagos consultada (se cachea durante la sesión). */
let payConfig = null;

async function getPayConfig() {
  if (payConfig) return payConfig;
  try {
    payConfig = await api.paymentsConfig();
  } catch {
    payConfig = { provider: 'manual', enabled: true, online: false };
  }
  return payConfig;
}

/** Texto del método de pago para mostrar al cliente. */
function paymentHint(cfg) {
  if (cfg && cfg.online) {
    return `Pago seguro con tarjeta (${cfg.mode === 'test' ? 'modo prueba' : 'Stripe'}).`;
  }
  return 'Pago contra reembolso o transferencia bancaria. Te confirmaremos el pedido por email.';
}

export function renderCheckoutSummary() {
  const box = $('#checkout-summary');
  if (!box || !State.cart) return;
  const c = State.cart;
  const lines = c.items
    .map(
      (i) => `<div class="mini-line"><img src="${esc(i.product.image)}" alt=""${imgPos(i.product)}><div><div class="small">${esc(i.product.name)}</div></div><div class="small">${money(i.product.price * i.quantity)}</div></div>`
    )
    .join('');
  box.innerHTML = `<h3>Tu pedido</h3>${lines}
    <div class="summary-line" style="margin-top:.6rem"><span>Subtotal</span><span>${money(c.subtotal)}</span></div>
    <div class="summary-line"><span>Envío</span><span>${c.shipping === 0 ? 'Gratis' : money(c.shipping)}</span></div>
    <div class="summary-line total"><span>Total</span><span>${money(c.total)}</span></div>`;
  const t = $('#checkout-total');
  if (t) t.textContent = money(c.total);
}

export async function viewCheckout() {
  const navToken = activeNav();
  if (!Auth.isAuth) {
    toast('Inicia sesión para tramitar tu pedido', 'err');
    location.hash = '#/login';
    return;
  }

  // Refresca el carrito desde el servidor (y fusiona cualquier carrito local
  // pendiente) para no mostrar nunca un carrito desincronizado.
  await syncLocalCart();
  if (!State.cart || !State.cart.items.length) {
    toast('Tu carrito está vacío', 'err');
    location.hash = '#/tienda';
    return;
  }

  const u = Auth.user || {};
  const cfg = await getPayConfig();

  mount(
    `<div class="container page">
      <h1 class="page-title">Finalizar compra</h1>
      <div class="checkout-layout">
        <div class="card">
          <h3>Datos de envío</h3>
          <div id="checkout-error"></div>
          <form id="checkout-form">
            <div class="grid-2">
              <div class="field"><label>Nombre completo</label><input class="input" name="full_name" required value="${esc(u.full_name || '')}" autocomplete="name"></div>
              <div class="field"><label>Email</label><input class="input" type="email" name="email" required value="${esc(u.email || '')}" autocomplete="email"></div>
            </div>
            <div class="grid-2">
              <div class="field"><label>Teléfono</label><input class="input" name="phone" placeholder="600 000 000" autocomplete="tel"></div>
              <div class="field"><label>Código postal</label><input class="input" name="postal_code" required placeholder="28001" autocomplete="postal-code"></div>
            </div>
            <div class="field"><label>Dirección</label><input class="input" name="address" required placeholder="Calle, número, piso" autocomplete="street-address"></div>
            <div class="grid-2">
              <div class="field"><label>Ciudad</label><input class="input" name="city" required placeholder="Madrid" autocomplete="address-level2"></div>
              <div class="field"><label>País</label><input class="input" name="country" value="España" autocomplete="country-name"></div>
            </div>
            <div class="field"><label>Notas (opcional)</label><textarea class="input" name="notes" rows="2"></textarea></div>
            <p class="muted small">${esc(paymentHint(cfg))}</p>
            <button class="btn btn-block" type="submit">${cfg.online ? 'Pagar' : 'Confirmar pedido'} · <span id="checkout-total"></span></button>
          </form>
        </div>
        <aside class="card" id="checkout-summary"></aside>
      </div>
    </div>`,
    () => {
      renderCheckoutSummary();
      $('#checkout-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const btn = e.target.querySelector('button');
        btn.disabled = true;
        try {
          const res = await api.checkoutSession(Object.fromEntries(fd.entries()));
          // Con pasarela online: redirige a la página de pago segura.
          if (res.redirect_url) {
            window.location.href = res.redirect_url;
            return;
          }
          // Modo manual: pedido registrado, mostramos confirmación.
          await loadCart();
          toast(`Pedido ${res.order_number || '#' + res.order_id} confirmado 🎉`, 'ok');
          location.hash = '#/pedido/' + res.order_id;
        } catch (err) {
          // Si el carrito del servidor cambió (p. ej. se vació o caducó), resincroniza y avisa.
          await syncLocalCart();
          renderCheckoutSummary();
          $('#checkout-error').innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
          if (!State.cart || !State.cart.items.length) {
            toast('Tu carrito ya no está disponible. Vuelve a añadir productos.', 'err');
            location.hash = '#/tienda';
            return;
          }
          btn.disabled = false;
        }
      });
    },
    navToken
  );
}

// Refresca el resumen si el carrito cambia mientras el checkout está abierto.
bus.on(EVENTS.CART_UPDATED, () => {
  if (location.hash.startsWith('#/checkout')) renderCheckoutSummary();
});
