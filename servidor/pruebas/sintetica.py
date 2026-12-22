"""Genera una canción de prueba con tempo y tono conocidos (96 BPM, La menor).

Estructura (compases): intro 8 · verso 8 · estribillo 8 · verso 8 · estribillo 8 · final 8.
Sirve para comprobar el análisis sin usar canciones con derechos de autor.
Devuelve también cada pieza por separado, para probar el análisis sin la IA.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import soundfile as sf

SR = 44100
BPM = 96
PULSO = 60 / BPM
COMPAS = 4 * PULSO
ESTRUCTURA = ["intro", "verso", "estribillo", "verso", "estribillo", "final"]
# La menor – Fa – Re menor – Mi (raíz grave y notas del acorde): deja claro que es La menor
ACORDES = [(110.0, [220.0, 261.63, 329.63]), (87.31, [174.61, 220.0, 261.63]), (73.42, [146.83, 174.61, 220.0]), (82.41, [164.81, 207.65, 246.94])]
VERSO = [440.0, 392.0, 440.0, 523.25, 440.0, 349.23, 329.63, 415.30]
ESTRIBILLO = [659.25, 587.33, 523.25, 587.33, 659.25, 698.46, 659.25, 830.61]


def _env(n: int, ataque: float, caida: float) -> np.ndarray:
    t = np.arange(n) / SR
    return np.minimum(1, t / max(ataque, 1e-4)) * np.exp(-t / caida)


def piezas() -> dict[str, np.ndarray]:
    total = int(len(ESTRUCTURA) * 8 * COMPAS * SR) + SR
    p = {k: np.zeros(total) for k in ("voz", "bateria", "bajo", "melodia")}
    for b in range(len(ESTRUCTURA) * 8):
        parte = ESTRUCTURA[b // 8]
        inicio = int(b * COMPAS * SR)
        raiz, acorde = ACORDES[b % 4]
        fuerte = 1.0 if parte == "estribillo" else 0.55
        n = int(COMPAS * SR)
        t = np.arange(n) / SR
        p["melodia"][inicio : inicio + n] += sum(np.sin(2 * np.pi * f * t) for f in acorde) * 0.05 * fuerte
        if parte != "intro" or b % 8 >= 4:
            for k in range(4):
                i = inicio + int(k * PULSO * SR)
                m = int(PULSO * SR * 0.9)
                tt = np.arange(m) / SR
                p["bajo"][i : i + m] += np.sin(2 * np.pi * raiz * tt) * _env(m, 0.005, 0.25) * 0.25 * (1.2 if parte == "estribillo" else 0.8)
        for c in range(8):
            i = inicio + int(c * PULSO / 2 * SR)
            if c % 4 == 0:
                m = int(0.25 * SR)
                tt = np.arange(m) / SR
                p["bateria"][i : i + m] += np.sin(2 * np.pi * (50 + 80 * np.exp(-tt * 30)) * tt) * _env(m, 0.001, 0.12) * 0.6
            if c % 4 == 2 and parte != "intro":
                m = int(0.2 * SR)
                p["bateria"][i : i + m] += np.random.default_rng(b * 8 + c).normal(0, 1, m) * _env(m, 0.001, 0.06) * 0.25
            m = int(0.05 * SR)
            p["bateria"][i : i + m] += np.random.default_rng(1000 + b * 8 + c).normal(0, 1, m) * _env(m, 0.001, 0.015) * 0.08
        if parte in ("verso", "estribillo"):
            notas = ESTRIBILLO if parte == "estribillo" else VERSO
            for k in range(2):
                f = notas[(b % 4) * 2 + k]
                i = inicio + int(k * 2 * PULSO * SR)
                m = int(2 * PULSO * SR * 0.95)
                tt = np.arange(m) / SR
                fase = 2 * np.pi * np.cumsum(f * (1 + 0.006 * np.sin(2 * np.pi * 5.5 * tt))) / SR
                voz = np.sin(fase) + 0.5 * np.sin(2 * fase) + 0.3 * np.sin(3 * fase)
                p["voz"][i : i + m] += voz * _env(m, 0.03, 2.0) * 0.12 * (1.2 if parte == "estribillo" else 1.0)
    pico = max(np.max(np.abs(sum(p.values()))), 1e-9) / 0.8
    return {k: np.column_stack([v / pico, v / pico]).astype(np.float32) for k, v in p.items()}


def generar(destino: Path) -> Path:
    mezcla = sum(piezas().values())
    destino.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(destino), mezcla, SR)
    return destino


if __name__ == "__main__":
    print(generar(Path(sys.argv[1] if len(sys.argv) > 1 else "sintetica.wav")))
