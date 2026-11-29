/* ==========================================================================
   Bonsole · Vistas estáticas (información)
   ========================================================================== */
import { mount } from '../core/dom.js';
import { esc } from '../core/format.js';
import { FREE_SHIPPING, SHIPPING_FLAT, SITE } from '../core/config.js';

export function viewStatic(title, body, navToken) {
  mount(`<div class="container page"><h1 class="page-title">${esc(title)}</h1><div class="card" style="max-width:720px">${body}</div></div>`, undefined, navToken);
}

export const viewShipping = () =>
  viewStatic(
    'Envíos y devoluciones',
    `<p>Enviamos desde España en 24–48 h a península. El envío cuesta ${SHIPPING_FLAT.toFixed(2).replace('.', ',')} € y es gratis a partir de ${FREE_SHIPPING} €.</p>
     <p>Si algo no encaja, tienes 14 días para devolverlo. Escríbenos y te indicamos cómo enviarlo de vuelta.</p>
     <p class="muted small">Los pedidos se preparan con calma; no trabajamos con stock de almacén.</p>`
  );

export const viewContact = () =>
  viewStatic(
    'Contacto',
    `<p>Escríbenos a <a class="link" href="mailto:${SITE.email}">${SITE.email}</a>. Respondemos en menos de 24 h.</p>
     <p>Si consultas un pedido, añade su número (BSL–0000) para encontrar más rápido.</p>`
  );

export const viewNotFound = (navToken) =>
  viewStatic('Página no encontrada', '<p>Esta página no está. Vuelve a la tienda.</p><a class="btn" href="#/">Ir al inicio</a>', navToken);
