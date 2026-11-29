"""Pagos: configuración pública, inicio de cobro y webhooks.

Diseñado para que activar Stripe sea solo cuestión de poner las claves en `.env`.
Si no hay pasarela configurada, funciona en modo manual (pago pendiente).
"""
from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import Order, ProcessedWebhookEvent, User
from ..ratelimit import rate_limit
from ..orders_service import (
    create_order_from_cart,
    mark_order_failed,
    mark_order_paid,
)
from ..payments import get_provider
from ..schemas import CheckoutSessionOut, OrderCreate, PaymentConfig

router = APIRouter(prefix="/api/payments", tags=["payments"])
logger = logging.getLogger("bonsole.payments")


@router.get("/config", response_model=PaymentConfig)
def payment_config() -> PaymentConfig:
    """Configuración pública de pago (segura para el navegador)."""
    return PaymentConfig(**get_provider().public_config())


@router.post(
    "/checkout-session",
    response_model=CheckoutSessionOut,
    dependencies=[Depends(rate_limit("checkout", 20, 60))],
)
def create_checkout_session(
    payload: OrderCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CheckoutSessionOut:
    """Crea el pedido y, si hay pasarela, devuelve la URL de pago."""
    order = create_order_from_cart(db, user, payload)
    provider = get_provider()
    try:
        result = provider.create_checkout(db, order)
    except Exception as exc:  # noqa: BLE001 — error del proveedor de pago
        logger.exception("Error al iniciar el cobro del pedido %s", order.id)
        raise HTTPException(
            status_code=502,
            detail="No se pudo iniciar el pago. Inténtalo de nuevo en unos minutos.",
        ) from exc

    return CheckoutSessionOut(
        kind=result.kind,
        order_id=result.order_id,
        order_number=order.order_number,
        redirect_url=result.redirect_url,
        message=result.message,
    )


@router.post(
    "/confirm/{order_id}",
    dependencies=[Depends(rate_limit("checkout", 20, 60))],
)
def confirm_payment(
    order_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Confirma el pago consultando a Stripe (respaldo del webhook).

    Solo el dueño del pedido puede llamarlo y siempre se verifica contra Stripe
    usando la sesión guardada en el pedido, nunca un dato enviado por el cliente.
    """
    order = db.get(Order, order_id)
    if order is None or order.user_id != user.id:
        raise HTTPException(status_code=404, detail="Pedido no encontrado")
    provider = get_provider()
    if order.payment_status != "pagado" and order.payment_provider == "stripe" \
            and order.payment_reference and hasattr(provider, "fetch_payment_status"):
        try:
            result = provider.fetch_payment_status(order.payment_reference)
        except Exception:  # noqa: BLE001
            logger.exception("No se pudo consultar el pago del pedido %s", order.id)
            raise HTTPException(status_code=502, detail="No se pudo verificar el pago") from None
        if result.order_id == order.id:
            if result.paid:
                mark_order_paid(db, order, provider="stripe", reference=order.payment_reference)
                logger.info("Pedido %s marcado como PAGADO (confirmación directa)", order.id)
            elif result.failed:
                mark_order_failed(db, order, provider="stripe")
    return {"order_id": order.id, "payment_status": order.payment_status}


@router.post("/webhook")
async def payment_webhook(
    request: Request,
    db: Session = Depends(get_db),
    stripe_signature: str = Header(default="", alias="Stripe-Signature"),
) -> dict:
    """Recibe los eventos de la pasarela y actualiza el estado del pedido.

    Es idempotente: Stripe puede reenviar el mismo evento. Requiere el cuerpo
    en crudo para verificar la firma, por eso leemos `request.body()`.
    """
    payload = await request.body()
    provider = get_provider()
    result = provider.verify_webhook(payload, stripe_signature)

    if result.signature_error:
        raise HTTPException(status_code=400, detail="Firma de webhook no válida")
    if not result.handled:
        return {"received": True, "handled": False, "detail": result.detail}

    if result.order_id is None:
        logger.warning("Webhook %s sin order_id", result.event_type)
        return {"received": True, "handled": False, "detail": "sin order_id"}

    order = db.get(Order, result.order_id)
    if order is None:
        logger.warning("Webhook %s: pedido %s inexistente", result.event_type, result.order_id)
        return {"received": True, "handled": False, "detail": "pedido inexistente"}

    # El evento y el cambio de estado se escriben en la MISMA transacción: si el
    # evento es un reenvío, la clave primaria duplicada impide aplicarlo dos veces.
    try:
        if result.event_id:
            db.add(
                ProcessedWebhookEvent(
                    event_id=result.event_id[:255], event_type=result.event_type[:100]
                )
            )
        if result.paid:
            mark_order_paid(
                db, order, provider="stripe", reference=result.reference, commit=False
            )
            logger.info("Pedido %s marcado como PAGADO (%s)", order.id, result.event_type)
        elif result.failed:
            mark_order_failed(db, order, provider="stripe", commit=False)
            logger.info("Pedido %s marcado como FALLIDO (%s)", order.id, result.event_type)
        db.commit()
    except IntegrityError:
        db.rollback()
        return {"received": True, "handled": False, "detail": "Evento duplicado"}
    except Exception:  # noqa: BLE001
        db.rollback()
        logger.exception("No se pudo aplicar el webhook %s", result.event_type)
        raise HTTPException(status_code=500, detail="No se pudo procesar el webhook") from None

    return {"received": True, "handled": True, "order_id": order.id}
