"""Proveedor Stripe (Stripe Checkout + webhooks).

Para activarlo **no hay que tocar código**: basta con rellenar en el `.env`

    STRIPE_ENABLED=true
    STRIPE_SECRET_KEY=sk_live_...        (o sk_test_...)
    STRIPE_PUBLISHABLE_KEY=pk_live_...   (o pk_test_...)
    STRIPE_WEBHOOK_SECRET=whsec_...

y apuntar el webhook de Stripe a  https://<dominio>/api/payments/webhook
(eventos: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
`checkout.session.async_payment_failed`).

El SDK de Stripe (`stripe`) ya figura en `requirements.txt`.
"""
from __future__ import annotations

import logging

from sqlalchemy.orm import Session

from ..config import CURRENCY, PUBLIC_BASE_URL, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET
from ..models import Order
from .base import CheckoutResult, WebhookResult

logger = logging.getLogger("bonsole.payments.stripe")

_PAID_EVENTS = {"checkout.session.completed", "checkout.session.async_payment_succeeded"}
_FAILED_EVENTS = {"checkout.session.async_payment_failed", "checkout.session.expired"}
_PAID_SESSION_STATUS = {"paid", "no_payment_required"}


def _to_cents(amount: float) -> int:
    return max(0, int(round(float(amount) * 100)))


class StripeProvider:
    name = "stripe"

    def __init__(self) -> None:
        if not STRIPE_SECRET_KEY:
            raise RuntimeError("STRIPE_SECRET_KEY no está configurada")
        try:
            import stripe  # import diferido: el paquete solo es obligatorio si se usa
        except ImportError as exc:  # pragma: no cover
            raise RuntimeError(
                "El paquete 'stripe' no está instalado. Ejecuta: pip install stripe"
            ) from exc

        self._stripe = stripe
        stripe.api_key = STRIPE_SECRET_KEY
        stripe.max_network_retries = 2

    # ------------------------------------------------------------------ config
    def public_config(self) -> dict:
        mode = "live" if STRIPE_SECRET_KEY.startswith("sk_live") else "test"
        return {
            "provider": "stripe",
            "enabled": True,
            "online": True,
            "publishable_key": _public_key(),
            "currency": CURRENCY,
            "mode": mode,
        }

    # ---------------------------------------------------------------- checkout
    def create_checkout(self, db: Session, order: Order) -> CheckoutResult:
        stripe = self._stripe

        line_items = [
            {
                "price_data": {
                    "currency": CURRENCY,
                    "product_data": {"name": item.name},
                    "unit_amount": _to_cents(item.price),
                },
                "quantity": item.quantity,
            }
            for item in order.items
        ]
        if order.shipping_cost and order.shipping_cost > 0:
            line_items.append(
                {
                    "price_data": {
                        "currency": CURRENCY,
                        "product_data": {"name": "Envío"},
                        "unit_amount": _to_cents(order.shipping_cost),
                    },
                    "quantity": 1,
                }
            )

        session = stripe.checkout.Session.create(
            mode="payment",
            line_items=line_items,
            customer_email=order.email or None,
            metadata={"order_id": str(order.id)},
            success_url=(
                f"{PUBLIC_BASE_URL}/#/pedido/{order.id}?pago=ok"
                "&session_id={CHECKOUT_SESSION_ID}"
            ),
            cancel_url=f"{PUBLIC_BASE_URL}/#/pedido/{order.id}?pago=cancel",
            payment_intent_data={"metadata": {"order_id": str(order.id)}},
        )

        order.payment_provider = "stripe"
        order.payment_status = "pendiente"
        order.payment_reference = session.id
        db.commit()
        db.refresh(order)

        return CheckoutResult(
            kind="stripe",
            order_id=order.id,
            redirect_url=session.url,
            reference=session.id,
        )

    # ----------------------------------------------------------- confirmación
    def fetch_payment_status(self, reference: str) -> WebhookResult:
        """Consulta a Stripe el estado de una Checkout Session (alternativa al webhook)."""
        session = self._stripe.checkout.Session.retrieve(reference).to_dict()
        order_id = _order_id_from(dict(session.get("metadata") or {}))
        paid = session.get("payment_status") in ("paid", "no_payment_required")
        failed = not paid and session.get("status") == "expired"
        return WebhookResult(
            handled=paid or failed, event_type="session.retrieve", order_id=order_id,
            paid=paid, failed=failed, reference=session.get("id"),
        )

    # ----------------------------------------------------------------- webhook
    def verify_webhook(self, payload: bytes, signature: str) -> WebhookResult:
        stripe = self._stripe
        if not STRIPE_WEBHOOK_SECRET:
            return WebhookResult(handled=False, detail="Falta STRIPE_WEBHOOK_SECRET")
        try:
            event = stripe.Webhook.construct_event(
                payload, signature, STRIPE_WEBHOOK_SECRET
            )
        except Exception as exc:  # noqa: BLE001 — firma inválida o payload corrupto
            logger.warning("Webhook Stripe inválido: %s", exc)
            # No se devuelve el texto de la excepción al llamador.
            return WebhookResult(handled=False, detail="Firma no válida", signature_error=True)

        # El SDK devuelve objetos Stripe (no dicts): normalizamos a dict plano.
        if hasattr(event, "to_dict"):
            event = event.to_dict()
        event = dict(event or {})
        data = event.get("data") or {}
        obj = data.get("object") or {}
        if hasattr(obj, "to_dict"):
            obj = obj.to_dict()
        obj = dict(obj or {})

        etype = event.get("type", "")
        event_id = str(event.get("id") or "")
        order_id = _order_id_from(obj)
        # Solo la Checkout Session es una referencia válida para
        # fetch_payment_status(). En los eventos asíncronos el objeto es un
        # PaymentIntent (pi_...): no debe sobrescribir la referencia guardada.
        reference = (
            str(obj["id"])
            if obj.get("object") == "checkout.session" and obj.get("id")
            else None
        )
        if etype in _PAID_EVENTS:
            # checkout.session.completed se dispara también con métodos de pago
            # asíncronos antes de que el cobro se confirme. Solo se marca como
            # pagado si Stripe dice que el dinero se ha recibido; si no, se espera
            # al evento checkout.session.async_payment_succeeded.
            paid = (
                etype == "checkout.session.async_payment_succeeded"
                or obj.get("payment_status") in _PAID_SESSION_STATUS
            )
            return WebhookResult(
                handled=True, event_type=etype, order_id=order_id, paid=paid,
                reference=reference, event_id=event_id,
            )
        if etype in _FAILED_EVENTS:
            return WebhookResult(
                handled=True, event_type=etype, order_id=order_id, failed=True,
                reference=str(reference) if reference else None, event_id=event_id,
            )
        return WebhookResult(
            handled=False, event_type=etype, order_id=order_id, event_id=event_id
        )


def _public_key() -> str:
    from ..config import STRIPE_PUBLISHABLE_KEY

    return STRIPE_PUBLISHABLE_KEY


def _order_id_from(obj: dict) -> int | None:
    raw = (obj.get("metadata") or {}).get("order_id")
    if raw is None:
        return None
    try:
        return int(raw)
    except (TypeError, ValueError):
        return None
