/* ==========================================================================
   Bonsole · Vista: Mi cuenta, seguridad (2FA) y cerrar sesión
   ========================================================================== */
import { api, Auth } from '../api.js';
import { $, mount } from '../core/dom.js';
import { esc } from '../core/format.js';
import { State } from '../core/state.js';
import { EVENTS } from '../core/config.js';
import { bus } from '../core/bus.js';
import { toast } from '../core/toast.js';
import { localCartObject } from '../services/cart.js';

export function logout() {
  Auth.clear();
  State.cart = localCartObject();
  bus.emit(EVENTS.AUTH_CHANGED);
  bus.emit(EVENTS.CART_UPDATED);
  toast('Sesión cerrada');
  location.hash = '#/';
}

/** Panel de verificación en dos pasos (TOTP). */
function mfaCard(enabled, autoSetup) {
  if (enabled) {
    return `<div class="card" id="mfa-card">
      <h3>Verificación en dos pasos</h3>
      <p><span class="tag">Activada</span> Tu cuenta está protegida con una app de autenticación.</p>
      <div id="mfa-msg"></div>
      <form id="mfa-disable-form">
        <div class="field"><label>Contraseña actual (para desactivar)</label><input class="input" type="password" name="password" required autocomplete="current-password"></div>
        <button class="btn btn-outline" type="submit">Desactivar 2FA</button>
      </form>
    </div>`;
  }
  return `<div class="card" id="mfa-card">
    <h3>Verificación en dos pasos <span class="muted small">(recomendado)</span></h3>
    <p class="muted">Añade una capa de seguridad con Google Authenticator u otra app TOTP. Es opcional, pero te lo recomendamos.</p>
    <div id="mfa-setup-box"></div>
    <div id="mfa-msg"></div>
    ${autoSetup ? '' : '<button class="btn btn-outline" id="mfa-start">Activar verificación en dos pasos</button>'}
  </div>`;
}

async function startMfaSetup() {
  const box = $('#mfa-setup-box');
  if (!box) return;
  try {
    const setup = await api.mfaSetup();
    box.innerHTML = `
      <ol class="muted small">
        <li>Escanea el código QR con Google Authenticator u otra app de autenticación.</li>
        <li>Introduce el código de 6 dígitos que muestra la app para confirmar.</li>
      </ol>
      <div class="mfa-qr">${setup.qr_svg}</div>
      <p class="small muted">Escanea el código completo (sin recortar). Si no puedes escanearlo, copia este secreto: <code>${esc(setup.secret)}</code></p>
      <form id="mfa-enable-form">
        <div class="field"><label>Código de la app</label><input class="input" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required placeholder="000000" autocomplete="one-time-code"></div>
        <button class="btn" type="submit">Verificar y activar</button>
      </form>`;
    $('#mfa-enable-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = new FormData(e.target).get('code');
      const btn = e.target.querySelector('button');
      btn.disabled = true;
      try {
        Auth.user = await api.mfaEnable(code);
        bus.emit(EVENTS.AUTH_CHANGED);
        toast('Verificación en dos pasos activada', 'ok');
        viewAccount();
      } catch (err) {
        $('#mfa-msg').innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
      } finally {
        btn.disabled = false;
      }
    });
  } catch (err) {
    $('#mfa-msg').innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
  }
}

export async function viewAccount(params = {}) {
  const u = Auth.user;
  if (!u) {
    location.hash = '#/login';
    return;
  }

  let enabled = !!u.two_factor_enabled;
  try {
    enabled = (await api.mfaStatus()).enabled;
  } catch { /* usamos el valor de la sesión si falla la consulta */ }
  const autoSetup = params['2fa'] === 'setup' && !enabled;

  mount(
    `<div class="container page">
      <h1 class="page-title">Mi cuenta</h1>
      <div class="checkout-layout">
        <div class="card-stack">
          <div class="card">
            <h3>Datos personales</h3>
            <div id="acc-msg"></div>
            <form id="acc-form">
              <div class="field"><label>Usuario</label><input class="input" value="${esc(u.username)}" disabled></div>
              <div class="field"><label>Nombre completo</label><input class="input" name="full_name" value="${esc(u.full_name || '')}" autocomplete="name"></div>
              <div class="field"><label>Email</label><input class="input" type="email" name="email" value="${esc(u.email)}" autocomplete="email"></div>
              <button class="btn" type="submit">Guardar cambios</button>
            </form>
            <hr>
            <h3>Cambiar contraseña</h3>
            <p class="muted small">¿La olvidaste? <a class="link" href="#/olvide-password">Recuperar por email</a></p>
            <div id="pwd-msg"></div>
            <form id="pwd-form">
              <div class="grid-2">
                <div class="field"><label>Contraseña actual</label><input class="input" type="password" name="current_password" required autocomplete="current-password"></div>
                <div class="field"><label>Nueva contraseña</label><input class="input" type="password" name="new_password" minlength="6" required autocomplete="new-password"></div>
              </div>
              <button class="btn btn-outline" type="submit">Actualizar contraseña</button>
            </form>
          </div>
          ${mfaCard(enabled, autoSetup)}
        </div>
        <aside class="card">
          <h3>Accesos rápidos</h3>
          <a class="btn btn-outline btn-block" href="#/pedidos" style="margin-bottom:.5rem">📦 Mis pedidos</a>
          ${Auth.isStaff ? '<a class="btn btn-gold btn-block" href="#/admin" style="margin-bottom:.5rem">🛠 Panel de administración</a>' : ''}
          <a class="btn btn-outline btn-block" href="#/tienda" style="margin-bottom:.5rem">👝 Seguir comprando</a>
          <button class="btn btn-ghost btn-block" id="logout">Cerrar sesión</button>
        </aside>
      </div>
    </div>`,
    () => {
      $('#logout').addEventListener('click', logout);
      $('#mfa-start')?.addEventListener('click', startMfaSetup);
      if (autoSetup) startMfaSetup();
      $('#mfa-disable-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const password = new FormData(e.target).get('password');
        const btn = e.target.querySelector('button');
        btn.disabled = true;
        try {
          Auth.user = await api.mfaDisable(password);
          bus.emit(EVENTS.AUTH_CHANGED);
          toast('Verificación en dos pasos desactivada');
          viewAccount();
        } catch (err) {
          $('#mfa-msg').innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
        } finally {
          btn.disabled = false;
        }
      });
      $('#acc-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const updated = await api.updateMe({ full_name: fd.get('full_name'), email: fd.get('email') });
          Auth.user = updated;
          bus.emit(EVENTS.AUTH_CHANGED);
          $('#acc-msg').innerHTML = '<div class="form-ok">Datos actualizados</div>';
        } catch (err) {
          $('#acc-msg').innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
        }
      });
      $('#pwd-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await api.changePassword({ current_password: fd.get('current_password'), new_password: fd.get('new_password') });
          $('#pwd-msg').innerHTML = '<div class="form-ok">Contraseña actualizada</div>';
          e.target.reset();
        } catch (err) {
          $('#pwd-msg').innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
        }
      });
    }
  );
}
