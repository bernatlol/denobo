"""Leer y escribir audio. ffmpeg convierte cualquier formato a WAV 44,1 kHz estéreo."""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf

from . import config

SR = 44100
SIN_VENTANA = 0x08000000  # CREATE_NO_WINDOW: que no salten consolas negras en Windows


def _ejecutar(args: list[str]) -> subprocess.CompletedProcess[bytes]:
    return subprocess.run(args, capture_output=True, creationflags=SIN_VENTANA, check=False)


def a_wav(origen: Path, destino: Path) -> None:
    if not config.FFMPEG:
        raise RuntimeError("No encuentro ffmpeg en este ordenador.")
    r = _ejecutar([config.FFMPEG, "-y", "-v", "error", "-i", str(origen), "-vn", "-ac", "2", "-ar", str(SR), "-c:a", "pcm_f32le", str(destino)])
    if r.returncode != 0 or not destino.exists():
        raise RuntimeError("No he podido abrir este archivo de audio: " + r.stderr.decode("utf-8", "replace")[-300:])


def etiquetas(origen: Path) -> dict[str, str]:
    """Título y artista guardados dentro del archivo, si los tiene."""
    if not config.FFMPEG:
        return {}
    r = _ejecutar([config.FFMPEG, "-v", "quiet", "-i", str(origen), "-f", "ffmetadata", "-"])
    # Una etiqueta por línea (clave=valor). Los caracteres especiales van con una barra delante, también los saltos
    texto = r.stdout.decode("utf-8", "replace").replace("\r\n", "\n")
    tags: dict[str, str] = {}
    for linea in re.split(r"(?<!\\)\n", texto):
        clave, igual, valor = linea.partition("=")
        if linea.startswith("["):
            break  # lo que sigue son capítulos
        if igual and not linea.startswith(";"):
            tags.setdefault(clave.lower(), re.sub(r"\\(.)", r"\1", valor, flags=re.S).strip())
    return tags


_RUIDO = re.compile(
    r"[\(\[][^\)\]]*(video|vídeo|oficial|official|kbps|lyric|letra|audio|visualizer|hd|4k)[^\)\]]*[\)\]]",
    re.IGNORECASE,
)


def nombre_bonito(origen: Path) -> str:
    t = etiquetas(origen)
    titulo, artista = limpiar(t.get("title", "")), t.get("artist", "").strip()
    if titulo:
        if artista and titulo.lower().startswith(artista.lower()):
            titulo = titulo[len(artista) :].lstrip(" -–:")
        if artista and " – " not in titulo and " - " in titulo and titulo.split(" - ")[0].strip().lower() == artista.lower():
            titulo = titulo.split(" - ", 1)[1]
        return f"{artista} – {titulo}" if artista else titulo
    return limpiar(origen.stem.replace("_", " ")) or origen.stem


def limpiar(nombre: str) -> str:
    """Quita lo que sobra: «(Video Oficial)», «(320 Kbps)», «| Álbum», etc."""
    nombre = nombre.split(" | ")[0]
    nombre = _RUIDO.sub("", nombre)
    nombre = re.sub(r"\s+-\s+\(.*$", "", nombre)
    nombre = re.sub(r"\s{2,}", " ", nombre)
    return nombre.strip(" -–")


def leer(ruta: Path) -> np.ndarray:
    """Devuelve (muestras, canales) en float32 a 44,1 kHz."""
    datos, sr = sf.read(str(ruta), dtype="float32", always_2d=True)
    if sr != SR:
        import soxr

        datos = soxr.resample(datos, sr, SR).astype(np.float32)
    return datos


def a_mono(datos: np.ndarray) -> np.ndarray:
    return datos.mean(axis=1).astype(np.float32) if datos.ndim == 2 else datos.astype(np.float32)


def a_mp3(wav: Path, mp3: Path, kbps: int = 320) -> None:
    if not config.FFMPEG:
        raise RuntimeError("No encuentro ffmpeg en este ordenador.")
    r = _ejecutar([config.FFMPEG, "-y", "-v", "error", "-i", str(wav), "-c:a", "libmp3lame", "-b:a", f"{kbps}k", str(mp3)])
    if r.returncode != 0:
        raise RuntimeError("No he podido crear el MP3: " + r.stderr.decode("utf-8", "replace")[-300:])


def a_video(imagen: Path, wav: Path, destino: Path, fps: int, codigo: str) -> None:
    """Junta la imagen (H.264 en crudo, o VP8/VP9 en IVF) y el sonido en un MP4 que aceptan las redes.

    El H.264 (sin fotogramas B, como lo crea el navegador) se copia tal cual y cada fotograma dura 1/fps;
    VP8/VP9 se pasan a H.264 (solo si el navegador no sabe crear H.264).
    """
    if not config.FFMPEG:
        raise RuntimeError("No encuentro ffmpeg en este ordenador.")
    if codigo == "h264":
        entrada = ["-r", str(fps), "-f", "h264", "-i", str(imagen)]
        video = ["-c:v", "copy"]
    else:
        entrada = ["-f", "ivf", "-i", str(imagen)]
        video = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p"]
    r = _ejecutar(
        [config.FFMPEG, "-y", "-v", "error", *entrada, "-i", str(wav), "-map", "0:v:0", "-map", "1:a:0", *video]
        + ["-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", str(destino)]
    )
    if r.returncode != 0 or not destino.exists():
        raise RuntimeError("No he podido crear el vídeo: " + r.stderr.decode("utf-8", "replace")[-300:])


def picos(datos: np.ndarray, por_segundo: int = 50) -> list[int]:
    """Altura de la onda (0–255) cada 1/50 de segundo, para dibujarla rápido."""
    mono = np.abs(a_mono(datos))
    paso = SR // por_segundo
    n = len(mono) // paso
    if n == 0:
        return []
    bloques = mono[: n * paso].reshape(n, paso).max(axis=1)
    return np.clip(np.round(np.sqrt(bloques) * 255), 0, 255).astype(np.uint8).tolist()
