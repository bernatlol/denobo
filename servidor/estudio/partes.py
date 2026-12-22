"""Las partes grandes de Denobo, que se descargan desde el propio programa: el motor que separa las canciones
(para procesador o para tarjeta NVIDIA) y los modelos de IA.

Cada parte sale de la web de sus autores y se comprueba con su huella SHA-256 antes de usarla. Van en la carpeta
que dice ESTUDIO_PARTES (en la aplicación de Windows, `partes`, al lado del programa). Sin esa variable, el estudio
usa lo que tenga instalado su Python y aquí solo se informa.
"""

from __future__ import annotations

import ctypes
import errno
import functools
import hashlib
import http.client
import json
import logging
import os
import re
import shutil
import ssl
import sys
import threading
import time
import urllib.error
import urllib.request
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

from . import config, disco

log = logging.getLogger("estudio")

_PYTORCH = "https://download.pytorch.org/whl"
_DEMUCS = "https://dl.fbaipublicfiles.com/demucs/hybrid_transformer"
_BEAT_THIS = "https://cloud.cp.jku.at/public.php/dav/files/7ik4RrBKTS273gp"


@dataclass(frozen=True)
class Archivo:
    url: str
    huella: str
    pesa: int
    """Dónde queda dentro de la parte. Vacío: es un paquete de Python (.whl) y se descomprime."""
    destino: str = ""

    @property
    def nombre(self) -> str:
        return self.destino.rsplit("/", 1)[-1] or self.url.rsplit("/", 1)[-1].replace("%2B", "+")


@dataclass(frozen=True)
class Parte:
    id: str
    version: str
    ocupa: int
    archivos: tuple[Archivo, ...] = field(repr=False)

    @property
    def pesa(self) -> int:
        return sum(a.pesa for a in self.archivos)

    @property
    def carpeta(self) -> Path:
        return _raiz() / f"{self.id}-{self.version}"

    @property
    def puesta(self) -> bool:
        return (self.carpeta / _SELLO).exists()

    @property
    def montando(self) -> Path:
        """Donde se prepara antes de ponerla en su sitio. Si tiene sello, está entera y solo falta moverla."""
        return self.carpeta.with_name(self.carpeta.name + ".montando")

    def sana(self) -> bool:
        """Si siguen ahí todos sus archivos, con su tamaño. Un antivirus puede quitar alguno."""
        try:
            archivos = json.loads((self.carpeta / _SELLO).read_text(encoding="utf-8"))["archivos"]
            return all(os.stat(disco.larga(self.carpeta) + os.sep + r).st_size == n for r, n in archivos.items())
        except (OSError, ValueError, KeyError, TypeError):
            return False


def _torch(tipo: str, huellas: tuple[tuple[str, str, int], ...]) -> tuple[Archivo, ...]:
    return tuple(Archivo(f"{_PYTORCH}/{tipo}/{n}%2B{tipo}-cp311-cp311-win_amd64.whl", h, p) for n, h, p in huellas)


_SELLO = "completa.json"
MODELOS = "modelos"
MOTORES = ("procesador", "nvidia")

