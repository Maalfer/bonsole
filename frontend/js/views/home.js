/* ==========================================================================
   Bonsole · Vista: Inicio
   ========================================================================== */
import { api } from '../api.js';
import { mount, loading, activeNav } from '../core/dom.js';
import { esc, imgPos, money } from '../core/format.js';
import { State } from '../core/state.js';
import { FREE_SHIPPING } from '../core/config.js';
import { productCard } from '../components/product-card.js';

export async function viewHome() {
  const navToken = activeNav();
  mount(loading(), undefined, navToken);
  const [featured, newest, cats] = await Promise.all([
    api.products('featured=true&limit=4'),
    api.products('sort=newest&limit=8'),
    api.categories(),
  ]);
  State.cats = cats;

  const heroPick = (featured.items.length ? featured.items : newest.items).slice(0, 3);
  const art = heroPick.map((p) => `<figure><img src="${esc(p.image)}" alt="${esc(p.name)}"${imgPos(p)}></figure>`).join('');

  mount(`
    <section class="hero container">
      <div class="hero-copy">
        <div class="eyebrow">Edición limitada · Hecho a mano</div>
        <h1>Bolsos con <em>alma</em> artesanal</h1>
        <p>Cada bolso Bonsole se teje a mano, pieza a pieza. Diseños únicos, materiales nobles y detalles dorados para acompañarte en cada momento.</p>
        <div class="hero-actions">
          <a class="btn" href="#/tienda">Explorar la colección</a>
          <a class="btn btn-outline" href="#/tienda?cat=Totes">Ver totes</a>
        </div>
        <div class="hero-stats">
          <div><strong>${cats.categories.reduce((s, c) => s + c.count, 0)}</strong><span>Diseños únicos</span></div>
          <div><strong>100%</strong><span>Hecho a mano</span></div>
          <div><strong>24-48h</strong><span>Envío exprés</span></div>
        </div>
      </div>
      <div class="hero-art">
        ${art || '<div class="skeleton" style="grid-column:span 2;height:100%"></div>'}
        <div class="hero-badge">🚚 Envío gratis desde <b>${money(FREE_SHIPPING)}</b></div>
      </div>
    </section>

    <section class=" section"><div class="container feature-strip">
      <div class="feature-item"><div class="ico">🧶</div><h4>Tejido a mano</h4><p>Piezas únicas creadas por artesanas</p></div>
      <div class="feature-item"><div class="ico">💎</div><h4>Materiales nobles</h4><p>Telas, chenilla y herrajes dorados</p></div>
      <div class="feature-item"><div class="ico">🚚</div><h4>Envío rápido</h4><p>Entrega en 24-48h en península</p></div>
      <div class="feature-item"><div class="ico">↩️</div><h4>Devolución fácil</h4><p>14 días para cambiar de opinión</p></div>
    </div></section>

    <section class="section" style="padding-top:0"><div class="container">
      <div class="section-head">
        <div><div class="eyebrow">Selección</div><h2>Bolsos destacados</h2></div>
        <a class="link" href="#/tienda">Ver todos →</a>
      </div>
      <div class="product-grid">${featured.items.map(productCard).join('')}</div>
    </div></section>

    <section class="section" style="padding-top:0"><div class="container">
      <div class="section-head"><div><div class="eyebrow">Categorías</div><h2>Encuentra tu estilo</h2></div></div>
      <div class="feature-strip">
        ${cats.categories.map((c) => `<a class="feature-item" href="#/tienda?cat=${encodeURIComponent(c.name)}" style="text-decoration:none"><div class="ico">👝</div><h4>${esc(c.name)}</h4><p>${c.count} modelos</p></a>`).join('')}
      </div>
    </div></section>

    <section class="section" style="padding-top:0"><div class="container">
      <div class="section-head"><div><div class="eyebrow">Recién llegados</div><h2>Novedades</h2></div><a class="link" href="#/tienda?sort=newest">Ver más →</a></div>
      <div class="product-grid">${newest.items.map(productCard).join('')}</div>
    </div></section>
  `, undefined, navToken);
}
