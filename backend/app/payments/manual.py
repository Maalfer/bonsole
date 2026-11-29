"""Proveedor manual: no cobra online.

Se usa cuando Stripe no está configurado. El pedido queda con el pago
`pendiente` y se gestiona contra reembolso / transferencia bancaria (lo marca
como pagado el administrador).
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from ..config import CURRENCY
from ..models import Order
from .base import CheckoutResult, WebhookResult


class ManualProvider:
    name = "manual"

    def public_config(self) -> dict:
        return {
            "provider": "manual",
            "enabled": True,
            "online": False,
            "currency": CURRENCY,
            "message": "Pago contra reembolso o transferencia bancaria.",
        }

    def create_checkout(self, db: Session, order: Order) -> CheckoutResult:
        order.payment_provider = "manual"
        order.payment_status = "pendiente"
        db.commit()
        db.refresh(order)
        return CheckoutResult(
            kind="manual",
            order_id=order.id,
            redirect_url=None,
            message="Pedido registrado. Te contactaremos para confirmar el pago y el envío.",
        )

    def verify_webhook(self, payload: bytes, signature: str) -> WebhookResult:
        return WebhookResult(handled=False, detail="El proveedor manual no usa webhooks.")
