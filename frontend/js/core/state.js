/* ==========================================================================
   Bonsole · Estado de la aplicación (en memoria)
   ========================================================================== */

export const State = {
  /** Último carrito conocido (servidor o local). */
  cart: null,
  /** Categorías y materiales del catálogo (cache). */
  cats: null,
  /** Caché de productos por id (para el alta rápida al carrito). */
  products: new Map(),
  /** Listado de productos en el panel de administración. */
  adminProducts: [],
  /** Última URL de catálogo (para volver desde el detalle). */
  lastCatalogPath: '#/tienda',
};
