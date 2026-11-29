# Bonsole 👜

Tienda de bolsos artesanales: **backend FastAPI** + **frontend vanilla (HTML/CSS/JS)**
servido por el propio backend. Incluye autenticación con roles, carrito, pedidos y
panel de administración.

- **Producción:** https://bonsole.es (y https://www.bonsole.es)
- **Servidor:** este VPS (`87.106.125.75`), detrás de Cloudflare (proxied)
- **Ruta desplegada:** `/opt/bonsole` · servicio systemd `bonsole.service` · puerto `8030`
- **Repositorio de desarrollo:** `/home/mario/bonsole`

## Accesos

| Rol      | Usuario   | Contraseña    |
|----------|-----------|---------------|
| Admin    | `admin`   | `calabaza`    |

> El email del admin es `admin@bonsole.es`. Se puede iniciar sesión con usuario **o** email.
> Las credenciales del admin se definen en `backend/.env` (`ADMIN_USERNAME` / `ADMIN_PASSWORD`).
> La pantalla de acceso **no muestra credenciales de demostración**. Si olvidas la contraseña,
> usa «Olvidé mi contraseña»: se envía un enlace de un solo uso al email de la cuenta.

## Qué incluye

**Roles**
- **admin:** panel en `#/admin` — métricas, CRUD de productos (crear/editar/borrar, subida
  de imágenes, destacar, activar/ocultar, disponible/vendido), gestión de pedidos (cambiar
  estado), listado de usuarios (borrar 2FA y resetear contraseña), parámetros y documentación
  de API.
- **cliente:** navegar catálogo, buscar/filtrar, ver ficha de producto, carrito,
  checkout y "Mis pedidos".

**Funcionalidad**
- Registro e inicio de sesión con **JWT** (cookies no; el token va en `Authorization: Bearer`).
- Contraseñas hasheadas con **bcrypt**.
- Catálogo: búsqueda, filtros por categoría/material/precio, ordenación y paginación.
- **26 productos** reales cargados desde el catálogo (`data/products.json`) con imágenes.
- Carrito persistente en servidor; carrito local (localStorage) para invitados que se
  fusiona al iniciar sesión.
- Checkout con datos de envío, cálculo de envío (gratis desde 79 €) y creación de pedido.
  Cada bolso es una **pieza única**: pasa a «Vendido» cuando se confirma el cobro (Stripe
  o el admin marca el pedido como pagado).
- **2FA opcional** (TOTP compatible con Google Authenticator): se recomienda en el registro
  y se activa desde Mi cuenta con código QR. El login lo solicita cuando está activa.
- **Recuperación de contraseña por email** (SMTP local, token de un solo uso, 30 min).
- **Parámetros administrables** en `#/admin/parametros`: límite de intentos de login,
  tiempo de reinicio y color de la barra superior de admin.
- **API documentada solo para admins**: Swagger en `/api/admin/docs`, especificación en
  `/api/admin/openapi.json` y carga de productos en lote (JSON/CSV) desde `#/admin/api`.
- Frontend responsive (móvil / tablet / escritorio), diseño tipo boutique.
- **PWA instalable** (iOS + Android): service worker con precarga del app shell,
  funcionamiento offline, manifiesto, iconos (incluidos maskables), pantallas de
  inicio para iOS y aviso de actualización.
- **Pagos listos para Stripe** (plug-and-play): el cobro online se activa rellenando
  las claves en `.env`, sin tocar código. Por defecto la tienda registra el pedido con
  pago pendiente (contra reembolso / transferencia).
- **Listo para producción**: gunicorn con varios workers uvicorn, límites de tráfico en
  nginx, caché de imágenes, índices de base de datos, cabeceras de seguridad y
  endpoints de salud.

## Pagos (Stripe plug-and-play)

La tienda funciona **con o sin** pasarela de pago, y cambiarlo **no requiere código**:

