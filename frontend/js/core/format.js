/* ==========================================================================
   Bonsole · Utilidades de formato y texto
   ========================================================================== */

/** Escapa texto para insertarlo de forma segura en HTML. */
export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

/** Formatea un número como moneda en euros (es-ES). */
export const money = (n) =>
  new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(Number(n) || 0);

/** Formatea una fecha ISO como "10 de octubre de 2026". */
export const fmtDate = (iso) =>
  new Date(iso).toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' });

/**
 * Atributo style con el punto focal de una imagen de producto.
 * El valor se valida estrictamente (solo "X% Y%") antes de inyectarlo en CSS.
 */
export const posCss = (p) => {
  const raw = String(p?.image_position || '50% 50%');
  return /^\d{1,3}(?:\.\d+)?%\s+\d{1,3}(?:\.\d+)?%$/.test(raw) ? `object-position:${raw}` : '';
};

export const imgPos = (p) => {
  const css = posCss(p);
  return css ? ` style="${css}"` : '';
};

/** Retrasa la ejecución de `fn` hasta que pase `ms` sin nuevas llamadas. */
export const debounce = (fn, ms = 350) => {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
};

/** Convierte un texto en slug URL-friendly. */
export const slugify = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
