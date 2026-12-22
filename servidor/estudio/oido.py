"""Lo que hay que oír de una canción para montar un mashup solo: qué notas suenan en cada compás (la voz por un
lado y la música por otro), con cuánta fuerza va cada pieza y en qué momento exacto respira la voz.

Se calcula una vez por canción y se guarda en `oido.json`. Si cambia el ritmo de la canción, se vuelve a calcular.
"""

from __future__ import annotations

import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import numpy as np

from . import audio, config

VERSION = 1
POR_COMPAS = 16  # trocitos de voz por compás (un cuarto de pulso)
VENTANA = 8192  # muestras a 11 025 Hz: distingue semitonos desde el La de 110 Hz
SALTO = 2048
SR = audio.SR // 4


def _a_11k(mono: np.ndarray) -> np.ndarray:
    import soxr

    return soxr.resample(mono, audio.SR, SR).astype(np.float32)


def _notas_por_compas(mono: np.ndarray, bordes: np.ndarray) -> np.ndarray:
    """Fuerza de cada una de las 12 notas en cada compás (cada compás suma 1; en silencio, ceros)."""
    if len(mono) < VENTANA:
        return np.zeros((len(bordes) - 1, 12))
    n = 1 + (len(mono) - VENTANA) // SALTO
    marcos = np.lib.stride_tricks.sliding_window_view(mono, VENTANA)[::SALTO][:n]
    espectro = np.abs(np.fft.rfft(marcos * np.hanning(VENTANA), axis=1))
    f = np.fft.rfftfreq(VENTANA, 1 / SR)
    util = (f >= 65) & (f <= 2100)
    midi = 69 + 12 * np.log2(f[util] / 440)
    nota = np.round(midi).astype(int) % 12
    # Lo que cae entre dos notas (vibratos, golpes) cuenta menos que lo que cae justo en una
    peso = np.clip(1 - 2 * np.abs(midi - np.round(midi)), 0, 1)
    fuerza = np.sqrt(espectro[:, util]) * peso
    croma = np.zeros((n, 12))
    for k in range(12):
        croma[:, k] = fuerza[:, nota == k].sum(axis=1)
    volumen = np.sqrt((marcos**2).mean(axis=1))
    croma = croma / np.maximum(croma.sum(axis=1, keepdims=True), 1e-9) * volumen[:, None]
    centro = (np.arange(n) * SALTO + VENTANA / 2) / SR
    suelo = max(1e-4, 0.05 * float(np.percentile(volumen, 95)))
    salida = np.zeros((len(bordes) - 1, 12))
    for i, (a, b) in enumerate(zip(bordes[:-1], bordes[1:], strict=True)):
        dentro = croma[(centro >= a) & (centro < b)]
        if len(dentro) and dentro.sum(axis=1).mean() > suelo:
            c = dentro.sum(axis=0)
            c = np.maximum(c - np.median(c) * 0.8, 0)
            salida[i] = c / max(c.sum(), 1e-9)
    return salida


def _db(mono: np.ndarray, bordes: np.ndarray) -> np.ndarray:
    """Volumen medio de cada tramo, en decibelios."""
    acumulado = np.concatenate([[0.0], np.cumsum(mono.astype(np.float64) ** 2)])
    i = np.clip(np.round(bordes * audio.SR).astype(int), 0, len(mono))
    n = np.maximum(np.diff(i), 1)
    return 10 * np.log10(np.diff(acumulado[i]) / n + 1e-9)


def calcular(carpeta: Path) -> dict[str, Any]:
    analisis = json.loads((carpeta / "analisis.json").read_text(encoding="utf-8"))
    bordes = np.asarray(analisis["compases"], dtype=float)

    def leer(pieza: str) -> np.ndarray:
        return audio.a_mono(audio.leer(carpeta / "piezas" / f"{pieza}.flac"))

    with ThreadPoolExecutor(4) as hilos:
        piezas = dict(zip(config.PIEZAS, hilos.map(leer, config.PIEZAS), strict=True))
        voz, musica = hilos.map(
            lambda m: _notas_por_compas(_a_11k(m), bordes), (piezas["voz"], piezas["bajo"] * 0.7 + piezas["melodia"])
        )
    fino = np.interp(np.arange((len(bordes) - 1) * POR_COMPAS + 1) / POR_COMPAS, np.arange(len(bordes)), bordes)
    return {
        "version": VERSION,
        "rejilla_n": analisis.get("rejilla_n", 0),
        "por_compas": POR_COMPAS,
        "notas_voz": np.round(voz, 3).tolist(),
        "notas_musica": np.round(musica, 3).tolist(),
        "fuerza": {p: np.round(_db(m, bordes), 1).tolist() for p, m in piezas.items()},
        "voz_fina": np.round(_db(piezas["voz"], fino)).astype(int).tolist(),
    }


def de(carpeta: Path) -> dict[str, Any]:
    """Lo guardado, si sigue valiendo; si no, se calcula y se guarda."""
    f = carpeta / "oido.json"
    n = json.loads((carpeta / "analisis.json").read_text(encoding="utf-8")).get("rejilla_n", 0)
    try:
        datos = json.loads(f.read_text(encoding="utf-8"))
        if datos["version"] == VERSION and datos["rejilla_n"] == n:
            return datos
    except (OSError, ValueError, KeyError):
        pass
    datos = calcular(carpeta)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(datos), encoding="utf-8")
    os.replace(tmp, f)
    return datos
