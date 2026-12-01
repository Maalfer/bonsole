"""Autenticación: registro, login, 2FA y recuperación de contraseña."""
from __future__ import annotations

import hashlib
import re
import secrets
from datetime import datetime, timedelta

import pyotp
import segno
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..email_service import send_password_reset_email
from ..models import ROLE_ADMIN, ROLE_CUSTOMER, PasswordResetToken, User
from ..ratelimit import dynamic_rate_limit
from ..schemas import (
    ForgotPasswordIn,
    LoginMfaOut,
    MfaDisableIn,
    MfaEnableIn,
    MfaSetupIn,
    MfaSetupOut,
    MfaStatusOut,
    MfaVerifyIn,
    PasswordChange,
    ResetPasswordIn,
    ThemeOut,
    TokenOut,
    UserCreate,
    UserLogin,
    UserOut,
    UserUpdate,
)
from ..security import (
    create_access_token,
    create_mfa_challenge,
    decode_mfa_challenge,
    hash_password,
    verify_password,
)
from ..settings_service import admin_topbar_color

router = APIRouter(prefix="/api/auth", tags=["auth"])

RESET_TTL_MINUTES = 30

# Para igualar el coste de bcrypt cuando el usuario no existe y no revelar
# cuentas válidas por el tiempo de respuesta del login.
_DUMMY_PASSWORD_HASH = "$2b$12$WcFAIFwbyLl0kXuCZq4ZUeyoFww8ChgwHcB/LBg4dULtg/mHFDdRu"


def _clean_username(value: str) -> str:
    value = re.sub(r"[^a-zA-Z0-9_.-]", "", value).lower()
    return value[:60] or "usuario"


def _generate_username(db: Session, base: str) -> str:
    base = _clean_username(base)
    candidate = base
    counter = 1
    while db.scalar(select(User).where(User.username == candidate)) is not None:
        counter += 1
        candidate = f"{base}{counter}"
    return candidate


def _find_user(db: Session, identifier: str) -> User | None:
    return db.scalar(
        select(User).where(
            or_(
                func.lower(User.email) == identifier.lower(),
                func.lower(User.username) == identifier.lower(),
            )
        )
    )


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


