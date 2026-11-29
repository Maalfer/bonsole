"""Esquemas Pydantic (validacion de entrada/salida)."""
from __future__ import annotations

import re
from datetime import datetime
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class StrictInputModel(BaseModel):
    """Base para modelos de entrada: rechaza campos desconocidos (mass assignment)."""

    model_config = ConfigDict(extra="forbid")

    @field_validator("password", "new_password", "current_password", check_fields=False)
    @classmethod
    def _password_bytes(cls, v: str) -> str:
        # bcrypt solo tiene en cuenta los primeros 72 bytes; rechazar el resto
        # evita contradicciones entre lo validado y lo almacenado.
        if isinstance(v, str) and len(v.encode("utf-8")) > 72:
            raise ValueError("La contraseña no puede superar los 72 bytes")
        return v


def validate_image_url(v: str | None) -> str | None:
    """Solo se permiten imágenes locales o HTTPS (nunca data:/javascript:/HTTP)."""
    if not v:
        return v
    value = v.strip()
    if value.startswith("/media/"):
        return value
    parsed = urlparse(value)
    if parsed.scheme == "https" and parsed.netloc and not parsed.username and not parsed.password:
        return value
    raise ValueError("La imagen debe ser una ruta /media/ o una URL HTTPS")


def bound_text(v: str | None, limit: int) -> str | None:
    if v is None:
        return None
    return v[:limit]


def normalize_image_position(v: str | None) -> str:
    """Normaliza el punto focal de una imagen a 'X% Y%' (0..100)."""
    value = (v or "50% 50%").strip()
    match = re.fullmatch(r"(\d{1,3}(?:\.\d+)?)%\s+(\d{1,3}(?:\.\d+)?)%", value)
    if not match:
        return "50% 50%"
    x = min(100.0, float(match.group(1)))
    y = min(100.0, float(match.group(2)))
    return f"{x:g}% {y:g}%"


# ----------------------------------------------------------------------------
# Usuarios / autenticacion
# ----------------------------------------------------------------------------


class UserCreate(StrictInputModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=72)
    full_name: str = Field(default="", max_length=150)
    username: str | None = Field(default=None, max_length=60)


class UserLogin(StrictInputModel):
    identifier: str = Field(max_length=255, description="Email o nombre de usuario")
    password: str = Field(max_length=72)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    uid: str
    username: str
    email: str
    full_name: str
    role: str
    is_active: bool = True
    two_factor_enabled: bool = False
    created_at: datetime


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserUpdate(StrictInputModel):
    full_name: str | None = Field(default=None, max_length=150)
    email: EmailStr | None = None


class PasswordChange(StrictInputModel):
    current_password: str = Field(max_length=72)
    new_password: str = Field(min_length=6, max_length=72)


class LoginMfaOut(BaseModel):
    """El password es correcto, pero falta el código TOTP."""

    mfa_required: bool = True
    challenge_token: str
    user: UserOut


class MfaVerifyIn(StrictInputModel):
    challenge_token: str = Field(max_length=2048)
    code: str = Field(min_length=6, max_length=8, pattern=r"^\d{6,8}$")


class MfaSetupOut(BaseModel):
    secret: str
    uri: str
    qr_svg: str
    message: str = ""


class MfaEnableIn(StrictInputModel):
    code: str = Field(min_length=6, max_length=8, pattern=r"^\d{6,8}$")


class MfaDisableIn(StrictInputModel):
    password: str = Field(max_length=72)


class MfaSetupIn(StrictInputModel):
    """Se pide la contraseña solo cuando ya había 2FA activo (rotación)."""

    password: str | None = Field(default=None, max_length=72)


class MfaStatusOut(BaseModel):
    enabled: bool
    recommended: bool = True


class ForgotPasswordIn(StrictInputModel):
    email: EmailStr


class ResetPasswordIn(StrictInputModel):
    token: str = Field(max_length=2048)
    new_password: str = Field(min_length=6, max_length=72)


class ThemeOut(BaseModel):
    admin_topbar_color: str | None = None


# ----------------------------------------------------------------------------
# Productos
# ----------------------------------------------------------------------------


class ProductBase(StrictInputModel):
    name: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=5000)
    price: float = Field(ge=0)
    compare_at_price: float | None = Field(default=None, ge=0)
    image: str = Field(default="", max_length=500)
    image_position: str = "50% 50%"
    category: str = Field(default="General", max_length=100)
    material: str = Field(default="", max_length=100)
    dimensions: str = Field(default="", max_length=100)
    is_sold: bool = False
    is_active: bool = True
    is_featured: bool = False

    @field_validator("price", "compare_at_price")
    @classmethod
    def _round_money(cls, v: float | None) -> float | None:
        return None if v is None else round(float(v), 2)

    @field_validator("image_position")
    @classmethod
    def _validate_position(cls, v: str) -> str:
        return normalize_image_position(v)

    @field_validator("image")
    @classmethod
    def _validate_image(cls, v: str) -> str:
        return validate_image_url(v) or ""


