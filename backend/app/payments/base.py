"""Contratos de la capa de pagos (agnóstica del proveedor)."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol

from sqlalchemy.orm import Session

from ..models import Order


@dataclass
class CheckoutResult:
    """Resultado de iniciar el cobro de un pedido."""

    kind: str  # "manual" | "stripe"
    order_id: int
    # URL a la que redirigir al cliente (Stripe Checkout). None si no aplica.
    redirect_url: str | None = None
    reference: str | None = None
    # En modo manual hay que mostrar instrucciones (transferencia, contra reembolso…).
    message: str = ""


@dataclass
class WebhookResult:
    """Resultado normalizado de un webhook de la pasarela."""

    handled: bool = False
    event_type: str = ""
    order_id: int | None = None
    paid: bool = False
    failed: bool = False
    reference: str | None = None
    detail: str = ""
    event_id: str = ""
    signature_error: bool = False


class PaymentProvider(Protocol):
    """Interfaz mínima que debe implementar un proveedor de pago."""

    name: str

    def public_config(self) -> dict:
        """Configuración pública para el frontend (sin claves secretas)."""
        ...

    def create_checkout(self, db: Session, order: Order) -> CheckoutResult:
        """Inicia el cobro de un pedido ya creado."""
        ...

    def verify_webhook(self, payload: bytes, signature: str) -> WebhookResult:
        """Verifica y normaliza un webhook entrante."""
        ...
