/* ==========================================================================
   Bonsole · Admin · Layout y guards de rol
   ========================================================================== */
import { Auth } from '../../api.js';
import { toast } from '../../core/toast.js';

/** Navegación lateral del panel (los usuarios solo para administradores). */
export function adminNav(active) {
  const items = [
    ['#/admin', 'dashboard', '01', 'Resumen'],
    ['#/admin/productos', 'productos', '02', 'Productos'],
    ['#/admin/pedidos', 'pedidos', '03', 'Pedidos'],
  ];
  if (Auth.canManageUsers) {
    items.push(['#/admin/usuarios', 'usuarios', '04', 'Usuarios']);
    items.push(['#/admin/parametros', 'parametros', '05', 'Parámetros']);
    items.push(['#/admin/api', 'api', '06', 'API y documentación']);
  }
  return `<nav class="admin-nav">
    <div class="admin-nav-title">Taller · Bonsole</div>
    ${items
      .map(([href, key, num, label]) => `<a href="${href}" class="${active === key ? 'active' : ''}"><span class="nav-num">${num}</span>${label}</a>`)
      .join('')}
    <div class="admin-nav-foot">
      <a href="#/">Ver tienda →</a>
      <a href="#/cuenta">Mi cuenta →</a>
      <button type="button" class="admin-logout" data-logout>Cerrar sesión</button>
    </div>
  </nav>`;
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
