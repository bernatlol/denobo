"""Separar una canción en voz, batería, bajo y melodía con IA en la tarjeta gráfica."""

from __future__ import annotations

import gc
import logging
import sys
import types
from pathlib import Path

import numpy as np
import soundfile as sf

from . import audio, config, disco

NOMBRES = {"vocals": "voz", "drums": "bateria", "bass": "bajo", "other": "melodia"}


class MotorRoto(RuntimeError):
    """Lo que separa las canciones está instalado, pero no arranca."""


def _sin_diffq() -> None:
    """audio-separator pide `diffq` al arrancar, pero solo lo usa con modelos comprimidos, y el de aquí no lo es.
    Su licencia no deja usarlo para todo, así que no se incluye: en su lugar va esto, que avisa si alguien lo llama."""
    if "diffq" in sys.modules:
        return

    def no_esta(*_a, **_k):
        raise RuntimeError("Este modelo está comprimido y Denobo no los abre.")

    hueco = types.ModuleType("diffq")
    hueco.DiffQuantizer = hueco.UniformQuantizer = hueco.restore_quantized_state = no_esta
    sys.modules["diffq"] = hueco


def dispositivo() -> str:
    try:
        import torch
    except (ImportError, OSError) as e:
        raise MotorRoto("No arranca lo que separa las canciones. En Ajustes › Descargas, pulsa «Volver a descargar».") from e

    return "cuda" if torch.cuda.is_available() else "cpu"


def liberar_gpu() -> None:
    gc.collect()
    try:
        import torch

        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except Exception:  # noqa: BLE001 — si no arranca o la tarjeta ha fallado, no hay nada que liberar
        pass


def enteras(carpeta: Path, muestras: int) -> bool:
    """Si ya están las cuatro piezas y duran lo que la canción: una a medio escribir no vale."""
    try:
        return all(abs(sf.info(str(carpeta / f"{p}.flac")).frames - muestras) < audio.SR for p in config.PIEZAS)
    except (OSError, RuntimeError):
        return False


def separar(mezcla: np.ndarray, destino: Path, modelo: str = config.MODELO_SEPARACION, pasadas: int = 1) -> dict[str, Path]:
    """Devuelve la ruta FLAC de cada pieza. Si el modelo saca solo voz e instrumental,
    el resto se calcula restando, para que las cuatro piezas sumen la canción."""
    _sin_diffq()
    from audio_separator.separator import Separator

    montando = destino.with_name(destino.name + ".montando")
    disco.borrar(montando)
    montando.mkdir(parents=True)
    sep = Separator(
        log_level=logging.WARNING,
        model_file_dir=str(config.MODELOS),
        output_dir=str(montando),
        sample_rate=audio.SR,
        demucs_params={"segment_size": "Default", "shifts": pasadas, "overlap": 0.25, "segments_enabled": True},
    )
    sep.load_model(model_filename=modelo)
    salida = sep.separate_numpy(mezcla, audio.SR)
    del sep
    liberar_gpu()

    piezas: dict[str, np.ndarray] = {}
    for nombre, datos in salida.items():
        clave = NOMBRES.get(str(nombre).strip().lower())
        if clave:
            piezas[clave] = np.asarray(datos, dtype=np.float32)
    faltan = [p for p in config.PIEZAS if p not in piezas]
    if faltan:
        raise RuntimeError(f"El modelo {modelo} no ha sacado estas piezas: {', '.join(faltan)}")

    rutas = {}
    for pieza, datos in piezas.items():
        n = min(len(datos), len(mezcla))
        sf.write(str(montando / f"{pieza}.flac"), np.clip(datos[:n], -1, 1), audio.SR, subtype="PCM_24")
        rutas[pieza] = destino / f"{pieza}.flac"
    # Solo cuando están las cuatro: si Denobo se cierra a mitad, no queda ninguna a medio escribir
    disco.borrar(destino)
    disco.mover(montando, destino)
    return rutas
