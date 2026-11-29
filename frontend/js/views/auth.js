/* ==========================================================================
   Bonsole · Vistas: login, registro, 2FA y recuperación de contraseña
   ========================================================================== */
import { api, Auth } from '../api.js';
import { $, mount } from '../core/dom.js';
import { esc, money } from '../core/format.js';
import { FREE_SHIPPING, EVENTS } from '../core/config.js';
import { bus } from '../core/bus.js';
import { toast } from '../core/toast.js';
import { syncLocalCart } from '../services/cart.js';

function authAside() {
  return `<div class="auth-aside">
    <h2>Bienvenida a Bonsole</h2>
    <p>Crea tu cuenta y disfruta de una experiencia pensada para ti.</p>
    <ul>
      <li>Guarda tu carrito y tus favoritos</li>
      <li>Sigue el estado de tus pedidos</li>
      <li>Envío gratis desde ${money(FREE_SHIPPING)}</li>
      <li>Ofertas exclusivas para clientas</li>
    </ul>
  </div>`;
}

/** Sesión completada (con o sin 2FA): guarda token, avisa y sincroniza carrito. */
async function finishLogin(res) {
  Auth.token = res.access_token;
  Auth.user = res.user;
  bus.emit(EVENTS.AUTH_CHANGED);
  // Redirige antes de sincronizar para no pisar una navegación posterior.
  location.hash = res.user.role === 'admin' ? '#/admin' : '#/';
  toast(`¡Hola, ${res.user.full_name || res.user.username}!`, 'ok');
  await syncLocalCart();
}

/** Segundo paso del login cuando la cuenta tiene 2FA activado. */
function showMfaStep(challengeToken, user) {
  const box = $('#login-form-box');
  if (!box) return;
  box.innerHTML = `
    <h2>Verificación en dos pasos</h2>
    <p class="muted">Introduce el código de 6 dígitos de tu app de autenticación para entrar como <b>${esc(user.username)}</b>.</p>
    <div id="login-error"></div>
    <form id="mfa-form">
      <div class="field"><label>Código de verificación</label><input class="input" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required placeholder="000000" autofocus></div>
      <button class="btn btn-block" type="submit">Verificar y entrar</button>
    </form>
    <p class="small muted" style="margin-top:1rem"><a class="link" href="#/login">Usar otra cuenta</a></p>`;
  $('#mfa-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = new FormData(e.target).get('code');
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    try {
      await finishLogin(await api.loginMfa(challengeToken, code));
    } catch (err) {
      $('#login-error').innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
    } finally {
      btn.disabled = false;
    }
  });
}

export function viewLogin() {
  mount(
    `<div class="container"><div class="auth-wrap">
      ${authAside()}
      <div class="auth-form">
        <div id="login-form-box">
          <h2>Iniciar sesión</h2>
          <p class="muted">¿Aún no tienes cuenta? <a class="link" href="#/registro">Regístrate</a></p>
          <div id="login-error"></div>
          <form id="login-form">
            <div class="field"><label>Email o usuario</label><input class="input" name="identifier" required autocomplete="username" placeholder="tu@email.com"></div>
            <div class="field"><label>Contraseña</label><input class="input" name="password" type="password" required autocomplete="current-password" placeholder="••••••••"></div>
            <button class="btn btn-block" type="submit">Entrar</button>
          </form>
          <p class="small muted" style="margin-top:1rem"><a class="link" href="#/olvide-password">Olvidé mi contraseña</a></p>
        </div>
      </div>
    </div></div>`,
    () => {
      $('#login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const btn = e.target.querySelector('button');
        btn.disabled = true;
        try {
          const res = await api.login(fd.get('identifier'), fd.get('password'));
          if (res.mfa_required) {
            showMfaStep(res.challenge_token, res.user);
            return;
          }
          await finishLogin(res);
        } catch (err) {
          $('#login-error').innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
        } finally {
          btn.disabled = false;
        }
      });
    }
  );
}

export function viewForgotPassword() {
  mount(
    `<div class="container"><div class="auth-wrap">
      ${authAside()}
      <div class="auth-form">
        <h2>Recuperar contraseña</h2>
        <p class="muted">Te enviaremos un enlace de un solo uso a tu email para crear una contraseña nueva.</p>
        <div id="forgot-msg"></div>
        <form id="forgot-form">
          <div class="field"><label>Email</label><input class="input" name="email" type="email" required autocomplete="email" placeholder="tu@email.com"></div>
          <button class="btn btn-block" type="submit">Enviar enlace</button>
        </form>
        <p class="small muted" style="margin-top:1rem"><a class="link" href="#/login">← Volver a iniciar sesión</a></p>
      </div>
    </div></div>`,
    () => {
      $('#forgot-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = new FormData(e.target).get('email');
        const btn = e.target.querySelector('button');
        btn.disabled = true;
        try {
          const res = await api.forgotPassword(email);
          e.target.remove();
          $('#forgot-msg').innerHTML = `<div class="form-ok">${esc(res.message)} Revisa también tu carpeta de spam.</div>`;
        } catch (err) {
          $('#forgot-msg').innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
        } finally {
          btn.disabled = false;
        }
      });
    }
  );
}

