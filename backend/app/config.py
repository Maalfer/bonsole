"""Configuracion central de la aplicacion Bonsole."""
from __future__ import annotations

import os
import secrets
from pathlib import Path


def _load_dotenv(path: Path) -> None:
    """Cargador .env minimo (sin dependencias externas)."""
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        value = value.strip().strip('"').strip("'")
        os.environ.setdefault(key.strip(), value)


PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
BACKEND_DIR = PROJECT_ROOT / "backend"

_load_dotenv(PROJECT_ROOT / ".env")
_load_dotenv(BACKEND_DIR / ".env")

# Un fallback conocido permitiria a cualquiera firmar JWTs válidos. En producción
# la clave DEBE venir del entorno; los valores históricos de ejemplo se rechazan.
_INSECURE_SECRETS = {"dev-insecure-change-me", "change-me", "secret", "calabaza", "pepinillo"}
SECRET_KEY: str = os.environ.get("SECRET_KEY", "").strip()
if len(SECRET_KEY) < 32 or SECRET_KEY.lower() in _INSECURE_SECRETS:
    raise RuntimeError(
        "SECRET_KEY falta o es insegura: define una clave aleatoria de al menos 32 caracteres "
        "en backend/.env (p. ej. python -c 'import secrets; print(secrets.token_urlsafe(48))')"
    )
ALGORITHM = "HS256"
# 24 h en lugar de 7 días: limita la ventana de uso de un token robado.
ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.environ.get("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))

# Orígenes autorizados para CORS (la API usa Bearer, sin cookies).
ALLOWED_ORIGINS: list[str] = [
    o.strip()
    for o in os.environ.get(
        "ALLOWED_ORIGINS", "https://bonsole.es,https://www.bonsole.es"
    ).split(",")
    if o.strip()
]

DATABASE_URL: str = os.environ.get(
    "DATABASE_URL", f"sqlite:///{BACKEND_DIR / 'bonsole.db'}"
)

MEDIA_DIR = Path(os.environ.get("MEDIA_DIR", PROJECT_ROOT / "media"))
FRONTEND_DIR = PROJECT_ROOT / "frontend"
DATA_DIR = PROJECT_ROOT / "data"

ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "admin@bonsole.es")
ADMIN_USERNAME = os.environ.get("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "").strip()
_WEAK_ADMIN_PASSWORDS = {"calabaza", "pepinillo", "cliente123", "admin", "password", "123456"}
if not ADMIN_PASSWORD or ADMIN_PASSWORD.lower() in _WEAK_ADMIN_PASSWORDS:
    # Si no se configura, se genera una contraseña imposible de adivinar en lugar
    # de dejar una credencial conocida. Se muestra una vez por el log de arranque.
    ADMIN_PASSWORD = secrets.token_urlsafe(24)
    import logging

    logging.getLogger("bonsole.config").warning(
        "ADMIN_PASSWORD no configurada o débil: se ha generado una contraseña aleatoria "
        "solo para el primer arranque. Cambia la contraseña del administrador desde el panel."
    )

# La cuenta de demostración ya no se crea automáticamente en producción.
SEED_DEMO_USERS: bool = os.environ.get("SEED_DEMO_USERS", "false").lower() in (
    "1", "true", "yes", "on"
)

SHIPPING_FLAT = float(os.environ.get("SHIPPING_FLAT", "4.95"))
FREE_SHIPPING_THRESHOLD = float(os.environ.get("FREE_SHIPPING_THRESHOLD", "79"))

SITE_NAME = "Bonsole"
SITE_TAGLINE = "Bolsos artesanales con alma"

# ---------------------------------------------------------------------------
# URLs / moneda
# ---------------------------------------------------------------------------
# Base pública (para URLs de retorno de la pasarela de pago). Sin barra final.
PUBLIC_BASE_URL: str = os.environ.get("PUBLIC_BASE_URL", "https://bonsole.es").rstrip("/")
CURRENCY: str = os.environ.get("CURRENCY", "eur").lower()
CURRENCY_SYMBOL: str = os.environ.get("CURRENCY_SYMBOL", "€")

# ---------------------------------------------------------------------------
# Pagos (Stripe plug-and-play)
# ---------------------------------------------------------------------------
# Con STRIPE_ENABLED=true y las claves rellenas, la tienda usa Stripe Checkout
# automáticamente. Si está desactivado (por defecto), el pedido se registra como
# "pago pendiente" (contra reembolso / transferencia) sin tocar código.
STRIPE_ENABLED: bool = os.environ.get("STRIPE_ENABLED", "false").lower() in ("1", "true", "yes", "on")
STRIPE_SECRET_KEY: str = os.environ.get("STRIPE_SECRET_KEY", "")
STRIPE_PUBLISHABLE_KEY: str = os.environ.get("STRIPE_PUBLISHABLE_KEY", "")
STRIPE_WEBHOOK_SECRET: str = os.environ.get("STRIPE_WEBHOOK_SECRET", "")
if STRIPE_ENABLED and not STRIPE_WEBHOOK_SECRET:
    raise RuntimeError(
        "STRIPE_ENABLED=true requiere STRIPE_WEBHOOK_SECRET para verificar los webhooks"
    )

# Proveedor activo: "auto" (Stripe si está habilitado, si no manual), "stripe" o "manual".
PAYMENTS_PROVIDER: str = os.environ.get("PAYMENTS_PROVIDER", "auto").lower()

# ---------------------------------------------------------------------------
# Límite de peticiones (protección de auth; nginx también limita en el borde)
# ---------------------------------------------------------------------------
RATE_LIMIT_ENABLED: bool = os.environ.get("RATE_LIMIT_ENABLED", "true").lower() in ("1", "true", "yes", "on")

# ---------------------------------------------------------------------------
# Email (recuperación de contraseña y avisos de seguridad)
# ---------------------------------------------------------------------------
SMTP_HOST: str = os.environ.get("SMTP_HOST", "127.0.0.1")
SMTP_PORT: int = int(os.environ.get("SMTP_PORT", "587"))
SMTP_USER: str = os.environ.get("SMTP_USER", "")
SMTP_PASSWORD: str = os.environ.get("SMTP_PASSWORD", "")
SMTP_USE_TLS: bool = os.environ.get("SMTP_USE_TLS", "true").lower() in ("1", "true", "yes", "on")
SMTP_USE_SSL: bool = os.environ.get("SMTP_USE_SSL", "false").lower() in ("1", "true", "yes", "on")
EMAIL_FROM_NAME: str = os.environ.get("EMAIL_FROM_NAME", "Bonsole")
EMAIL_FROM_ADDRESS: str = os.environ.get("EMAIL_FROM_ADDRESS", "hola@bonsole.es")

# ---------------------------------------------------------------------------
# Producción / workers
# ---------------------------------------------------------------------------
# Nº de workers (lo fija el despliegue vía WEB_CONCURRENCY). Se usa solo para logs.
WEB_CONCURRENCY: int = int(os.environ.get("WEB_CONCURRENCY", "1"))
