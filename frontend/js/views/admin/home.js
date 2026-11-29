/* ==========================================================================
   Bonsole · Admin · Resumen (dashboard)
   ========================================================================== */
import { api } from '../../api.js';
import { mount, loading, activeNav } from '../../core/dom.js';
import { esc, money, fmtDate } from '../../core/format.js';
import { adminNav, staffGuard } from './layout.js';

export async function viewAdminHome() {
  const navToken = activeNav();
  if (!staffGuard()) return;
  mount(loading(), undefined, navToken);

  const s = await api.stats();
  const orders = await api.allOrders();
  const recent = orders.slice(0, 6);

  mount(`<div class="container">
    <div class="admin-layout">
      ${adminNav('dashboard')}
      <div>
        <h1 class="page-title">Panel de administración</h1>
        <div class="stat-grid">
          <div class="stat-card"><div class="ico">💶</div><div class="val">${money(s.revenue)}</div><div class="lbl">Ingresos</div></div>
          <div class="stat-card"><div class="ico">📦</div><div class="val">${s.orders}</div><div class="lbl">Pedidos</div></div>
          <div class="stat-card"><div class="ico">👝</div><div class="val">${s.active_products}/${s.products}</div><div class="lbl">Productos activos</div></div>
          <div class="stat-card"><div class="ico">✅</div><div class="val">${s.sold_products}</div><div class="lbl">Piezas vendidas</div></div>
          <div class="stat-card"><div class="ico">👥</div><div class="val">${s.customers}</div><div class="lbl">Clientes</div></div>
          ${s.sellers ? `<div class="stat-card"><div class="ico">🏷️</div><div class="val">${s.sellers}</div><div class="lbl">Vendedores</div></div>` : ''}
        </div>
        <div class="toolbar"><h3 style="margin:0">Últimos pedidos</h3><a class="btn btn-sm" href="#/admin/productos">Gestionar productos</a></div>
        <div class="table-wrap">
          <table class="data">
            <thead><tr><th>Pedido</th><th>Cliente</th><th>Fecha</th><th>Estado</th><th>Total</th></tr></thead>
            <tbody>${recent.length ? recent.map((o) => `<tr><td>${esc(o.order_number || '#' + String(o.id).padStart(5, '0'))}</td><td>${esc(o.full_name)}<br><span class="muted small">${esc(o.email)}</span></td><td>${fmtDate(o.created_at)}</td><td><span class="status-pill ${esc(o.status)}">${esc(o.status)}</span></td><td>${money(o.total)}</td></tr>`).join('') : '<tr><td colspan="5" class="muted">Aún no hay pedidos.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    </div>
  </div>`, undefined, navToken);
}
