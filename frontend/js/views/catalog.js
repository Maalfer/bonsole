/* ==========================================================================
   Bonsole · Vista: Catálogo (con filtros, orden y paginación)
   ========================================================================== */
import { api } from '../api.js';
import { $, mount, activeNav } from '../core/dom.js';
import { esc } from '../core/format.js';
import { State } from '../core/state.js';
import { productCard } from '../components/product-card.js';

export async function viewCatalog(params) {
  const navToken = activeNav();
  State.lastCatalogPath = '#/tienda' + (location.hash.includes('?') ? '?' + location.hash.split('?')[1] : '');
  const page = Math.max(1, parseInt(params.page || '1', 10));

  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.cat) qs.set('category', params.cat);
  if (params.mat || params.mats) qs.set('material', params.mat || params.mats);
  if (params.min) qs.set('min_price', params.min);
  if (params.max) qs.set('max_price', params.max);
  if (params.sort) qs.set('sort', params.sort);
  if (params.feat) qs.set('featured', 'true');
  qs.set('limit', '12');
  qs.set('page', page);

  if (!State.cats) State.cats = await api.categories();
  const cats = State.cats;
  const data = await api.products(qs.toString());

  const activeCat = params.cat || '';
  const activeMat = params.mat || params.mats || '';
  const sort = params.sort || 'newest';

  const catOpts =
    `<label class="filter-opt"><input type="radio" name="f-cat" value="" ${!activeCat ? 'checked' : ''} data-filter> Todas <span class="count">${cats.categories.reduce((s, c) => s + c.count, 0)}</span></label>` +
    cats.categories
      .map((c) => `<label class="filter-opt"><input type="radio" name="f-cat" value="${esc(c.name)}" ${activeCat === c.name ? 'checked' : ''} data-filter> ${esc(c.name)} <span class="count">${c.count}</span></label>`)
      .join('');
  const matOpts =
    `<label class="filter-opt"><input type="radio" name="f-mat" value="" ${!activeMat ? 'checked' : ''} data-filter> Todos</label>` +
    cats.materials
      .map((m) => `<label class="filter-opt"><input type="radio" name="f-mat" value="${esc(m.name)}" ${activeMat === m.name ? 'checked' : ''} data-filter> ${esc(m.name)} <span class="count">${m.count}</span></label>`)
      .join('');

  const pagination =
    data.pages > 1
      ? `<div class="chips" style="justify-content:center;margin-top:2rem">${Array.from({ length: data.pages }, (_, i) => i + 1)
          .map((n) => `<a class="chip ${n === data.page ? 'active' : ''}" href="${buildCatalogHref({ ...params, page: n })}">${n}</a>`)
          .join('')}</div>`
      : '';

  mount(
    `
    <div class="container page">
      <div class="breadcrumb"><a href="#/">Inicio</a> / <span>Tienda</span>${activeCat ? ' / <span>' + esc(activeCat) + '</span>' : ''}</div>
      <div class="section-head" style="margin-bottom:1rem">
        <div><h2>${params.q ? `Resultados para “${esc(params.q)}”` : (activeCat || activeMat || 'Todo el catálogo')}</h2>
        <p class="muted small" style="margin:0">${data.total} ${data.total === 1 ? 'producto' : 'productos'}</p></div>
      </div>
      <div class="catalog-layout">
        <aside class="filters" id="filters">
          <h4>Categoría</h4><div class="filter-opts">${catOpts}</div>
          <h4>Material</h4><div class="filter-opts">${matOpts}</div>
          <h4>Precio</h4>
          <div class="range-row">
            <input type="number" id="f-min" placeholder="Min" value="${esc(params.min || '')}" min="0">
            <span>–</span>
            <input type="number" id="f-max" placeholder="Max" value="${esc(params.max || '')}" min="0">
          </div>
          <button class="btn btn-outline btn-sm btn-block" id="f-apply" style="margin-top:.6rem">Aplicar precio</button>
          <button class="btn btn-ghost btn-sm btn-block" id="f-clear" style="margin-top:.4rem">Limpiar filtros</button>
        </aside>
        <div>
          <div class="catalog-toolbar">
            <button class="btn btn-outline btn-sm filter-toggle" id="filter-toggle">⚙ Filtros</button>
            <span class="muted small">Página ${data.page} de ${data.pages}</span>
            <div class="toolbar-controls">
              <label class="muted small">Ordenar</label>
              <select class="select" id="f-sort">
                <option value="newest" ${sort === 'newest' ? 'selected' : ''}>Novedades</option>
                <option value="price_asc" ${sort === 'price_asc' ? 'selected' : ''}>Precio: menor a mayor</option>
                <option value="price_desc" ${sort === 'price_desc' ? 'selected' : ''}>Precio: mayor a menor</option>
                <option value="name" ${sort === 'name' ? 'selected' : ''}>Nombre A-Z</option>
              </select>
            </div>
          </div>
          ${data.items.length ? `<div class="product-grid">${data.items.map(productCard).join('')}</div>` : '<div class="cart-empty"><h3>Sin resultados</h3><p class="muted">Prueba con otros filtros.</p></div>'}
          ${pagination}
        </div>
      </div>
    </div>
  `,
    () => {
      $('#filter-toggle')?.addEventListener('click', () => $('#filters').classList.toggle('open'));

      const nav = (extra = {}) => {
        const next = { ...params, page: 1, ...extra };
        Object.keys(next).forEach((k) => {
          if (next[k] === '' || next[k] == null) delete next[k];
        });
        location.hash = buildCatalogHref(next).slice(1);
      };

      $('#filters')
        ?.querySelectorAll('[data-filter]')
        .forEach((inp) =>
          inp.addEventListener('change', () => {
            const cat = document.querySelector('input[name="f-cat"]:checked')?.value || '';
            const mat = document.querySelector('input[name="f-mat"]:checked')?.value || '';
            nav({ cat, mat });
          })
        );
      $('#f-sort')?.addEventListener('change', (e) => nav({ sort: e.target.value }));
      $('#f-apply')?.addEventListener('click', () => nav({ min: $('#f-min').value, max: $('#f-max').value }));
      $('#f-clear')?.addEventListener('click', () => {
        location.hash = '#/tienda';
      });
    },
    navToken
  );
}

/** Construye un href de catálogo a partir de un objeto de parámetros. */
export function buildCatalogHref(p) {
  const qs = new URLSearchParams();
  ['q', 'cat', 'mat', 'min', 'max', 'sort', 'feat', 'page'].forEach((k) => {
    if (p[k]) qs.set(k, p[k]);
  });
  const s = qs.toString();
  return '#/tienda' + (s ? '?' + s : '');
}
