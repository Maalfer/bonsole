/* ==========================================================================
   Bonsole · Admin · Pedidos (con filtro por estado)
   ========================================================================== */
import { api } from '../../api.js';
import { app, mount, loading, activeNav } from '../../core/dom.js';
import { esc, money, fmtDate, imgPos } from '../../core/format.js';
import { ORDER_STATUSES, PAYMENT_STATUS_LABELS } from '../../core/config.js';
import { toast } from '../../core/toast.js';
import { adminNav, staffGuard } from './layout.js';

/** Píldora de estado de pago. */
function payPill(o) {
  const s = o.payment_status || 'pendiente';
  const cls = ['pendiente', 'pagado'].includes(s) ? s : 'cancelado';
  return `<span class="status-pill ${cls}" title="Proveedor: ${esc(o.payment_provider || 'manual')}">${esc(PAYMENT_STATUS_LABELS[s] || s)}</span>`;
}

export async function viewAdminOrders() {
  const navToken = activeNav();
  if (!staffGuard()) return;
  mount(loading(), undefined, navToken);
  const orders = await api.allOrders();
  let filter = 'todos';

  function paint() {
    const counts = { todos: orders.length };
    ORDER_STATUSES.forEach((s) => {
      counts[s] = orders.filter((o) => o.status === s).length;
    });
    const shown = filter === 'todos' ? orders : orders.filter((o) => o.status === filter);

    mount(
      `<div class="container">
        <div class="admin-layout">
          ${adminNav('pedidos')}
          <div>
            <h1 class="page-title">Pedidos <span class="muted small">(${orders.length})</span></h1>
            <div class="status-filters" role="group" aria-label="Filtrar por estado">
              ${['todos', ...ORDER_STATUSES]
                .map(
                  (s) => `<button type="button" class="filter-pill ${filter === s ? 'active' : ''}" data-filter="${s}">${s === 'todos' ? 'Todos' : esc(s)}<span class="n">${counts[s] || 0}</span></button>`
                )
                .join('')}
            </div>
            ${
              shown.length
                ? shown
                    .map(
                      (o) => `
            <div class="order-card">
              <div class="order-head">
                <div><strong>${esc(o.order_number || '#' + String(o.id).padStart(5, '0'))}</strong> · ${esc(o.full_name)} <span class="muted small">(${esc(o.email)})</span><br><span class="muted small">${fmtDate(o.created_at)} · ${esc(o.address)}, ${esc(o.city)}</span> ${payPill(o)}</div>
                <select class="select" data-status="${o.id}" aria-label="Estado del pedido">${ORDER_STATUSES.map((s) => `<option value="${s}" ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
              </div>
              ${o.items.map((it) => `<div class="mini-line"><img src="${esc(it.image)}" alt=""${imgPos(it)}><div><div class="small">${esc(it.name)}</div><div class="muted small">x${it.quantity} · ${money(it.price)}</div></div><div class="small">${money(it.price * it.quantity)}</div></div>`).join('')}
              <div class="summary-line total"><span>Total</span><span>${money(o.total)}</span></div>
            </div>`
                    )
                    .join('')
                : '<div class="cart-empty"><h3>No hay pedidos con este estado</h3></div>'
            }
          </div>
        </div>
      </div>`,
      () => {
        app.querySelectorAll('[data-filter]').forEach((b) =>
          b.addEventListener('click', () => {
            filter = b.dataset.filter;
            paint();
          })
        );
        app.querySelectorAll('[data-status]').forEach((sel) =>
          sel.addEventListener('change', async () => {
            try {
              await api.orderStatus(+sel.dataset.status, sel.value);
              const order = orders.find((x) => x.id === +sel.dataset.status);
              if (order) order.status = sel.value;
              toast(`Pedido ${order?.order_number || sel.dataset.status} → ${sel.value}`, 'ok');
              paint();
            } catch (err) {
              toast(err.message, 'err');
            }
          })
        );
      },
      navToken
    );
  }

  paint();
}
