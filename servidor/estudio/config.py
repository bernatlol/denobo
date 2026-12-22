"""Rutas y herramientas del estudio.

En desarrollo todo vive dentro de la carpeta del repositorio. En la aplicación de Windows,
Denobo.exe dice dónde está cada cosa con las variables ESTUDIO_*.
"""

from __future__ import annotations

import glob
import os
import shutil
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
SERVIDOR = RAIZ / "servidor"
APP_DIST = RAIZ / "app" / "dist"
# Los datos viven junto al código, salvo que se diga otra cosa (las pruebas usan una carpeta temporal).
DATOS = Path(os.environ.get("ESTUDIO_DATOS", str(RAIZ)))
ENTRADA = DATOS / "entrada"
BIBLIOTECA = DATOS / "biblioteca"
PROYECTOS = DATOS / "proyectos"
EXPORTADOS = Path(os.environ.get("ESTUDIO_EXPORTADOS", str(DATOS / "exportados")))
LOGS = DATOS / "logs"
# En la aplicación de Windows, la carpeta de las partes que se descargan (partes.py)
PARTES = Path(os.environ["ESTUDIO_PARTES"]) if os.environ.get("ESTUDIO_PARTES") else None
# Los modelos de IA se comparten siempre, para no descargarlos dos veces.
MODELOS = Path(os.environ.get("ESTUDIO_MODELOS", str(PARTES / "modelos-1" if PARTES else RAIZ / "biblioteca" / "_modelos")))
BASE_DATOS = BIBLIOTECA / "biblioteca.db"

HOST = "127.0.0.1"
PUERTO = int(os.environ.get("ESTUDIO_PUERTO", "5170"))

PIEZAS = ("voz", "bateria", "bajo", "melodia")
FORMATOS_AUDIO = {".mp3", ".wav", ".flac", ".m4a", ".aac", ".ogg", ".opus", ".aif", ".aiff", ".wma", ".webm", ".mp4"}

# Modelo de separación por defecto (Demucs v4 afinado, 4 piezas de una pasada).
MODELO_SEPARACION = os.environ.get("ESTUDIO_MODELO", "htdemucs_ft.yaml")


def crear_carpetas() -> None:
    for carpeta in (ENTRADA, BIBLIOTECA, PROYECTOS, EXPORTADOS, LOGS):
        carpeta.mkdir(parents=True, exist_ok=True)


def _buscar_ffmpeg() -> str | None:
    """El de la aplicación, el del PATH o el que instala winget, que no siempre queda en el PATH."""
    propio = os.environ.get("ESTUDIO_FFMPEG")
    if propio and Path(propio).exists():
        return propio
    en_path = shutil.which("ffmpeg")
    if en_path:
        return en_path
    base = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Packages"
    candidatos = sorted(glob.glob(str(base / "Gyan.FFmpeg*" / "*" / "bin" / "ffmpeg.exe")), reverse=True)
    return candidatos[0] if candidatos else None


FFMPEG = _buscar_ffmpeg()
NODE = os.environ.get("ESTUDIO_NODE") or shutil.which("node")

# Algunas librerías llaman a "ffmpeg" a secas: le ponemos su carpeta en el PATH de este proceso.
if FFMPEG and not shutil.which("ffmpeg"):
    os.environ["PATH"] = str(Path(FFMPEG).parent) + os.pathsep + os.environ.get("PATH", "")
