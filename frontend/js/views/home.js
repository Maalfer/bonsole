/* ==========================================================================
   Bonsole · Vista: Inicio
   ========================================================================== */
import { api } from '../api.js';
import { mount, loading, activeNav } from '../core/dom.js';
import { esc, imgPos } from '../core/format.js';
import { State } from '../core/state.js';
import { productCard } from '../components/product-card.js';

const FEATURES = [
  ['01', 'Tejido a mano', 'En el taller, no en una cadena.'],
  ['02', 'Telas elegidas', 'Chenilla, pana y tejidos con cuerpo.'],
  ['03', 'Herrajes dorados', 'Cadenas y broches que se ven.'],
  ['04', 'Desde España', '24–48 h a península.'],
];

export async function viewHome() {
  const navToken = activeNav();
  mount(loading(), undefined, navToken);
  const [featured, newest, cats] = await Promise.all([
    api.products('featured=true&limit=4'),
    api.products('sort=newest&limit=6'),
    api.categories(),
  ]);
  State.cats = cats;

  const heroPick = (featured.items.length ? featured.items : newest.items).slice(0, 2);
  const total = cats.categories.reduce((sum, c) => sum + c.count, 0);
  const art = heroPick.length
    ? `
      <figure class="hero-main">
        <img src="${esc(heroPick[0].image)}" alt="${esc(heroPick[0].name)}"${imgPos(heroPick[0])}>
        <figcaption>Pieza nº ${String(heroPick[0].id).padStart(4, '0')} · ${esc(heroPick[0].name)}</figcaption>
      </figure>
      ${heroPick[1] ? `<figure class="hero-side"><img src="${esc(heroPick[1].image)}" alt="${esc(heroPick[1].name)}"${imgPos(heroPick[1])}></figure>` : ''}
      <span class="hero-stamp">Hecho<br>a mano</span>`
    : '<div class="skeleton" style="grid-column:span 2;height:100%"></div>';

  mount(
    `
    <section class="hero container">
      <div class="hero-copy">
        <div class="eyebrow">Colección permanente · Series cortas</div>
        <h1>Bolsos tejidos <em>uno a uno</em></h1>
        <p>Chenilla, pana y herrajes dorados. Los cortamos, tejemos y montamos a mano; salen pocos y se envían desde España.</p>
        <div class="hero-actions">
          <a class="btn" href="#/tienda">Ver la colección</a>
          <a class="btn btn-outline" href="#/tienda?cat=Totes">Ver totes</a>
        </div>
        <p class="hero-note">${total} piezas en catálogo · Cada bolso es una sola unidad</p>
      </div>
      <div class="hero-art">${art}</div>
    </section>

    <section class="section"><div class="container feature-strip">
      ${FEATURES.map(([n, title, text]) => `<div class="feature-item"><div class="ico">${n}</div><h4>${title}</h4><p>${text}</p></div>`).join('')}
    </div></section>

    <section class="section" style="padding-top:0"><div class="container">
      <div class="section-head">
        <div><div class="eyebrow">Para empezar</div><h2>La selección</h2></div>
        <a class="link" href="#/tienda">Ver todos →</a>
      </div>
      <div class="product-grid">${featured.items.map(productCard).join('')}</div>
    </div></section>

    <section class="section" style="padding-top:0"><div class="container">
      <div class="section-head"><div><div class="eyebrow">Índice</div><h2>Por forma y por tela</h2></div></div>
      <div class="category-list">
        ${cats.categories
          .map(
            (c, i) => `<a href="#/tienda?cat=${encodeURIComponent(c.name)}"><span class="cat-num">${String(i + 1).padStart(2, '0')}</span><span class="cat-name">${esc(c.name)}</span><span class="cat-count">${c.count} piezas</span><span class="cat-arrow">→</span></a>`
          )
          .join('')}
      </div>
    </div></section>

    <section class="section" style="padding-top:0"><div class="container">
      <div class="section-head"><div><div class="eyebrow">Últimas piezas</div><h2>Recién salidos del taller</h2></div><a class="link" href="#/tienda?sort=newest">Ver más →</a></div>
      <div class="product-grid">${newest.items.map(productCard).join('')}</div>
    </div></section>
  `,
    undefined,
    navToken
  );
}
