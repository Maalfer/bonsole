"""Pedidos del cliente."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import Order, User
from ..orders_service import create_order_from_cart
from ..ratelimit import rate_limit
from ..schemas import OrderCreate, OrderOut

router = APIRouter(prefix="/api/orders", tags=["orders"])


@router.post(
    "",
    response_model=OrderOut,
    status_code=201,
    dependencies=[Depends(rate_limit("orders", 20, 60))],
)
def create_order(
    payload: OrderCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> OrderOut:
    """Crea un pedido (modo manual). El pago online usa /api/payments/checkout-session."""
    order = create_order_from_cart(db, user, payload)
    return OrderOut.model_validate(order)


@router.get("", response_model=list[OrderOut])
def my_orders(
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> list[OrderOut]:
    orders = db.scalars(
        select(Order).where(Order.user_id == user.id).order_by(desc(Order.created_at))
    )
    return [OrderOut.model_validate(o) for o in orders]


@router.get("/{order_id}", response_model=OrderOut)
def get_order(
    order_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> OrderOut:
    order = db.get(Order, order_id)
    if order is None or (order.user_id != user.id and not user.is_staff):
        raise HTTPException(status_code=404, detail="Pedido no encontrado")
    return OrderOut.model_validate(order)
