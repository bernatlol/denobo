"""Cola de trabajos: una canción a la vez en la tarjeta gráfica (8 GB no dan para dos).

Cada canción pasa por: preparar → separar → analizar → lista.
El progreso se envía a la pantalla con Server-Sent Events.
"""

from __future__ import annotations

import asyncio
import json
import logging
import queue
import re
import secrets
import shutil
import threading
import time
import traceback
import unicodedata
from pathlib import Path
from typing import Any

from . import analizar, audio, config, db, disco, partes, rejillas, separar

log = logging.getLogger("estudio")

# ------------------------------------------------------------------ eventos (SSE)


class Difusor:
    """Reparte eventos a todas las pantallas abiertas."""

    def __init__(self) -> None:
        self._colas: set[asyncio.Queue[str]] = set()
        self._bucle: asyncio.AbstractEventLoop | None = None
        self._lock = threading.Lock()

    def fijar_bucle(self, bucle: asyncio.AbstractEventLoop) -> None:
        self._bucle = bucle

    def suscribir(self) -> asyncio.Queue[str]:
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=200)
        with self._lock:
            self._colas.add(q)
        return q

    def baja(self, q: asyncio.Queue[str]) -> None:
        with self._lock:
            self._colas.discard(q)

    def enviar(self, tipo: str, datos: Any) -> None:
        texto = json.dumps({"tipo": tipo, "datos": datos}, ensure_ascii=False)
        if not self._bucle:
            return
        with self._lock:
            colas = list(self._colas)
        for q in colas:
            def poner(q: asyncio.Queue[str] = q) -> None:
                if q.full():
                    try:
                        q.get_nowait()
                    except asyncio.QueueEmpty:
                        pass
                q.put_nowait(texto)

            self._bucle.call_soon_threadsafe(poner)


difusor = Difusor()

# ------------------------------------------------------------------ biblioteca


def carpeta(id_: str) -> Path:
    if not re.fullmatch(r"[a-z0-9-]{3,80}", id_):
        raise ValueError("Identificador no válido")
    return config.BIBLIOTECA / id_


def _id_para(nombre: str) -> str:
    base = unicodedata.normalize("NFKD", nombre).encode("ascii", "ignore").decode().lower()
    base = re.sub(r"[^a-z0-9]+", "-", base).strip("-")[:40] or "cancion"
    return f"{base}-{secrets.token_hex(2)}"


def importar(origen: Path, mover: bool) -> dict[str, Any]:
    """Copia (o mueve) un archivo a la biblioteca y lo pone en la cola."""
    nombre = audio.nombre_bonito(origen)
    id_ = _id_para(nombre)
    destino = carpeta(id_)
    destino.mkdir(parents=True)
    archivo = destino / ("original" + origen.suffix.lower())
    try:
        if mover:
            shutil.move(str(origen), archivo)
        else:
            shutil.copy2(origen, archivo)
        cancion = db.crear_cancion(id_, nombre, archivo.name)
    except Exception:
        # Nada de copias sueltas que no salen en ninguna lista. Si el archivo ya se había movido, vuelve a su sitio.
        if mover and archivo.exists() and not origen.exists():
            shutil.move(str(archivo), origen)
        shutil.rmtree(destino, ignore_errors=True)
        raise
    difusor.enviar("cancion", cancion)
    cola.put(id_)
    return cancion


# ------------------------------------------------------------------ cola


cola: queue.Queue[str] = queue.Queue()
_trabajando: dict[str, Any] = {"id": None}

# Tiempo que tarda la separación, en segundos por segundo de canción. Se ajusta solo.
_RITMO = config.BIBLIOTECA / "ritmo.json"


def _ritmo() -> float:
    try:
        return float(json.loads(_RITMO.read_text(encoding="utf-8"))["separar"])
    except (OSError, ValueError, KeyError):
        return 0.3


def _guardar_ritmo(valor: float) -> None:
    viejo = _ritmo()
    _RITMO.write_text(json.dumps({"separar": round(0.5 * viejo + 0.5 * valor, 4)}), encoding="utf-8")


