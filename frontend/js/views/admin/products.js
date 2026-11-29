/* ==========================================================================
   Bonsole · Admin · Productos (listado, alta/edición y borrado)
   ========================================================================== */
import { api } from '../../api.js';
import { $, app, mount, loading, activeNav } from '../../core/dom.js';
import { esc, imgPos, money } from '../../core/format.js';
import { State } from '../../core/state.js';
import { toast } from '../../core/toast.js';
import { openModal, closeModal } from '../../core/modal.js';
import { adminNav, staffGuard } from './layout.js';

export async function viewAdminProducts() {
  const navToken = activeNav();
  if (!staffGuard()) return;
  mount(loading(), undefined, navToken);
  const data = await api.products('include_inactive=true&limit=60&sort=newest');

  mount(
    `<div class="container">
      <div class="admin-layout">
        ${adminNav('productos')}
        <div>
          <div class="toolbar">
            <h1 class="page-title" style="margin:0">Productos <span class="muted small">(${data.total})</span></h1>
            <button class="btn" id="new-product">+ Nuevo producto</button>
          </div>
          <div class="table-wrap">
            <table class="data">
              <thead><tr><th></th><th>Nombre</th><th>Categoría</th><th>Precio</th><th>Disponibilidad</th><th>Estado</th><th>Acciones</th></tr></thead>
              <tbody>
                ${data.items
                  .map(
                    (p) => `<tr>
                  <td><img class="thumb" src="${esc(p.image)}" alt=""${imgPos(p)}></td>
                  <td><a href="#/producto/${esc(p.slug)}"><strong>${esc(p.name)}</strong></a><br><span class="muted small">${esc(p.material)}</span></td>
                  <td>${esc(p.category)}</td>
                  <td>${money(p.price)}${p.compare_at_price > p.price ? `<br><span class="muted small" style="text-decoration:line-through">${money(p.compare_at_price)}</span>` : ''}</td>
                  <td><label class="filter-opt sold-toggle"><input type="checkbox" data-sold="${p.id}" ${p.is_sold ? 'checked' : ''}> ${p.is_sold ? '<span class="tag off">Vendido</span>' : '<span class="tag">Disponible</span>'}</label></td>
                  <td>${p.is_active ? '<span class="tag">Activo</span>' : '<span class="tag off">Oculto</span>'}</td>
                  <td><div class="row-actions"><button class="btn btn-sm btn-outline" data-edit="${p.id}">Editar</button><button class="btn btn-sm btn-ghost" data-del="${p.id}" style="color:var(--danger)">Borrar</button></div></td>
                </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>`,
    () => {
      State.adminProducts = data.items;
      $('#new-product').addEventListener('click', () => openProductModal(null));
      app.querySelectorAll('[data-sold]').forEach((cb) =>
        cb.addEventListener('change', async () => {
          const p = State.adminProducts.find((x) => x.id === +cb.dataset.sold);
          const sold = cb.checked;
          cb.disabled = true;
          try {
            await api.updateProduct(p.id, { is_sold: sold });
            p.is_sold = sold;
            toast(sold ? `${p.name} marcado como vendido` : `${p.name} disponible de nuevo`, 'ok');
            viewAdminProducts();
          } catch (err) {
            cb.checked = !sold;
            toast(err.message, 'err');
          } finally {
            cb.disabled = false;
          }
        })
      );
      app.querySelectorAll('[data-edit]').forEach((b) =>
        b.addEventListener('click', () => openProductModal(State.adminProducts.find((p) => p.id === +b.dataset.edit)))
      );
      app.querySelectorAll('[data-del]').forEach((b) =>
        b.addEventListener('click', async () => {
          const p = State.adminProducts.find((x) => x.id === +b.dataset.del);
          if (!confirm(`¿Borrar "${p.name}"? Esta acción no se puede deshacer.`)) return;
          try {
            await api.deleteProduct(p.id);
            toast('Producto borrado', 'ok');
            viewAdminProducts();
          } catch (err) {
            toast(err.message, 'err');
          }
        })
      );
    },
    navToken
  );
}

/* --------------------------------------------------------------------------
   Editor de encuadre: caja móvil (estilo WhatsApp) sobre la imagen completa.
   La caja se puede arrastrar y redimensionar; "zoom" la reduce para recortar
   más. El recorte se aplica en el servidor y se guarda como imagen nueva.
   ------------------------------------------------------------------------ */
const PLACEHOLDER_IMG = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="400" height="500"%3E%3Crect width="400" height="500" fill="%23f2ece4"/%3E%3Ctext x="200" y="255" text-anchor="middle" font-family="sans-serif" fill="%23999"%3ESin imagen%3C/text%3E%3C/svg%3E';

function initCropEditor(modal) {
  const imageInput = modal.querySelector('#pm-image');
  const stage = modal.querySelector('#pm-crop-stage');
  const frame = modal.querySelector('#pm-crop-frame');
  const zoom = modal.querySelector('#pm-crop-zoom');
  const zoomVal = modal.querySelector('#pm-crop-zoom-val');
  const msg = modal.querySelector('#pm-crop-msg');
  const fileName = modal.querySelector('#pm-file-name');

  let crop = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
  let pendingSrc = null; // imagen recién subida, aún sin recortar

  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

  function paint() {
    frame.style.left = (crop.x * 100) + '%';
    frame.style.top = (crop.y * 100) + '%';
    frame.style.width = (crop.w * 100) + '%';
    frame.style.height = (crop.h * 100) + '%';
  }

  function setZoom(value) {
    const size = clamp(100 - Number(value), 20, 100) / 100;
    // Mantiene el centro de la caja al cambiar el tamaño.
    const cx = crop.x + crop.w / 2;
    const cy = crop.y + crop.h / 2;
    crop.w = size;
    crop.h = size;
    crop.x = clamp(cx - size / 2, 0, 1 - size);
    crop.y = clamp(cy - size / 2, 0, 1 - size);
    zoomVal.textContent = value + '%';
    paint();
  }

  function setImage(url) {
    const src = url || PLACEHOLDER_IMG;
    const img = stage.querySelector('img');
    const fitStage = () => {
      // El stage adopta la proporcion real de la imagen: la caja siempre
      // corresponde a pixels de la foto, nunca a zonas vacias del contenedor.
      if (img.naturalWidth && img.naturalHeight) {
        stage.style.aspectRatio = img.naturalWidth + ' / ' + img.naturalHeight;
        stage.style.maxHeight = '380px';
        stage.style.width = 'auto';
        stage.style.maxWidth = '100%';
      }
    };
    img.onload = fitStage;
    img.src = src;
    if (img.complete) fitStage();
    crop = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
    zoom.value = 20;
    zoomVal.textContent = '20%';
    pendingSrc = null;
    msg.textContent = '';
    paint();
  }

  // Arrastre de la caja (también funciona con el dedo en móvil).
  let drag = null;
  frame.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.crop-handle')) return;
    drag = { mode: 'move', startX: e.clientX, startY: e.clientY, crop: { ...crop } };
    frame.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  frame.querySelectorAll('.crop-handle').forEach((handle) => {
    handle.addEventListener('pointerdown', (e) => {
      drag = { mode: handle.dataset.handle, startX: e.clientX, startY: e.clientY, crop: { ...crop } };
      frame.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
  });
  frame.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const r = stage.getBoundingClientRect();
    const dx = (e.clientX - drag.startX) / r.width;
    const dy = (e.clientY - drag.startY) / r.height;
    const c = drag.crop;
    if (drag.mode === 'move') {
      crop.x = clamp(c.x + dx, 0, 1 - c.w);
      crop.y = clamp(c.y + dy, 0, 1 - c.h);
    } else {
      const min = 0.15;
      let { x, y, w, h } = c;
      if (drag.mode.includes('e')) w = clamp(c.w + dx, min, 1 - c.x);
      if (drag.mode.includes('s')) h = clamp(c.h + dy, min, 1 - c.y);
      if (drag.mode.includes('w')) {
        const nx = clamp(c.x + dx, 0, c.x + c.w - min);
        w = c.w + (c.x - nx);
        x = nx;
      }
      if (drag.mode.includes('n')) {
        const ny = clamp(c.y + dy, 0, c.y + c.h - min);
        h = c.h + (c.y - ny);
        y = ny;
      }
      Object.assign(crop, { x, y, w, h });
    }
    paint();
  });
  const endDrag = () => { drag = null; };
  frame.addEventListener('pointerup', endDrag);
  frame.addEventListener('pointercancel', endDrag);

  zoom.addEventListener('input', () => setZoom(zoom.value));

  modal.querySelector('#pm-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const label = modal.querySelector('#pm-file-label');
    label.textContent = 'Subiendo…';
    try {
      const res = await api.upload(file);
      imageInput.value = res.url;
      fileName.textContent = file.name;
      setImage(res.url);
      pendingSrc = res.url;
      msg.textContent = 'Ajusta la caja y pulsa «Aplicar recorte» antes de guardar.';
      toast('Imagen subida', 'ok');
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      label.textContent = 'Examinar…';
    }
  });

  imageInput.addEventListener('change', () => setImage(imageInput.value.trim()));

  modal.querySelector('#pm-crop-apply').addEventListener('click', async (e) => {
    const src = pendingSrc || imageInput.value.trim();
    if (!src || src === PLACEHOLDER_IMG) {
      msg.textContent = 'Sube una imagen o escribe una URL antes de recortar.';
      return;
    }
    e.target.disabled = true;
    msg.textContent = 'Recortando…';
    try {
      const res = await api.cropImage(src, crop);
      imageInput.value = res.url;
      fileName.textContent = res.filename;
      setImage(res.url);
      toast('Recorte aplicado', 'ok');
    } catch (err) {
      msg.textContent = err.message;
      toast(err.message, 'err');
    } finally {
      e.target.disabled = false;
    }
  });

  setImage(imageInput.value.trim());
}

function openProductModal(p) {
  const editing = !!p;
  const v = (k, d = '') => (p && p[k] != null ? p[k] : d);
  const html = `
    <div class="modal-head"><h3>${editing ? 'Editar producto' : 'Nuevo producto'}</h3><button class="icon-btn" data-close>✕</button></div>
    <div class="modal-body">
      <div id="pm-error"></div>
      <form id="pm-form">
        <div class="field"><label>Nombre *</label><input class="input" name="name" required value="${esc(v('name'))}"></div>
        <div class="grid-2">
          <div class="field"><label>Categoría</label><input class="input" name="category" value="${esc(v('category', 'Solapa'))}" list="cat-list"><datalist id="cat-list"><option>Solapa</option><option>Totes</option><option>Redondos</option><option>Mano</option><option>General</option></datalist></div>
          <div class="field"><label>Material</label><input class="input" name="material" value="${esc(v('material'))}" placeholder="Tejido, Ganchillo…"></div>
        </div>
        <div class="field"><label>Descripción</label><textarea class="input" name="description" rows="3">${esc(v('description'))}</textarea></div>
        <div class="grid-2">
          <div class="field"><label>Precio (€) *</label><input class="input" type="number" step="0.01" min="0" name="price" required value="${v('price')}"></div>
          <div class="field"><label>Precio anterior (€)</label><input class="input" type="number" step="0.01" min="0" name="compare_at_price" value="${v('compare_at_price', '')}"></div>
        </div>
        <div class="grid-2">
          <div class="field"><label>Estado de la pieza</label><label class="filter-opt"><input type="checkbox" name="is_sold" ${v('is_sold', false) ? 'checked' : ''}> Vendida (no disponible)</label><div class="hint">Cada bolso es una pieza única: está disponible o vendida.</div></div>
          <div class="field"><label>Medidas</label><input class="input" name="dimensions" value="${esc(v('dimensions'))}" placeholder="1200x900"></div>
        </div>
        <div class="field"><label>Imagen (URL o archivo)</label><input class="input" name="image" id="pm-image" value="${esc(v('image'))}" placeholder="/media/… o https://…"></div>
        <div class="field">
          <div class="file-upload">
            <input type="file" id="pm-file" class="vh" accept="image/*">
            <label class="file-btn" for="pm-file" title="Seleccionar imagen">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>
              </svg>
              <span id="pm-file-label">Examinar…</span>
            </label>
            <span class="file-name" id="pm-file-name">${v('image') ? 'Imagen actual' : 'Ningún archivo seleccionado'}</span>
          </div>
          <div class="hint">Sube una imagen (se guarda en el servidor, máx. 8 MB).</div>
        </div>
        <div class="crop-editor">
          <label>Encuadre de la foto <span class="muted small">(caja movil)</span></label>
          <div class="crop-stage" id="pm-crop-stage">
            <img src="${esc(v('image'))}" alt="Imagen a recortar">
            <div class="crop-frame" id="pm-crop-frame">
              <span class="crop-handle nw" data-handle="nw"></span>
              <span class="crop-handle ne" data-handle="ne"></span>
              <span class="crop-handle sw" data-handle="sw"></span>
              <span class="crop-handle se" data-handle="se"></span>
            </div>
          </div>
          <div class="crop-controls">
            <div>
              <label for="pm-crop-zoom">Zoom del recorte <span class="hint-val" id="pm-crop-zoom-val">20%</span></label>
              <input type="range" id="pm-crop-zoom" min="0" max="80" value="20">
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="pm-crop-apply">✂ Aplicar recorte</button>
          </div>
          <p class="hint" id="pm-crop-msg">Arrastra la caja sobre la zona del bolso y ajusta el zoom. El recorte se aplica a la imagen antes de guardar el producto.</p>
          <input type="hidden" name="image_position" id="pm-position" value="50% 50%">
        </div>
        <div class="grid-2" style="margin-top:1rem">
          <label class="filter-opt"><input type="checkbox" name="is_active" ${v('is_active', true) ? 'checked' : ''}> Visible en la tienda</label>
          <label class="filter-opt"><input type="checkbox" name="is_featured" ${v('is_featured', false) ? 'checked' : ''}> Destacado</label>
        </div>
      </form>
    </div>
    <div class="modal-foot"><button class="btn btn-outline" data-close>Cancelar</button><button class="btn" id="pm-save">${editing ? 'Guardar' : 'Crear producto'}</button></div>`;

  const modal = openModal(html, { wide: true });
  if (!modal) return;
  modal.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeModal));

  initCropEditor(modal);

  modal.querySelector('#pm-save').addEventListener('click', async (e) => {
    const form = modal.querySelector('#pm-form');
    if (!form.reportValidity()) return;
    const fd = new FormData(form);
    const body = {
      name: fd.get('name'),
      category: fd.get('category') || 'General',
      material: fd.get('material') || '',
      description: fd.get('description') || '',
      price: parseFloat(fd.get('price')) || 0,
      compare_at_price: fd.get('compare_at_price') ? parseFloat(fd.get('compare_at_price')) : null,
      is_sold: fd.get('is_sold') === 'on',
      dimensions: fd.get('dimensions') || '',
      image: fd.get('image') || '',
      image_position: fd.get('image_position') || '50% 50%',
      is_active: fd.get('is_active') === 'on',
      is_featured: fd.get('is_featured') === 'on',
    };
    e.target.disabled = true;
    try {
      if (editing) await api.updateProduct(p.id, body);
      else await api.createProduct(body);
      closeModal();
      toast(editing ? 'Producto actualizado' : 'Producto creado', 'ok');
      viewAdminProducts();
    } catch (err) {
      modal.querySelector('#pm-error').innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
      e.target.disabled = false;
    }
  });
}
