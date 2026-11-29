"""Migraciones aditivas idempotentes (sin Alembic).

`Base.metadata.create_all` crea las tablas que falten, pero **no** añade columnas
ni índices a tablas que ya existen. En producción la base de datos (MariaDB) ya
tiene datos, así que necesitamos aplicar cambios de esquema de forma segura.

Este módulo añade columnas e índices que falten, comprobando antes su existencia.
Es seguro ejecutarlo en cada arranque y funciona tanto en MariaDB/MySQL como en
SQLite (desarrollo).
"""
from __future__ import annotations

import logging
import uuid

from sqlalchemy import Engine, inspect, text

from .models import generate_order_number

logger = logging.getLogger("bonsole.migrations")

# (tabla, columna, DDL del tipo + defaults) — solo se añade si no existe.
_COLUMNS: list[tuple[str, str, str]] = [
    ("orders", "payment_status", "VARCHAR(20) NOT NULL DEFAULT 'pendiente'"),
    ("orders", "payment_provider", "VARCHAR(40) NOT NULL DEFAULT 'manual'"),
    ("orders", "payment_reference", "VARCHAR(255) NOT NULL DEFAULT ''"),
    ("orders", "paid_at", "DATETIME NULL"),
    # Identificador público estable de usuario (rutas del panel).
    ("users", "uid", "VARCHAR(36) NULL"),
    # Punto focal de la imagen de producto (object-position).
    # '%%' porque pymysql interpreta '%' como marcador de parámetro en DDL.
    ("products", "image_position", "VARCHAR(20) NOT NULL DEFAULT '50%% 50%%'"),
    # Número de pedido aleatorio, no consecutivo.
    ("orders", "order_number", "VARCHAR(32) NULL"),
    # Autenticación en dos factores.
    ("users", "two_factor_secret", "VARCHAR(255) NULL"),
    ("users", "two_factor_enabled", "BOOLEAN NOT NULL DEFAULT 0"),
    # Piezas únicas: disponible / vendida (releva al antiguo `stock`).
    ("products", "is_sold", "BOOLEAN NOT NULL DEFAULT 0"),
]

# (nombre_índice, tabla, columna) — solo se crea si no existe.
_INDEXES: list[tuple[str, str, str]] = [
    ("ix_orders_user_id", "orders", "user_id"),
    ("ix_orders_status", "orders", "status"),
    ("ix_orders_created_at", "orders", "created_at"),
    ("ix_orders_payment_status", "orders", "payment_status"),
    ("ix_order_items_order_id", "order_items", "order_id"),
    ("ix_cart_items_user_id", "cart_items", "user_id"),
]

# Estos índices son ÚNICOS y se crean DESPUÉS de rellenar las columnas nuevas,
# para que las filas antiguas no dejen valores NULL duplicados.
_UNIQUE_INDEXES: list[tuple[str, str, str]] = [
    ("ix_users_uid", "users", "uid"),
    ("ix_orders_order_number", "orders", "order_number"),
]


def _backfill(conn, tables: set[str]) -> None:
    """Rellena los identificadores nuevos de las filas ya existentes."""
    if "products" in tables:
        # El catálogo anterior usaba stock; 0 unidades equivalía a vendido.
        conn.exec_driver_sql(
            "UPDATE products SET is_sold = 1 WHERE COALESCE(stock, 0) <= 0 AND is_sold = 0"
        )

    if "users" in tables:
        rows = conn.execute(
            text("SELECT id FROM users WHERE uid IS NULL OR uid = ''")
        ).fetchall()
        for (user_id,) in rows:
            conn.execute(
                text("UPDATE users SET uid = :uid WHERE id = :id"),
                {"uid": str(uuid.uuid4()), "id": user_id},
            )
        if rows:
            logger.info("UIDs asignados a %d usuarios existentes", len(rows))

    if "orders" in tables:
        existing = {
            row[0]
            for row in conn.execute(
                text("SELECT order_number FROM orders WHERE order_number IS NOT NULL")
            ).fetchall()
        }
        rows = conn.execute(
            text("SELECT id FROM orders WHERE order_number IS NULL OR order_number = ''")
        ).fetchall()
        for (order_id,) in rows:
            number = generate_order_number()
            while number in existing:
                number = generate_order_number()
            existing.add(number)
            conn.execute(
                text("UPDATE orders SET order_number = :n WHERE id = :id"),
                {"n": number, "id": order_id},
            )
        if rows:
            logger.info("Números de pedido asignados a %d pedidos existentes", len(rows))


def ensure_schema(engine: Engine) -> None:
    """Añade columnas, rellena datos nuevos y crea índices. Idempotente."""
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())

    with engine.begin() as conn:
        for table, column, ddl in _COLUMNS:
            if table not in tables:
                continue
            existing = {c["name"] for c in inspect(conn).get_columns(table)}
            if column in existing:
                continue
            conn.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")
            logger.info("Columna añadida: %s.%s", table, column)

        _backfill(conn, tables)

        all_index_specs = [(name, table, col, False) for name, table, col in _INDEXES]
        all_index_specs += [(name, table, col, True) for name, table, col in _UNIQUE_INDEXES]
        for name, table, column, unique in all_index_specs:
            if table not in tables:
                continue
            existing = {i["name"] for i in inspect(conn).get_indexes(table)}
            if name in existing:
                continue
            try:
                kind = "UNIQUE INDEX" if unique else "INDEX"
                conn.exec_driver_sql(f"CREATE {kind} {name} ON {table} ({column})")
                logger.info("Índice creado: %s (%s.%s)", name, table, column)
            except Exception as exc:  # noqa: BLE001 — ya existe o motor sin soporte
                logger.debug("Índice %s no creado: %s", name, exc)
