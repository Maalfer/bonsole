/* ==========================================================================
   Bonsole · Bus de eventos global (pub/sub)
   Desacopla los módulos: los servicios emiten, la UI se suscribe.
   ========================================================================== */
const listeners = new Map();

export const bus = {
  /**
   * Suscribe `handler` a un evento. Devuelve una función para cancelar.
   * @param {string} event
   * @param {(payload?: any) => void} handler
   * @returns {() => void}
   */
  on(event, handler) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(handler);
    return () => bus.off(event, handler);
  },

  off(event, handler) {
    listeners.get(event)?.delete(handler);
  },

  emit(event, payload) {
    listeners.get(event)?.forEach((handler) => {
      try {
        handler(payload);
      } catch (err) {
        console.error(`[bus] error en "${event}"`, err);
      }
    });
  },
};
