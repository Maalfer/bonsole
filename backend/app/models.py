"""Modelos SQLAlchemy de Bonsole."""
from __future__ import annotations

from datetime import datetime
import secrets
import uuid

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base

ROLE_ADMIN = "admin"
ROLE_SELLER = "seller"
ROLE_CUSTOMER = "customer"

VALID_ROLES = (ROLE_ADMIN, ROLE_SELLER, ROLE_CUSTOMER)
# Roles con acceso al panel: admin (todo) y seller (productos y pedidos).
STAFF_ROLES = (ROLE_ADMIN, ROLE_SELLER)

ORDER_STATUSES = ["pendiente", "pagado", "enviado", "entregado", "cancelado"]

# Encuadre por defecto de las imágenes de producto (centrado).
DEFAULT_IMAGE_POSITION = "50% 50%"


def generate_order_number() -> str:
    """Identificador público de pedido: único, aleatorio y no consecutivo."""
    return f"BS-{datetime.utcnow():%Y%m%d}-{secrets.token_hex(4).upper()}"

# Estado del pago (independiente del estado logístico del pedido).
#   pendiente   → aún no se ha cobrado (contra reembolso / transferencia o esperando pasarela)
#   pagado      → cobrado correctamente
#   reembolsado → devuelto al cliente
#   fallido     → el cobro no se completó
PAYMENT_STATUSES = ["pendiente", "pagado", "reembolsado", "fallido"]


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Identificador público estable para las rutas del panel (#/admin/usuarios/<uid>).
    uid: Mapped[str] = mapped_column(
        String(36), unique=True, index=True, default=lambda: str(uuid.uuid4())
    )
    username: Mapped[str] = mapped_column(String(60), unique=True, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(150), default="")
    hashed_password: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), default=ROLE_CUSTOMER)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    # Autenticación en dos factores (TOTP). El secreto solo se muestra al
    # configurarlo; la confirmación final la marca `two_factor_enabled`.
    two_factor_secret: Mapped[str | None] = mapped_column(String(255), nullable=True)
    two_factor_enabled: Mapped[bool] = mapped_column(Boolean, default=False)

    cart_items: Mapped[list["CartItem"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    orders: Mapped[list["Order"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )

    @property
    def is_admin(self) -> bool:
        return self.role == ROLE_ADMIN

    @property
    def is_seller(self) -> bool:
        return self.role == ROLE_SELLER

    @property
    def is_staff(self) -> bool:
        """Puede acceder al panel (admin y vendedor)."""
        return self.role in STAFF_ROLES

    @property
    def can_manage_users(self) -> bool:
        """Solo el administrador gestiona usuarios y roles."""
        return self.role == ROLE_ADMIN


class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200), index=True)
    slug: Mapped[str] = mapped_column(String(220), unique=True, index=True)
    description: Mapped[str] = mapped_column(Text, default="")
    price: Mapped[float] = mapped_column(Float, default=0.0)
    compare_at_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    image: Mapped[str] = mapped_column(String(500), default="")
    # Punto focal de la imagen ("X% Y%"), usado como object-position en todas las vistas.
    image_position: Mapped[str] = mapped_column(
        String(20), default=DEFAULT_IMAGE_POSITION, server_default=DEFAULT_IMAGE_POSITION
    )
    category: Mapped[str] = mapped_column(String(80), default="General", index=True)
    material: Mapped[str] = mapped_column(String(80), default="")
    dimensions: Mapped[str] = mapped_column(String(80), default="")
    # Legado: ya no se usa. Cada bolso es una pieza única (cantidad siempre 1).
    stock: Mapped[int] = mapped_column(Integer, default=0)
    is_sold: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_featured: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )

    @property
    def discount_percent(self) -> int:
        if self.compare_at_price and self.compare_at_price > self.price:
            return round((1 - self.price / self.compare_at_price) * 100)
        return 0


class CartItem(Base):
    __tablename__ = "cart_items"
    __table_args__ = (UniqueConstraint("user_id", "product_id", name="uq_cart_user_product"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"))
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    user: Mapped["User"] = relationship(back_populates="cart_items")
    product: Mapped["Product"] = relationship()


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Identificador público mostrado al cliente y en el panel (no revela volumen).
    order_number: Mapped[str] = mapped_column(
        String(32), unique=True, index=True, default=generate_order_number
    )
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(20), default="pendiente", index=True)
    subtotal: Mapped[float] = mapped_column(Float, default=0.0)
    shipping_cost: Mapped[float] = mapped_column(Float, default=0.0)
    total: Mapped[float] = mapped_column(Float, default=0.0)

    full_name: Mapped[str] = mapped_column(String(150), default="")
    email: Mapped[str] = mapped_column(String(255), default="")
    phone: Mapped[str] = mapped_column(String(40), default="")
    address: Mapped[str] = mapped_column(String(255), default="")
    city: Mapped[str] = mapped_column(String(120), default="")
    postal_code: Mapped[str] = mapped_column(String(20), default="")
    country: Mapped[str] = mapped_column(String(80), default="Espana")
    notes: Mapped[str] = mapped_column(Text, default="")

    # Pago (preparado para Stripe y otras pasarelas; "manual" por defecto).
    payment_status: Mapped[str] = mapped_column(String(20), default="pendiente", index=True)
    payment_provider: Mapped[str] = mapped_column(String(40), default="manual")
    payment_reference: Mapped[str] = mapped_column(String(255), default="")
    paid_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), index=True)

    user: Mapped["User"] = relationship(back_populates="orders")
    items: Mapped[list["OrderItem"]] = relationship(
        back_populates="order", cascade="all, delete-orphan"
    )

    @property
    def is_paid(self) -> bool:
        return self.payment_status == "pagado"


class OrderItem(Base):
    __tablename__ = "order_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(
        ForeignKey("orders.id", ondelete="CASCADE"), index=True
    )
    product_id: Mapped[int | None] = mapped_column(
        ForeignKey("products.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(200))
    price: Mapped[float] = mapped_column(Float, default=0.0)
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    image: Mapped[str] = mapped_column(String(500), default="")

    order: Mapped["Order"] = relationship(back_populates="items")


class PasswordResetToken(Base):
    """Token de un solo uso para recuperar la contraseña.

    Solo se guarda el hash SHA-256 del token: si se filtra la base de datos,
    no se pueden usar los enlaces de recuperación.
    """

    __tablename__ = "password_reset_tokens"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    used_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    user: Mapped["User"] = relationship()


class ProcessedWebhookEvent(Base):
    """Eventos de pago ya aplicados: evita reprocessar reenvíos de Stripe."""

    __tablename__ = "processed_webhook_events"

    event_id: Mapped[str] = mapped_column(String(255), primary_key=True)
    event_type: Mapped[str] = mapped_column(String(100), default="")
    received_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class AppSetting(Base):
    """Parámetros del panel de administración, persistidos en la base de datos."""

    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[str] = mapped_column(String(500))
    description: Mapped[str] = mapped_column(String(500), default="")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )
