/* ==========================================================================
   Bonsole · Vistas estáticas (información)
   ========================================================================== */
import { mount } from '../core/dom.js';
import { esc } from '../core/format.js';
import { SITE } from '../core/config.js';

export function viewStatic(title, body, navToken) {
  mount(`<div class="container page"><h1 class="page-title">${esc(title)}</h1><div class="card" style="max-width:720px">${body}</div></div>`, undefined, navToken);
}

export const viewShipping = () =>
  viewStatic(
    'Envíos y devoluciones',
    '<p>Enviamos a toda la península en 24-48h. Envío gratuito en pedidos superiores a 79 €. Dispones de 14 días para devoluciones.</p>'
  );

export const viewContact = () =>
  viewStatic('Contacto', `<p>Escríbenos a <a class="link" href="mailto:${SITE.email}">${SITE.email}</a> y te responderemos en menos de 24h.</p>`);

export const viewNotFound = (navToken) =>
  viewStatic('Página no encontrada', '<p>La página que buscas no existe.</p><a class="btn" href="#/">Ir al inicio</a>', navToken);
