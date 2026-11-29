/* ==========================================================================
   Bonsole · Admin · Usuarios (listado + ficha individual con dashboard)
   ========================================================================== */
import { api } from '../../api.js';
import { $, app, mount, loading, activeNav } from '../../core/dom.js';
import { esc, money, fmtDate } from '../../core/format.js';
import { ROLES, ROLE_LABELS, ROLE_ICONS } from '../../core/config.js';
import { toast } from '../../core/toast.js';
import { adminNav, adminGuard } from './layout.js';

const CHART_COLORS = ['#7a302b', '#a8792f', '#59613f', '#8a6d4b', '#6b5b45', '#9b5e52', '#5d7566', '#a8875d'];

function roleBadge(role, isActive) {
  const cls = !isActive ? 'inactive' : ['admin', 'seller', 'customer'].includes(role) ? role : 'customer';
  return `<span class="role-badge ${cls}">${esc(ROLE_ICONS[role] || '·')} ${esc(ROLE_LABELS[role] || role)}</span>${!isActive ? ' <span class="muted small">(inactiva)</span>' : ''}`;
}

export async function viewAdminUsers() {
  const navToken = activeNav();
  if (!adminGuard()) return;
  mount(loading(), undefined, navToken);
  const users = await api.users();

  const countRole = (role) => users.filter((u) => u.role === role).length;
  const rowHtml = (u) => `<tr>
    <td><a href="#/admin/usuarios/${encodeURIComponent(u.uid)}"><strong>${esc(u.username)}</strong></a></td>
    <td>${esc(u.email)}</td>
    <td>${esc(u.full_name || '—')}</td>
    <td>${roleBadge(u.role, u.is_active)}</td>
    <td>${u.two_factor_enabled ? '<span class="tag">Activa</span>' : '<span class="muted small">No</span>'}</td>
    <td>${fmtDate(u.created_at)}</td>
    <td><a class="btn btn-sm btn-outline" href="#/admin/usuarios/${encodeURIComponent(u.uid)}">Ver ficha →</a></td>
  </tr>`;

  mount(`<div class="container">
    <div class="admin-layout">
      ${adminNav('usuarios')}
      <div>
        <h1 class="page-title">Usuarios <span class="muted small">(<span id="users-count">${users.length}</span>)</span></h1>
        <p class="muted">Pulsa en un usuario para ver sus pedidos, gasto, categorías favoritas y evolución.</p>
        <div class="users-toolbar">
          <input class="input" id="users-search" type="search" placeholder="Buscar por usuario, email o nombre…" aria-label="Buscar usuarios" autocomplete="off">
          <div class="users-roles" role="group" aria-label="Filtrar por tipo de usuario">
            <button type="button" class="chip active" data-role="todos">Todos <span class="muted small">${users.length}</span></button>
            ${ROLES.map((r) => `<button type="button" class="chip" data-role="${r.id}">${r.icon} ${esc(r.label)} <span class="muted small">${countRole(r.id)}</span></button>`).join('')}
          </div>
        </div>
        <div class="table-wrap">
          <table class="data">
            <thead><tr><th>Usuario</th><th>Email</th><th>Nombre</th><th>Rol</th><th>2FA</th><th>Alta</th><th></th></tr></thead>
            <tbody id="users-rows">${users.map(rowHtml).join('')}</tbody>
          </table>
        </div>
        <p class="muted small" id="users-empty" hidden>No hay usuarios que coincidan con la búsqueda.</p>
      </div>
    </div>
  </div>`, () => {
    const search = $('#users-search');
    const rows = $('#users-rows');
    const empty = $('#users-empty');
    const count = $('#users-count');
    let role = 'todos';

    const normalize = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const apply = () => {
      const term = normalize(search.value.trim());
      const shown = users.filter((u) => {
        if (role !== 'todos' && u.role !== role) return false;
        if (!term) return true;
        return [u.username, u.email, u.full_name].some((v) => normalize(v).includes(term));
      });
      rows.innerHTML = shown.map(rowHtml).join('');
      empty.hidden = shown.length > 0;
      count.textContent = shown.length;
    };

    search.addEventListener('input', apply);
    app.querySelectorAll('[data-role]').forEach((btn) =>
      btn.addEventListener('click', () => {
        role = btn.dataset.role;
        app.querySelectorAll('[data-role]').forEach((b) => b.classList.toggle('active', b === btn));
        apply();
      })
    );
  }, navToken);
}

