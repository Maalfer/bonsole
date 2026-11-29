/* ==========================================================================
   Bonsole · Admin · Layout y guards de rol
   ========================================================================== */
import { Auth } from '../../api.js';
import { toast } from '../../core/toast.js';

/** Navegación lateral del panel (los usuarios solo para administradores). */
export function adminNav(active) {
  const items = [
    ['#/admin', 'dashboard', '📊', 'Resumen'],
    ['#/admin/productos', 'productos', '👝', 'Productos'],
    ['#/admin/pedidos', 'pedidos', '📦', 'Pedidos'],
  ];
  if (Auth.canManageUsers) {
    items.push(['#/admin/usuarios', 'usuarios', '👤', 'Usuarios']);
    items.push(['#/admin/parametros', 'parametros', '⚙️', 'Parámetros']);
    items.push(['#/admin/api', 'api', '🔌', 'API y documentación']);
  }
  return `<nav class="admin-nav">${items
    .map(([href, key, ico, label]) => `<a href="${href}" class="${active === key ? 'active' : ''}">${ico} ${label}</a>`)
    .join('')}<a href="#/">🏬 Ver tienda</a><a href="#/cuenta">⚙️ Mi cuenta</a><button type="button" class="admin-logout" data-logout>🚪 Cerrar sesión</button></nav>`;
}

/** Comprueba sesión y permisos de personal (admin o vendedor). */
export function staffGuard() {
  if (!Auth.isAuth) {
    location.hash = '#/login';
    return false;
  }
  if (!Auth.isStaff) {
    toast('No tienes permisos para acceder al panel', 'err');
    location.hash = '#/';
    return false;
  }
  return true;
}

/** Comprueba sesión y rol de administrador. Devuelve false si redirige. */
export function adminGuard() {
  if (!Auth.isAuth) {
    location.hash = '#/login';
    return false;
  }
  if (!Auth.isAdmin) {
    toast('No tienes permisos de administrador', 'err');
    location.hash = '#/';
    return false;
  }
  return true;
}
