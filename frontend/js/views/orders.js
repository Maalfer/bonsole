/* ==========================================================================
   Bonsole · Vista: Mis pedidos + detalle/confirmación de un pedido
   ========================================================================== */
import { api, Auth } from '../api.js';
import { mount, loading, activeNav } from '../core/dom.js';
import { esc, imgPos, money, fmtDate } from '../core/format.js';
import { PAYMENT_STATUS_LABELS } from '../core/config.js';
import { toast } from '../core/toast.js';

/** Devuelve el HTML de la píldora de estado de pago. */
function payPill(order) {
  const s = order.payment_status || 'pendiente';
  const label = PAYMENT_STATUS_LABELS[s] || s;
  const cls = ['pendiente', 'pagado'].includes(s) ? s : 'cancelado';
  return `<span class="status-pill ${cls}" title="Estado del pago">${esc(label)}</span>`;
}

export async function viewOrders() {
  const navToken = activeNav();
  if (!Auth.isAuth) {
    location.hash = '#/login';
    return;
  }
  mount(loading(), undefined, navToken);
  const orders = await api.myOrders();

  if (!orders.length) {
    mount(`<div class="container page"><h1 class="page-title">Mis pedidos</h1><div class="cart-empty"><h3>Todavía no tienes pedidos</h3><a class="btn" href="#/tienda">Empezar a comprar</a></div></div>`, undefined, navToken);
    return;
  }

  mount(`<div class="container page">
    <h1 class="page-title">Mis pedidos</h1>
    ${orders
      .map(
        (o) => `
      <div class="order-card">
        <div class="order-head">
          <div><strong>${esc(o.order_number || '#' + String(o.id).padStart(5, '0'))}</strong> · <span class="muted small">${fmtDate(o.created_at)}</span></div>
          <div class="order-status-cell"><span class="status-pill ${esc(o.status)}">${esc(o.status)}</span> ${payPill(o)}</div>
        </div>
        ${o.items.map((it) => `<div class="mini-line"><img src="${esc(it.image)}" alt=""${imgPos(it)}><div><div class="small">${esc(it.name)}</div><div class="muted small">x${it.quantity} · ${money(it.price)}</div></div><div class="small">${money(it.price * it.quantity)}</div></div>`).join('')}
        <div class="summary-line total"><span>Total</span><span>${money(o.total)}</span></div>
        <div class="muted small">Envío a: ${esc(o.full_name)}, ${esc(o.address)}, ${esc(o.city)} (${esc(o.postal_code)})</div>
        <div style="margin-top:.6rem"><a class="btn btn-ghost small" href="#/pedido/${o.id}">Ver detalle</a></div>
      </div>`
      )
      .join('')}
  </div>`, undefined, navToken);
}

export async function viewOrder(params, match) {
  const navToken = activeNav();
  if (!Auth.isAuth) {
    location.hash = '#/login';
    return;
  }
  const id = decodeURIComponent(match[1]);
  mount(loading(), undefined, navToken);
  let order;
  try {
    order = await api.order(id);
  } catch (err) {
    mount(`<div class="container page"><div class="cart-empty"><h2>Pedido no encontrado</h2><p class="muted">${esc(err.message)}</p><a class="btn" href="#/pedidos">Ver mis pedidos</a></div></div>`, undefined, navToken);
    return;
  }

  const pago = params.pago || '';
  if (pago === 'ok' && order.payment_status !== 'pagado') {
    // El webhook puede tardar unos segundos: refresca un par de veces.
    toast('Estamos confirmando tu pago…', 'ok');
    try {
      await api.confirmPayment(id);
      order = await api.order(id);
    } catch {
      /* el webhook lo confirmará; seguimos con el sondeo */
    }
    for (let i = 0; i < 4 && order.payment_status !== 'pagado'; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      try {
        order = await api.order(id);
      } catch {
        break;
      }
    }
  }

  const paid = order.payment_status === 'pagado';
  const banner =
    pago === 'cancel'
      ? `<div class="notice err">Pago cancelado. El pedido sigue pendiente; puedes reintentar el pago.</div>`
      : paid
        ? `<div class="notice ok">¡Gracias! Hemos confirmado el pago de tu pedido.</div>`
        : pago === 'ok'
          ? `<div class="notice">Hemos recibido tu pedido. El pago se está procesando; esta página se actualizará al confirmarse.</div>`
          : '';

  mount(`<div class="container page">
    <a class="muted small" href="#/pedidos">← Volver a mis pedidos</a>
    <h1 class="page-title">Pedido ${esc(order.order_number || '#' + String(order.id).padStart(5, '0'))}</h1>
    ${banner}
    <div class="checkout-layout">
      <div class="card">
        <h3>Productos</h3>
        ${order.items.map((it) => `<div class="mini-line"><img src="${esc(it.image)}" alt=""${imgPos(it)}><div><div class="small">${esc(it.name)}</div><div class="muted small">x${it.quantity} · ${money(it.price)}</div></div><div class="small">${money(it.price * it.quantity)}</div></div>`).join('')}
        <div class="summary-line"><span>Subtotal</span><span>${money(order.subtotal)}</span></div>
        <div class="summary-line"><span>Envío</span><span>${order.shipping_cost === 0 ? 'Gratis' : money(order.shipping_cost)}</span></div>
        <div class="summary-line total"><span>Total</span><span>${money(order.total)}</span></div>
      </div>
      <aside class="card">
        <h3>Estado</h3>
        <div class="summary-line"><span>Pedido</span><span class="status-pill ${esc(order.status)}">${esc(order.status)}</span></div>
        <div class="summary-line"><span>Pago</span>${payPill(order)}</div>
        <h3 style="margin-top:1rem">Envío</h3>
        <p class="small">${esc(order.full_name)}<br>${esc(order.address)}<br>${esc(order.city)} (${esc(order.postal_code)})<br>${esc(order.country)}<br>${esc(order.email)}${order.phone ? '<br>' + esc(order.phone) : ''}</p>
      </aside>
    </div>
  </div>`, undefined, navToken);
}
