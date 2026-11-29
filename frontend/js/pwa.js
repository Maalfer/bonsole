/* ==========================================================================
   Bonsole · PWA
   Registro del service worker y avisos de conectividad.
   ========================================================================== */
import { toast } from './core/toast.js';

/** Avisos de conexión. */
function setupConnectivity() {
  window.addEventListener('offline', () => toast('Sin conexión · navegando en modo offline', 'err'));
  window.addEventListener('online', () => toast('Conexión restablecida', 'ok'));
}

/** Aviso de nueva versión disponible con botón para actualizar. */
function showUpdateBanner(reg) {
  const wrap = document.getElementById('toast-wrap');
  if (!wrap || wrap.querySelector('.update-toast')) return;
  const el = document.createElement('div');
  el.className = 'toast ok update-toast';
  el.innerHTML = '<span>Hay una nueva versión disponible</span>';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'toast-btn';
  b.textContent = 'Actualizar';
  b.addEventListener('click', () => {
    b.disabled = true;
    reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
    el.remove();
  });
  el.appendChild(b);
  wrap.appendChild(el);
}

/** Versión del app shell (la inyecta el despliegue en index.html). */
function appVersion() {
  return document.querySelector('meta[name=app-version]')?.content || '';
}

/** Registro del service worker y detección de actualizaciones. */
function setupServiceWorker() {
  window.addEventListener('load', async () => {
    try {
      const v = appVersion();
      // URL versionada: evita cachés/CDN obsoletos y fuerza update en cada release.
      const swUrl = '/sw.js' + (v ? '?v=' + encodeURIComponent(v) : '');
      const reg = await navigator.serviceWorker.register(swUrl, { scope: '/' });

      reg.addEventListener('updatefound', () => {
        const sw = reg.installing;
        if (!sw) return;
        sw.addEventListener('statechange', () => {
          if (sw.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateBanner(reg);
          }
        });
      });

      // Comprobación periódica de actualizaciones (1 h).
      setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    } catch (err) {
      console.warn('[PWA] service worker no registrado', err);
    }
  });

  // Al activarse una versión NUEVA (ya había control), recarga una sola vez.
  // En la primera instalación no recargamos para evitar un parpadeo.
  const hadController = !!navigator.serviceWorker.controller;
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || refreshing) return;
    refreshing = true;
    window.location.reload();
  });
}

export function registerPWA() {
  setupConnectivity();
  if ('serviceWorker' in navigator) setupServiceWorker();
}