function barChart(monthly) {
  if (!monthly.length) return '<div class="empty-chart">Todavía no hay pedidos para mostrar.</div>';
  const max = Math.max(...monthly.map((m) => m.total), 1);
  return `<div class="bar-chart">${monthly
    .map((m) => {
      const h = Math.max(3, Math.round((m.total / max) * 120));
      const label = m.month.length === 7 ? m.month.slice(2).replace('-', '/') : m.month;
      return `<div class="bar-col" title="${esc(m.month)}: ${m.orders} pedidos · ${money(m.total)}">
        <span class="bar-val">${m.total ? Math.round(m.total) : ''}</span>
        <div class="bar" style="height:${h}px"></div>
        <span class="bar-label">${esc(label)}</span>
      </div>`;
    })
    .join('')}</div>`;
}

function donut(categories) {
  if (!categories.length) return '<div class="empty-chart">Sin categorías todavía.</div>';
  let acc = 0;
  const parts = categories.map((c, i) => {
    const start = acc;
    acc = Math.min(100, acc + (c.share || 0));
    return `${CHART_COLORS[i % CHART_COLORS.length]} ${start}% ${acc}%`;
  });
  if (acc < 100) parts.push(`#e9e2d9 ${acc}% 100%`);
  return `<div class="donut-wrap">
    <div class="donut" style="background:conic-gradient(${parts.join(',')})"><div class="donut-center">Gasto por<br>categoría</div></div>
    <div class="legend">${categories
      .map(
        (c, i) => `<div class="legend-row"><span class="legend-dot" style="background:${CHART_COLORS[i % CHART_COLORS.length]}"></span><span>${esc(c.category)}</span><span class="amount">${money(c.total)}</span></div>`
      )
      .join('')}</div>
  </div>`;
}

