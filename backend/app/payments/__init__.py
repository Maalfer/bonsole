"""Capa de pagos: selecciona el proveedor activo.

Uso:
    from .payments import get_provider
    provider = get_provider()
    provider.public_config()
    provider.create_checkout(db, order)

El proveedor se decide por configuración, **sin tocar código**:

* `PAYMENTS_PROVIDER=auto` (por defecto) → Stripe si `STRIPE_ENABLED=true`,
  si no, cobro manual.
* `PAYMENTS_PROVIDER=stripe` → fuerza Stripe.
* `PAYMENTS_PROVIDER=manual` → fuerza el modo sin pasarela.
"""
from __future__ import annotations

import logging

from ..config import PAYMENTS_PROVIDER, STRIPE_ENABLED
from .base import CheckoutResult, PaymentProvider, WebhookResult
from .manual import ManualProvider
from .stripe_provider import StripeProvider

logger = logging.getLogger("bonsole.payments")

__all__ = [
    "CheckoutResult",
    "PaymentProvider",
    "WebhookResult",
    "ManualProvider",
    "StripeProvider",
    "get_provider",
    "active_provider_name",
]


def _wants_stripe() -> bool:
    if PAYMENTS_PROVIDER == "stripe":
        return True
    if PAYMENTS_PROVIDER == "manual":
        return False
    return STRIPE_ENABLED  # auto


def get_provider() -> PaymentProvider:
    """Devuelve el proveedor de pago activo."""
    if _wants_stripe():
        try:
            return StripeProvider()
        except RuntimeError as exc:
            # Configuración incompleta: degradamos a manual para no romper la tienda,
            # pero lo dejamos bien visible en los logs.
            logger.error("Stripe no disponible (%s). Usando cobro manual.", exc)
    return ManualProvider()


def active_provider_name() -> str:
    """Nombre del proveedor realmente activo (para logs de arranque)."""
    return get_provider().name
