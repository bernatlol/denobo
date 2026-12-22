"""Arranca el estudio: python -m estudio  (opción --abrir para abrir el navegador)."""

from __future__ import annotations

import logging
import os
import sys
import threading
import webbrowser

import uvicorn

from . import config, partes, repaso


def _apagar_con(pid: int) -> None:
    """Se apaga cuando termina ese proceso (la ventana de Denobo): así nunca se queda encendido solo."""
    import ctypes

    kernel = ctypes.windll.kernel32
    kernel.OpenProcess.restype = ctypes.c_void_p
    ventana = kernel.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE: solo permite esperar a que acabe
    if ventana:
        kernel.WaitForSingleObject(ctypes.c_void_p(ventana), 0xFFFFFFFF)
    os._exit(0)


def main() -> None:
    config.crear_carpetas()
    partes.arrancar()
    repaso.empezar()
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        handlers=[logging.FileHandler(config.LOGS / "servidor.log", encoding="utf-8"), logging.StreamHandler()],
    )
    padre = os.environ.get("ESTUDIO_PADRE", "")
    if padre.isdigit():
        threading.Thread(target=_apagar_con, args=(int(padre),), daemon=True).start()
    if "--abrir" in sys.argv:
        url = f"http://{config.HOST}:{config.PUERTO}/"
        threading.Timer(1.5, lambda: webbrowser.open(url)).start()
    uvicorn.run("estudio.main:app", host=config.HOST, port=config.PUERTO, log_level="warning")


if __name__ == "__main__":
    main()