PARTES: dict[str, Parte] = {
    p.id: p
    for p in (
        Parte("procesador", "2.11.0", 420_000_000, _torch("cpu", (
            ("torch-2.11.0", "51a221769d4a316f4b47a786c12e67c3f4807db8ed13c7b8817ebe73786acbbc", 114_432_833),
            ("torchaudio-2.11.0", "abbff04127caf6e16e3a7c3e1ca2739b68899e14926d7cbec4bd8b40f72375d5", 326_399),
            ("torchvision-0.26.0", "f0c80af8e2807d52f3d480d9828d550f097ad55589f28aab4d65471b3d636359", 3_983_943),
        ))),
        Parte("nvidia", "2.11.0", 4_400_000_000, _torch("cu128", (
            ("torch-2.11.0", "90ef0c2454e5296a9fb021ddd42252e4ce1abe2c0a4988a173ef90a6cded0bf5", 2_753_148_611),
            ("torchaudio-2.11.0", "0f2995101f526a2220dc348d35b153f327ed59b247fa249adddc4c478cece566", 1_671_592),
            ("torchvision-0.26.0", "d26091b15cd6e3c74c148d9b68c9a901ad6fb9b0f66fa3ea3ab09f04132a07d3", 9_313_819),
        ))),
        Parte(MODELOS, "1", 418_000_000, (
            *(Archivo(f"{_DEMUCS}/{n}.th", h, 84_141_271, f"{n}.th") for n, h in (
                ("f7e0c4bc-ba3fe64a", "ba3fe64ae8ef66ac9a4857222ce48efbdc5eb3ad375cb79dd13debee5aaa4066"),
                ("d12395a8-e57c48e6", "e57c48e6b0e38af4f7118d7bd08c49f0a0c0edf7d09143bdd902ea0d237303e6"),
                ("92cfc3b6-ef3bcb9c", "ef3bcb9c8b40d14ae5d51b6db2587339cc12c6b77c0be151ce6d69002e087bf2"),
                ("04573f0d-f3cf25b2", "f3cf25b222c4eed7cd49dd8b2c9597d50c18bd154090f7b919cfa5f93cf22c49"),
            )),
            Archivo(f"{_BEAT_THIS}/final0.ckpt", "8c328b45f59d8dd3dff219253ff6a8d6482be57d0133a29140e2febbf8eb8331",
                    81_058_141, "torch/hub/checkpoints/beat_this-final0.ckpt"),
        )),
    )
}

# ------------------------------------------------------------------ carpetas


def _raiz() -> Path:
    return config.PARTES or config.RAIZ / "partes"


