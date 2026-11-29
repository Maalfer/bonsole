"""Panel de administracion: estadisticas, pedidos, usuarios, subida de imagenes."""
from __future__ import annotations

import csv
import io
import re
import secrets
from PIL import Image, ImageOps, UnidentifiedImageError
from PIL.Image import DecompressionBombError
from collections import defaultdict
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import ValidationError
from sqlalchemy import desc, func, select, update
from sqlalchemy.orm import Session

from ..config import MEDIA_DIR
from ..database import get_db
from ..deps import require_admin, require_staff
from ..orders_service import mark_order_paid
from ..ratelimit import rate_limit
from ..security import hash_password
from ..settings_service import all_settings, normalize_value, update_setting
from ..models import (
    ORDER_STATUSES,
    ROLE_ADMIN,
    ROLE_SELLER,
    VALID_ROLES,
    Order,
    OrderItem,
    PasswordResetToken,
    Product,
    User,
)
from ..utils import unique_slug
from ..schemas import (
    AdminStats,
    BulkImportResult,
    CategoryBreakdown,
    MonthlyPoint,
    OrderOut,
    OrderStatusUpdate,
    ParameterOut,
    ParameterUpdate,
    ProductCreate,
    ProductOut,
    ResetPasswordResult,
    TopProduct,
    UserDetailOut,
    UserMetrics,
    UserOut,
    UserRoleUpdate,
)

router = APIRouter(prefix="/api/admin", tags=["admin"])

ALLOWED_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}
MAX_UPLOAD_BYTES = 8 * 1024 * 1024
MAX_IMAGE_PIXELS = 20_000_000


def _open_image(fp):
    """Abre una imagen comprobando antes las dimensiones (bomba de descompresión)."""
    img = Image.open(fp)
    if img.width * img.height > MAX_IMAGE_PIXELS:
        img.close()
        raise HTTPException(status_code=413, detail="La imagen es demasiado grande")
    return img


@router.get("/stats", response_model=AdminStats)
def stats(db: Session = Depends(get_db), _: User = Depends(require_staff)) -> AdminStats:
    products = db.scalar(select(func.count(Product.id))) or 0
    active_products = (
        db.scalar(select(func.count(Product.id)).where(Product.is_active.is_(True))) or 0
    )
    users = db.scalar(select(func.count(User.id))) or 0
    customers = (
        db.scalar(select(func.count(User.id)).where(User.role == "customer")) or 0
    )
    sellers = db.scalar(select(func.count(User.id)).where(User.role == ROLE_SELLER)) or 0
    orders = db.scalar(select(func.count(Order.id))) or 0
    revenue = (
        db.scalar(
            select(func.coalesce(func.sum(Order.total), 0.0)).where(
                Order.payment_status == "pagado"
            )
        )
        or 0.0
    )
    sold_products = (
        db.scalar(select(func.count(Product.id)).where(Product.is_sold.is_(True))) or 0
    )
    return AdminStats(
        products=products,
        active_products=active_products,
        users=users,
        customers=customers,
        sellers=sellers,
        orders=orders,
        revenue=round(float(revenue), 2),
        sold_products=sold_products,
    )


@router.get("/orders", response_model=list[OrderOut])
def all_orders(
    status: str | None = Query(default=None, description="Filtrar por estado del pedido"),
    db: Session = Depends(get_db),
    _: User = Depends(require_staff),
) -> list[OrderOut]:
    query = select(Order)
    if status and status != "todos":
        if status not in ORDER_STATUSES:
            raise HTTPException(status_code=400, detail="Estado no valido")
        query = query.where(Order.status == status)
    orders = db.scalars(query.order_by(desc(Order.created_at)))
    return [OrderOut.model_validate(o) for o in orders]


