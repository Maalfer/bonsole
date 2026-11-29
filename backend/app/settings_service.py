"""Parámetros administrables desde `#/admin/parametros`.

Los valores viven en la tabla `app_settings` para poder cambiarlos sin
reiniciar el servicio. Las definiciones de abajo son la única fuente de
verdad para nombre, descripción, valor por defecto y validación.
"""
from __future__ import annotations

import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import SessionLocal
from .models import AppSetting

# (key, etiqueta, descripción, valor por defecto, tipo, mínimo, máximo)
PARAMETER_DEFINITIONS: list[dict[str, Any]] = [
    {
        "key": "login_rate_limit",
        "label": "rate limit",
        "description": (
            "Número máximo de intentos de inicio de sesión por IP antes de bloquear. "
            "Se aplica también a la petición de recuperación de contraseña."
        ),
        "default": "5",
        "type": "int",
        "min": 1,
        "max": 100,
    },
    {
        "key": "login_rate_limit_window_minutes",
        "label": "recovery rate limit",
        "description": (
            "Minutos que hay que esperar, tras superar el límite de intentos, "
            "para que el contador vuelva a ponerse a 0."
        ),
        "default": "25",
        "type": "int",
        "min": 1,
        "max": 1440,
    },
    {
        "key": "admin_topbar_color",
        "label": "admin color top bar",
        "description": (
            "Color de fondo de la barra superior (navbar) cuando la sesión "
            "pertenece a una cuenta de administrador. Valor hexadecimal."
        ),
        "default": "#e3da27",
        "type": "color",
    },
]

_DEFINITIONS = {p["key"]: p for p in PARAMETER_DEFINITIONS}


def definition(key: str) -> dict[str, Any] | None:
    return _DEFINITIONS.get(key)


def normalize_value(key: str, value: Any) -> str:
    """Valida y devuelve el valor como texto listo para guardar."""
    spec = definition(key)
    if spec is None:
        raise ValueError("Parámetro desconocido")
    raw = str(value).strip()
    if spec["type"] == "int":
        try:
            number = int(raw)
        except (TypeError, ValueError):
            raise ValueError("Debe ser un número entero") from None
        if number < spec["min"] or number > spec["max"]:
            raise ValueError(f"Debe estar entre {spec['min']} y {spec['max']}")
        return str(number)
    if spec["type"] == "color":
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", raw):
            raise ValueError("Introduce un color hexadecimal válido, por ejemplo #e3da27")
        return raw.lower()
    return raw[:500]


def ensure_settings(db: Session) -> None:
    """Crea los parámetros que falten con sus valores por defecto."""
    existing = set(db.scalars(select(AppSetting.key)).all())
    changed = False
    for spec in PARAMETER_DEFINITIONS:
        if spec["key"] in existing:
            continue
        db.add(
            AppSetting(
                key=spec["key"],
                value=spec["default"],
                description=spec["description"],
            )
        )
        changed = True
    if changed:
        db.commit()


def get_setting(db: Session, key: str, default: str | None = None) -> str:
    row = db.get(AppSetting, key)
    if row is not None:
        return row.value
    spec = definition(key)
    if default is not None:
        return default
    return spec["default"] if spec else ""


def get_int_setting(db: Session, key: str) -> int:
    try:
        return int(get_setting(db, key))
    except (TypeError, ValueError):
        spec = definition(key)
        return int(spec["default"]) if spec else 0


def all_settings(db: Session) -> list[dict[str, Any]]:
    rows = {r.key: r for r in db.scalars(select(AppSetting)).all()}
    out: list[dict[str, Any]] = []
    for spec in PARAMETER_DEFINITIONS:
        row = rows.get(spec["key"])
        out.append(
            {
                "key": spec["key"],
                "label": spec["label"],
                "description": spec["description"],
                "value": row.value if row else spec["default"],
                "type": spec["type"],
                "min": spec.get("min"),
                "max": spec.get("max"),
            }
        )
    return out


def update_setting(db: Session, key: str, value: Any) -> dict[str, Any]:
    spec = definition(key)
    if spec is None:
        raise ValueError("Parámetro desconocido")
    normalized = normalize_value(key, value)
    row = db.get(AppSetting, key)
    if row is None:
        row = AppSetting(key=key, value=normalized, description=spec["description"])
        db.add(row)
    else:
        row.value = normalized
    db.commit()
    db.refresh(row)
    return {
        "key": key,
        "label": spec["label"],
        "description": spec["description"],
        "value": row.value,
        "type": spec["type"],
        "min": spec.get("min"),
        "max": spec.get("max"),
    }


def admin_topbar_color() -> str | None:
    """Lee el color desde una sesión corta (lo usa el endpoint de tema)."""
    with SessionLocal() as db:
        return get_setting(db, "admin_topbar_color")


def login_limits(db: Session) -> tuple[int, int]:
    """Devuelve (intentos, segundos) leyendo los parámetros actuales."""
    return (
        get_int_setting(db, "login_rate_limit"),
        get_int_setting(db, "login_rate_limit_window_minutes") * 60,
    )
