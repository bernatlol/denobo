"""Mover y borrar con paciencia: en Windows, el antivirus o el buscador tienen abierto un momento lo que se acaba
de escribir, y mientras tanto no deja cambiarlo de sitio."""

from __future__ import annotations

import os
import shutil
import time
from pathlib import Path


def larga(ruta: Path) -> str:
    """Windows corta las rutas a 260 letras, y PyTorch las tiene más largas, salvo que se escriban así."""
    return "\\\\?\\" + str(ruta.resolve()) if os.name == "nt" else str(ruta)


def mover(de: Path, a: Path, paciencia: float = 40.0) -> None:
    """Cambia de nombre un archivo o una carpeta en el mismo disco, insistiendo si otro programa lo tiene abierto."""
    limite = time.monotonic() + paciencia
    while True:
        try:
            os.replace(de, a)
            return
        except PermissionError:
            if time.monotonic() >= limite:
                raise
            time.sleep(0.4)


def borrar(ruta: Path, paciencia: float = 4.0) -> None:
    limite = time.monotonic() + paciencia
    while ruta.exists():
        try:
            shutil.rmtree(larga(ruta))
            return
        except OSError:
            if time.monotonic() >= limite:
                raise
            time.sleep(0.4)


def suelto(archivo: Path) -> bool:
    """Si ningún otro programa lo tiene cogido: Windows deja cambiarle el nombre."""
    otro = archivo.with_name(f"{archivo.name}.denobo")
    try:
        os.rename(archivo, otro)
    except OSError:
        return False
    os.rename(otro, archivo)
    return True
