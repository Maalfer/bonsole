"""Lógica de negocio de pedidos (reutilizada por el router y por los pagos)."""
from __future__ import annotations

from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import update
from sqlalchemy.orm import Session

from .models import generate_order_number, Order, OrderItem, Product, User
from .schemas import OrderCreate
from .utils import cart_totals, get_cart_items


def create_order_from_cart(db: Session, user: User, payload: OrderCreate) -> Order:
    """Crea un pedido a partir del carrito (cada bolso es una pieza única).

    El pedido se crea con pago `pendiente`. La pieza pasa a `vendida` cuando se
    confirma el cobro (Stripe o administrador), no al crear el pedido.
    """
    items = get_cart_items(db, user)
    if not items:
        raise HTTPException(status_code=400, detail="El carrito esta vacio")

    for item in items:
        if not item.product.is_active:
            raise HTTPException(
                status_code=400,
                detail=f"{item.product.name} ya no está disponible. Elimínalo del carrito.",
            )
        if item.product.is_sold:
            raise HTTPException(
                status_code=400,
                detail=f"{item.product.name} ya está vendido. Elimínalo del carrito.",
            )

    totals = cart_totals(items)
    order = Order(
        user_id=user.id,
        order_number=generate_order_number(),
        status="pendiente",
        payment_status="pendiente",
        payment_provider="manual",
        subtotal=totals["subtotal"],
        shipping_cost=totals["shipping"],
        total=totals["total"],
        full_name=payload.full_name,
        email=str(payload.email),
        phone=payload.phone,
        address=payload.address,
        city=payload.city,
        postal_code=payload.postal_code,
        country=payload.country,
        notes=payload.notes,
    )
    db.add(order)
    db.flush()

    for item in items:
        db.add(
            OrderItem(
                order_id=order.id,
                product_id=item.product_id,
                name=item.product.name,
                price=item.product.price,
                quantity=item.quantity,
                image=item.product.image,
            )
        )
        # No descontamos stock: la pieza se marca como vendida al confirmar pago.
        db.delete(item)

    db.commit()
    db.refresh(order)
    return order


def mark_order_paid(
    db: Session,
    order: Order,
    *,
    provider: str = "stripe",
    reference: str | None = None,
    commit: bool = True,
) -> Order:
    """Marca el pedido como pagado (idempotente) y marca sus piezas como vendidas."""
    if order.payment_status != "pagado":
        # Cada bolso es una pieza única. La adquisición se hace con una UPDATE
        # condicional: solo quien consigue cambiar is_sold de 0 a 1 se queda con
        # la pieza. Así dos pedidos pagados a la vez no pueden vender el mismo
        # producto dos veces.
        for item in order.items:
            if not item.product_id:
                continue
            result = db.execute(
                update(Product)
                .where(Product.id == item.product_id, Product.is_sold.is_(False))
                .values(is_sold=True)
            )
            if result.rowcount != 1:
                db.rollback()
                raise HTTPException(
                    status_code=409,
                    detail="Una de las piezas ya está vendida. Revisa el pedido.",
                )

        order.payment_status = "pagado"
        order.paid_at = datetime.utcnow()
        # Si seguía "pendiente" logísticamente, pasa a "pagado".
        if order.status == "pendiente":
            order.status = "pagado"
    order.payment_provider = provider or order.payment_provider
    if reference:
        order.payment_reference = reference
    if commit:
        db.commit()
        db.refresh(order)
    else:
        db.flush()
    return order


def mark_order_failed(
    db: Session, order: Order, *, provider: str = "stripe", commit: bool = True
) -> Order:
    if order.payment_status == "pendiente":
        order.payment_status = "fallido"
    order.payment_provider = provider or order.payment_provider
    if commit:
        db.commit()
        db.refresh(order)
    else:
        db.flush()
    return order
