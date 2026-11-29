"""Carrito de la compra (requiere usuario autenticado)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import CartItem, Product, User
from ..schemas import CartItemAdd, CartItemOut, CartItemUpdate, CartOut, ProductOut
from ..utils import cart_totals, get_cart_items

router = APIRouter(prefix="/api/cart", tags=["cart"])


def build_cart(db: Session, user: User) -> CartOut:
    items = get_cart_items(db, user)
    totals = cart_totals(items)
    return CartOut(
        items=[CartItemOut.model_validate(i) for i in items],
        **totals,
    )


@router.get("", response_model=CartOut)
def read_cart(
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> CartOut:
    return build_cart(db, user)


@router.post("/items", response_model=CartOut)
def add_item(
    payload: CartItemAdd,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CartOut:
    product = db.get(Product, payload.product_id)
    if product is None or not product.is_active or product.is_sold:
        raise HTTPException(status_code=404, detail="Producto no disponible")

    item = db.scalar(
        select(CartItem).where(
            CartItem.user_id == user.id, CartItem.product_id == product.id
        )
    )
    if item is None:
        item = CartItem(user_id=user.id, product_id=product.id, quantity=0)
        db.add(item)

    item.quantity = 1  # pieza única: no hay selección de cantidad
    db.commit()
    return build_cart(db, user)


@router.post("/sync", response_model=CartOut)
def sync_cart(
    payload: list[CartItemAdd],
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CartOut:
    """Fusiona un carrito local (invitado) con el del servidor al iniciar sesion."""
    for entry in payload:
        product = db.get(Product, entry.product_id)
        if product is None or not product.is_active or product.is_sold:
            continue
        item = db.scalar(
            select(CartItem).where(
                CartItem.user_id == user.id, CartItem.product_id == product.id
            )
        )
        if item is None:
            item = CartItem(user_id=user.id, product_id=product.id, quantity=0)
            db.add(item)
        item.quantity = 1
    db.commit()
    return build_cart(db, user)


@router.patch("/items/{item_id}", response_model=CartOut)
def update_item(
    item_id: int,
    payload: CartItemUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CartOut:
    item = db.scalar(
        select(CartItem).where(CartItem.id == item_id, CartItem.user_id == user.id)
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Articulo no encontrado")
    if payload.quantity <= 0:
        db.delete(item)
    else:
        item.quantity = 1
    db.commit()
    return build_cart(db, user)


@router.delete("/items/{item_id}", response_model=CartOut)
def delete_item(
    item_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CartOut:
    item = db.scalar(
        select(CartItem).where(CartItem.id == item_id, CartItem.user_id == user.id)
    )
    if item is not None:
        db.delete(item)
        db.commit()
    return build_cart(db, user)


@router.delete("", response_model=CartOut)
def clear_cart(
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> CartOut:
    for item in get_cart_items(db, user):
        db.delete(item)
    db.commit()
    return build_cart(db, user)