- **Sin claves (por defecto):** el pedido se registra con `payment_status=pendiente`
  (contra reembolso / transferencia). El admin lo marca como pagado desde el panel.
- **Con Stripe:** el cliente es redirigido a **Stripe Checkout** y el pedido se marca
  como pagado automáticamente al recibir el webhook.

### Activar Stripe (3 pasos)

1. Rellena en `backend/.env` (o `/opt/bonsole/backend/.env` en producción):
   ```ini
   STRIPE_ENABLED=true
   STRIPE_SECRET_KEY=sk_live_...
   STRIPE_PUBLISHABLE_KEY=pk_live_...
   STRIPE_WEBHOOK_SECRET=whsec_...
   PAYMENTS_PROVIDER=auto        # auto | stripe | manual
   PUBLIC_BASE_URL=https://bonsole.es
   ```
2. En el panel de Stripe, crea un **webhook** apuntando a
   `https://bonsole.es/api/payments/webhook` con los eventos:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `checkout.session.expired`.
   Copia el *signing secret* (`whsec_...`) a `STRIPE_WEBHOOK_SECRET`.
3. Reinicia: `sudo systemctl restart bonsole`.

El SDK `stripe` ya está en `requirements.txt`, así que **solo hay que poner las claves**.

### Arquitectura de pagos

- `app/payments/` — capa agnóstica del proveedor:
  - `base.py` — contrato `PaymentProvider` (`public_config`, `create_checkout`, `verify_webhook`).
  - `manual.py` — modo sin pasarela (por defecto).
  - `stripe_provider.py` — Stripe Checkout + verificación de webhooks.
  - `__init__.py` — `get_provider()` elige el proveedor según la configuración.
- `app/orders_service.py` — creación de pedidos y `mark_order_paid` (idempotente).
- `app/routers/payments.py` — `GET /api/payments/config`,
  `POST /api/payments/checkout-session`, `POST /api/payments/webhook`.
- El pedido guarda `payment_status`, `payment_provider`, `payment_reference` y `paid_at`.
- Añadir otra pasarela (Redsys, PayPal…) es crear otra clase en `payments/`; el resto
  del sistema no cambia.

## Producción y tráfico

Pensado para el tráfico real de una tienda online:

- **gunicorn + workers uvicorn** (`deploy/bonsole.service`): nº de workers = `2 × CPUs`
  (entre 2 y 8), con `--max-requests` para reciclar procesos y `--forwarded-allow-ips`
  para leer la IP real tras nginx.
- **Arranque seguro con varios workers** (`app/startup.py`): un *advisory lock* de
  MariaDB (`GET_LOCK`) evita carreras al crear tablas/migrar/sembrar.
- **Migraciones aditivas** (`app/migrations.py`): añade columnas e índices que falten en
  bases de datos existentes (sin Alembic), de forma idempotente.
- **nginx**: `limit_req` (general y estricto en `/api/auth/`), `limit_conn` por IP,
  `gzip`, *keepalive* al upstream y **caché de imágenes** `/media/` en disco.
- **Base de datos**: pool `pool_size=10`, `max_overflow=20`, `pool_pre_ping` y
  `pool_recycle`; índices en pedidos/items/carrito.
- **Límite de peticiones en la app** (`app/ratelimit.py`) en login/registro
  (defensa en profundidad; nginx limita en el borde).
- **Salud**: `GET /api/health` (liveness) y `GET /api/health/ready` (comprueba la BD).

## Aplicación web instalable (PWA)

El frontend es una **PWA completa**, instalable desde el navegador en Android y en
iOS/iPadOS (Safari → Compartir → *Añadir a pantalla de inicio*).

- **`frontend/manifest.webmanifest`**: nombre, iconos `any` + `maskable` (192/512),
  `display: standalone`, colores de marca, atajos a Tienda/Carrito/Pedidos.
