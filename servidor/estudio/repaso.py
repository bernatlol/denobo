"""Lo que Denobo deja hecho la primera vez que se abre, sin que se note, para que las siguientes abra antes."""

from __future__ import annotations

import subprocess
import sys
import threading
import time
from pathlib import Path

from . import config


def empezar() -> None:
    """Python guarda una versión ya leída de cada archivo. El instalador no la trae: se hace aquí, de fondo."""
    python = Path(sys.executable).parent
    hecho = python / "repasado.txt"
    if not config.PARTES or not (python / "python311._pth").exists() or hecho.exists():
        return

    def hacerlo() -> None:
        time.sleep(8)  # primero, que Denobo termine de abrirse
        r = subprocess.run(
            [sys.executable, "-m", "compileall", "-q", "-j", "2", str(python / "Lib"), str(config.RAIZ / "servidor")],
            capture_output=True, check=False,
            creationflags=subprocess.CREATE_NO_WINDOW | subprocess.IDLE_PRIORITY_CLASS,
        )
        # Alguna librería trae archivos de ejemplo que no se pueden leer: eso cuenta como hecho
        if r.returncode in (0, 1):
            hecho.write_text("Se borra al actualizar, y entonces se vuelve a hacer.\n", encoding="utf-8")

    threading.Thread(target=hacerlo, daemon=True).start()
