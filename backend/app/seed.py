"""Carga inicial de datos: administrador, cliente demo y catalogo de productos."""
from __future__ import annotations

import json
import logging

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import (
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
    ADMIN_USERNAME,
    DATA_DIR,
    SEED_DEMO_USERS,
)
from .models import ROLE_ADMIN, ROLE_CUSTOMER, Order, Product, User
from .security import hash_password

logger = logging.getLogger("bonsole.seed")


def ensure_user(
    db: Session,
    username: str,
    email: str,
    password: str,
    role: str,
    full_name: str = "",
) -> User:
    existing = db.scalar(
        select(User).where(func.lower(User.email) == email.lower())
    )
    if existing:
        return existing
    user = User(
        username=username,
        email=email.lower(),
        full_name=full_name,
        hashed_password=hash_password(password),
        role=role,
    )
    db.add(user)
    db.flush()
    logger.info("Usuario creado: %s (%s)", username, role)
    return user


def seed_products(db: Session) -> int:
    if (db.scalar(select(func.count(Product.id))) or 0) > 0:
        return 0

    path = DATA_DIR / "products.json"
    if not path.exists():
        logger.warning("No se encontro %s, no se cargan productos", path)
        return 0

    products = json.loads(path.read_text(encoding="utf-8"))
    for item in products:
        db.add(
            Product(
                name=item["name"],
                slug=item["slug"],
                description=item.get("description", ""),
                price=item.get("price", 0.0),
                compare_at_price=item.get("compare_at_price"),
                image=item.get("image", ""),
                category=item.get("category", "General"),
                material=item.get("material", ""),
                dimensions=item.get("dimensions", ""),
                # `stock` es legado; las piezas son únicas y se controlan con is_sold.
                stock=item.get("stock", 0),
                is_sold=bool(item.get("is_sold", item.get("stock", 1) <= 0)),
                is_active=item.get("is_active", True),
                is_featured=item.get("is_featured", False),
            )
        )
    db.commit()
    logger.info("Cargados %d productos del catalogo", len(products))
    return len(products)


def run_seed(db: Session) -> None:
    ensure_user(
        db,
        username=ADMIN_USERNAME,
        email=ADMIN_EMAIL,
        password=ADMIN_PASSWORD,
        role=ROLE_ADMIN,
        full_name="Administradora Bonsole",
    )
    if SEED_DEMO_USERS:
        ensure_user(
            db,
            username="cliente",
            email="cliente@bonsole.es",
            password="cliente123",
            role=ROLE_CUSTOMER,
            full_name="Cliente de Prueba",
        )
    db.commit()
    seed_products(db)
