/* ==========================================================================
   Bonsole · Vista: Detalle de producto
   ========================================================================== */
import { api } from '../api.js';
import { $, mount, loading, activeNav } from '../core/dom.js';
import { esc, imgPos, money } from '../core/format.js';
import { State } from '../core/state.js';
import { FREE_SHIPPING } from '../core/config.js';
import { addToCart } from '../services/cart.js';

export async function viewProduct(slug) {
  const navToken = activeNav();
  mount(loading(), undefined, navToken);
  let p;
  try {
    p = await api.product(slug);
  } catch {
    mount(`<div class="container page"><div class="cart-empty"><h2>Producto no encontrado</h2><a class="btn" href="#/tienda">Volver a la tienda</a></div></div>`, undefined, navToken);
    return;
  }
  State.products.set(p.id, p);

  const off = p.compare_at_price > p.price ? Math.round((1 - p.price / p.compare_at_price) * 100) : 0;
  const out = !!p.is_sold;
  const stockClass = out ? 'out' : '';
  const stockText = out ? 'Vendido' : 'Disponible';

  mount(
    `
    <div class="container page">
      <div class="breadcrumb"><a href="#/">Inicio</a> / <a href="#/tienda?cat=${encodeURIComponent(p.category)}">${esc(p.category)}</a> / <span>${esc(p.name)}</span></div>
      <div class="product-detail">
        <div class="gallery-main"><img src="${esc(p.image)}" alt="${esc(p.name)}"${imgPos(p)}></div>
        <div class="detail-info">
          <span class="product-cat">${esc(p.category)} · ${esc(p.material)}</span>
          <h1>${esc(p.name)}</h1>
          <div class="stars">★★★★★ <span class="muted small">Valoraciones verificadas</span></div>
          <div class="detail-price">
            <span class="price">${money(p.price)}</span>
            ${p.compare_at_price > p.price ? `<span class="price-old">${money(p.compare_at_price)}</span><span class="price-off">Ahorras ${money(p.compare_at_price - p.price)}${off ? ` (-${off}%)` : ''}</span>` : ''}
          </div>
          <p class="detail-desc">${esc(p.description)}</p>
          <p class="stock-pill ${stockClass}">● ${stockText}</p>
          <ul class="spec-list">
            <li><span>Categoría</span><span>${esc(p.category)}</span></li>
            <li><span>Material</span><span>${esc(p.material || '—')}</span></li>
            ${p.dimensions ? `<li><span>Medidas</span><span>${esc(p.dimensions)} px</span></li>` : ''}
            <li><span>Referencia</span><span>BSL-${String(p.id).padStart(4, '0')}</span></li>
          </ul>
          <div class="buy-row">
            <button class="btn btn-gold" id="add-detail" data-add="${p.id}" ${out ? 'disabled' : ''} style="flex:1;min-width:200px">${out ? 'Vendido' : 'Añadir al carrito'}</button>
          </div>
          ${!out ? '<a class="btn btn-outline btn-block" id="buy-now">Comprar ahora</a>' : ''}
          <p class="ai-note">ℹ️ Las imágenes han sido creadas con IA. El tamaño real del producto puede diferir del que se aprecia en la imagen en comparación con otros objetos.</p>
          <div class="trust-row">
            <span>🚚 Envío gratis +${money(FREE_SHIPPING)}</span>
            <span>↩️ 14 días de devolución</span>
            <span>🔒 Pago seguro</span>
          </div>
        </div>
      </div>
    </div>
  `,
    () => {
      $('#buy-now')?.addEventListener('click', async () => {
        await addToCart(p, 1, { openDrawer: false });
        location.hash = '#/checkout';
      });
    },
    navToken
  );
}
