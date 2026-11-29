/* ==========================================================================
   Bonsole · Admin · Parámetros (nombre/variable, descripción, valor)
   ========================================================================== */
import { api } from '../../api.js';
import { $, app, mount, loading, activeNav } from '../../core/dom.js';
import { esc } from '../../core/format.js';
import { toast } from '../../core/toast.js';
import { bus } from '../../core/bus.js';
import { EVENTS } from '../../core/config.js';
import { adminNav, adminGuard } from './layout.js';

function valueInput(p) {
  if (p.type === 'color') {
    return `<div class="param-value"><input class="input" type="color" data-color="${esc(p.key)}" value="${esc(p.value)}"><input class="input" data-value="${esc(p.key)}" value="${esc(p.value)}" maxlength="500"></div>`;
  }
  const attrs = p.type === 'int'
    ? `type="number" min="${p.min ?? 0}" max="${p.max ?? ''}"`
    : 'type="text"';
  return `<input class="input" data-value="${esc(p.key)}" ${attrs} value="${esc(p.value)}" maxlength="500">`;
}

export async function viewAdminParameters() {
  const navToken = activeNav();
  if (!adminGuard()) return;
  mount(loading(), undefined, navToken);
  let rows;
  try {
    rows = await api.parameters();
  } catch (err) {
    toast(err.message, 'err');
    return;
  }

  mount(`<div class="container">
    <div class="admin-layout">
      ${adminNav('parametros')}
      <div>
        <h1 class="page-title">Parámetros</h1>
        <p class="muted">Configuración general de la tienda. Los cambios se aplican al instante, sin reiniciar el servicio.</p>
        <div id="params-msg"></div>
        <div class="table-wrap">
          <table class="data param-table">
            <thead><tr><th>Nombre / variable</th><th>Descripción</th><th>Valor</th><th></th></tr></thead>
            <tbody>${rows.map((p) => `<tr>
              <td><strong>${esc(p.label)}</strong><br><code class="muted small">${esc(p.key)}</code></td>
              <td class="param-desc">${esc(p.description)}</td>
              <td>${valueInput(p)}</td>
              <td><button class="btn btn-sm" data-save="${esc(p.key)}">Guardar</button></td>
            </tr>`).join('')}</tbody>
          </table>
        </div>
        <p class="small muted" style="margin-top:1rem">El color de la barra superior se aplica al entrar con una cuenta de administrador.</p>
      </div>
    </div>
  </div>`, undefined, navToken);

  app.querySelectorAll('[data-color]').forEach((color) => {
    color.addEventListener('input', () => {
      const text = app.querySelector(`[data-value="${color.dataset.color}"]`);
      if (text) text.value = color.value;
    });
  });
  app.querySelectorAll('[data-value]').forEach((text) => {
    text.addEventListener('input', () => {
      const color = app.querySelector(`[data-color="${text.dataset.value}"]`);
      if (color && /^#[0-9a-fA-F]{6}$/.test(text.value)) color.value = text.value;
    });
  });
  app.querySelectorAll('[data-save]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.save;
      const value = app.querySelector(`[data-value="${key}"]`).value;
      btn.disabled = true;
      try {
        const updated = await api.setParameter(key, value);
        app.querySelector(`[data-value="${key}"]`).value = updated.value;
        const color = app.querySelector(`[data-color="${key}"]`);
        if (color) color.value = updated.value;
        $('#params-msg').innerHTML = `<div class="form-ok">${esc(updated.label)} actualizado a ${esc(updated.value)}</div>`;
        if (key === 'admin_topbar_color') bus.emit(EVENTS.AUTH_CHANGED);
        toast('Parámetro guardado', 'ok');
      } catch (err) {
        $('#params-msg').innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
      } finally {
        btn.disabled = false;
      }
    });
  });
}
