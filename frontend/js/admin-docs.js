/* Documentación de la API para administradores (sin scripts inline ni CDN). */
(() => {
  const box = document.getElementById('swagger-ui');
  if (!box) return;

  const fail = (msg) => {
    const wrap = document.createElement('div');
    wrap.className = 'denied';
    const title = document.createElement('h1');
    title.textContent = 'Acceso restringido';
    const text = document.createElement('p');
    text.textContent = msg;
    const link = document.createElement('p');
    const a = document.createElement('a');
    a.href = '/#/login';
    a.textContent = 'Iniciar sesión';
    link.appendChild(a);
    wrap.append(title, text, link);
    box.replaceChildren(wrap);
  };

  const token = localStorage.getItem('bonsole_token');
  if (!token) {
    fail('Inicia sesión con una cuenta de administrador.');
    return;
  }

  const headers = { Authorization: 'Bearer ' + token };
  (async () => {
    try {
      const me = await fetch('/api/auth/me', { headers }).then((r) => (r.ok ? r.json() : null));
      if (!me || me.role !== 'admin') {
        fail('Necesitas permisos de administrador.');
        return;
      }
      const spec = await fetch('/api/admin/openapi.json', { headers });
      if (!spec.ok) {
        fail('No se pudo cargar la especificación de la API.');
        return;
      }
      box.replaceChildren();
      window.SwaggerUIBundle({
        spec: await spec.json(),
        dom_id: '#swagger-ui',
        deepLinking: true,
        presets: [window.SwaggerUIBundle.presets.apis],
        requestInterceptor: (req) => {
          req.headers.Authorization = 'Bearer ' + token;
          return req;
        },
      });
    } catch {
      // No se muestra el mensaje de la excepción: podría filtrar detalles internos.
      fail('No se pudo cargar la documentación.');
    }
  })();
})();
