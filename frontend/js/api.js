/* ==========================================================================
   Bonsole · Cliente de API + sesión (ES module)
   ========================================================================== */
const BASE = '/api';

/** Sesión: token JWT y usuario, persistidos en localStorage. */
export const Auth = {
  get token() {
    return localStorage.getItem('bonsole_token');
  },
  set token(v) {
    v ? localStorage.setItem('bonsole_token', v) : localStorage.removeItem('bonsole_token');
  },
  get user() {
    try {
      return JSON.parse(localStorage.getItem('bonsole_user') || 'null');
    } catch {
      return null;
    }
  },
  set user(u) {
    u ? localStorage.setItem('bonsole_user', JSON.stringify(u)) : localStorage.removeItem('bonsole_user');
  },
  clear() {
    this.token = null;
    this.user = null;
  },
  get isAuth() {
    return !!this.token;
  },
  get isAdmin() {
    return !!this.user && this.user.role === 'admin';
  },
  get isSeller() {
    return !!this.user && this.user.role === 'seller';
  },
  /** Admin o vendedor: acceso al panel de productos y pedidos. */
  get isStaff() {
    return this.isAdmin || this.isSeller;
  },
  /** Solo el administrador puede gestionar usuarios. */
  get canManageUsers() {
    return this.isAdmin;
  },
};

/**
 * Realiza una petición a la API. Lanza un Error con `.status` si falla.
 * @param {string} path
 * @param {{ method?: string, body?: any, form?: FormData }} [opts]
 */
export async function request(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  if (Auth.token) headers.Authorization = 'Bearer ' + Auth.token;

  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(BASE + path, { method, headers, body: payload });
  } catch {
    const err = new Error('No se pudo conectar con el servidor');
    err.status = 0;
    throw err;
  }

  if (res.status === 204) return null;

  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    let msg = 'Ha ocurrido un error';
    if (data && data.detail) {
      msg = Array.isArray(data.detail) ? data.detail.map((d) => d.msg).join('. ') : data.detail;
    } else if (typeof data === 'string' && data) {
      msg = data;
    }
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

/** API REST de Bonsole. */
export const api = {
  Auth,
  request,

  // Autenticación
  login: (identifier, password) => request('/auth/login', { method: 'POST', body: { identifier, password } }),
  register: (data) => request('/auth/register', { method: 'POST', body: data }),
  me: () => request('/auth/me'),
  updateMe: (data) => request('/auth/me', { method: 'PATCH', body: data }),
  changePassword: (data) => request('/auth/password', { method: 'POST', body: data }),
  theme: () => request('/auth/theme'),
  mfaStatus: () => request('/auth/2fa/status'),
  mfaSetup: () => request('/auth/2fa/setup', { method: 'POST' }),
  mfaEnable: (code) => request('/auth/2fa/enable', { method: 'POST', body: { code } }),
  mfaDisable: (password) => request('/auth/2fa/disable', { method: 'POST', body: { password } }),
  loginMfa: (challenge_token, code) => request('/auth/login/2fa', { method: 'POST', body: { challenge_token, code } }),
  forgotPassword: (email) => request('/auth/forgot-password', { method: 'POST', body: { email } }),
  resetPassword: (token, new_password) => request('/auth/reset-password', { method: 'POST', body: { token, new_password } }),

  // Productos
  products: (qs = '') => request('/products' + (qs ? '?' + qs : '')),
  categories: () => request('/products/categories'),
  product: (id) => request('/products/' + encodeURIComponent(id)),
  createProduct: (data) => request('/products', { method: 'POST', body: data }),
  updateProduct: (id, data) => request('/products/' + id, { method: 'PUT', body: data }),
  deleteProduct: (id) => request('/products/' + id, { method: 'DELETE' }),

  // Carrito
  cart: () => request('/cart'),
  cartAdd: (product_id, quantity) => request('/cart/items', { method: 'POST', body: { product_id, quantity } }),
  cartUpdate: (id, quantity) => request('/cart/items/' + id, { method: 'PATCH', body: { quantity } }),
  cartRemove: (id) => request('/cart/items/' + id, { method: 'DELETE' }),
  cartClear: () => request('/cart', { method: 'DELETE' }),
  cartSync: (items) => request('/cart/sync', { method: 'POST', body: items }),

  // Pedidos
  checkout: (data) => request('/orders', { method: 'POST', body: data }),
  myOrders: () => request('/orders'),
  order: (id) => request('/orders/' + encodeURIComponent(id)),

  // Pagos
  paymentsConfig: () => request('/payments/config'),
  confirmPayment: (id) => request('/payments/confirm/' + id, { method: 'POST' }),
  checkoutSession: (data) => request('/payments/checkout-session', { method: 'POST', body: data }),

  // Administración
  stats: () => request('/admin/stats'),
  allOrders: (status) => request('/admin/orders' + (status && status !== 'todos' ? '?status=' + encodeURIComponent(status) : '')),
  orderStatus: (id, status) => request('/admin/orders/' + id, { method: 'PATCH', body: { status } }),
  users: () => request('/admin/users'),
  adminUser: (uid) => request('/admin/users/' + encodeURIComponent(uid)),
  updateAdminUser: (uid, data) => request('/admin/users/' + encodeURIComponent(uid), { method: 'PATCH', body: data }),
  upload: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return request('/admin/upload', { method: 'POST', form: fd });
  },
  cropImage: (src, crop) => request('/admin/upload/crop', { method: 'POST', body: { src, crop } }),
  parameters: () => request('/admin/parameters'),
  setParameter: (key, value) => request('/admin/parameters/' + encodeURIComponent(key), { method: 'PATCH', body: { value } }),
  removeUserMfa: (uid) => request('/admin/users/' + encodeURIComponent(uid) + '/2fa', { method: 'DELETE' }),
  resetUserPassword: (uid) => request('/admin/users/' + encodeURIComponent(uid) + '/reset-password', { method: 'POST' }),
  bulkProducts: (products) => request('/admin/products/bulk', { method: 'POST', body: products }),
  bulkProductsCsv: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return request('/admin/products/bulk-csv', { method: 'POST', form: fd });
  },
};

export default api;
