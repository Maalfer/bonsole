/* ==========================================================================
   Bonsole · Tarjeta de producto y esqueletos de carga
   ========================================================================== */
import { esc, imgPos, money } from '../core/format.js';
import { State } from '../core/state.js';

/**
 * Devuelve el HTML de una tarjeta de producto y lo cachea en el estado.
 * @param {any} p
 */
export function productCard(p) {
  State.products.set(p.id, p);
  const off =
    p.discount_percent ||
    (p.compare_at_price > p.price ? Math.round((1 - p.price / p.compare_at_price) * 100) : 0);
  const out = !!p.is_sold;
  return `
    <article class="product-card">
      <div class="product-media">
        <img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy"${imgPos(p)}>
        <a class="media-link" href="#/producto/${esc(p.slug)}" aria-label="${esc(p.name)}"></a>
        ${off ? `<span class="badge" style="z-index:2">-${off}%</span>` : ''}
        ${!off && p.is_featured ? `<span class="badge soft" style="z-index:2">Destacado</span>` : ''}
        ${out ? `<span class="badge sold" style="z-index:2">Vendido</span>` : ''}
      </div>
      <div class="product-body">
        <span class="product-cat">${esc(p.category)}</span>
        <h3 class="product-name"><a href="#/producto/${esc(p.slug)}">${esc(p.name)}</a></h3>
        <div class="stars">★★★★★ <span class="muted small">(${((p.id * 7 + 13) % 40) + 8})</span></div>
        <div class="price-row">
          <span class="price">${money(p.price)}</span>
          ${p.compare_at_price > p.price ? `<span class="price-old">${money(p.compare_at_price)}</span>` : ''}
        </div>
        <div class="product-quick">
          <button class="btn btn-block ${out ? '' : 'btn-gold'}" data-add="${p.id}" ${out ? 'disabled' : ''}>${out ? 'Vendido' : 'Añadir al carrito'}</button>
        </div>
      </div>
    </article>`;
}

/** Rejilla de tarjetas "esqueleto" durante la carga. */
export const gridSkeleton = (n = 8) =>
  `<div class="product-grid">${Array.from({ length: n }, () => '<div class="skeleton skeleton-card"></div>').join('')}</div>`;