@router.patch("/orders/{order_id}", response_model=OrderOut)
def update_order_status(
    order_id: int,
    payload: OrderStatusUpdate,
    db: Session = Depends(get_db),
    staff: User = Depends(require_staff),
) -> OrderOut:
    # Confirmar un cobro (o marcar piezas como vendidas) es competencia exclusiva
    # del administrador: un vendedor solo gestiona el estado logístico.
    if payload.status == "pagado" and staff.role != ROLE_ADMIN:
        raise HTTPException(
            status_code=403, detail="Solo un administrador puede marcar un pedido como pagado"
        )
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Pedido no encontrado")
    if payload.status not in ORDER_STATUSES:
        raise HTTPException(
            status_code=400, detail=f"Estado no valido. Usa: {', '.join(ORDER_STATUSES)}"
        )
    if order.status in ("entregado", "cancelado"):
        raise HTTPException(status_code=400, detail="Ese pedido ya está cerrado")
    if payload.status == "cancelado" and order.payment_status != "pendiente":
        raise HTTPException(
            status_code=400, detail="No se puede cancelar un pedido cobrado. Gestiona el reembolso antes."
        )
    if payload.status == "pagado" and order.payment_status in ("fallido", "reembolsado"):
        raise HTTPException(status_code=400, detail="Ese cobro no se puede confirmar")
    if payload.status == "entregado" and order.payment_status != "pagado":
        raise HTTPException(status_code=400, detail="El pedido todavía no está pagado")
    order.status = payload.status
    # Marcar el pedido como "pagado" en el panel equivale a confirmar el cobro:
    # dispara el marcado de las piezas como vendidas.
    if payload.status == "pagado" and order.payment_status != "pagado":
        mark_order_paid(db, order, provider="manual")
    else:
        db.commit()
    db.refresh(order)
    return OrderOut.model_validate(order)


@router.get("/users", response_model=list[UserOut])
def all_users(
    db: Session = Depends(get_db), _: User = Depends(require_admin)
) -> list[UserOut]:
    users = db.scalars(select(User).order_by(desc(User.created_at)))
    return [UserOut.model_validate(u) for u in users]


