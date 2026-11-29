"""Utilidades de seguridad: hash de contrasenas y JWT.

Los tokens llevan un `purpose` que impide que un token de un flujo (p. ej. el
desafio de 2FA) pueda usarse en otro (acceso normal). Ademas incluyen una
huella de la contrasena: al cambiarla, todos los JWT antiguos dejan de ser
validos sin necesitar una tabla de revocacion.
"""
from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from .config import ACCESS_TOKEN_EXPIRE_MINUTES, ALGORITHM, SECRET_KEY


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), hashed.encode("utf-8"))
    except (ValueError, TypeError):
        return False


def password_marker(hashed_password: str) -> str:
    """Huella corta del hash de contrasena, incluida en el JWT."""
    return hashlib.sha256((hashed_password or "").encode("utf-8")).hexdigest()[:16]


def create_access_token(subject: str, role: str, hashed_password: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(subject),
        "role": role,
        "purpose": "access",
        "pwd": password_marker(hashed_password),
        "iat": now,
        "exp": now + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def _decode_any(token: str) -> dict | None:
    """Decodifica y verifica la firma, sin importar el proposito del token."""
    try:
        payload = jwt.decode(
            token,
            SECRET_KEY,
            algorithms=[ALGORITHM],
            options={"require": ["exp", "sub", "purpose"]},
        )
    except jwt.PyJWTError:
        return None
    return payload if isinstance(payload, dict) else None


def decode_access_token(token: str) -> dict | None:
    """Solo acepta tokens de acceso (nunca los de 2FA/recuperacion)."""
    payload = _decode_any(token)
    if (
        not payload
        or payload.get("purpose") != "access"
        or "sub" not in payload
        or "pwd" not in payload
    ):
        return None
    return payload


def create_mfa_challenge(subject: str) -> str:
    """Token de un solo paso: solo permite enviar el codigo 2FA (5 minutos)."""
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(subject),
        "purpose": "mfa",
        "iat": now,
        "exp": now + timedelta(minutes=5),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def decode_mfa_challenge(token: str) -> dict | None:
    payload = _decode_any(token)
    if not payload or payload.get("purpose") != "mfa" or "sub" not in payload:
        return None
    return payload