@router.post(
    "/register",
    response_model=TokenOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(dynamic_rate_limit("register"))],
)
def register(payload: UserCreate, db: Session = Depends(get_db)) -> TokenOut:
    email = payload.email.lower().strip()
    if db.scalar(select(User).where(func.lower(User.email) == email)):
        raise HTTPException(status_code=409, detail="No se pudo crear la cuenta")

    username = (
        _generate_username(db, payload.username)
        if payload.username
        else _generate_username(db, email.split("@")[0])
    )

    user = User(
        username=username,
        email=email,
        full_name=payload.full_name.strip(),
        hashed_password=hash_password(payload.password),
        role=ROLE_CUSTOMER,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(str(user.id), user.role, user.hashed_password)
    return TokenOut(access_token=token, user=UserOut.model_validate(user))


@router.post(
    "/login",
    response_model=TokenOut | LoginMfaOut,
    dependencies=[Depends(dynamic_rate_limit("login"))],
)
def login(payload: UserLogin, db: Session = Depends(get_db)) -> TokenOut | LoginMfaOut:
    user = _find_user(db, payload.identifier.strip())
    stored_hash = user.hashed_password if user is not None else _DUMMY_PASSWORD_HASH
    valid = verify_password(payload.password, stored_hash)
    if user is None or not valid or not user.is_active:
        raise HTTPException(status_code=401, detail="Credenciales incorrectas")

    if user.two_factor_enabled:
        return LoginMfaOut(
            challenge_token=create_mfa_challenge(str(user.id)),
            user=UserOut.model_validate(user),
        )

    token = create_access_token(str(user.id), user.role, user.hashed_password)
    return TokenOut(access_token=token, user=UserOut.model_validate(user))


@router.post(
    "/login/2fa",
    response_model=TokenOut,
    dependencies=[Depends(dynamic_rate_limit("mfa"))],
)
def login_with_2fa(payload: MfaVerifyIn, db: Session = Depends(get_db)) -> TokenOut:
    claims = decode_mfa_challenge(payload.challenge_token)
    if claims is None:
        raise HTTPException(status_code=401, detail="Sesión 2FA caducada. Vuelve a entrar.")
    user = db.get(User, int(claims["sub"]))
    if user is None or not user.is_active or not user.two_factor_enabled:
        raise HTTPException(status_code=401, detail="Sesión 2FA no válida")

    totp = pyotp.TOTP(user.two_factor_secret)
    if not totp.verify(payload.code.strip(), valid_window=1):
        raise HTTPException(status_code=401, detail="Código 2FA incorrecto")

    return TokenOut(
        access_token=create_access_token(str(user.id), user.role, user.hashed_password),
        user=UserOut.model_validate(user),
    )


@router.get("/theme", response_model=ThemeOut)
def theme(user: User = Depends(get_current_user)) -> ThemeOut:
    """Color de la barra superior, solo para administradores."""
    return ThemeOut(
        admin_topbar_color=admin_topbar_color() if user.role == ROLE_ADMIN else None
    )


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(user)


@router.patch("/me", response_model=UserOut)
def update_me(
    payload: UserUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserOut:
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.email is not None:
        email = str(payload.email).lower().strip()
        if db.scalar(select(User).where(func.lower(User.email) == email, User.id != user.id)):
            raise HTTPException(status_code=409, detail="Ese email ya esta en uso")
        user.email = email
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


@router.post("/password", response_model=UserOut)
def change_password(
    payload: PasswordChange,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserOut:
    if not verify_password(payload.current_password, user.hashed_password):
        raise HTTPException(status_code=400, detail="La contrasena actual no es correcta")
    user.hashed_password = hash_password(payload.new_password)
    db.execute(
        update(PasswordResetToken)
        .where(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
        .values(used_at=datetime.utcnow())
    )
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


# ---------------------------------------------------------------------------
# Autenticación en dos factores
# ---------------------------------------------------------------------------


@router.get("/2fa/status", response_model=MfaStatusOut)
def two_factor_status(user: User = Depends(get_current_user)) -> MfaStatusOut:
    return MfaStatusOut(enabled=bool(user.two_factor_enabled))


@router.post(
    "/2fa/setup",
    response_model=MfaSetupOut,
    dependencies=[Depends(dynamic_rate_limit("mfa_setup"))],
)
def two_factor_setup(
    payload: MfaSetupIn | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MfaSetupOut:
    """Genera un secreto nuevo; no se activa hasta verificar un código.

    Si la cuenta ya tenia 2FA activado hace falta la contrasena: asi un token
    robado no puede regenerar el secreto y arrebatar el control de la cuenta.
    """
    if user.two_factor_enabled and (
        payload is None or not verify_password(payload.password, user.hashed_password)
    ):
        raise HTTPException(status_code=403, detail="Contraseña incorrecta")
    secret = pyotp.random_base32()
    user.two_factor_secret = secret
    db.commit()
    uri = pyotp.totp.TOTP(secret).provisioning_uri(
        name=user.email, issuer_name="Bonsole"
    )
    # border=4 cumple la "quiet zone" que exigen las apps de TOTP.
    scale, border = 8, 4
    qr = segno.make(uri, error="m")
    qr_svg = qr.svg_inline(scale=scale, border=border)
    modules = qr.symbol_size()[0] + 2 * border
    size = modules * scale
    # segno declara width/height sin incluir el borde, así que el contenido
    # se desborda. Forzamos dimensiones reales + viewBox para que escale bien.
    qr_svg = qr_svg.replace(
        f'width="{qr.symbol_size()[0] * scale}"', f'width="{size}"', 1
    ).replace(
        f'height="{qr.symbol_size()[0] * scale}"', f'height="{size}"', 1
    )
    if "viewBox=" not in qr_svg:
        qr_svg = qr_svg.replace(
            "<svg ", f'<svg viewBox="0 0 {size} {size}" ', 1
        )
    # Renderizado nítido: evita antialiasing que rompe el escaneo.
    qr_svg = qr_svg.replace("<svg ", '<svg shape-rendering="crispEdges" ', 1)
    return MfaSetupOut(
        secret=secret,
        uri=uri,
        qr_svg=qr_svg,
        message="Escanea el QR con Google Authenticator u otra app TOTP y guarda el secreto.",
    )


@router.post(
    "/2fa/enable",
    response_model=UserOut,
    dependencies=[Depends(dynamic_rate_limit("mfa_enable"))],
)
def two_factor_enable(
    payload: MfaEnableIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserOut:
    if not user.two_factor_secret:
        raise HTTPException(status_code=400, detail="Primero genera el código QR")
    if not pyotp.TOTP(user.two_factor_secret).verify(payload.code.strip(), valid_window=1):
        raise HTTPException(status_code=400, detail="Código incorrecto. Comprueba la hora del móvil.")
    user.two_factor_enabled = True
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


@router.post(
    "/2fa/disable",
    response_model=UserOut,
    dependencies=[Depends(dynamic_rate_limit("mfa_disable"))],
)
def two_factor_disable(
    payload: MfaDisableIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserOut:
    if not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status_code=400, detail="Contraseña incorrecta")
    user.two_factor_enabled = False
    user.two_factor_secret = None
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


# ---------------------------------------------------------------------------
# Recuperación de contraseña
# ---------------------------------------------------------------------------


@router.post(
    "/forgot-password",
    dependencies=[Depends(dynamic_rate_limit("recovery"))],
)
def forgot_password(payload: ForgotPasswordIn, db: Session = Depends(get_db)) -> dict:
    """Envía un enlace de un solo uso. Siempre responde lo mismo."""
    message = "Si el email existe, te hemos enviado un enlace para cambiar la contraseña."
    email = str(payload.email).lower().strip()
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if user is not None and user.is_active:
        # Invalida enlaces anteriores del mismo usuario.
        db.execute(
            update(PasswordResetToken)
            .where(
                PasswordResetToken.user_id == user.id,
                PasswordResetToken.used_at.is_(None),
            )
            .values(used_at=datetime.utcnow())
        )
        token = secrets.token_urlsafe(32)
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=_token_hash(token),
                expires_at=datetime.utcnow() + timedelta(minutes=RESET_TTL_MINUTES),
            )
        )
        db.commit()
        # Si falla el email no se revela al cliente, pero queda en el log.
        send_password_reset_email(user.email, token)
    return {"message": message}


@router.post(
    "/reset-password",
    dependencies=[Depends(dynamic_rate_limit("reset_password"))],
)
def reset_password(payload: ResetPasswordIn, db: Session = Depends(get_db)) -> dict:
    token_hash = _token_hash(payload.token.strip())
    now = datetime.utcnow()
    invalid = HTTPException(status_code=400, detail="El enlace no es válido o ha caducado")
    row = db.scalar(
        select(PasswordResetToken).where(
            PasswordResetToken.token_hash == token_hash,
            PasswordResetToken.used_at.is_(None),
            PasswordResetToken.expires_at >= now,
        )
    )
    if row is None:
        raise invalid
    # Consumir el token de forma atómica: Solo una petición puede marcarlo como
    # usado. Sin esto, dos solicitudes concurrentes cambian la contraseña dos veces.
    claimed = db.execute(
        update(PasswordResetToken)
        .where(
            PasswordResetToken.id == row.id,
            PasswordResetToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    if claimed.rowcount != 1:
        db.rollback()
        raise invalid
    user = db.get(User, row.user_id)
    if user is None or not user.is_active:
        db.rollback()
        raise invalid

    user.hashed_password = hash_password(payload.new_password)
    db.execute(
        update(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
            PasswordResetToken.id != row.id,
        )
        .values(used_at=datetime.utcnow())
    )
    db.commit()
    return {"message": "Contraseña actualizada. Ya puedes iniciar sesión."}
