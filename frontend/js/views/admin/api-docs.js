/* ==========================================================================
   Bonsole · Admin · Documentación de la API (solo administradores)
   ========================================================================== */
import { api } from '../../api.js';
import { $, mount, activeNav } from '../../core/dom.js';
import { esc } from '../../core/format.js';
import { toast } from '../../core/toast.js';
import { adminNav, adminGuard } from './layout.js';

const CURL_LOGIN = `TOKEN=$(curl -s -X POST https://bonsole.es/api/auth/login \\
  -H 'Content-Type: application/json' \\
  -d '{"identifier":"admin","password":"TU_CONTRASEÑA"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["access_token"])')`;

const CURL_BULK = `curl -X POST https://bonsole.es/api/admin/products/bulk \\
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \\
  -d '[{"name":"Bolso solapa artesanal","category":"Solapa","price":89.90}]'`;

const CURL_CSV = `curl -X POST https://bonsole.es/api/admin/products/bulk-csv \\
  -H "Authorization: Bearer $TOKEN" \\
  -F 'file=@productos.csv;type=text/csv'`;

export function viewAdminApiDocs() {
  const navToken = activeNav();
  if (!adminGuard()) return;

  mount(`<div class="container">
    <div class="admin-layout">
      ${adminNav('api')}
      <div>
        <h1 class="page-title">API para herramientas externas</h1>
        <p class="muted">Documentación y ejemplos para integrar Bonsole con herramientas de terceros. Solo disponible para administradores.</p>
        <div class="panel">
          <h3>Referencia interactiva (Swagger)</h3>
          <p><a class="btn" href="/api/admin/docs" target="_blank" rel="noopener">Abrir Swagger UI ↗</a>
          <a class="btn btn-outline" href="/api/admin/openapi.json" target="_blank" rel="noopener">Especificación OpenAPI ↗</a></p>
          <p class="muted small">La página detecta tu sesión de administrador (almacenada en este navegador). Para una herramienta externa, obtén un token con el primer ejemplo de abajo.</p>
        </div>
        <div class="panel">
          <h3>1. Obtener token de administrador</h3>
          <pre class="code-block">${esc(CURL_LOGIN)}</pre>
          <h3>2. Subir productos en lote (JSON)</h3>
          <p class="muted">Máximo 200 piezas por petición. Se valida todo el lote: si una fila falla, no se crea ninguna. <code>is_sold</code> y <code>is_active</code> son opcionales.</p>
          <pre class="code-block">${esc(CURL_BULK)}</pre>
          <h3>3. Subir productos en lote (CSV)</h3>
          <p class="muted">La columna <code>name</code> es obligatoria; el resto son opcionales: <code>category, material, description, price, compare_at_price, dimensions, image, slug, is_sold, is_active, is_featured</code>.</p>
          <pre class="code-block">${esc(CURL_CSV)}</pre>
        </div>
        <div class="panel">
          <h3>Prueba rápida: cargar un lote desde CSV</h3>
          <div id="bulk-msg"></div>
          <form id="bulk-form">
            <div class="field"><label>Archivo CSV (UTF-8)</label><input class="input" type="file" name="file" accept=".csv,text/csv" required></div>
            <button class="btn" type="submit">Subir lote</button>
          </form>
        </div>
      </div>
    </div>
  </div>`, undefined, navToken);

  $('#bulk-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = new FormData(e.target).get('file');
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    try {
      const res = await api.bulkProductsCsv(file);
      $('#bulk-msg').innerHTML = `<div class="${res.failed ? 'form-error' : 'form-ok'}">Creados ${res.created} de ${res.total}. ${res.errors.length ? esc(res.errors.map((x) => `fila ${x.row}: ${x.error}`).join(' · ')) : ''}</div>`;
      toast(`Lote procesado: ${res.created} producto(s)`, 'ok');
    } catch (err) {
      $('#bulk-msg').innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
    } finally {
      btn.disabled = false;
    }
  });
}