@router.get("/users/{uid}", response_model=UserDetailOut)
def user_detail(
    uid: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> UserDetailOut:
    """Ficha individual de un usuario con métricas para predicciones."""
    user = db.scalar(select(User).where(User.uid == uid))
    if user is None:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")

    orders: list[Order] = list(
        db.scalars(
            select(Order).where(Order.user_id == user.id).order_by(desc(Order.created_at))
        )
    )
    counted = [o for o in orders if o.status != "cancelado"]
    paid = [o for o in orders if o.payment_status == "pagado"]
    total_spent = round(sum(float(o.total) for o in counted), 2)
    paid_spent = round(sum(float(o.total) for o in paid), 2)
    items_count = sum(len(o.items) for o in counted)
    metrics = UserMetrics(
        orders=len(counted),
        total_spent=total_spent,
        paid_spent=paid_spent,
        avg_order=round(total_spent / len(counted), 2) if counted else 0.0,
        items=items_count,
        last_order_at=orders[0].created_at if orders else None,
        first_order_at=orders[-1].created_at if orders else None,
        cancelled=len(orders) - len(counted),
    )

    # Clasificación por categoría (productos aún existentes).
    rows = db.execute(
        select(
            Product.category,
            func.coalesce(func.sum(OrderItem.quantity), 0),
            func.coalesce(func.sum(OrderItem.price * OrderItem.quantity), 0.0),
        )
        .join(OrderItem, OrderItem.product_id == Product.id)
        .join(Order, Order.id == OrderItem.order_id)
        .where(Order.user_id == user.id, Order.status != "cancelado")
        .group_by(Product.category)
        .order_by(func.sum(OrderItem.price * OrderItem.quantity).desc())
    ).all()
    categories = [
        CategoryBreakdown(
            category=row[0] or "General",
            items=int(row[1] or 0),
            total=round(float(row[2] or 0), 2),
            share=round(float(row[2] or 0) / total_spent * 100, 1) if total_spent else 0.0,
        )
        for row in rows
    ]

    # Evolución mensual (gasto y nº de pedidos) para el gráfico.
    monthly_map: dict[str, MonthlyPoint] = {}
    for order in sorted(orders, key=lambda o: o.created_at or o.id):
        key = order.created_at.strftime("%Y-%m") if order.created_at else "—"
        point = monthly_map.setdefault(key, MonthlyPoint(month=key, orders=0, total=0.0))
        if order.status != "cancelado":
            point.orders += 1
            point.total = round(point.total + float(order.total), 2)
    monthly = [monthly_map[k] for k in sorted(monthly_map)]

    # Productos favoritos por cantidad y gasto.
    fav: dict[str, list] = defaultdict(lambda: [0, 0.0, ""])
    for order in counted:
        for item in order.items:
            entry = fav[item.name]
            entry[0] += item.quantity
            entry[1] += float(item.price) * item.quantity
            entry[2] = item.image or entry[2]
    top_products = [
        TopProduct(name=name, image=data[2], quantity=data[0], total=round(data[1], 2))
        for name, data in sorted(fav.items(), key=lambda kv: kv[1][1], reverse=True)[:8]
    ]

    return UserDetailOut(
        user=UserOut.model_validate(user),
        metrics=metrics,
        categories=categories,
        monthly=monthly,
        top_products=top_products,
        orders=[OrderOut.model_validate(o) for o in orders],
    )


@router.patch("/users/{uid}", response_model=UserOut)
def update_user(
    uid: str,
    payload: UserRoleUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> UserOut:
    """Cambia el rol y/o el estado de una cuenta (solo administradores)."""
    user = db.scalar(select(User).where(User.uid == uid))
    if user is None:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    if payload.role not in VALID_ROLES:
        raise HTTPException(
            status_code=400, detail=f"Rol no valido. Usa: {', '.join(VALID_ROLES)}"
        )

    admin_count = (
        db.scalar(
            select(func.count(User.id)).where(
                User.role == ROLE_ADMIN, User.is_active.is_(True)
            )
        )
        or 0
    )
    loses_admin = user.role == ROLE_ADMIN and payload.role != ROLE_ADMIN
    deactivates_admin = (
        user.role == ROLE_ADMIN and payload.is_active is False
    )
    if (loses_admin or deactivates_admin) and admin_count <= 1:
        raise HTTPException(
            status_code=400,
            detail="No se puede desactivar ni quitar el rol a la última cuenta de administrador",
        )
    if user.id == admin.id and (loses_admin or deactivates_admin):
        raise HTTPException(
            status_code=400, detail="No puedes cambiar tu propio rol o estado"
        )

    user.role = payload.role
    if payload.is_active is not None:
        user.is_active = payload.is_active
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


# ---------------------------------------------------------------------------
# Parámetros del panel
# ---------------------------------------------------------------------------


@router.get("/parameters", response_model=list[ParameterOut])
def parameters(
    db: Session = Depends(get_db), _: User = Depends(require_admin)
) -> list[ParameterOut]:
    return [ParameterOut(**p) for p in all_settings(db)]


@router.patch("/parameters/{key}", response_model=ParameterOut)
def set_parameter(
    key: str,
    payload: ParameterUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> ParameterOut:
    try:
        value = normalize_value(key, payload.value)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return ParameterOut(**update_setting(db, key, value))


# ---------------------------------------------------------------------------
# Gestión de seguridad de usuarios
# ---------------------------------------------------------------------------


@router.delete("/users/{uid}/2fa", status_code=204)
def remove_user_2fa(
    uid: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> None:
    """Borra el secreto TOTP de un usuario (pérdida del móvil, etc.)."""
    user = db.scalar(select(User).where(User.uid == uid))
    if user is None:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    user.two_factor_secret = None
    user.two_factor_enabled = False
    db.commit()


@router.post("/users/{uid}/reset-password", response_model=ResetPasswordResult)
def reset_user_password(
    uid: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> ResetPasswordResult:
    """Genera una contraseña temporal que se muestra una sola vez al admin."""
    user = db.scalar(select(User).where(User.uid == uid))
    if user is None:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    temporary = secrets.token_urlsafe(12)
    user.hashed_password = hash_password(temporary)
    db.execute(
        update(PasswordResetToken)
        .where(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
        .values(used_at=datetime.utcnow())
    )
    db.commit()
    return ResetPasswordResult(
        temporary_password=temporary,
        username=user.username,
    )


# ---------------------------------------------------------------------------
# Carga de productos en lote (API externa)
# ---------------------------------------------------------------------------

MAX_BULK_ITEMS = 200
_CSV_BOOL_TRUE = {"1", "true", "sí", "si", "yes", "on", "vendido", "activo", "destacado"}
_CSV_BOOL_FALSE = {"0", "false", "no", "off", ""}


def _csv_bool(value: str | None, default: bool = False) -> bool:
    raw = (value or "").strip().lower()
    if raw in _CSV_BOOL_TRUE:
        return True
    if raw in _CSV_BOOL_FALSE:
        return False
    raise ValueError(f"Valor booleano no reconocido: {value!r}")


def _import_products(
    entries: list[dict], db: Session, admin: User
) -> BulkImportResult:
    """Valida todo el lote y lo inserta en una sola transacción."""
    if not entries:
        raise HTTPException(status_code=400, detail="No se han enviado productos")
    if len(entries) > MAX_BULK_ITEMS:
        raise HTTPException(
            status_code=413, detail=f"Máximo {MAX_BULK_ITEMS} productos por lote"
        )

    errors: list[dict[str, str]] = []
    validated: list[ProductCreate] = []
    for index, entry in enumerate(entries, start=1):
        try:
            validated.append(ProductCreate.model_validate(entry))
        except (ValidationError, ValueError, TypeError) as exc:
            errors.append({"row": str(index), "error": str(exc)[:300]})

    if errors:
        return BulkImportResult(
            total=len(entries), created=0, failed=len(errors), errors=errors
        )

    used_slugs: set[str] = set()
    new_products: list[Product] = []
    try:
        for payload in validated:
            slug = unique_slug(db, payload.slug or payload.name, reserved=used_slugs)
            product = Product(**payload.model_dump(exclude={"slug"}), slug=slug)
            db.add(product)
            new_products.append(product)
        db.flush()
        created = [ProductOut.model_validate(p) for p in new_products]
        db.commit()
    except Exception as exc:  # noqa: BLE001 — transacción atómica
        db.rollback()
        return BulkImportResult(
            total=len(entries),
            created=0,
            failed=len(validated),
            errors=[{"row": "lote", "error": str(exc)[:300]}],
        )

    return BulkImportResult(
        total=len(entries),
        created=len(created),
        failed=0,
        errors=[],
        products=created,
    )


@router.post(
    "/products/bulk",
    response_model=BulkImportResult,
    dependencies=[Depends(rate_limit("bulk", 10, 60))],
)
def bulk_create_products(
    products: list[dict],
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> BulkImportResult:
    """Alta de productos en lote desde una herramienta externa (JSON array)."""
    return _import_products(products, db, admin)


@router.post(
    "/products/bulk-csv",
    response_model=BulkImportResult,
    dependencies=[Depends(rate_limit("bulk", 10, 60))],
)
async def bulk_create_products_csv(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> BulkImportResult:
    """Alta de productos en lote desde CSV (admin)."""
    raw = await file.read(5 * 1024 * 1024)
    if not raw:
        raise HTTPException(status_code=400, detail="El CSV está vacío")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="El CSV debe estar en UTF-8") from None

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames or "name" not in reader.fieldnames:
        raise HTTPException(status_code=400, detail="El CSV necesita la columna 'name'")

    entries: list[dict] = []
    for row in reader:
        entry: dict = {
            k: (v.strip() if isinstance(v, str) else v)
            for k, v in row.items()
            if k and v not in (None, "")
        }
        for key in ("price", "compare_at_price"):
            if key in entry:
                entry[key] = float(entry[key])
        for key in ("is_active", "is_featured", "is_sold"):
            if key in entry:
                try:
                    entry[key] = _csv_bool(entry[key])
                except ValueError as exc:
                    raise HTTPException(status_code=400, detail=str(exc)) from exc
        entries.append(entry)

    return _import_products(entries, db, admin)


@router.post(
    "/upload/crop",
    dependencies=[Depends(rate_limit("upload", 60, 60))],
)
async def crop_upload_image(payload: dict, _: User = Depends(require_staff)) -> dict:
    """Recorta una imagen subida con la caja movil del editor de productos.

    `src` es la URL devuelta por /api/admin/upload (o una ruta /media/ local).
    `crop` son las coordenadas normalizadas 0..1 de la caja: x, y, w, h.
    Se genera un fichero nuevo; el original no se modifica.
    """
    src = str(payload.get("src") or "")
    if not (src.startswith("/media/") and ".." not in src and "\\" not in src):
        raise HTTPException(status_code=400, detail="Imagen de origen no valida")

    path = (MEDIA_DIR / src[len("/media/") :]).resolve()
    if MEDIA_DIR.resolve() not in path.parents or not path.is_file():
        raise HTTPException(status_code=404, detail="Imagen de origen no encontrada")

    try:
        raw_crop = payload.get("crop")
        if not isinstance(raw_crop, dict):
            raise ValueError("Faltan las coordenadas del recorte")
        values = {k: float(raw_crop.get(k)) for k in ("x", "y", "w", "h")}
    except (TypeError, ValueError, AttributeError):
        raise HTTPException(status_code=400, detail="Coordenadas de recorte no validas") from None

    x, y, w, h = (values[k] for k in ("x", "y", "w", "h"))
    if not all(0 <= v <= 1 for v in (x, y, w, h)) or w <= 0 or h <= 0 or x + w > 1.0001 or y + h > 1.0001:
        raise HTTPException(status_code=400, detail="El recorte debe estar dentro de la imagen")

    try:
        with _open_image(path) as img:
            img.load()
            # Los JPEG pueden tener orientation EXIF: se aplica antes de recortar.
            oriented = ImageOps.exif_transpose(img)
            box = (
                round(x * oriented.width),
                round(y * oriented.height),
                round((x + w) * oriented.width),
                round((y + h) * oriented.height),
            )
            if box[2] - box[0] < 8 or box[3] - box[1] < 8:
                raise HTTPException(status_code=400, detail="La caja de recorte es demasiado pequena")
            cropped = oriented.crop(box)
            if cropped.mode in ("RGBA", "LA", "P"):
                cropped = cropped.convert("RGBA")
            else:
                cropped = cropped.convert("RGB")

            name = f"{path.stem}-crop-{secrets.token_hex(4)}.png"
            cropped.save(MEDIA_DIR / name, optimize=True)
    except DecompressionBombError:
        raise HTTPException(status_code=413, detail="La imagen es demasiado grande") from None
    except UnidentifiedImageError:
        raise HTTPException(status_code=400, detail="El archivo no es una imagen valida") from None
    except OSError as exc:
        raise HTTPException(status_code=400, detail=f"No se pudo recortar la imagen: {exc}") from None

    return {"url": f"/media/{name}", "filename": name}


@router.post(
    "/upload",
    dependencies=[Depends(rate_limit("upload", 60, 60))],
)
async def upload_image(
    file: UploadFile = File(...), _: User = Depends(require_staff)
) -> dict:
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_EXT:
        raise HTTPException(
            status_code=400, detail=f"Formato no permitido. Usa: {', '.join(sorted(ALLOWED_EXT))}"
        )
    # Leer por trozos: cortamos antes de cargar un cuerpo gigante en memoria.
    data = bytearray()
    while True:
        chunk = await file.read(256 * 1024)
        if not chunk:
            break
        data.extend(chunk)
        if len(data) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="La imagen supera los 8 MB")

    expected = {
        ".jpg": "JPEG", ".jpeg": "JPEG", ".png": "PNG",
        ".webp": "WEBP", ".gif": "GIF", ".avif": "AVIF",
    }
    try:
        with _open_image(io.BytesIO(data)) as probe:
            image_format = (probe.format or "").upper()
            probe.verify()
        if image_format != expected[ext]:
            raise UnidentifiedImageError("formato no coincidente")

        # Recodificar para descartar metadatos y datos añadidos (polyglots).
        # GIF animado y AVIF se conservan: Pillow ya los ha verificado.
        clean = bytes(data)
        if ext in (".jpg", ".jpeg", ".png", ".webp"):
            with _open_image(io.BytesIO(data)) as img:
                img.load()
                img = ImageOps.exif_transpose(img)
                if image_format == "JPEG" and img.mode not in ("RGB", "L"):
                    img = img.convert("RGB")
                out = io.BytesIO()
                img.save(out, format=image_format, optimize=True)
                clean = out.getvalue()
    except DecompressionBombError:
        raise HTTPException(status_code=413, detail="La imagen es demasiado grande") from None
    except (UnidentifiedImageError, OSError, ValueError):
        raise HTTPException(status_code=400, detail="El archivo no es una imagen válida") from None

    stem = re.sub(r"[^a-zA-Z0-9_-]", "-", Path(file.filename or "imagen").stem)[:60]
    name = f"{stem}-{secrets.token_hex(4)}{ext}"
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    (MEDIA_DIR / name).write_bytes(clean)
    return {"url": f"/media/{name}", "filename": name}