- **`frontend/sw.js`**: service worker con precarga del app shell y estrategias de
  caché por tipo de recurso:
  - navegaciones → red primero, con *fallback* al shell cacheado (`offline.html`);
  - `/api/` → red primero (y última respuesta cacheada en GET si no hay red);
  - imágenes/`/media/` → caché primero;
  - JS/CSS/estático → *stale-while-revalidate*.
  - Se actualiza sola: avisa con un toast "Nueva versión disponible".
- **`frontend/js/precache-manifest.js`**: listado de recursos a precargar, **generado
  en el despliegue** por `tools/gen_precache.py` (junto con la versión sellada en `sw.js`).
- **iOS**: `apple-touch-icon`, meta `apple-mobile-web-app-*` y 12 pantallas de inicio.
- **Cabeceras**: el app shell se sirve con `Cache-Control: no-store` (para que Cloudflare
  nunca sirva JS/CSS obsoletos) y `sw.js` con `Service-Worker-Allowed: /`; las imágenes
  de producto sí se cachean (30 días).
- Los iconos y pantallas se generan de forma reproducible con `tools/gen_icons.py`
  (requiere Pillow): `python3 tools/gen_icons.py`.

## Estructura

```
bonsole/
├── backend/
│   ├── app/
│   │   ├── main.py          # app FastAPI, monta API + frontend + /media
│   │   ├── config.py        # configuración (.env)
│   │   ├── database.py      # SQLAlchemy (MariaDB/MySQL; SQLite opcional) + pool
│   │   ├── startup.py       # arranque seguro multi-worker (lock + migraciones + seed)
│   │   ├── migrations.py    # migraciones aditivas idempotentes (columnas/índices)
│   │   ├── models.py        # User, Product, CartItem, Order, OrderItem
│   │   ├── schemas.py       # esquemas Pydantic
│   │   ├── security.py      # bcrypt + JWT
│   │   ├── deps.py          # autenticación / roles
│   │   ├── utils.py         # slugs, totales de carrito
│   │   ├── orders_service.py# creación de pedidos + mark_order_paid
│   │   ├── ratelimit.py     # límite de peticiones (login/registro)
│   │   ├── seed.py          # crea admin, cliente demo y catálogo
│   │   ├── payments/        # capa de pagos (base, manual, stripe_provider)
│   │   └── routers/         # auth, products, cart, orders, payments, admin
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── index.html            # shell HTML + metadatos PWA
│   ├── manifest.webmanifest  # manifiesto PWA
│   ├── sw.js                 # service worker (precache + cachés)
│   ├── offline.html          # página de respaldo sin conexión
│   ├── favicon.ico · icons/  # iconos (incl. splash/ para iOS)
│   ├── css/styles.css        # estilos (incl. ajustes PWA/móvil y safe-areas)
│   └── js/                   # ES modules
│       ├── main.js           # punto de entrada (arranque)
│       ├── api.js            # cliente de API + sesión
│       ├── pwa.js            # registro del SW, instalación, conectividad
│       ├── precache-manifest.js  # generado en el despliegue
│       ├── core/             # dom, router, bus, estado, formato, header,
│       │                     # drawer, shell, acciones, toast, modal, config
│       ├── services/         # cart.js
│       ├── components/       # product-card.js
│       └── views/            # home, catalog, product, auth, cart, checkout,
│                             # orders, account, static, admin/*
├── media/                    # imágenes de producto
├── data/products.json        # catálogo seed
├── tools/                    # gen_icons.py · gen_precache.py
└── deploy/                   # systemd + nginx + script de despliegue
```

## Desarrollo local

```bash
cd backend
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # (opcional) ajusta SECRET_KEY
uvicorn app.main:app --reload --port 8080
# abre http://127.0.0.1:8080
```

Las tablas y el usuario admin se crean automáticamente al arrancar.

## Base de datos (MariaDB)

Igual que el resto de servicios del VPS, Bonsole usa **MariaDB** (no SQLite):

