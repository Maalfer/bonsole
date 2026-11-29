/* ==========================================================================
   Bonsole · Cabecera (badge del carrito + acceso a cuenta)
   ========================================================================== */
import { $, onMount } from './dom.js';
import { bus } from './bus.js';
import { EVENTS } from './config.js';
import { State } from './state.js';
import { api, Auth } from '../api.js';

/**
 * Aplica el color configurable del primer navbar solo a cuentas admin.
 * El color se lee del panel de parámetros (valor por defecto #e3da27).
 */
export async function refreshAdminTheme() {
  const header = $('#site-header');
  if (!header) return;
  if (!Auth.isAuth || !Auth.user || Auth.user.role !== 'admin') {
    header.classList.remove('admin-bar');
    header.style.removeProperty('--admin-topbar');
    return;
  }
  try {
    const theme = await api.theme();
    if (theme.admin_topbar_color) {
      header.style.setProperty('--admin-topbar', theme.admin_topbar_color);
      header.classList.add('admin-bar');
    }
  } catch { /* si falla, se mantiene el aspecto habitual */ }
}

/** Sincroniza la cabecera con el estado actual (carrito y sesión). */
export function updateHeader() {
  const badge = $('#cart-badge');
  const count = State.cart ? State.cart.count : 0;
  if (badge) {
    badge.textContent = count;
    badge.hidden = count <= 0;
  }

  const label = $('#account-label');
  const acc = $('#account-btn');
  if (!label || !acc) return;

  if (Auth.user) {
    label.textContent = Auth.user.role === 'admin' ? 'Panel' : 'Mi cuenta';
    acc.setAttribute('href', Auth.user.role === 'admin' ? '#/admin' : '#/cuenta');
  } else {
    label.textContent = 'Entrar';
    acc.setAttribute('href', '#/login');
  }
}

/** Registra los hooks y suscripciones de la cabecera. */
export function initHeader() {
  onMount(updateHeader);
  bus.on(EVENTS.CART_UPDATED, updateHeader);
  bus.on(EVENTS.AUTH_CHANGED, () => {
    updateHeader();
    refreshAdminTheme();
  });
  updateHeader();
  refreshAdminTheme();
}
