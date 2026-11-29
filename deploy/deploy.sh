#!/usr/bin/env bash
# Despliegue de Bonsole en este VPS (idempotente).
# Uso:  sudo bash deploy/deploy.sh
set -euo pipefail

SRC="/home/mario/bonsole"
DEST="/opt/bonsole"
SERVICE="bonsole"
PORT="8030"

[ "$(id -u)" -eq 0 ] || { echo "Ejecuta con sudo:  sudo bash deploy/deploy.sh"; exit 1; }

# Endurecimiento de los ficheros de despliegue (nunca con contraseña visible).
chmod 600 /opt/bonsole/deploy/deploy.sh 2>/dev/null || true
if [ -f /opt/bonsole/.config/stripe/telemetry_id ]; then
  chmod 600 /opt/bonsole/.config/stripe/telemetry_id
fi

echo "==> 1/7 Usuario de sistema"
id -u "$SERVICE" >/dev/null 2>&1 || useradd --system --home "$DEST" --shell /usr/sbin/nologin "$SERVICE"

echo "==> 2/7 Copiando proyecto a $DEST"
mkdir -p "$DEST"
if command -v rsync >/dev/null 2>&1; then
  rsync -a --delete \
    --exclude '.venv' --exclude '__pycache__' --exclude '*.pyc' \
    --exclude 'bonsole.db' --exclude '.env' \
    "$SRC"/ "$DEST"/
else
  # cp -a no sabe excluir: se usa tar para no sobrescribir .env, .venv,
  # bonsole.db ni ningún __pycache__ (también los anidados).
  tar --exclude='.env' --exclude='.venv' --exclude='bonsole.db' --exclude='__pycache__' \
      -C "$SRC" -cf - . | tar -C "$DEST" -xf -
fi
rm -rf "$DEST/backend/.venv" 2>/dev/null || true
find "$DEST" -name '__pycache__' -type d -prune -exec rm -rf {} + 2>/dev/null || true
# Cache-busting del "app shell": sella la version en index.html (CSS/JS/meta) y
# en el service worker, y regenera el manifiesto de precache con esa version.
STAMP="$(date +%Y%m%d%H%M%S)"
sed -i "s/__ASSET_V__/$STAMP/g" "$DEST/frontend/index.html" "$DEST/frontend/sw.js"
# La meta app-version puede tener un sello anterior en vez del placeholder:
# se refresca siempre con el mismo STAMP.
sed -i -E "s/(<meta name=\"app-version\" content=\")[^\"]*(\")/\1$STAMP\2/" "$DEST/frontend/index.html"
python3 "$DEST/tools/gen_precache.py" "$STAMP" >/dev/null
chown -R "$SERVICE":"$SERVICE" "$DEST"

echo "==> 3/7 Entorno virtual + dependencias"
python3 -m venv "$DEST/backend/.venv"
"$DEST/backend/.venv/bin/pip" install --quiet --upgrade pip
"$DEST/backend/.venv/bin/pip" install --quiet -r "$DEST/backend/requirements.txt"
chown -R "$SERVICE":"$SERVICE" "$DEST/backend/.venv"

echo "==> 4/7 Fichero de entorno"
if [ ! -f "$DEST/backend/.env" ]; then
  SECRET="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"
  # Password inicial aleatoria (32 chars): solo se imprime la ruta del fichero.
  ADMIN_PASSWORD="$(python3 -c 'import secrets; print(secrets.token_hex(16))')"
  ADMIN_PASSWORD_FILE="/root/bonsole-initial-admin-password.txt"
  printf '%s\n' "$ADMIN_PASSWORD" > "$ADMIN_PASSWORD_FILE"
  chmod 600 "$ADMIN_PASSWORD_FILE"
  if [ -n "${DATABASE_URL:-}" ]; then DB_LINE="DATABASE_URL=$DATABASE_URL"; else DB_LINE="# DATABASE_URL=mysql+pymysql://bonsole:CLAVE@127.0.0.1/bonsole?charset=utf8mb4"; fi
  cat > "$DEST/backend/.env" <<EOF
SECRET_KEY=$SECRET
ACCESS_TOKEN_EXPIRE_MINUTES=1440
$DB_LINE
ADMIN_EMAIL=admin@bonsole.es
ADMIN_USERNAME=admin
ADMIN_PASSWORD=$ADMIN_PASSWORD
SHIPPING_FLAT=4.95
FREE_SHIPPING_THRESHOLD=79
PUBLIC_BASE_URL=https://bonsole.es
CURRENCY=eur
CURRENCY_SYMBOL=€

# --- Pagos (Stripe). Para activar el cobro online: STRIPE_ENABLED=true y las claves.
STRIPE_ENABLED=false
STRIPE_SECRET_KEY=
STRIPE_PUBLISHABLE_KEY=
STRIPE_WEBHOOK_SECRET=
# auto = Stripe si STRIPE_ENABLED=true; también: stripe | manual
PAYMENTS_PROVIDER=auto
RATE_LIMIT_ENABLED=true
EOF
  echo "    Contraseña inicial de admin guardada en $ADMIN_PASSWORD_FILE"
fi
chown "$SERVICE":"$SERVICE" "$DEST/backend/.env"
chmod 640 "$DEST/backend/.env"

echo "==> 5/7 Servicio systemd"
# Nº de workers fijo en 2 (la plantilla puede traer __WORKERS__ o ya tener 2).
sed "s/__WORKERS__/2/g" "$SRC/deploy/$SERVICE.service" > "/etc/systemd/system/$SERVICE.service"
echo "    gunicorn con 2 workers"
systemctl daemon-reload
systemctl enable "$SERVICE.service" >/dev/null

echo "==> 6/7 Nginx"
# Snippet de cabeceras de seguridad (incluido por la config del sitio).
mkdir -p /etc/nginx/snippets
SNIPPET_SRC="$SRC/deploy/nginx-security-headers.conf"
[ -f "$SNIPPET_SRC" ] || SNIPPET_SRC="/opt/bonsole/deploy/nginx-security-headers.conf"
install -m 0644 "$SNIPPET_SRC" /etc/nginx/snippets/bonsole-security-headers.conf
# Directorio de caché para imágenes de producto.
mkdir -p /var/cache/nginx/bonsole
chown www-data:www-data /var/cache/nginx/bonsole
cp "$SRC/deploy/nginx-bonsole.es.conf" "/etc/nginx/sites-available/bonsole.es.conf"
ln -sf "/etc/nginx/sites-available/bonsole.es.conf" "/etc/nginx/sites-enabled/bonsole.es.conf"
nginx -t
systemctl reload nginx

echo "==> 7/7 Arrancando servicio"
systemctl restart "$SERVICE.service"
sleep 3
systemctl is-active "$SERVICE.service" && echo "Bonsole activo en 127.0.0.1:$PORT"