def _avisar(id_: str, estado: str, progreso: float, mensaje: str, **extra: Any) -> None:
    c = db.actualizar(id_, estado=estado, progreso=round(progreso, 3), mensaje=mensaje, **extra)
    if c:
        difusor.enviar("cancion", c)


def procesar(id_: str) -> None:
    c = db.obtener(id_)
    if not c:
        return
    dir_ = carpeta(id_)
    original = dir_ / c["archivo"]
    mezcla_wav = dir_ / "mezcla.wav"
    try:
        dispositivo = separar.dispositivo()
        _avisar(id_, "preparando", 0.02, "Abriendo el archivo")
        audio.a_wav(original, mezcla_wav)
        mezcla = audio.leer(mezcla_wav)
        duracion = len(mezcla) / audio.SR
        if not separar.enteras(dir_ / "piezas", len(mezcla)):
            _avisar(id_, "separando", 0.05, "Separando voz, batería, bajo y melodía", duracion=round(duracion, 2))
            # La separación no dice cuánto le falta: lo estimamos por lo que tardó la última vez.
            previsto = max(10.0, duracion * _ritmo())
            inicio = time.monotonic()
            parar = threading.Event()

            def reloj() -> None:
                while not parar.wait(1.0):
                    hecho = (time.monotonic() - inicio) / previsto
                    _avisar(id_, "separando", 0.05 + 0.65 * min(0.97, hecho), "Separando voz, batería, bajo y melodía")

            threading.Thread(target=reloj, daemon=True).start()
            try:
                separar.separar(mezcla, dir_ / "piezas")
            finally:
                parar.set()
            _guardar_ritmo((time.monotonic() - inicio) / max(duracion, 1.0))
        else:
            db.actualizar(id_, duracion=round(duracion, 2))

        def paso(p: float, m: str) -> None:
            _avisar(id_, "analizando", 0.72 + 0.26 * p, m)

        datos = analizar.analizar(dir_, dispositivo, paso)
        separar.liberar_gpu()
        picos = {"por_segundo": 50, "piezas": {p: audio.picos(audio.leer(dir_ / "piezas" / f"{p}.flac")) for p in config.PIEZAS}}
        (dir_ / "picos.json").write_text(json.dumps(picos), encoding="utf-8")
        rejillas.apuntar(dir_, datos)
        (dir_ / "analisis.json").write_text(json.dumps(datos, ensure_ascii=False, indent=1), encoding="utf-8")
        mezcla_wav.unlink(missing_ok=True)
        tono = datos.get("tono") or {}
        _avisar(id_, "lista", 1.0, "Lista", tempo=datos["tempo"], tono=tono.get("nombre"), camelot=tono.get("camelot"))
    except Exception as e:  # noqa: BLE001 — cualquier fallo se enseña en la tarjeta
        log.error("Fallo procesando %s\n%s", id_, traceback.format_exc())
        _avisar(id_, "error", 0.0, str(e) if isinstance(e, separar.MotorRoto) else f"No se ha podido preparar: {e}")
        separar.liberar_gpu()


def _afinar_viejas() -> None:
    """Afina una vez la rejilla de las canciones analizadas antes de que existiera el afinado."""
    for c in db.listar():
        if c["estado"] != "lista":
            continue
        try:
            datos = analizar.reafinar(carpeta(c["id"]))
        except Exception:  # noqa: BLE001 — si falla, la canción se queda como estaba
            log.warning("No he podido afinar la rejilla de %s\n%s", c["id"], traceback.format_exc())
            continue
        if datos:
            log.info("Rejilla afinada: %s (%s)", c["id"], datos["tempo"])
            nueva = db.actualizar(c["id"], tempo=datos["tempo"])
            if nueva:
                difusor.enviar("cancion", nueva)


def poner_rejilla(id_: str, bordes: Any, tempo: float, estable: bool) -> dict[str, Any]:
    """Cambia la rejilla de una canción y avisa a la pantalla, que vuelve a pedir el análisis y el mashup."""
    datos = rejillas.cambiar(carpeta(id_), bordes, tempo, estable)
    db.actualizar(id_, tempo=datos["tempo"])
    difusor.enviar("rejilla", {"id": id_})
    difusor.enviar("cancion", db.obtener(id_))
    return datos