- Base de datos: `bonsole` (charset `utf8mb4` / `utf8mb4_unicode_ci`)
- Usuario dedicado: `bonsole` (acceso solo a su propia base de datos)
- Driver: **PyMySQL** · URL en `backend/.env`:

  ```
  DATABASE_URL=mysql+pymysql://bonsole:CLAVE@127.0.0.1/bonsole?charset=utf8mb4
  ```

  Los otros servicios del VPS (`elrincondelhacker`, `dockerlabs`, `quizly`…) siguen la
  misma convención de `mysql+pymysql://usuario:clave@host/base`.

Si `DATABASE_URL` no se define, la app recurre a SQLite (útil para desarrollo sin MariaDB).
Para preparar la base de datos desde cero:

```sql
CREATE DATABASE IF NOT EXISTS bonsole CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'bonsole'@'127.0.0.1' IDENTIFIED BY 'CLAVE';
GRANT ALL PRIVILEGES ON bonsole.* TO 'bonsole'@'127.0.0.1';
FLUSH PRIVILEGES;
```

Inspeccionar los datos:

```bash
mysql -h 127.0.0.1 -u bonsole -p bonsole
```

## Despliegue / actualizar

```bash
sudo bash deploy/deploy.sh
```

Es idempotente: copia el proyecto a `/opt/bonsole`, reconstruye el venv, instala el
servicio systemd (gunicorn con `2 × CPUs` workers) y el site de nginx, y reinicia el
servicio. No sobrescribe `/opt/bonsole/backend/.env` si ya existe.