export function viewResetPassword(params) {
  const token = params.token || '';
  mount(
    `<div class="container"><div class="auth-wrap">
      ${authAside()}
      <div class="auth-form">
        <h2>Nueva contraseña</h2>
        <p class="muted">Elige una contraseña nueva para tu cuenta Bonsole.</p>
        <div id="reset-msg"></div>
        ${token ? `<form id="reset-form">
          <div class="field"><label>Nueva contraseña</label><input class="input" name="new_password" type="password" minlength="6" required autocomplete="new-password" placeholder="Mínimo 6 caracteres"></div>
          <div class="field"><label>Repite la contraseña</label><input class="input" name="confirm" type="password" minlength="6" required autocomplete="new-password"></div>
          <button class="btn btn-block" type="submit">Guardar contraseña</button>
        </form>` : '<div class="form-error">Enlace no válido. Pide uno nuevo desde la pantalla de acceso.</div>'}
        <p class="small muted" style="margin-top:1rem"><a class="link" href="#/login">← Iniciar sesión</a></p>
      </div>
    </div></div>`,
    () => {
      $('#reset-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        if (fd.get('new_password') !== fd.get('confirm')) {
          $('#reset-msg').innerHTML = '<div class="form-error">Las contraseñas no coinciden.</div>';
          return;
        }
        const btn = e.target.querySelector('button');
        btn.disabled = true;
        try {
          const res = await api.resetPassword(token, fd.get('new_password'));
          e.target.remove();
          $('#reset-msg').innerHTML = `<div class="form-ok">${esc(res.message)} <a class="link" href="#/login">Entrar ahora</a></div>`;
        } catch (err) {
          $('#reset-msg').innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
        } finally {
          btn.disabled = false;
        }
      });
    }
  );
}

export function viewRegister() {
  mount(
    `<div class="container"><div class="auth-wrap">
      ${authAside()}
      <div class="auth-form">
        <h2>Crear cuenta</h2>
        <p class="muted">¿Ya eres de la casa? <a class="link" href="#/login">Inicia sesión</a></p>
        <div id="reg-error"></div>
        <form id="reg-form">
          <div class="field"><label>Nombre completo</label><input class="input" name="full_name" required placeholder="Ana García" autocomplete="name"></div>
          <div class="grid-2">
            <div class="field"><label>Usuario</label><input class="input" name="username" placeholder="ana_garcia" autocomplete="username"></div>
            <div class="field"><label>Email</label><input class="input" name="email" type="email" required placeholder="tu@email.com" autocomplete="email"></div>
          </div>
          <div class="field"><label>Contraseña</label><input class="input" name="password" type="password" required minlength="6" placeholder="Mínimo 6 caracteres" autocomplete="new-password"></div>
          <label class="filter-opt"><input type="checkbox" name="setup_mfa"> Activar verificación en dos pasos (recomendado, opcional)</label>
          <div class="hint">Protege tu cuenta con una app de autenticación (Google Authenticator u otra). Podrás configurarla justo después y cambiar de opinión cuando quieras desde Mi cuenta.</div>
          <button class="btn btn-block" type="submit" style="margin-top:1rem">Crear mi cuenta</button>
        </form>
      </div>
    </div></div>`,
    () => {
      $('#reg-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const setupMfa = fd.get('setup_mfa') === 'on';
        const btn = e.target.querySelector('button');
        btn.disabled = true;
        try {
          const res = await api.register({
            full_name: fd.get('full_name'),
            username: fd.get('username') || null,
            email: fd.get('email'),
            password: fd.get('password'),
          });
          Auth.token = res.access_token;
          Auth.user = res.user;
          bus.emit(EVENTS.AUTH_CHANGED);
          location.hash = setupMfa ? '#/cuenta?2fa=setup' : '#/';
          toast(setupMfa ? '¡Cuenta creada! Configura la verificación en dos pasos' : '¡Cuenta creada! Bienvenida a Bonsole', 'ok');
          await syncLocalCart();
        } catch (err) {
          $('#reg-error').innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
        } finally {
          btn.disabled = false;
        }
      });
    }
  );
}
