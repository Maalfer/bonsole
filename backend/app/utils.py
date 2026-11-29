"""Utilidades compartidas (slugs, calculos de carrito, serializacion)."""
from __future__ import annotations

import re
import unicodedata

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import FREE_SHIPPING_THRESHOLD, SHIPPING_FLAT
from .models import CartItem, Product, User


def slugify(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = re.sub(r"[^\w\s-]", "", text.lower())
    text = re.sub(r"[\s_]+", "-", text).strip("-")
    return text or "producto"


def unique_slug(
    db: Session,
    base: str,
    exclude_id: int | None = None,
    reserved: set[str] | None = None,
) -> str:
    """Slug libre en BD y en el lote actual (`reserved`)."""
    slug = slugify(base)
    candidate = slug
    counter = 1
    while True:
        query = select(Product).where(Product.slug == candidate)
        if exclude_id is not None:
            query = query.where(Product.id != exclude_id)
        in_batch = reserved is not None and candidate in reserved
        if db.scalar(query) is None and not in_batch:
            if reserved is not None:
                reserved.add(candidate)
            return candidate
        counter += 1
        candidate = f"{slug}-{counter}"


def get_cart_items(db: Session, user: User) -> list[CartItem]:
    return list(
        db.scalars(
            select(CartItem).where(CartItem.user_id == user.id).order_by(CartItem.id)
        )
    )


def cart_totals(items: list[CartItem]) -> dict:
    subtotal = round(sum(i.product.price * i.quantity for i in items), 2)
    count = sum(i.quantity for i in items)
    if subtotal <= 0 or subtotal >= FREE_SHIPPING_THRESHOLD:
        shipping = 0.0
    else:
        shipping = SHIPPING_FLAT
    total = round(subtotal + shipping, 2)
    return {
        "subtotal": subtotal,
        "shipping": shipping,
        "total": total,
        "count": count,
        "free_shipping_threshold": FREE_SHIPPING_THRESHOLD,
    }
