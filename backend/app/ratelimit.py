"""Limitador de peticiones en memoria (defensa en profundidad).

nginx limita en el borde (la defensa principal). Esto añade una segunda capa
para los endpoints sensibles directamente en la app. El número de intentos y
el tiempo de reactivación se ajustan desde `#/admin/parametros` y se leen de
la base de datos en cada petición.

La IP se toma de `X-Real-IP`, que nginx **sobrescribe** siempre con la IP real
resuelta (incluida la de Cloudflare). Nunca se usa el valor aportado por el
cliente en `X-Forwarded-For`, que permitiría saltarse el límite rotando cabeceras.
"""
from __future__ import annotations

import hashlib
import ipaddress
import threading
import time

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from .config import RATE_LIMIT_ENABLED
from .database import get_db
from .settings_service import login_limits


class RateLimiter:
    """Ventana fija simple: `times` peticiones por cada `seconds`."""

    def __init__(self, times: int, seconds: int) -> None:
        self.times = times
        self.seconds = seconds
        # hash(key) -> (intentos, fin de ventana, duración configurada al empezar)
        self._hits: dict[str, tuple[int, float, int]] = {}
        self._lock = threading.Lock()

    def allow(self, key: str, times: int | None = None, seconds: int | None = None) -> bool:
        if not RATE_LIMIT_ENABLED:
            return True
        times = self.times if times is None else times
        seconds = self.seconds if seconds is None else seconds
        # La clave se hashea para no guardar IPs/tokens en memoria en claro.
        bucket = hashlib.sha256(key.encode("utf-8")).hexdigest()
        now = time.monotonic()
        with self._lock:
            count, reset, window = self._hits.get(bucket, (0, 0.0, seconds))
            # Si cambia la ventana (admin cambia el parámetro) o expira, se reinicia.
            if now >= reset or window != seconds:
                count, reset, window = 0, now + seconds, seconds
            count += 1
            self._hits[bucket] = (count, reset, window)
            # Poda ocasional para no crecer sin límite.
            if len(self._hits) > 10_000:
                self._hits = {k: v for k, v in self._hits.items() if v[1] > now}
            return count <= times


def client_ip(request: Request) -> str:
    """IP real del visitante. Solo se fía de X-Real-IP si viene de nginx local."""
    peer = request.client.host if request.client else ""
    try:
        trusted_proxy = ipaddress.ip_address(peer).is_loopback
    except ValueError:
        trusted_proxy = False
    if trusted_proxy:
        real_ip = request.headers.get("x-real-ip", "").strip()
        if real_ip:
            try:
                return str(ipaddress.ip_address(real_ip))
            except ValueError:
                pass  # cabecera manipulada: se ignora
    return peer or "desconocido"


_STATIC_LIMITERS: dict[tuple[str, int, int], RateLimiter] = {}


def rate_limit(scope: str, times: int, seconds: int):
    """Dependencia de FastAPI: limita por IP y `scope` con valores fijos."""
    key = (scope, times, seconds)
    limiter = _STATIC_LIMITERS.setdefault(key, RateLimiter(times, seconds))

    def dependency(request: Request) -> None:
        if not limiter.allow(f"{scope}:{client_ip(request)}"):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Demasiados intentos. Espera un momento e inténtalo de nuevo.",
                headers={"Retry-After": str(seconds)},
            )

    return dependency


# Un limitador por ámbito, compartido por todos los workers de este proceso.
_DYNAMIC_LIMITERS: dict[str, RateLimiter] = {}


def dynamic_rate_limit(scope: str):
    """Igual que `rate_limit`, pero leyendo intentos/minutos desde la BD."""
    limiter = _DYNAMIC_LIMITERS.setdefault(scope, RateLimiter(5, 25 * 60))

    def dependency(request: Request, db: Session = Depends(get_db)) -> None:
        times, seconds = login_limits(db)
        if not limiter.allow(f"{scope}:{client_ip(request)}", times, seconds):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=(
                    f"Demasiados intentos. Espera {seconds // 60} minuto(s) "
                    "antes de volver a intentarlo."
                ),
                headers={"Retry-After": str(seconds)},
            )

    return dependency
