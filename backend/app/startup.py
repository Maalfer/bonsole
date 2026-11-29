"""Arranque de la base de datos a prueba de múltiples workers.

Con gunicorn varios procesos arrancan a la vez y cada uno ejecuta el `lifespan`.
Si todos intentaran crear tablas/sembrar datos simultáneamente habría carreras
(claves duplicadas, DDL concurrente). Para evitarlo adquirimos un *lock* de la
base de datos:

* MariaDB/MySQL → `GET_LOCK` (advisory lock del servidor, visible entre procesos).
* SQLite / otros → un lock en memoria del propio proceso (dev, un solo worker).

Dentro del lock hacemos: `create_all` + migraciones aditivas + seed.
"""
from __future__ import annotations

import logging
import threading
from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import Engine

from .config import DATABASE_URL
from .database import Base, SessionLocal, engine
from .migrations import ensure_schema
from .seed import run_seed
from .settings_service import ensure_settings

logger = logging.getLogger("bonsole.startup")

_THREAD_LOCK = threading.Lock()
_LOCK_NAME = "bonsole_init"


@contextmanager
def _db_lock(engine: Engine) -> Iterator[None]:
    """Lock distribuido (MySQL) o local (resto)."""
    if engine.dialect.name in ("mysql", "mariadb"):
        with engine.connect() as conn:
            conn.exec_driver_sql(f"SELECT GET_LOCK('{_LOCK_NAME}', 60)")
            try:
                yield
            finally:
                conn.exec_driver_sql(f"SELECT RELEASE_LOCK('{_LOCK_NAME}')")
    else:
        with _THREAD_LOCK:
            yield


def init_database() -> None:
    """Crea el esquema, aplica migraciones y siembra datos. Seguro en paralelo."""
    with _db_lock(engine):
        Base.metadata.create_all(bind=engine)
        ensure_schema(engine)
        with SessionLocal() as db:
            ensure_settings(db)
            run_seed(db)
    logger.info("Base de datos lista (%s)", DATABASE_URL.split("://", 1)[0])
