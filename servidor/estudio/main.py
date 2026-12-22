"""Servidor del estudio: API en /api y la pantalla ya compilada en /.

Arrancar:  .venv\\Scripts\\python -m estudio
Solo escucha en 127.0.0.1: no se ve desde otros ordenadores.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import unicodedata
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlsplit

import numpy as np
from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, Field

from . import audio, config, db, disco, oido, papelera, partes, rejillas, trabajos


@asynccontextmanager
async def ciclo(app: FastAPI):
    trabajos.difusor.fijar_bucle(asyncio.get_running_loop())
    trabajos.arrancar()
    yield


app = FastAPI(title="Denobo Studio", version="0.2.0", lifespan=ciclo)


@app.middleware("http")
async def cabeceras(request: Request, call_next):
    """Aislamiento entre orígenes: el motor de audio puede usar memoria compartida."""
    r = await call_next(request)
    r.headers["Cross-Origin-Opener-Policy"] = "same-origin"
    r.headers["Cross-Origin-Embedder-Policy"] = "require-corp"
    r.headers["Cross-Origin-Resource-Policy"] = "same-origin"
    return r


_DE_CASA = {"127.0.0.1", "localhost"}


@app.middleware("http")
async def solo_de_casa(request: Request, call_next):
    """El servidor solo atiende a la pantalla del estudio.

    Sin esto, una web cualquiera abierta en el navegador podría pedirle cosas a 127.0.0.1.
    """
    origen = request.headers.get("origin")
    # Una imagen puesta en otra web no dice su origen, pero el navegador avisa de que viene de fuera
    de_fuera = request.headers.get("sec-fetch-site") == "cross-site" and request.headers.get("sec-fetch-mode") != "navigate"
    if request.url.hostname not in _DE_CASA or de_fuera or (origen and urlsplit(origen).hostname not in _DE_CASA):
        return JSONResponse({"detail": "Esto solo se puede usar desde el estudio"}, status_code=403)
    return await call_next(request)


def _no_existe(que: str = "Eso") -> HTTPException:
    return HTTPException(status_code=404, detail=f"{que} no existe")


def _carpeta_cancion(id_: str) -> Path:
    try:
        c = trabajos.carpeta(id_)
    except ValueError:
        raise _no_existe("La canción") from None
    if not c.exists():
        raise _no_existe("La canción")
    return c


# ------------------------------------------------------------------ estado


@app.get("/api/vivo")
def vivo() -> dict[str, str]:
    """Respuesta ligera para saber que el servidor ya está en marcha y con qué datos trabaja."""
    return {"app": "denobo-studio", "datos": str(config.DATOS.resolve())}


@app.get("/api/estado")
def estado() -> dict[str, Any]:
    libre = shutil.disk_usage(config.DATOS).free / 1e9
    gpu = partes.tarjeta()
    return {
        "version": app.version,
        "gpu": gpu["nombre"] if gpu["sirve"] and partes.resumen()["en_marcha"] == "nvidia" else None,
        "ffmpeg": bool(config.FFMPEG),
        "disco_libre_gb": round(libre, 1),
        "poco_disco": libre < 5,
        "cola": trabajos.estado_cola(),
    }


# ------------------------------------------------------------------ descargas y espacio


@app.get("/api/partes")
def ver_partes() -> dict[str, Any]:
    return partes.resumen()


class Motor(BaseModel):
    motor: Literal["procesador", "nvidia"]


@app.post("/api/partes/elegir")
def elegir_motor(cuerpo: Motor) -> dict[str, Any]:
    try:
        partes.elegir(cuerpo.motor)
    except (RuntimeError, OSError) as e:
        raise HTTPException(409, str(e)) from None
    return partes.resumen()


@app.post("/api/partes/repetir")
def repetir_descarga() -> dict[str, Any]:
    try:
        partes.repetir()
    except (RuntimeError, OSError) as e:
        raise HTTPException(409, str(e)) from None
    return partes.resumen()


@app.post("/api/partes/parar")
def parar_descarga() -> dict[str, Any]:
    partes.descarga.parar()
    return partes.resumen()


@app.post("/api/partes/tirar")
def tirar_descargas() -> dict[str, Any]:
    try:
        partes.tirar_descargas()
    except (RuntimeError, OSError) as e:
        raise HTTPException(409, str(e)) from None
    return partes.resumen()


@app.get("/api/espacio")
def espacio() -> dict[str, Any]:
    return partes.espacio()


REINICIAR = 75  # con este código, Denobo.exe sabe que tiene que volver a encender el motor


@app.post("/api/reiniciar")
def reiniciar() -> dict[str, bool]:
    if not partes.gestionable or not os.environ.get("ESTUDIO_PADRE"):
        raise HTTPException(409, "Ciérralo y vuelve a abrirlo.")
    if trabajos.estado_cola()["trabajando"]:
        raise HTTPException(409, "Se está preparando una canción: espera a que termine.")
    threading.Timer(0.4, lambda: os._exit(REINICIAR)).start()
    return {"ok": True}


@app.get("/api/eventos")
async def eventos(request: Request) -> StreamingResponse:
    q = trabajos.difusor.suscribir()

    async def flujo():
        try:
            yield "retry: 2000\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    texto = await asyncio.wait_for(q.get(), timeout=15)
                    yield f"data: {texto}\n\n"
                except asyncio.TimeoutError:
                    yield ": sigo aquí\n\n"
        finally:
            trabajos.difusor.baja(q)

    return StreamingResponse(flujo(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})


# ------------------------------------------------------------------ canciones


@app.get("/api/canciones")
def canciones() -> list[dict[str, Any]]:
    return db.listar()


@app.post("/api/canciones")
async def subir(archivos: list[UploadFile] = File(...)) -> list[dict[str, Any]]:
    nuevas = []
    for f in archivos:
        sufijo = Path(f.filename or "").suffix.lower()
        if sufijo not in config.FORMATOS_AUDIO:
            raise HTTPException(400, f"«{f.filename}» no parece un archivo de audio")
        with tempfile.TemporaryDirectory(dir=config.BIBLIOTECA) as tmp:
            ruta = Path(tmp) / Path(f.filename or f"cancion{sufijo}").name
            with ruta.open("wb") as salida:
                while trozo := await f.read(1 << 20):
                    salida.write(trozo)
            nuevas.append(trabajos.importar(ruta, mover=True))
    return nuevas


class Renombrar(BaseModel):
    nombre: str = Field(min_length=1, max_length=120)


@app.patch("/api/canciones/{id_}")
def renombrar(id_: str, cuerpo: Renombrar) -> dict[str, Any]:
    _carpeta_cancion(id_)
    c = db.actualizar(id_, nombre=cuerpo.nombre.strip())
    trabajos.difusor.enviar("cancion", c)
    return c  # type: ignore[return-value]


@app.post("/api/canciones/{id_}/reintentar")
def reintentar(id_: str) -> dict[str, Any]:
    _carpeta_cancion(id_)
    c = db.actualizar(id_, estado="en_cola", progreso=0, mensaje="Esperando su turno")
    trabajos.cola.put(id_)
    trabajos.difusor.enviar("cancion", c)
    return c  # type: ignore[return-value]


@app.post("/api/canciones/{id_}/reanalizar")
def reanalizar(id_: str) -> dict[str, Any]:
    """Vuelve a analizar sin volver a separar (las piezas ya están)."""
    dir_ = _carpeta_cancion(id_)
    c = db.obtener(id_)
    if c:
        nombre = audio.nombre_bonito(dir_ / c["archivo"])
        db.actualizar(id_, nombre=nombre)
    c = db.actualizar(id_, estado="en_cola", progreso=0, mensaje="Esperando su turno")
    trabajos.cola.put(id_)
    trabajos.difusor.enviar("cancion", c)
    return c  # type: ignore[return-value]


@app.delete("/api/canciones/{id_}")
def quitar(id_: str) -> dict[str, str]:
    """No se borra: se mueve a biblioteca/_papelera por si acaso."""
    dir_ = _carpeta_cancion(id_)
    papelera = config.BIBLIOTECA / "_papelera"
    papelera.mkdir(exist_ok=True)
    shutil.move(str(dir_), papelera / f"{id_}-{int(time.time())}")
    db.borrar(id_)
    trabajos.difusor.enviar("cancion_quitada", {"id": id_})
    return {"ok": "La he movido a la papelera de la biblioteca"}


@app.get("/api/canciones/{id_}/analisis")
def analisis(id_: str) -> Response:
    f = _carpeta_cancion(id_) / "analisis.json"
    if not f.exists():
        raise _no_existe("El análisis")
    return Response(f.read_bytes(), media_type="application/json")


@app.get("/api/canciones/{id_}/oido")
def oido_de(id_: str) -> dict[str, Any]:
    """Las notas de cada compás y dónde respira la voz: con eso el modo Simple monta el mashup."""
    dir_ = _carpeta_cancion(id_)
    if not (dir_ / "analisis.json").exists():
        raise _no_existe("El análisis")
    return oido.de(dir_)


class Ritmo(BaseModel):
    cambio: Literal["mitad", "doble", "correr", "medir"]


@app.post("/api/canciones/{id_}/ritmo")
def cambiar_ritmo(id_: str, cuerpo: Ritmo) -> dict[str, Any]:
    """Corrige el ritmo a mano: va a la mitad, al doble, el primer golpe es el siguiente, o medirlo otra vez."""
    f = _carpeta_cancion(id_) / "analisis.json"
    if not f.exists():
        raise _no_existe("El análisis")
    if cuerpo.cambio == "medir":
        if not partes.listo.is_set():
            raise HTTPException(409, "Para medirlo otra vez hace falta la descarga de Ajustes › Descargas.")
        return trabajos.medir_otra_vez(id_)
    datos = json.loads(f.read_text(encoding="utf-8"))
    compases, tempo = np.asarray(datos["compases"], dtype=float), float(datos["tempo"])
    if cuerpo.cambio == "correr":
        bordes = rejillas.correr(compases, 1)
    else:
        mitad = cuerpo.cambio == "mitad"
        tempo = tempo / 2 if mitad else tempo * 2
        if not 40 <= tempo <= 250:
            raise HTTPException(400, "Con ese cambio la velocidad se saldría de lo normal")
        bordes = rejillas.a_la_mitad(compases) if mitad else rejillas.al_doble(compases)
    if len(bordes) < 2:
        raise HTTPException(400, "La canción es demasiado corta para eso")
    return trabajos.poner_rejilla(id_, bordes, round(tempo, 2), bool(datos.get("tempo_estable", True)))


class Parte(BaseModel):
    nombre: str
    tipo: str
    desde_compas: int
    hasta_compas: int
    desde: float
    hasta: float


@app.put("/api/canciones/{id_}/partes")
def cambiar_partes(id_: str, partes: list[Parte]) -> dict[str, Any]:
    f = _carpeta_cancion(id_) / "analisis.json"
    if not f.exists():
        raise _no_existe("El análisis")
    datos = json.loads(f.read_text(encoding="utf-8"))
    datos["partes"] = [p.model_dump() for p in partes]
    f.write_text(json.dumps(datos, ensure_ascii=False, indent=1), encoding="utf-8")
    return datos


@app.get("/api/canciones/{id_}/picos")
def picos(id_: str) -> Response:
    f = _carpeta_cancion(id_) / "picos.json"
    if not f.exists():
        raise _no_existe("La onda")
    return Response(f.read_bytes(), media_type="application/json", headers={"Cache-Control": "max-age=31536000, immutable"})


@app.get("/api/canciones/{id_}/original")
def original(id_: str) -> FileResponse:
    """La canción tal cual la metiste (para escucharla en la biblioteca)."""
    c = db.obtener(id_)
    if not c:
        raise _no_existe("La canción")
    f = _carpeta_cancion(id_) / c["archivo"]
    if not f.exists():
        raise _no_existe("El archivo original")
    tipos = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".flac": "audio/flac", ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".opus": "audio/ogg"}
    return FileResponse(f, media_type=tipos.get(f.suffix.lower(), "application/octet-stream"))


@app.get("/api/canciones/{id_}/piezas/{pieza}")
def pieza(id_: str, pieza: str) -> FileResponse:
    if pieza not in config.PIEZAS:
        raise _no_existe("Esa pieza")
    f = _carpeta_cancion(id_) / "piezas" / f"{pieza}.flac"
    if not f.exists():
        raise _no_existe("Esa pieza")
    return FileResponse(f, media_type="audio/flac", headers={"Cache-Control": "max-age=31536000, immutable"})


# ------------------------------------------------------------------ proyectos


def _slug(nombre: str) -> str:
    s = unicodedata.normalize("NFKD", nombre).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:60] or "mashup"


def _carpeta_proyecto(id_: str) -> Path:
    if not re.fullmatch(r"[a-z0-9-]{1,80}", id_):
        raise _no_existe("El proyecto")
    return config.PROYECTOS / id_


def _al_dia(texto: bytes) -> tuple[bytes, bool]:
    """El mashup con las rejillas que tienen ahora sus canciones (por si alguna se ha vuelto a medir)."""
    p, cambiado = rejillas.al_dia(json.loads(texto), trabajos.carpeta)
    return (json.dumps(p, ensure_ascii=False, indent=1).encode("utf-8"), True) if cambiado else (texto, False)


@app.get("/api/proyectos")
def proyectos() -> list[dict[str, Any]]:
    salida = []
    for d in config.PROYECTOS.iterdir():
        f = d / "proyecto.json"
        if d.name.startswith("_") or not f.exists():
            continue
        try:
            p = json.loads(f.read_text(encoding="utf-8"))
        except ValueError:
            continue
        salida.append({"id": d.name, "nombre": p.get("nombre", d.name), "canciones": p.get("canciones", []), "origen": p.get("origen", "montaje"), "actualizado": f.stat().st_mtime})
    return sorted(salida, key=lambda x: -x["actualizado"])


@app.post("/api/proyectos")
async def crear_proyecto(request: Request) -> dict[str, Any]:
    p, _ = rejillas.al_dia(await request.json(), trabajos.carpeta)
    base = _slug(p.get("nombre", "mashup"))
    id_, n = base, 2
    while (config.PROYECTOS / id_).exists():
        id_, n = f"{base}-{n}", n + 1
    d = config.PROYECTOS / id_
    (d / "versiones").mkdir(parents=True)
    (d / "proyecto.json").write_text(json.dumps(p, ensure_ascii=False, indent=1), encoding="utf-8")
    return {"id": id_}


@app.get("/api/proyectos/{id_}")
def proyecto(id_: str) -> Response:
    f = _carpeta_proyecto(id_) / "proyecto.json"
    if not f.exists():
        raise _no_existe("El proyecto")
    return Response(_al_dia(f.read_bytes())[0], media_type="application/json")


@app.put("/api/proyectos/{id_}")
async def guardar_proyecto(id_: str, request: Request) -> dict[str, Any]:
    """Autoguardado. Además, cada 5 minutos se guarda una versión para poder volver atrás."""
    d = _carpeta_proyecto(id_)
    if not d.exists():
        raise _no_existe("El proyecto")
    cuerpo = await request.body()
    try:
        cuerpo, convertido = _al_dia(cuerpo)
    except ValueError:
        raise HTTPException(400, "El proyecto no es JSON válido") from None
    tmp = d / "proyecto.json.tmp"
    tmp.write_bytes(cuerpo)
    os.replace(tmp, d / "proyecto.json")
    versiones = d / "versiones"
    versiones.mkdir(exist_ok=True)
    lista = sorted(versiones.glob("*.json"))
    if not lista or time.time() - lista[-1].stat().st_mtime > 300:
        (versiones / time.strftime("%Y%m%d-%H%M%S.json")).write_bytes(cuerpo)
        for vieja in lista[:-49]:
            vieja.unlink(missing_ok=True)
    return {"ok": True, "guardado": time.time(), "convertido": convertido}


@app.get("/api/proyectos/{id_}/versiones")
def versiones(id_: str) -> list[dict[str, Any]]:
    d = _carpeta_proyecto(id_) / "versiones"
    if not d.exists():
        return []
    return [{"id": f.stem, "fecha": f.stat().st_mtime} for f in sorted(d.glob("*.json"), reverse=True)]


@app.get("/api/proyectos/{id_}/versiones/{version}")
def version(id_: str, version: str) -> Response:
    if not re.fullmatch(r"\d{8}-\d{6}", version):
        raise _no_existe("Esa versión")
    f = _carpeta_proyecto(id_) / "versiones" / f"{version}.json"
    if not f.exists():
        raise _no_existe("Esa versión")
    return Response(_al_dia(f.read_bytes())[0], media_type="application/json")


@app.delete("/api/proyectos/{id_}")
def quitar_proyecto(id_: str) -> dict[str, str]:
    d = _carpeta_proyecto(id_)
    if not d.exists():
        raise _no_existe("El proyecto")
    papelera = config.PROYECTOS / "_papelera"
    papelera.mkdir(exist_ok=True)
    shutil.move(str(d), papelera / f"{id_}-{int(time.time())}")
    return {"ok": "Movido a la papelera de proyectos"}


# ------------------------------------------------------------------ ajustes

_AJUSTES = config.DATOS / "ajustes.json"


@app.get("/api/ajustes")
def ajustes() -> dict[str, Any]:
    try:
        return json.loads(_AJUSTES.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


@app.put("/api/ajustes")
async def guardar_ajustes(request: Request) -> dict[str, Any]:
    datos = await request.json()
    if not isinstance(datos, dict):
        raise HTTPException(400, "Los ajustes deben ser un objeto")
    _AJUSTES.write_text(json.dumps(datos, ensure_ascii=False, indent=1), encoding="utf-8")
    return datos


# ------------------------------------------------------------------ exportar


def _nombre_libre(nombre: str, extension: str) -> str:
    """Nombre de archivo sin caracteres prohibidos y que no pise uno que ya está en «exportados»."""
    limpio = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", nombre).strip(" .") or "mashup"
    config.EXPORTADOS.mkdir(parents=True, exist_ok=True)
    base, n = limpio, 2
    while (config.EXPORTADOS / f"{limpio}.{extension}").exists():
        limpio, n = f"{base} ({n})", n + 1
    return limpio


def _guardar_exportado(hecho: Path, nombre: str) -> Path:
    destino = config.EXPORTADOS / f"{_nombre_libre(nombre, hecho.suffix[1:])}{hecho.suffix}"
    disco.mover(hecho, destino)
    return destino


@app.post("/api/exportar")
async def exportar(request: Request, nombre: str = "mashup", formato: str = "mp3", kbps: int = 320) -> dict[str, Any]:
    """Recibe el WAV que ha renderizado la pantalla y lo guarda (o lo pasa a MP3)."""
    if formato not in ("mp3", "wav") or kbps not in (192, 320):
        raise HTTPException(400, "Formato no válido")
    config.EXPORTADOS.mkdir(parents=True, exist_ok=True)
    # Con otro nombre hasta que está entero: nunca pisa uno de antes ni queda uno a medias en la lista
    marca = f".audio-{time.time_ns()}"
    wav, mp3 = config.EXPORTADOS / f"{marca}.wav", config.EXPORTADOS / f"{marca}.mp3"
    try:
        with wav.open("wb") as f:
            async for trozo in request.stream():
                f.write(trozo)
        if formato == "mp3":
            await asyncio.to_thread(audio.a_mp3, wav, mp3, kbps)
        destino = await asyncio.to_thread(_guardar_exportado, mp3 if formato == "mp3" else wav, nombre)
    finally:
        wav.unlink(missing_ok=True)
        mp3.unlink(missing_ok=True)
    return {"archivo": destino.name, "ruta": str(destino), "mb": round(destino.stat().st_size / 1e6, 1)}


@app.post("/api/exportar-video")
async def exportar_video(
    request: Request, nombre: str = "mashup", audio_bytes: int = 0, fps: int = 30, codigo: str = "h264"
) -> dict[str, Any]:
    """Recibe el sonido (WAV, los primeros `audio_bytes`) seguido de la imagen ya codificada y crea un MP4."""
    if codigo not in ("h264", "vp9", "vp8") or not 1 <= fps <= 60 or audio_bytes <= 44:
        raise HTTPException(400, "Vídeo no válido")
    config.EXPORTADOS.mkdir(parents=True, exist_ok=True)
    marca = time.time_ns()
    video = config.EXPORTADOS / f".video-{marca}.mp4"
    wav = config.EXPORTADOS / f".video-{marca}.wav"
    imagen = config.EXPORTADOS / f".video-{marca}.{'h264' if codigo == 'h264' else 'ivf'}"
    try:
        quedan = audio_bytes
        with wav.open("wb") as fa, imagen.open("wb") as fv:
            async for trozo in request.stream():
                if quedan > 0:
                    n = min(quedan, len(trozo))
                    fa.write(trozo[:n])
                    trozo = trozo[n:]
                    quedan -= n
                if trozo:
                    fv.write(trozo)
        if wav.stat().st_size != audio_bytes or imagen.stat().st_size == 0:
            raise HTTPException(400, "El vídeo ha llegado incompleto")
        await asyncio.to_thread(audio.a_video, imagen, wav, video, fps, codigo)
        destino = await asyncio.to_thread(_guardar_exportado, video, nombre)
    finally:
        video.unlink(missing_ok=True)
        wav.unlink(missing_ok=True)
        imagen.unlink(missing_ok=True)
    return {"archivo": destino.name, "ruta": str(destino), "mb": round(destino.stat().st_size / 1e6, 1)}


_EXPORTABLES = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".mp4": "video/mp4"}


def _exportado(archivo: str) -> Path:
    f = config.EXPORTADOS / Path(archivo).name
    if f.suffix.lower() not in _EXPORTABLES or f.name.startswith(".") or not f.is_file():
        raise _no_existe("Ese archivo")
    return f


@app.get("/api/exportados")
def exportados() -> list[dict[str, Any]]:
    """Lo que hay en la carpeta de exportados, lo último primero."""
    if not config.EXPORTADOS.exists():
        return []
    lista = []
    for f in config.EXPORTADOS.iterdir():
        if f.is_file() and f.suffix.lower() in _EXPORTABLES and not f.name.startswith("."):
            s = f.stat()
            lista.append({"archivo": f.name, "video": f.suffix.lower() == ".mp4", "mb": round(s.st_size / 1e6, 1), "fecha": s.st_mtime})
    return sorted(lista, key=lambda x: -x["fecha"])


@app.get("/api/exportados/archivo")
def exportado(nombre: str) -> FileResponse:
    f = _exportado(nombre)
    return FileResponse(f, media_type=_EXPORTABLES[f.suffix.lower()], headers={"Cache-Control": "no-cache"})


class Exportado(BaseModel):
    archivo: str


@app.post("/api/exportados/quitar")
def quitar_exportado(cuerpo: Exportado) -> dict[str, str]:
    """Va a la papelera de reciclaje de Windows o, si no se puede, a una carpeta «_papelera» junto a los exportados."""
    f = _exportado(cuerpo.archivo)
    try:
        if papelera.admite(f):
            papelera.a_la_papelera(f)
            return {"donde": "windows"}
        aparte = config.EXPORTADOS / "_papelera"
        aparte.mkdir(exist_ok=True)
        n, destino = 2, aparte / f.name
        while destino.exists():
            destino, n = aparte / f"{f.stem} ({n}){f.suffix}", n + 1
        disco.mover(f, destino, 5)
        return {"donde": "carpeta"}
    except OSError as e:
        raise HTTPException(500, str(e)) from None


class Abrir(BaseModel):
    archivo: str | None = None


@app.post("/api/abrir-exportados")
def abrir_exportados(cuerpo: Abrir) -> dict[str, bool]:
    """Abre la carpeta de exportados en el Explorador (y marca el archivo, si se indica)."""
    if cuerpo.archivo:
        f = config.EXPORTADOS / Path(cuerpo.archivo).name
        if f.exists():
            subprocess.Popen(["explorer", "/select,", str(f)])
            return {"ok": True}
    os.startfile(config.EXPORTADOS)  # type: ignore[attr-defined]
    return {"ok": True}


@app.post("/api/abrir-entrada")
def abrir_entrada() -> dict[str, bool]:
    os.startfile(config.ENTRADA)  # type: ignore[attr-defined]
    return {"ok": True}


# ------------------------------------------------------------------ pantalla


@app.get("/{ruta:path}", include_in_schema=False)
def pantalla(ruta: str) -> Response:
    if ruta.startswith("api/"):
        raise _no_existe()
    # Se mira antes de tocar el disco: con una ruta de red, solo preguntar si existe ya conectaría con otro ordenador
    if "\\" in ruta or ":" in ruta or ruta.startswith("/"):
        raise _no_existe()
    dist = config.APP_DIST.resolve()
    if not dist.exists():
        return JSONResponse({"aviso": "La pantalla aún no está compilada. Ejecuta: npm run build en app/"}, status_code=503)
    f = (dist / ruta).resolve()
    if ruta and f.is_file() and dist in f.parents:
        cache = "max-age=31536000, immutable" if "/assets/" in f.as_posix() else "no-cache"
        return FileResponse(f, headers={"Cache-Control": cache})
    return FileResponse(dist / "index.html", headers={"Cache-Control": "no-cache"})
