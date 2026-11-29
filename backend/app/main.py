"""Punto de entrada de la API Bonsole + servido del frontend."""
from __future__ import annotations

import logging
import mimetypes
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.responses import JSONResponse

from . import __version__
from .config import ALLOWED_ORIGINS, FRONTEND_DIR, MEDIA_DIR, SITE_NAME
from .database import engine
from .deps import require_admin
from .models import User
from .payments import active_provider_name
from .routers import admin, auth, cart, orders, payments, products
from .startup import init_database

# MIME correcto para el manifiesto PWA (en algunos Python no viene por defecto).
mimetypes.add_type("application/manifest+json", ".webmanifest")

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("bonsole")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Crea esquema + aplica migraciones + siembra. Seguro con varios workers.
    init_database()
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    logger.info(
        "%s API lista (v%s) · pago: %s", SITE_NAME, __version__, active_provider_name()
    )
    yield


app = FastAPI(
    title=f"{SITE_NAME} API",
    version=__version__,
    description="API de la tienda de bolsos Bonsole.",
    lifespan=lifespan,
    # La documentación pública se desactiva: queda reservada a administradores
    # en /api/admin/docs y /api/admin/openapi.json.
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def headers_middleware(request, call_next):
    """Cabeceras de caché y seguridad.

    El "app shell" (HTML/JS/CSS/manifiesto/SW) se sirve con `no-store` para que
    Cloudflare y el navegador nunca sirvan versiones obsoletas; el Service Worker
    se encarga del cacheado offline. Las imágenes de producto (estables) sí se
    cachean durante mucho tiempo.
    """
    response = await call_next(request)
    path = request.url.path

    if path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    elif path == "/sw.js":
        response.headers["Cache-Control"] = "no-store"
        response.headers["Service-Worker-Allowed"] = "/"
    elif path.startswith("/media/"):
        response.headers.setdefault("Cache-Control", "public, max-age=2592000, immutable")
    elif path.startswith("/icons/splash/"):
        response.headers["Cache-Control"] = "public, max-age=2592000, immutable"
    elif (
        path in ("/", "")
        or path.startswith(("/js/", "/css/", "/icons/"))
        or path.endswith((".html", ".webmanifest"))
    ):
        response.headers["Cache-Control"] = "no-store"

    # Defensa en profundidad: nginx también envía estas cabeceras, pero la app
    # las añade por si algún despliegue sirve el backend directamente.
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
    response.headers.setdefault("Cross-Origin-Resource-Policy", "same-origin")
    response.headers.setdefault("Permissions-Policy", "geolocation=(), microphone=(), camera=(), payment=()")
    response.headers.setdefault(
        "Content-Security-Policy",
        "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; "
        "form-action 'self'; script-src 'self'; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; "
        "connect-src 'self'; worker-src 'self'; manifest-src 'self'; upgrade-insecure-requests",
    )
    return response


app.include_router(auth.router)
app.include_router(products.router)
app.include_router(cart.router)
app.include_router(orders.router)
app.include_router(payments.router)
app.include_router(admin.router)


@app.get("/api/health")
def health() -> dict:
    """Liveness: responde 200 mientras el proceso esté vivo."""
    return {"status": "ok", "version": __version__}


@app.get("/api/health/ready")
def ready() -> JSONResponse:
    """Readiness: comprueba también la base de datos (para balanceadores/monitor)."""
    from sqlalchemy import text

    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:  # noqa: BLE001
        # No registramos la excepción: puede incluir el DSN con credenciales.
        logger.error("Readiness: base de datos no disponible")
        return JSONResponse(
            {"status": "error", "database": "down", "version": __version__},
            status_code=503,
        )
    return JSONResponse({"status": "ok", "database": "up", "version": __version__})


# ---------------------------------------------------------------------------
# Documentación de la API (solo administradores)
# ---------------------------------------------------------------------------

_ADMIN_DOCS_HTML = """<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bonsole · API (admin)</title>
<link rel="stylesheet" href="/vendor/swagger-ui.css">
<style>body{margin:0;font-family:Inter,Arial,sans-serif}.denied{max-width:620px;margin:12vh auto;padding:2rem;border:1px solid #e5d9cf;border-radius:14px;text-align:center}.denied h1{color:#7b2338}</style>
</head><body><div id="swagger-ui"><div class="denied">Comprobando permisos…</div></div>
<script src="/vendor/swagger-ui-bundle.js"></script>
<script src="/js/admin-docs.js"></script></body></html>"""


@app.get("/api/admin/docs", include_in_schema=False, response_class=HTMLResponse)
def admin_docs() -> HTMLResponse:
    """Swagger UI: la especificación se pide con el JWT de administrador."""
    return HTMLResponse(_ADMIN_DOCS_HTML)


@app.get("/api/admin/openapi.json", include_in_schema=False)
def admin_openapi(_: User = Depends(require_admin)) -> JSONResponse:
    """Especificación OpenAPI completa, solo para administradores."""
    return JSONResponse(app.openapi())


# Extensiones/prefijos que son recursos estáticos: si faltan, devuelven 404 real
# (nunca el index.html, que haría que el service worker cachee HTML como si fuera JS).
_ASSET_PREFIXES = ("/js/", "/css/", "/icons/", "/media/")
_ASSET_EXTS = (
    ".js", ".mjs", ".css", ".png", ".jpg", ".jpeg", ".webp", ".svg", ".ico",
    ".json", ".webmanifest", ".map", ".woff", ".woff2", ".txt",
)


@app.exception_handler(404)
async def not_found(request, exc):  # pragma: no cover
    path = request.url.path
    if path.startswith("/api/"):
        return JSONResponse({"detail": "Recurso no encontrado"}, status_code=404)
    if (
        path.startswith(_ASSET_PREFIXES)
        or path.lower().endswith(_ASSET_EXTS)
        or path in ("/docs", "/redoc", "/openapi.json")
    ):
        return JSONResponse({"detail": "Recurso no encontrado"}, status_code=404)
    index = FRONTEND_DIR / "index.html"
    if index.exists():
        return FileResponse(index)
    return JSONResponse({"detail": "No encontrado"}, status_code=404)


# Estaticos: imagenes de producto
app.mount("/media", StaticFiles(directory=str(MEDIA_DIR)), name="media")

# Frontend (vanilla JS) servido desde la raiz
if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