export async function viewAdminUserDetail(uid) {
  const navToken = activeNav();
  if (!adminGuard()) return;
  mount(loading(), undefined, navToken);
  let data;
  try {
    data = await api.adminUser(uid);
  } catch (err) {
    mount(
      `<div class="container page"><div class="cart-empty"><h2>No se encontró el usuario</h2><p class="muted">${esc(err.message)}</p><a class="btn" href="#/admin/usuarios">← Volver a usuarios</a></div></div>`,
      undefined,
      navToken
    );
    return;
  }

  function paint() {
    const { user, metrics, categories, monthly, top_products: tops, orders } = data;
    const maxCat = Math.max(...categories.map((c) => c.total), 1);
    mount(
      `<div class="container">
        <div class="admin-layout">
          ${adminNav('usuarios')}
          <div>
            <a class="link small" href="#/admin/usuarios">← Volver a usuarios</a>
            <div class="user-head" style="margin-top:1rem">
              <div class="user-avatar">${esc((user.full_name || user.username || '?').trim().charAt(0).toUpperCase())}</div>
              <div style="flex:1">
                <h1>${esc(user.full_name || user.username)}</h1>
                <div class="muted">@${esc(user.username)} · ${esc(user.email)} · alta el ${fmtDate(user.created_at)}</div>
              </div>
              ${roleBadge(user.role, user.is_active)}
            </div>

            <div class="kpi-grid">
              <div class="kpi-card"><div class="val">${metrics.orders}</div><div class="lbl">Pedidos</div></div>
              <div class="kpi-card"><div class="val">${money(metrics.total_spent)}</div><div class="lbl">Gasto total</div></div>
              <div class="kpi-card"><div class="val">${money(metrics.avg_order)}</div><div class="lbl">Ticket medio</div></div>
              <div class="kpi-card"><div class="val">${metrics.items}</div><div class="lbl">Productos comprados</div></div>
              <div class="kpi-card"><div class="val">${money(metrics.paid_spent)}</div><div class="lbl">Cobrado</div></div>
              <div class="kpi-card"><div class="val">${metrics.last_order_at ? fmtDate(metrics.last_order_at) : '—'}</div><div class="lbl">Último pedido</div></div>
            </div>

            <div class="chart-grid">
              <div class="panel">
                <h3>Evolución del gasto</h3>
                ${barChart(monthly)}
              </div>
              <div class="panel">
                <h3>Clasificación de productos</h3>
                ${donut(categories)}
              </div>
            </div>

            <div class="chart-grid">
              <div class="panel">
                <h3>Categorías favoritas</h3>
                ${categories.length
                  ? `<div class="cat-bars">${categories
                      .map(
                        (c) => `<div class="cat-bar-row"><span>${esc(c.category)}</span><div class="cat-bar-track"><div class="cat-bar-fill" style="width:${Math.max(2, Math.round((c.total / maxCat) * 100))}%"></div></div><span class="muted small">${money(c.total)}</span></div>`
                      )
                      .join('')}</div>`
                  : '<div class="empty-chart">Sin datos de categorías.</div>'}
              </div>
              <div class="panel">
                <h3>Productos más comprados</h3>
                ${tops.length
                  ? tops
                      .map(
                        (t) => `<div class="top-product"><img src="${esc(t.image)}" alt=""><div class="nm">${esc(t.name)}</div><div class="qt">x${t.quantity} · ${money(t.total)}</div></div>`
                      )
                      .join('')
                  : '<div class="empty-chart">Sin productos comprados.</div>'}
              </div>
            </div>

            <div class="panel">
              <h3>Pedidos de ${esc(user.username)} (${orders.length})</h3>
              ${orders.length
                ? `<div class="table-wrap"><table class="data"><thead><tr><th>Pedido</th><th>Fecha</th><th>Estado</th><th>Productos</th><th>Total</th><th></th></tr></thead><tbody>${orders
                    .map(
                      (o) => `<tr>
                        <td><strong>${esc(o.order_number || '#' + o.id)}</strong></td>
                        <td>${fmtDate(o.created_at)}</td>
                        <td><span class="status-pill ${esc(o.status)}">${esc(o.status)}</span></td>
                        <td>${o.items.length}</td>
                        <td>${money(o.total)}</td>
                        <td><a class="btn btn-sm btn-outline" href="#/pedido/${o.id}">Ver</a></td>
                      </tr>`
                    )
                    .join('')}</tbody></table></div>`
                : '<div class="empty-chart">Este usuario todavía no ha realizado pedidos.</div>'}
            </div>

            <div class="panel">
              <h3>Gestionar cuenta</h3>
              <div class="role-form">
                <div class="field">
                  <label for="ud-role">Tipo de usuario</label>
                  <select class="select" id="ud-role">${ROLES
                    .map((r) => `<option value="${r.id}" ${user.role === r.id ? 'selected' : ''}>${r.icon} ${r.label}</option>`)
                    .join('')}</select>
                  <div class="hint" id="ud-hint"></div>
                </div>
                <label class="filter-opt"><input type="checkbox" id="ud-active" ${user.is_active ? 'checked' : ''}> Cuenta activa</label>
                <button class="btn" id="ud-save">Guardar cambios</button>
              </div>
            </div>

            <div class="panel">
              <h3>Seguridad de la cuenta</h3>
              <p class="muted small">Estado actual de 2FA: <b>${user.two_factor_enabled ? 'activado' : 'desactivado'}</b>. Al resetear la contraseña se cierran los enlaces de recuperación pendientes y se muestra una contraseña temporal una sola vez.</p>
              <div id="ud-security-msg"></div>
              <div class="row-actions">
                <button class="btn btn-outline btn-sm" id="ud-remove-2fa" ${user.two_factor_enabled ? '' : 'disabled'}>Borrar 2FA</button>
                <button class="btn btn-outline btn-sm" id="ud-reset-pwd" style="color:var(--danger)">Resetear contraseña</button>
              </div>
            </div>
          </div>
        </div>
      </div>`,
      () => {
        const roleSel = $('#ud-role');
        const hint = $('#ud-hint');
        const showHint = () => {
          hint.textContent = ROLES.find((r) => r.id === roleSel.value)?.hint || '';
        };
        showHint();
        roleSel.addEventListener('change', showHint);
        $('#ud-save').addEventListener('click', async (e) => {
          e.target.disabled = true;
          try {
            await api.updateAdminUser(uid, {
              role: roleSel.value,
              is_active: $('#ud-active').checked,
            });
            data.user.role = roleSel.value;
            data.user.is_active = $('#ud-active').checked;
            toast('Usuario actualizado', 'ok');
            paint();
          } catch (err) {
            toast(err.message, 'err');
            e.target.disabled = false;
          }
        });
        $('#ud-remove-2fa').addEventListener('click', async (e) => {
          if (!confirm(`¿Borrar la verificación en dos pasos de ${user.username}? Podrá volver a configurarla desde su cuenta.`)) return;
          e.target.disabled = true;
          try {
            await api.removeUserMfa(uid);
            user.two_factor_enabled = false;
            toast('2FA borrado del usuario', 'ok');
            paint();
          } catch (err) {
            toast(err.message, 'err');
            e.target.disabled = false;
          }
        });
        $('#ud-reset-pwd').addEventListener('click', async (e) => {
          if (!confirm(`¿Resetear la contraseña de ${user.username}? La contraseña actual dejará de funcionar.`)) return;
          e.target.disabled = true;
          try {
            const res = await api.resetUserPassword(uid);
            $('#ud-security-msg').innerHTML = `<div class="form-ok">Contraseña temporal para <b>${esc(res.username)}</b>: <code>${esc(res.temporary_password)}</code><br><span class="small">Cópiala ahora: no se volverá a mostrar.</span></div>`;
            toast('Contraseña reseteada', 'ok');
          } catch (err) {
            toast(err.message, 'err');
          } finally {
            e.target.disabled = false;
          }
        });
      },
      navToken
    );
  }

  paint();
}