- Servicio: `systemctl status bonsole`
- Logs: `journalctl -u bonsole -f`
- Nginx: `/etc/nginx/sites-available/bonsole.es.conf`
- Caché de imágenes: `/var/cache/nginx/bonsole`
- Certificado TLS (Let's Encrypt, DNS-01 vía Cloudflare):
  `/etc/letsencrypt/live/bonsole.es/`
  credenciales: `/root/.secrets/cloudflare-bonsole.ini`

### ⚠️ Seguridad

1. El token de Cloudflare que se compartió por chat **ya está rotado**. El nuevo token
   vive en `/root/.secrets/cloudflare-bonsole.ini` (modo `600`) y tiene permisos **solo
   sobre la zona `bonsole.es`**; no se imprime en logs ni se versiona.
2. En producción cambia `SECRET_KEY` y la contraseña del admin desde `backend/.env`.

## API (resumen)

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/auth/register` | Registro (rol cliente) |
| POST | `/api/auth/login` | Login → JWT (o desafío 2FA) |
| POST | `/api/auth/login/2fa` | Verificación del código TOTP |
| POST | `/api/auth/forgot-password` · `/api/auth/reset-password` | Recuperación por email |
| GET/POST | `/api/auth/2fa/status` · `/api/auth/2fa/setup` · `/api/auth/2fa/enable` · `/api/auth/2fa/disable` | 2FA de la cuenta |
| GET | `/api/auth/me` | Usuario actual |
| GET | `/api/products` | Catálogo (q, category, material, min/max_price, sort, page, limit) |
| GET | `/api/products/{slug\|id}` | Ficha de producto |
| POST/PUT/DELETE | `/api/products[/{id}]` | CRUD (admin) |
| GET | `/api/cart` · POST `/api/cart/items` · PATCH/DELETE `/api/cart/items/{id}` | Carrito |
| POST | `/api/orders` · GET `/api/orders` · GET `/api/orders/{id}` | Pedidos (crear / listar / detalle) |
| GET | `/api/payments/config` | Config pública de pago (proveedor, clave pública) |
| POST | `/api/payments/checkout-session` | Crea el pedido y devuelve la URL de pago (Stripe) |
| POST | `/api/payments/webhook` | Webhook de la pasarela (verifica firma) |
| GET | `/api/admin/stats` · `/api/admin/orders` · `/api/admin/users` | Admin |
| POST | `/api/admin/upload` | Subir imagen de producto |
| GET/PATCH | `/api/admin/parameters[/{key}]` | Parámetros del panel |
| DELETE | `/api/admin/users/{uid}/2fa` | Borrar 2FA de un usuario |
| POST | `/api/admin/users/{uid}/reset-password` | Contraseña temporal para un usuario |
| POST | `/api/admin/products/bulk` · `/api/admin/products/bulk-csv` | Carga de productos en lote |
| GET | `/api/health` · `/api/health/ready` | Salud (liveness / readiness con BD) |

### Documentación de la API (admin)

La documentación pública (`/docs`, `/redoc`, `/openapi.json`) está desactivada. Los
administradores pueden abrir Swagger en `/api/admin/docs` (o desde `#/admin/api`); la
especificación `/api/admin/openapi.json` exige un JWT de administrador. La página de
documentación incluye ejemplos `curl` para obtener el token y subir productos en lote.

### Correo del dominio (instancia aislada)

Bonsole **no comparte correo** con `elrincondelhacker.es` ni `dockerlabs.es`: tiene su
propia instancia de Postfix, Dovecot, OpenDKIM, almacén, base de datos de Roundcube y
pool de PHP-FPM. La configuración antigua de `elrincondelhacker.es` queda intacta.

| Componente | Instancia de Bonsole | Instancia de elrincondelhacker |
|---|---|---|
| Postfix | `postfix@bonsole` · `/etc/postfix-bonsole` · `mail.bonsole.es` | `postfix` (principal) |
| SMTP interno / submission | `127.0.0.1:2525` / `2587` (STARTTLS) / `2465` (TLS) | `25` / `587` / `465` |
| Dovecot IMAP | `dovecot-bonsole` · `127.0.0.1:1143` · `/etc/dovecot-bonsole` | puerto `143` |
| LMTP | TCP `127.0.0.1:1144` (sobrevive a reinicios de Dovecot) | socket propio |
| OpenDKIM | `opendkim-bonsole` · `127.0.0.1:8892` · firma `d=bonsole.es` | `8891` |
| Maildir | `/var/mail/vhosts-bonsole/bonsole.es/hola` (uid/gid `5002`, `vmail-bonsole`) | `/var/mail/vhosts/…` (uid/gid `5001`) |
| Roundcube | `https://webmail.bonsole.es` · BD `bonsole_roundcube` · pool `/run/php/bonsole.sock` | `webmail.elrincondelhacker.es` · BD `roundcubemail` |

El MTA principal solo actúa como **relay entrante**: `relay_domains = bonsole.es` y
`transport_maps` envía `bonsole.es` a `smtp:[127.0.0.1]:2525`. No hay cuentas ni alias
de Bonsole en los mapas compartidos (`vmailbox`, `virtual_aliases`). La app envía la
recuperación de contraseña por `SMTP_PORT=2587` con el buzón `hola@bonsole.es`.

DNS publicado con el token rotado de Cloudflare (zona `bonsole.es`):
`A mail.bonsole.es → 87.106.125.75`, MX `10 mail.bonsole.es`,
SPF `v=spf1 ip4:87.106.125.75 a:mail.bonsole.es -all`, DKIM
`mail._domainkey.bonsole.es` (clave `/etc/opendkim/keys/bonsole.es/mail.private`) y
DMARC con `rua=mailto:dmarc@bonsole.es`. Certificados propios en
`/etc/letsencrypt/live/{bonsole.es,webmail.bonsole.es,mail.bonsole.es}`.

Credenciales (no versionar):
- buzón: `/root/.secrets/bonsole-mail-credentials.txt`
- BD de Roundcube: `/root/.secrets/bonsole-roundcube-db.txt`
- Cloudflare: `/root/.secrets/cloudflare-bonsole.ini`

Verificación rápida:

```bash
systemctl status dovecot-bonsole opendkim-bonsole postfix@bonsole
dig @1.1.1.1 MX bonsole.es            # 10 mail.bonsole.es
ss -lntp | grep -E ':(1143|2525|2587|2465|8892)\b'
```
