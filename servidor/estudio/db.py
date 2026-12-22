"""Índice de la biblioteca en SQLite. El audio y los análisis van en archivos al lado."""

from __future__ import annotations

import json
import sqlite3
import threading
import time
from typing import Any

from . import config

_lock = threading.RLock()
_con: sqlite3.Connection | None = None

ESQUEMA = """
CREATE TABLE IF NOT EXISTS canciones (
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    archivo TEXT NOT NULL,
    estado TEXT NOT NULL,
    progreso REAL NOT NULL DEFAULT 0,
    mensaje TEXT NOT NULL DEFAULT '',
    duracion REAL,
    tempo REAL,
    tono TEXT,
    camelot TEXT,
    creada REAL NOT NULL,
    actualizada REAL NOT NULL
);
"""

CAMPOS = ("id", "nombre", "archivo", "estado", "progreso", "mensaje", "duracion", "tempo", "tono", "camelot", "creada", "actualizada")


def conexion() -> sqlite3.Connection:
    global _con
    with _lock:
        if _con is None:
            config.crear_carpetas()
            _con = sqlite3.connect(config.BASE_DATOS, check_same_thread=False)
            _con.row_factory = sqlite3.Row
            _con.execute("PRAGMA journal_mode=WAL")
            _con.executescript(ESQUEMA)
        return _con


def _fila(row: sqlite3.Row | None) -> dict[str, Any] | None:
    return dict(row) if row is not None else None


def crear_cancion(id_: str, nombre: str, archivo: str) -> dict[str, Any]:
    ahora = time.time()
    with _lock:
        c = conexion()
        c.execute(
            "INSERT INTO canciones (id, nombre, archivo, estado, progreso, mensaje, creada, actualizada) VALUES (?,?,?,?,?,?,?,?)",
            (id_, nombre, archivo, "en_cola", 0.0, "Esperando su turno", ahora, ahora),
        )
        c.commit()
    return obtener(id_)  # type: ignore[return-value]


def actualizar(id_: str, **campos: Any) -> dict[str, Any] | None:
    campos = {k: v for k, v in campos.items() if k in CAMPOS and k != "id"}
    campos["actualizada"] = time.time()
    with _lock:
        c = conexion()
        sets = ", ".join(f"{k}=?" for k in campos)
        c.execute(f"UPDATE canciones SET {sets} WHERE id=?", (*campos.values(), id_))
        c.commit()
    return obtener(id_)


def obtener(id_: str) -> dict[str, Any] | None:
    with _lock:
        return _fila(conexion().execute("SELECT * FROM canciones WHERE id=?", (id_,)).fetchone())


def listar() -> list[dict[str, Any]]:
    with _lock:
        return [dict(r) for r in conexion().execute("SELECT * FROM canciones ORDER BY creada DESC").fetchall()]


def borrar(id_: str) -> None:
    with _lock:
        c = conexion()
        c.execute("DELETE FROM canciones WHERE id=?", (id_,))
        c.commit()


def pendientes() -> list[dict[str, Any]]:
    with _lock:
        return [
            dict(r)
            for r in conexion()
            .execute("SELECT * FROM canciones WHERE estado NOT IN ('lista','error') ORDER BY creada ASC")
            .fetchall()
        ]


def a_json(datos: Any) -> str:
    return json.dumps(datos, ensure_ascii=False)