def medir_otra_vez(id_: str) -> dict[str, Any]:
    c = db.obtener(id_)
    dir_ = carpeta(id_)
    medida = analizar.volver_a_medir(dir_, dir_ / c["archivo"], separar.dispositivo())  # type: ignore[index]
    separar.liberar_gpu()
    return poner_rejilla(id_, *medida)


def _seguir_ritmos_viejos() -> None:
    """Vuelve a medir una vez las canciones de velocidad cambiante analizadas antes de saber seguirlas."""
    for c in db.listar():
        f = carpeta(c["id"]) / "analisis.json"
        if c["estado"] != "lista" or not f.exists():
            continue
        try:
            datos = json.loads(f.read_text(encoding="utf-8"))
            if datos.get("tempo_estable", True) or datos.get("ritmo_vivo"):
                continue
            nuevo = medir_otra_vez(c["id"])
            log.info("Ritmo medido otra vez: %s (de %s a %s)", c["id"], datos["tempo"], nuevo["tempo"])
        except Exception:  # noqa: BLE001 — si falla, la canción se queda como estaba
            log.warning("No he podido volver a medir %s\n%s", c["id"], traceback.format_exc())


def _trabajador() -> None:
    # Va en el mismo hilo que la cola, así nunca se afina una canción mientras se analiza
    try:
        _afinar_viejas()
        if partes.listo.is_set():
            _seguir_ritmos_viejos()
    except Exception:  # noqa: BLE001 — son mejoras: sin ellas, la cola funciona igual
        log.error("Fallo repasando las canciones de antes\n%s", traceback.format_exc())
    while True:
        id_ = cola.get()
        if not partes.listo.is_set():
            _avisar(id_, "en_cola", 0.0, "Falta descargar lo que separa las canciones")
            partes.listo.wait()
        _trabajando["id"] = id_
        try:
            procesar(id_)
        except Exception:  # noqa: BLE001 — una canción que falla no puede parar a las demás
            log.error("Fallo en la cola con %s\n%s", id_, traceback.format_exc())
        finally:
            _trabajando["id"] = None
            cola.task_done()


# ------------------------------------------------------------------ carpeta de entrada


def _vigilar_entrada() -> None:
    """Lo que se deja en entrada/ se importa solo (cuando el archivo ya no crece)."""
    tamanos: dict[Path, int] = {}
    luego: dict[Path, tuple[float, float]] = {}  # los que no se dejan: cuándo volver a probar y cuánto se ha esperado
    while True:
        try:
            for f in config.ENTRADA.iterdir():
                if not f.is_file() or f.suffix.lower() not in config.FORMATOS_AUDIO:
                    continue
                t = f.stat().st_size
                if tamanos.get(f) == t and t > 0:
                    cuando, espera = luego.get(f, (0.0, 0.0))
                    if time.monotonic() < cuando:
                        continue
                    if disco.suelto(f):
                        tamanos.pop(f, None)
                        importar(f, mover=True)
                        luego.pop(f, None)
                    else:
                        espera = min(300.0, espera * 2 or 5.0)
                        luego[f] = (time.monotonic() + espera, espera)
                        log.warning("Otro programa tiene abierto «%s»: vuelvo a probar en %d s", f.name, espera)
                else:
                    tamanos[f] = t
        except Exception as e:  # noqa: BLE001 — la vigilancia no puede pararse nunca
            log.warning("No he podido importar lo de la carpeta de entrada: %s", e)
            time.sleep(10.0)
        time.sleep(2.0)


def arrancar() -> None:
    config.crear_carpetas()
    partes.descarga.avisar = lambda: difusor.enviar("partes", partes.resumen())
    for c in db.pendientes():
        cola.put(c["id"])
    threading.Thread(target=_trabajador, name="cola-gpu", daemon=True).start()
    threading.Thread(target=_vigilar_entrada, name="entrada", daemon=True).start()


def estado_cola() -> dict[str, Any]:
    return {"trabajando": _trabajando["id"], "en_cola": cola.qsize()}