class ProductCreate(ProductBase):
    slug: str | None = None


class ProductUpdate(StrictInputModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    price: float | None = Field(default=None, ge=0)
    compare_at_price: float | None = Field(default=None, ge=0)
    image: str | None = Field(default=None, max_length=500)
    image_position: str | None = None
    category: str | None = Field(default=None, max_length=100)
    material: str | None = Field(default=None, max_length=100)
    dimensions: str | None = Field(default=None, max_length=100)
    is_sold: bool | None = None
    is_active: bool | None = None
    is_featured: bool | None = None

    @field_validator("image")
    @classmethod
    def _validate_update_image(cls, v: str | None) -> str | None:
        return validate_image_url(v)

    @field_validator("image_position")
    @classmethod
    def _validate_update_position(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return normalize_image_position(v)


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str
    description: str
    price: float
    compare_at_price: float | None
    image: str
    image_position: str = "50% 50%"
    category: str
    material: str
    dimensions: str
    is_sold: bool = False
    is_active: bool
    is_featured: bool
    discount_percent: int = 0


class ProductListOut(BaseModel):
    items: list[ProductOut]
    total: int
    page: int
    pages: int


# ----------------------------------------------------------------------------
# Carrito
# ----------------------------------------------------------------------------


class CartItemAdd(StrictInputModel):
    product_id: int = Field(ge=1)
    quantity: int = Field(default=1, ge=1, le=99)


class CartItemUpdate(StrictInputModel):
    quantity: int = Field(ge=0, le=99)


class CartItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    quantity: int
    product: ProductOut


class CartOut(BaseModel):
    items: list[CartItemOut]
    subtotal: float
    shipping: float
    total: float
    count: int
    free_shipping_threshold: float


# ----------------------------------------------------------------------------
# Pedidos
# ----------------------------------------------------------------------------


class OrderCreate(StrictInputModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    phone: str = Field(default="", max_length=40)
    address: str = Field(min_length=4, max_length=255)
    city: str = Field(min_length=2, max_length=120)
    postal_code: str = Field(min_length=3, max_length=20)
    country: str = Field(default="Espana", max_length=80)
    notes: str = Field(default="", max_length=1000)


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int | None
    name: str
    price: float
    quantity: int
    image: str


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    order_number: str = ""
    status: str
    subtotal: float
    shipping_cost: float
    total: float
    full_name: str
    email: str
    phone: str
    address: str
    city: str
    postal_code: str
    country: str
    notes: str
    created_at: datetime
    items: list[OrderItemOut]
    user_id: int
    payment_status: str = "pendiente"
    payment_provider: str = "manual"
    paid_at: datetime | None = None


class OrderStatusUpdate(StrictInputModel):
    status: str = Field(max_length=40)


# ----------------------------------------------------------------------------
# Pagos
# ----------------------------------------------------------------------------


class PaymentConfig(BaseModel):
    provider: str
    enabled: bool
    online: bool = False
    currency: str = "eur"
    publishable_key: str = ""
    mode: str = "manual"
    message: str = ""


class CheckoutSessionOut(BaseModel):
    kind: str
    order_id: int
    order_number: str = ""
    redirect_url: str | None = None
    message: str = ""


# ----------------------------------------------------------------------------
# Admin
# ----------------------------------------------------------------------------


class AdminStats(BaseModel):
    products: int
    active_products: int
    users: int
    customers: int
    sellers: int = 0
    orders: int
    revenue: float
    sold_products: int = 0


class UserRoleUpdate(StrictInputModel):
    role: str = Field(max_length=20)
    is_active: bool | None = None


class UserMetrics(BaseModel):
    orders: int
    total_spent: float
    paid_spent: float
    avg_order: float
    items: int
    last_order_at: datetime | None = None
    first_order_at: datetime | None = None
    cancelled: int = 0


class CategoryBreakdown(BaseModel):
    category: str
    items: int
    total: float
    share: float


class MonthlyPoint(BaseModel):
    month: str
    orders: int
    total: float


class TopProduct(BaseModel):
    name: str
    image: str = ""
    quantity: int
    total: float


class UserDetailOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user: UserOut
    metrics: UserMetrics
    categories: list[CategoryBreakdown] = []
    monthly: list[MonthlyPoint] = []
    top_products: list[TopProduct] = []
    orders: list[OrderOut] = []


class ParameterOut(BaseModel):
    key: str
    label: str
    description: str
    value: str
    type: str
    min: int | None = None
    max: int | None = None


class ParameterUpdate(StrictInputModel):
    value: str | int = Field(max_length=500)


class ResetPasswordResult(BaseModel):
    temporary_password: str
    username: str
    message: str = "Contraseña restablecida. Entregala al usuario por un canal seguro."


class BulkImportResult(BaseModel):
    total: int
    created: int
    failed: int
    errors: list[dict[str, str]] = []
    products: list[ProductOut] = []
