"""Catalogo de productos (lectura publica, escritura solo admin)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import asc, desc, func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_optional_user, require_staff
from ..models import Product, User
from ..schemas import ProductCreate, ProductListOut, ProductOut, ProductUpdate
from ..utils import unique_slug

router = APIRouter(prefix="/api/products", tags=["products"])


@router.get("/categories")
def list_categories(db: Session = Depends(get_db)) -> dict:
    rows = db.execute(
        select(Product.category, func.count(Product.id))
        .where(Product.is_active.is_(True))
        .group_by(Product.category)
        .order_by(Product.category)
    ).all()
    materials = db.execute(
        select(Product.material, func.count(Product.id))
        .where(Product.is_active.is_(True), Product.material != "")
        .group_by(Product.material)
        .order_by(Product.material)
    ).all()
    price_range = db.execute(
        select(func.min(Product.price), func.max(Product.price)).where(
            Product.is_active.is_(True)
        )
    ).one()
    return {
        "categories": [{"name": c, "count": n} for c, n in rows],
        "materials": [{"name": m, "count": n} for m, n in materials],
        "price_min": float(price_range[0] or 0),
        "price_max": float(price_range[1] or 0),
    }


@router.get("", response_model=ProductListOut)
def list_products(
    q: str | None = None,
    category: str | None = None,
    material: str | None = None,
    min_price: float | None = None,
    max_price: float | None = None,
    featured: bool | None = None,
    sort: str = Query("newest"),
    page: int = Query(1, ge=1),
    limit: int = Query(12, ge=1, le=60),
    include_inactive: bool = False,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> ProductListOut:
    if include_inactive and (user is None or not user.is_staff):
        raise HTTPException(status_code=403, detail="Solo el personal de la tienda")

    query = select(Product)
    if not include_inactive:
        query = query.where(Product.is_active.is_(True))
    if q:
        # Escapamos los comodines del usuario para que un "%" no devuelva todo el catálogo.
        term = q.lower().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        like = f"%{term}%"
        query = query.where(
            func.lower(Product.name).like(like, escape="\\")
            | func.lower(Product.description).like(like, escape="\\")
            | func.lower(Product.material).like(like, escape="\\")
            | func.lower(Product.category).like(like, escape="\\")
        )
    if category:
        query = query.where(Product.category == category)
    if material:
        query = query.where(Product.material == material)
    if min_price is not None:
        query = query.where(Product.price >= min_price)
    if max_price is not None:
        query = query.where(Product.price <= max_price)
    if featured:
        query = query.where(Product.is_featured.is_(True))

    sort_map = {
        "newest": desc(Product.created_at),
        "price_asc": asc(Product.price),
        "price_desc": desc(Product.price),
        "name": asc(Product.name),
    }
    order = sort_map.get(sort, desc(Product.created_at))
    query = query.order_by(order, desc(Product.id))

    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    pages = max(1, (total + limit - 1) // limit)
    items = list(db.scalars(query.offset((page - 1) * limit).limit(limit)))

    return ProductListOut(
        items=[ProductOut.model_validate(p) for p in items],
        total=total,
        page=page,
        pages=pages,
    )


@router.get("/{identifier}", response_model=ProductOut)
def get_product(identifier: str, db: Session = Depends(get_db)) -> ProductOut:
    product = None
    if identifier.isdigit():
        product = db.get(Product, int(identifier))
    if product is None:
        product = db.scalar(select(Product).where(Product.slug == identifier))
    if product is None or not product.is_active:
        raise HTTPException(status_code=404, detail="Producto no encontrado")
    return ProductOut.model_validate(product)


@router.post("", response_model=ProductOut, status_code=201)
def create_product(
    payload: ProductCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_staff),
) -> ProductOut:
    slug = unique_slug(db, payload.slug or payload.name)
    data = payload.model_dump(exclude={"slug"})
    product = Product(**data, slug=slug)
    db.add(product)
    db.commit()
    db.refresh(product)
    return ProductOut.model_validate(product)


@router.put("/{product_id}", response_model=ProductOut)
def update_product(
    product_id: int,
    payload: ProductUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_staff),
) -> ProductOut:
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Producto no encontrado")

    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"]:
        product.slug = unique_slug(db, data["name"], exclude_id=product.id)
    for key, value in data.items():
        setattr(product, key, value)
    db.commit()
    db.refresh(product)
    return ProductOut.model_validate(product)


@router.delete("/{product_id}", status_code=204)
def delete_product(
    product_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_staff),
) -> None:
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Producto no encontrado")
    db.delete(product)
    db.commit()
