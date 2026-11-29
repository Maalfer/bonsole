# Bonsole

Tienda de bolsos de bonsole.es. Backend FastAPI, frontend en HTML/CSS/JS sin framework.

## Estructura

```
backend/app/   API, modelos, pagos y arranque
frontend/      app shell, PWA y módulos JS
media/         fotos de producto
data/          catálogo inicial
deploy/        systemd, nginx y script de despliegue
tools/         iconos y precache
```

## Local

```bash
cd backend
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8080
```

Abre `http://127.0.0.1:8080`. Las tablas y el usuario admin se crean al arrancar.

Sin `DATABASE_URL` se usa SQLite. En producción:

```
DATABASE_URL=mysql+pymysql://bonsole:CLAVE@127.0.0.1/bonsole?charset=utf8mb4
```

Cambia `SECRET_KEY` y la contraseña del admin en `backend/.env` antes de publicar.

## Pagos

Sin claves de Stripe el pedido queda pendiente y el admin lo marca como pagado. Para cobrar online:

```ini
STRIPE_ENABLED=true
STRIPE_SECRET_KEY=...
STRIPE_PUBLISHABLE_KEY=...
STRIPE_WEBHOOK_SECRET=...
PAYMENTS_PROVIDER=auto
```

El webhook apunta a `https://bonsole.es/api/payments/webhook` y escucha
`checkout.session.completed`, `checkout.session.async_payment_succeeded`,
`checkout.session.async_payment_failed` y `checkout.session.expired`.
Después: `systemctl restart bonsole`.

## Despliegue

```bash
sudo bash deploy/deploy.sh
```

Copia el proyecto a `/opt/bonsole`, instala dependencias, configura systemd y nginx y reinicia. No toca el `.env` existente.

```bash
systemctl status bonsole
journalctl -u bonsole -f
```

## API

La documentación pública está desactivada. Los admins tienen Swagger en `/api/admin/docs`. Salud: `/api/health` y `/api/health/ready`.

## Correo

Bonsole usa su propia instancia de Postfix, Dovecot, OpenDKIM y Roundcube (`webmail.bonsole.es`). La recuperación de contraseña sale por SMTP local. Las credenciales viven en `/root/.secrets/`, fuera del repo.
