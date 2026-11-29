/* ==========================================================================
   Bonsole · Configuración de la interfaz
   Constantes de negocio compartidas por las vistas.
   ========================================================================== */

export const SITE = {
  name: 'Bonsole',
  tagline: 'Bolsos artesanales con alma',
  email: 'hola@bonsole.es',
};

/** Umbral de envío gratuito (€). */
export const FREE_SHIPPING = 79;
/** Coste de envío estándar (€). */
export const SHIPPING_FLAT = 4.95;

export const ANNOUNCE =
  '✦ Envío gratis en pedidos superiores a 79 € · Hecho a mano en España ✦';

/** Estados válidos de un pedido (espejo de `models.ORDER_STATUSES`). */
export const ORDER_STATUSES = ['pendiente', 'pagado', 'enviado', 'entregado', 'cancelado'];

/** Roles disponibles (espejo de `models.VALID_ROLES`). */
export const ROLES = [
  { id: 'admin', label: 'Administrador', icon: '👑', hint: 'Gestiona todo, incluidos los usuarios' },
  { id: 'seller', label: 'Vendedor', icon: '🏷️', hint: 'Gestiona productos y pedidos' },
  { id: 'customer', label: 'Comprador', icon: '🛍️', hint: 'Rol por defecto' },
];

export const ROLE_LABELS = Object.fromEntries(ROLES.map((r) => [r.id, r.label]));
export const ROLE_ICONS = Object.fromEntries(ROLES.map((r) => [r.id, r.icon]));

/** Estados de pago (espejo de `models.PAYMENT_STATUSES`). */
export const PAYMENT_STATUSES = ['pendiente', 'pagado', 'reembolsado', 'fallido'];

/** Etiquetas legibles de los estados de pago. */
export const PAYMENT_STATUS_LABELS = {
  pendiente: 'Pago pendiente',
  pagado: 'Pagado',
  reembolsado: 'Reembolsado',
  fallido: 'Pago fallido',
};

/** Eventos del bus. */
export const EVENTS = {
  CART_UPDATED: 'cart:updated',
  AUTH_CHANGED: 'auth:changed',
};