def _apuntes() -> dict[str, Any]:
    try:
        return json.loads((_raiz() / "partes.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _apuntar(**cambios: Any) -> None:
    datos = {**_apuntes(), **cambios}
    f = _raiz() / "partes.json"
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(datos, ensure_ascii=False), encoding="utf-8")
    disco.mover(tmp, f)


# ------------------------------------------------------------------ la tarjeta gráfica


@functools.cache
def tarjeta() -> dict[str, Any]:
    """La tarjeta NVIDIA de este PC, preguntando a su propio controlador (sin necesitar PyTorch)."""
    nada = {"nombre": None, "sirve": False, "por_que": "Este PC no tiene tarjeta gráfica NVIDIA."}
    try:
        cuda = ctypes.WinDLL("nvcuda.dll")
        if cuda.cuInit(0):
            return nada
        n, version, equipo = ctypes.c_int(), ctypes.c_int(), ctypes.c_int()
        if cuda.cuDeviceGetCount(ctypes.byref(n)) or not n.value or cuda.cuDeviceGet(ctypes.byref(equipo), 0):
            return nada
        nombre = ctypes.create_string_buffer(120)
        cuda.cuDeviceGetName(nombre, 120, equipo)
        cuda.cuDriverGetVersion(ctypes.byref(version))
        generacion = ctypes.c_int()
        cuda.cuDeviceGetAttribute(ctypes.byref(generacion), 75, equipo)
    except (OSError, AttributeError):
        return nada
    datos = {"nombre": nombre.value.decode("utf-8", "replace"), "sirve": True, "por_que": None}
    if generacion.value < 7:
        return {**datos, "sirve": False, "por_que": f"Tu tarjeta ({datos['nombre']}) es demasiado antigua para esto."}
    if version.value < 12000:
        return {**datos, "sirve": False, "por_que": "El controlador de tu tarjeta NVIDIA es antiguo: actualízalo y vuelve."}
    return datos


# ------------------------------------------------------------------ qué motor se usa


def _torch_de(sitio: Path) -> str | None:
    """Qué PyTorch hay en esa carpeta, sin cargarlo."""
    try:
        texto = (sitio / "torch" / "version.py").read_text(encoding="utf-8")
    except OSError:
        return None
    return "nvidia" if re.search(r"^cuda.*=\s*'[\d.]+'", texto, re.M) else "procesador"


@functools.cache
def _de_fabrica() -> tuple[str, Path] | None:
    """El motor que ya trae instalado Python, si lo trae."""
    for s in sys.path:
        if s.endswith("site-packages") and (motor := _torch_de(Path(s))):
            return motor, Path(s)
    return None


gestionable = bool(config.PARTES) and _de_fabrica() is None
"""Si Denobo puede descargar, cambiar y quitar partes aquí."""

listo = threading.Event()
"""Se enciende cuando hay con qué preparar canciones."""
if not gestionable:
    listo.set()

_en_marcha: str | None = None


def _elegido() -> str | None:
    return _apuntes().get("motor")


def _faltan(motor: str) -> list[str]:
    return [i for i in (MODELOS, motor) if not PARTES[i].puesta]


def arrancar() -> None:
    """Al encender: quita lo que se quedó pendiente de borrar y prepara el motor elegido. Va antes de cargar PyTorch."""
    if not gestionable:
        return
    for p in PARTES.values():
        try:
            if (p.montando / _SELLO).exists():
                _colocar(p)
            elif p.puesta and not p.sana():
                log.warning("A «%s» le faltan archivos: hay que volver a descargarla", p.id)
                (p.carpeta / _SELLO).unlink()
        except OSError as e:
            log.warning("No he podido preparar %s: %s", p.id, e)
    valen = {p.carpeta.name for p in PARTES.values()}
    quitar = {PARTES[i].carpeta.name for i in _apuntes().get("quitar", []) if i in PARTES and i != _elegido()}
    if _raiz().exists():
        for d in _raiz().iterdir():
            if d.is_dir() and d.name != _DESCARGAS and (d.name not in valen or d.name in quitar):
                if (d / _SELLO).exists() and d.name.endswith(".montando"):
                    continue
                try:
                    disco.borrar(d)
                except OSError as e:
                    log.warning("No he podido quitar %s: %s", d.name, e)
    if _apuntes().get("quitar"):
        _apuntar(quitar=[])
    _activar()


def _activar() -> None:
    """Pone en marcha el motor elegido si está entero y aún no hay otro cargado."""
    global _en_marcha
    motor = _elegido()
    if motor not in MOTORES or _faltan(motor) or _en_marcha:
        return
    sys.path.append(str(PARTES[motor].carpeta))
    _en_marcha = motor
    listo.set()


def _colocar(p: Parte) -> bool:
    """Pone en su sitio una parte ya montada. Falso: su versión anterior se está usando y toca al volver a encender."""
    vieja = p.carpeta.with_name(p.carpeta.name + ".vieja")
    disco.borrar(vieja)
    if p.carpeta.exists():
        try:
            disco.mover(p.carpeta, vieja, 0 if p.id == _en_marcha else 40)
        except PermissionError:
            if p.id == _en_marcha:
                return False
            raise
    disco.mover(p.montando, p.carpeta)
    try:
        disco.borrar(vieja)
    except OSError:
        pass  # se quita al volver a encender
    return True


def _tirar_a_medio_montar() -> None:
    for p in PARTES.values():
        if p.montando.exists() and not (p.montando / _SELLO).exists():
            disco.borrar(p.montando)


# ------------------------------------------------------------------ descargar

_DESCARGAS = "_descargas"
_AGENTE = {"User-Agent": "DenoboStudio"}


class Parado(Exception):
    pass


class Descarga:
    """Una descarga a la vez, en su hilo. Lo ya bajado se guarda: al volver a empezar, sigue por donde iba."""

    def __init__(self) -> None:
        self._hilo: threading.Thread | None = None
        self._parar = threading.Event()
        self._cerrojo = threading.Lock()
        self.estado: dict[str, Any] | None = None
        self.avisar: Callable[[], None] = lambda: None

    @property
    def activa(self) -> bool:
        return bool(self._hilo and self._hilo.is_alive())

    def empezar(self, ids: list[str], al_acabar: Callable[[], None]) -> None:
        with self._cerrojo:
            if self.activa:
                raise RuntimeError("Ya hay una descarga en marcha.")
            self._parar.clear()
            total = sum(PARTES[i].pesa for i in ids)
            self.estado = {"partes": ids, "parte": ids[0], "paso": "bajando", "hecho": 0, "total": total, "por_segundo": 0, "error": None}
            self._hilo = threading.Thread(target=self._hacer, args=(ids, al_acabar), name="descargas", daemon=True)
            self._hilo.start()

    def parar(self) -> None:
        self._parar.set()
        if self._hilo:
            self._hilo.join(timeout=20)

    def _poner(self, **cambios: Any) -> None:
        self.estado = {**(self.estado or {}), **cambios}
        self.avisar()

    def _hacer(self, ids: list[str], al_acabar: Callable[[], None]) -> None:
        try:
            _tirar_a_medio_montar()
            hay_sitio(ids)
            antes = 0
            for i in ids:
                self._poner(parte=i, paso="bajando")
                self._una(PARTES[i], antes)
                antes += PARTES[i].pesa
            al_acabar()
            self.estado = None
        except Parado:
            self._limpiar()
            self.estado = None
        except Exception as e:  # noqa: BLE001 — cualquier fallo se enseña en la pantalla
            log.warning("Descarga fallida: %s", e, exc_info=True)
            self._limpiar()
            self.estado = {**(self.estado or {}), "paso": "error", "error": _en_llano(e)}
        self.avisar()

    def _limpiar(self) -> None:
        try:
            _tirar_a_medio_montar()
        except OSError as e:
            log.warning("No he podido limpiar lo que estaba a medio montar: %s", e)

    def _una(self, parte: Parte, antes: int) -> None:
        montando = parte.montando
        if (montando / _SELLO).exists():
            self._poner(paso="instalando", hecho=antes + parte.pesa, por_segundo=0)
            _colocar(parte)
            return
        bajadas = _raiz() / _DESCARGAS
        bajadas.mkdir(parents=True, exist_ok=True)
        rutas = []
        for a in parte.archivos:
            ruta = bajadas / a.nombre
            self._bajar(a, ruta, antes)
            antes += a.pesa
            rutas.append((a, ruta))
        self._poner(paso="instalando", por_segundo=0)
        archivos: dict[str, int] = {}
        for a, ruta in rutas:
            if a.destino:
                destino = montando / a.destino
                destino.parent.mkdir(parents=True, exist_ok=True)
                disco.mover(ruta, destino)
                archivos[os.path.join(*a.destino.split("/"))] = a.pesa
            else:
                archivos |= self._descomprimir(ruta, montando)
        if parte.id == MODELOS:
            shutil.copytree(Path(__file__).parent / "modelos_base", montando, dirs_exist_ok=True)
        sello = montando / (_SELLO + ".tmp")
        with sello.open("w", encoding="utf-8") as f:
            json.dump({"archivos": archivos}, f)
            f.flush()
            os.fsync(f.fileno())
        disco.mover(sello, montando / _SELLO)
        _colocar(parte)
        for _, ruta in rutas:
            ruta.unlink(missing_ok=True)

    def _bajar(self, a: Archivo, ruta: Path, antes: int) -> None:
        if ruta.exists() and ruta.stat().st_size == a.pesa:
            self._comprobar(a, ruta)
            self._poner(paso="bajando", hecho=antes + a.pesa)
            return
        a_medias = ruta.with_name(ruta.name + ".part")
        fallos, ultimo = 0, None
        while (llevo := a_medias.stat().st_size if a_medias.exists() else 0) < a.pesa:
            try:
                self._tirar(a, a_medias, llevo, antes)
            except (OSError, http.client.HTTPException) as e:
                if isinstance(e, urllib.error.HTTPError) and e.code in (403, 404, 410):
                    raise RuntimeError("Ese archivo ya no está en la web de sus autores. Hará falta una versión nueva de Denobo.") from e
                if por_que := _sin_remedio(e):
                    raise RuntimeError(por_que) from e
                log.info("Descarga cortada: %s", e)
                ultimo = e
            ahora = a_medias.stat().st_size if a_medias.exists() else 0
            if ahora >= a.pesa:
                break
            # Se ha cortado: se sigue por donde iba, con más calma si no avanza nada
            fallos = 0 if ahora > llevo else fallos + 1
            if fallos >= 5:
                raise RuntimeError(_por_que_no_baja(ultimo)) from ultimo
            self._poner(por_segundo=0)
            if self._parar.wait(2.0 * fallos + 0.5):
                raise Parado
        if a_medias.stat().st_size != a.pesa:
            a_medias.unlink()
            raise RuntimeError("Un archivo ha llegado mal. Vuelve a intentarlo.")
        self._comprobar(a, a_medias)
        disco.mover(a_medias, ruta)

    def _tirar(self, a: Archivo, ruta: Path, llevo: int, antes: int) -> None:
        pide = urllib.request.Request(a.url, headers={**_AGENTE, **({"Range": f"bytes={llevo}-"} if llevo else {})})
        with urllib.request.urlopen(pide, timeout=30, context=_certificados()) as r:
            if llevo and r.status != 206:
                llevo = 0  # esa web no sabe seguir a medias: se empieza otra vez
            marca, tiempo = llevo, time.monotonic()
            with ruta.open("ab" if llevo else "wb") as f:
                while trozo := r.read1(1 << 18):
                    if self._parar.is_set():
                        raise Parado
                    f.write(trozo)
                    llevo += len(trozo)
                    if (pasado := time.monotonic() - tiempo) > 0.5:
                        previo = (self.estado or {}).get("por_segundo") or 0
                        ahora = (llevo - marca) / pasado
                        self._poner(paso="bajando", hecho=antes + llevo, por_segundo=round(ahora if not previo else previo * 0.8 + ahora * 0.2))
                        marca, tiempo = llevo, time.monotonic()

    def _comprobar(self, a: Archivo, ruta: Path) -> None:
        self._poner(paso="comprobando", por_segundo=0)
        h = hashlib.sha256()
        with ruta.open("rb") as f:
            while trozo := f.read(1 << 22):
                if self._parar.is_set():
                    raise Parado
                h.update(trozo)
        if h.hexdigest() != a.huella:
            ruta.unlink()
            raise RuntimeError("Un archivo ha llegado mal o alguien lo ha cambiado, así que lo he tirado. Vuelve a intentarlo.")

    def _descomprimir(self, rueda: Path, destino: Path) -> dict[str, int]:
        """Devuelve lo que ha puesto: cada archivo y su tamaño."""
        base, puestos = disco.larga(destino), {}
        with zipfile.ZipFile(rueda) as z:
            for info in z.infolist():
                if self._parar.is_set():
                    raise Parado
                if info.is_dir() or _sobra(info.filename):
                    continue
                salida = os.path.join(base, *info.filename.split("/"))
                os.makedirs(os.path.dirname(salida), exist_ok=True)
                with z.open(info) as de, open(salida, "wb") as a:
                    shutil.copyfileobj(de, a, 1 << 20)
                    if info.file_size > 1_000_000:
                        a.flush()
                        os.fsync(a.fileno())
                puestos[os.path.join(*info.filename.split("/"))] = info.file_size
        return puestos


def _sobra(ruta: str) -> bool:
    """De PyTorch, lo que solo sirve para programar con él o para probarlo."""
    p = ruta.split("/")
    return "tests" in p[1:] or (p[0] == "torch" and (ruta.endswith((".lib", ".alt.dll")) or p[1] == "include"))


@functools.cache
def _certificados() -> ssl.SSLContext:
    """Los de Windows y, además, los que trae Denobo: un Windows recién instalado aún no los tiene todos."""
    c = ssl.create_default_context()
    try:
        import certifi

        c.load_verify_locations(certifi.where())
    except (ImportError, OSError):
        pass
    return c


def _disco_lleno(e: BaseException) -> bool:
    return isinstance(e, OSError) and (e.errno == errno.ENOSPC or getattr(e, "winerror", None) in (39, 112))


def _sin_remedio(e: Exception) -> str | None:
    """Los fallos que no se arreglan volviendo a intentarlo, explicados."""
    if _disco_lleno(e):
        return "El disco se ha llenado. Haz sitio y vuelve a intentarlo: lo que ya había bajado se guarda."
    if isinstance(e, urllib.error.HTTPError) and e.code == 407:
        return "Tu red pide un usuario y una contraseña para salir a internet, y Denobo no los tiene. Prueba desde otra red."
    if isinstance(getattr(e, "reason", e), ssl.SSLCertVerificationError):
        return "Algo se mete en medio de la conexión (puede ser el antivirus o la red del trabajo), así que no descargo nada por ahí. Prueba desde otra red."
    return None


def _por_que_no_baja(e: Exception | None) -> str:
    guardado = " Lo que ya había bajado se guarda."
    if isinstance(e, urllib.error.HTTPError):
        return "La web de donde se descarga no responde ahora mismo. Prueba dentro de un rato." + guardado
    if isinstance(e, PermissionError):
        return "Otro programa no me deja guardar lo descargado (puede ser el antivirus). Vuelve a intentarlo." + guardado
    return "No hay manera de descargar: mira si tienes internet." + guardado


def _en_llano(e: Exception) -> str:
    if _disco_lleno(e):
        return "El disco se ha llenado. Haz sitio y vuelve a intentarlo."
    if isinstance(e, PermissionError):
        return "Otro programa (puede ser el antivirus) tiene cogido lo que acabo de descargar. Espera un momento y vuelve a intentarlo: sigue por donde iba."
    return str(e)


descarga = Descarga()


def hay_sitio(ids: list[str]) -> None:
    _raiz().mkdir(parents=True, exist_ok=True)
    bajadas = _raiz() / _DESCARGAS
    ids = [i for i in ids if not (PARTES[i].montando / _SELLO).exists()]
    ya = 0
    for i in ids:
        for a in PARTES[i].archivos:
            for f in (bajadas / a.nombre, bajadas / f"{a.nombre}.part"):
                ya += f.stat().st_size if f.exists() else 0
    # Los modelos se mueven tal cual; los paquetes necesitan sitio también para descomprimirse
    pide = sum(PARTES[i].pesa + (PARTES[i].ocupa if i != MODELOS else 0) for i in ids) - ya + 1_000_000_000
    libre = shutil.disk_usage(_raiz()).free
    if libre < pide:
        raise RuntimeError(f"No cabe: hacen falta {pide / 1e9:.1f} GB libres en el disco y quedan {libre / 1e9:.1f}.".replace(".", ","))


# ------------------------------------------------------------------ lo que pide la pantalla


def elegir(motor: str) -> None:
    """Descarga lo que falte para usar ese motor y lo deja puesto."""
    if not gestionable or motor not in MOTORES:
        raise RuntimeError("Aquí no se puede cambiar.")
    if motor == "nvidia" and not tarjeta()["sirve"]:
        raise RuntimeError(tarjeta()["por_que"])

    def poner() -> None:
        otro = [m for m in MOTORES if m != motor and PARTES[m].puesta]
        _apuntar(motor=motor, quitar=otro)
        _activar()
        # Si el otro no se está usando, se puede quitar ya; si no, al volver a encender
        for m in otro:
            if m != _en_marcha:
                try:
                    disco.borrar(PARTES[m].carpeta)
                except OSError as e:
                    log.warning("Quitaré %s al volver a encender: %s", m, e)
                else:
                    _apuntar(quitar=[])

    faltan = _faltan(motor)
    if faltan:
        descarga.empezar(faltan, poner)
    else:
        if descarga.activa:
            raise RuntimeError("Para antes la descarga.")
        descarga.estado = None
        poner()


def repetir() -> None:
    """Vuelve a descargar el motor elegido y los modelos, por si algún archivo se ha estropeado."""
    motor = _elegido()
    if not gestionable or motor not in MOTORES:
        raise RuntimeError("Aquí no hay nada que volver a descargar.")
    if descarga.activa:
        raise RuntimeError("Ya hay una descarga en marcha.")
    for i in (MODELOS, motor):
        (PARTES[i].carpeta / _SELLO).unlink(missing_ok=True)
    elegir(motor)


def tirar_descargas() -> None:
    """Borra lo que se quedó a medio bajar."""
    if descarga.activa:
        raise RuntimeError("Para antes la descarga.")
    descarga.estado = None
    disco.borrar(_raiz() / _DESCARGAS)
    _tirar_a_medio_montar()


def a_medias() -> int:
    d = _raiz() / _DESCARGAS
    return sum(f.stat().st_size for f in d.glob("*") if f.is_file()) if gestionable and d.exists() else 0


def resumen() -> dict[str, Any]:
    fabrica = _de_fabrica()
    motor = _elegido() if gestionable else (fabrica[0] if fabrica else None)
    return {
        "gestionable": gestionable,
        "tarjeta": tarjeta(),
        "motor": motor,
        "en_marcha": _en_marcha if gestionable else motor,
        "reiniciar": bool(gestionable and _en_marcha and (motor != _en_marcha or (PARTES[_en_marcha].montando / _SELLO).exists())),
        "lista": listo.is_set(),
        "a_medias": 0 if descarga.activa else a_medias(),
        "descarga": descarga.estado,
        "partes": {i: {"puesta": p.puesta if gestionable else i in (motor, MODELOS), "pesa": p.pesa, "ocupa": p.ocupa} for i, p in PARTES.items()},
    }


# ------------------------------------------------------------------ cuánto ocupa todo


def _peso(ruta: Path, fuera: Callable[[Path], bool] = lambda _: False) -> int:
    """Con scandir, Windows da el tamaño al listar la carpeta: no hay que preguntar archivo por archivo."""
    total, quedan = 0, [str(ruta)]
    while quedan:
        try:
            with os.scandir(quedan.pop()) as cosas:
                for c in cosas:
                    if c.is_dir(follow_symlinks=False):
                        if not fuera(Path(c.path)):
                            quedan.append(c.path)
                    else:
                        total += c.stat(follow_symlinks=False).st_size
        except OSError:
            continue
    return total


@functools.cache
def _peso_programa() -> int:
    """No cambia mientras está abierto. Lo que viene de fábrica (motor y modelos) se cuenta aparte."""
    if not config.PARTES:
        return 0
    return _peso(config.RAIZ, lambda d: d == config.MODELOS) - _peso_de_fabrica()


@functools.cache
def _peso_de_fabrica() -> int:
    fabrica = _de_fabrica()
    return sum(_peso(fabrica[1] / n) for n in ("torch", "torchaudio", "torchvision")) if fabrica else 0


def espacio() -> dict[str, Any]:
    motor = _peso_de_fabrica()
    if gestionable:
        motor = _peso(_raiz(), lambda d: d.name in (_DESCARGAS, PARTES[MODELOS].carpeta.name))
    disco = shutil.disk_usage(config.DATOS)
    return {
        "programa": _peso_programa(),
        "motor": motor,
        "modelos": _peso(config.MODELOS),
        "canciones": _peso(config.BIBLIOTECA, lambda d: d == config.MODELOS),
        "mashups": _peso(config.PROYECTOS),
        "exportados": _peso(config.EXPORTADOS),
        "a_medias": a_medias(),
        "libre": disco.free,
        "disco": disco.total,
    }
