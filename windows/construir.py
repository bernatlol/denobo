"""Monta la aplicación de Windows de Denobo Studio en una carpeta normal.

    servidor\\.venv\\Scripts\\python.exe windows\\construir.py [--salida CARPETA] [--datos CARPETA] [--base]

La aplicación es Denobo.exe (la ventana) y una carpeta `motor` con Python, el servidor, la pantalla y los
modelos, todo tal cual lo publican sus autores. A propósito: los antivirus desconfían de los programas de
Python metidos y comprimidos dentro de un .exe, y aquí no hay ninguno. Más en windows/LEEME.md.

Los archivos grandes que no cambian se enlazan (enlaces duros) en lugar de copiarse, así que montar la
carpeta en este disco casi no ocupa. Con --copiar se hacen copias de verdad.

Con --base se monta sin el motor de IA (PyTorch) ni los modelos, que son casi todo el peso: Denobo los descarga
él mismo (servidor/estudio/partes.py). Es la carpeta de la que sale el instalador (windows/instalador/denobo.iss).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
AQUI = RAIZ / "windows"
sys.path.insert(0, str(RAIZ / "servidor"))
sys.dont_write_bytecode = True

# Lo que Python trae y el estudio no usa
SIN_LIB = {"site-packages", "test", "tests", "idlelib", "tkinter", "turtledemo", "ensurepip", "lib2to3", "__pycache__"}
SIN_DLLS = {"tcl86t.dll", "tk86t.dll", "_tkinter.pyd", "_ctypes_test.pyd", "_msi.pyd"}
# Herramientas de desarrollo que no hacen falta para usar el estudio
SIN_PAQUETES = {"pip", "pytest", "_pytest", "py.py", "pluggy", "iniconfig", "Cython", "cython.py", "pyximport", "__pycache__", "isympy.py", "diffq",
                "setuptools", "pkg_resources", "_distutils_hack", "pygments"}
# diffq no se usa y su licencia no deja repartirlo (servidor/estudio/separar.py)
SIN_PAQUETES_INFO = ("pip-", "pytest-", "pluggy-", "iniconfig-", "cython-", "diffq", "setuptools-", "pygments-")
# Las librerías de Visual C++ que Microsoft deja acompañar a cada programa: PyTorch y otras las piden y no todos los
# PC las tienen. Van todas de la misma versión, junto a python.exe, que es donde Windows mira primero.
VISUAL_C = ("msvcp140.dll", "msvcp140_1.dll", "msvcp140_2.dll", "msvcp140_atomic_wait.dll", "msvcp140_codecvt_ids.dll",
            "vcruntime140.dll", "vcruntime140_1.dll", "vcruntime140_threads.dll", "concrt140.dll", "vcomp140.dll")

# Lo que descarga Denobo y no va en la base, y lo que solo sirve con NVIDIA
DE_TORCH = {"torch", "torchgen", "functorch", "torchaudio", "torchvision"}
DE_TORCH_INFO = ("torch-", "torchaudio-", "torchvision-")
SOLO_NVIDIA = {"onnxruntime_providers_cuda.dll", "onnxruntime_providers_tensorrt.dll"}

VERSION_WEBVIEW = ("Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll", "WebView2Loader.dll")


class Copiador:
    def __init__(self, enlazar: bool) -> None:
        self.enlazar = enlazar

    def archivo(self, origen: Path, destino: Path) -> None:
        destino.parent.mkdir(parents=True, exist_ok=True)
        if self.enlazar:
            try:
                os.link(origen.resolve(), destino)
                return
            except OSError:
                pass  # otro disco: se copia
        shutil.copy2(origen, destino)

    def carpeta(self, origen: Path, destino: Path, fuera=lambda ruta: False) -> None:
        for dir_, subdirs, archivos in os.walk(origen):
            aqui = Path(dir_)
            rel = aqui.relative_to(origen)
            subdirs[:] = [s for s in subdirs if not fuera(rel / s)]
            for a in archivos:
                if not fuera(rel / a):
                    self.archivo(aqui / a, destino / rel / a)


def compilar_ventana(salida: Path, webview: Path) -> None:
    """Compila Denobo.exe con el compilador de C# que ya trae Windows.

    Cada compilación sale con otra huella aunque el código sea el mismo, y para un antivirus eso es un programa nuevo
    que tiene que examinar. Por eso el .exe se guarda y solo se vuelve a compilar cuando cambia algo suyo."""
    csc = Path(os.environ["WINDIR"]) / "Microsoft.NET" / "Framework64" / "v4.0.30319" / "csc.exe"
    ventana = AQUI / "ventana"
    guardado = AQUI / "salida" / "_ventana"
    suyos = [ventana / n for n in ("Denobo.cs", "Denobo.manifest", "abriendo.html", "denobo.ico")]
    suyos += [webview / n for n in VERSION_WEBVIEW]
    huella = hashlib.sha256(b"".join(hashlib.sha256(f.read_bytes()).digest() for f in suyos)).hexdigest()
    marca = guardado / "huella.txt"
    if not (marca.exists() and marca.read_text() == huella and (guardado / "Denobo.exe").exists()):
        guardado.mkdir(parents=True, exist_ok=True)
        marca.unlink(missing_ok=True)
        _compilar(csc, ventana, guardado, webview)
        marca.write_text(huella)
    shutil.copy2(guardado / "Denobo.exe", salida / "Denobo.exe")
    for nombre in VERSION_WEBVIEW:
        shutil.copy2(webview / nombre, salida / nombre)


def _compilar(csc: Path, ventana: Path, salida: Path, webview: Path) -> None:
    r = subprocess.run(
        [str(csc), "/nologo", "/target:winexe", "/platform:x64", "/optimize+", "/debug-", "/codepage:65001", "/warn:4",
         f"/out:{salida / 'Denobo.exe'}", f"/win32icon:{ventana / 'denobo.ico'}", f"/win32manifest:{ventana / 'Denobo.manifest'}",
         f"/resource:{ventana / 'abriendo.html'},abriendo.html",
         "/r:System.dll", "/r:System.Drawing.dll", "/r:System.Windows.Forms.dll",
         f"/r:{webview / VERSION_WEBVIEW[0]}", f"/r:{webview / VERSION_WEBVIEW[1]}", str(ventana / "Denobo.cs")],
        capture_output=True, check=False,
    )
    if r.returncode:
        sys.exit(r.stdout.decode("cp850", "replace"))


def dibujar_icono(destino: Path) -> None:
    """La D de bloques sobre su fondo, en todos los tamaños de Windows."""
    from PIL import Image, ImageDraw

    imagenes = []
    for lado in (16, 20, 24, 32, 40, 48, 64, 128, 256):
        im = Image.new("RGBA", (lado, lado))
        d = ImageDraw.Draw(im)
        d.rounded_rectangle((0, 0, lado - 1, lado - 1), radius=lado * 14 // 64, fill="#222528")
        celda = lado // 8  # casillas enteras: la D no se emborrona en ningún tamaño
        x0, y0 = (lado - celda * 4) // 2, (lado - celda * 5) // 2
        for x, y, w, h in ((0, 0, 1, 5), (1, 0, 2, 1), (1, 4, 2, 1), (3, 1, 1, 3)):
            d.rectangle((x0 + x * celda, y0 + y * celda, x0 + (x + w) * celda - 1, y0 + (y + h) * celda - 1), fill="#d4f53c")
        imagenes.append(im)
    imagenes[-1].save(destino, format="ICO", append_images=imagenes[:-1], sizes=[i.size for i in imagenes])


def buscar_webview() -> Path:
    propio = os.environ.get("DENOBO_WEBVIEW")
    if propio:
        return Path(propio)
    piezas = AQUI / "webview2"
    if all((piezas / n).exists() for n in VERSION_WEBVIEW):
        return piezas
    sys.exit(f"Faltan las tres piezas de WebView2 en {piezas} (mira windows/LEEME.md).")


def poner_licencias(salida: Path, base: bool) -> None:
    """Al lado de Denobo.exe, la licencia de Denobo y las de todo lo que lleva de otros."""
    from importlib.metadata import distributions

    raya = "\n\n" + "=" * 100 + "\n"
    destino = salida / "licencias"
    destino.mkdir()
    shutil.copy2(RAIZ / "LICENSE", salida / "LICENSE.txt")
    shutil.copy2(RAIZ / "TERCEROS.md", destino / "LEEME.txt")
    for f in (AQUI / "licencias").glob("*.txt"):
        shutil.copy2(f, destino / f.name)

    # Lo que va dentro de la pantalla: las dependencias de package.json y las de ellas
    modulos = RAIZ / "app" / "node_modules"
    cola, vistas = sorted(json.loads((RAIZ / "app" / "package.json").read_text(encoding="utf-8"))["dependencies"]), {}
    for nombre in cola:
        f = modulos / nombre / "package.json"
        if nombre in vistas or not f.exists():
            continue
        d = json.loads(f.read_text(encoding="utf-8"))
        textos = [x.read_text(encoding="utf-8", errors="replace").strip() for x in sorted(f.parent.iterdir())
                  if x.is_file() and re.search("licen|notice", x.name, re.IGNORECASE)]
        vistas[nombre] = f"{nombre} {d['version']} · {d.get('license', '')}\n\n" + "\n\n".join(textos)
        cola += sorted(d.get("dependencies", {}))
    (destino / "pantalla.txt").write_text(raya.join(vistas[k] for k in sorted(vistas)), encoding="utf-8")

    python = []
    for d in sorted(distributions(path=[str(Path(sys.prefix) / "Lib" / "site-packages")]), key=lambda d: d.name.lower()):
        nombre = d.name.lower()
        if f"{nombre}-".startswith(SIN_PAQUETES_INFO) or base and f"{nombre}-".startswith(DE_TORCH_INFO):
            continue
        md = d.metadata
        clase = next((c.split("::")[-1].strip() for c in md.get_all("Classifier") or [] if c.startswith("License ::")), "")
        texto = md.get("License-Expression") or clase or (md.get("License") or "").split("\n")[0] or "mira su carpeta"
        python.append(f"{d.name} {d.version} · {texto}")
    (destino / "python.txt").write_text(
        "Librerías de Python que lleva Denobo. El texto de cada licencia está en su carpeta:\n"
        "motor\\python\\Lib\\site-packages\\<nombre>.dist-info\n\n" + "\n".join(python) + "\n", encoding="utf-8")


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--salida", type=Path)
    p.add_argument("--datos", type=Path, help="carpeta con las canciones y los mashups (sin esto, la de cada usuario)")
    p.add_argument("--copiar", action="store_true", help="copias de verdad en lugar de enlaces")
    p.add_argument("--base", action="store_true", help="sin el motor de IA ni los modelos: los descarga Denobo")
    p.add_argument("--solo-ventana", action="store_true", help="solo vuelve a compilar Denobo.exe")
    a = p.parse_args()

    from estudio import config

    salida: Path = (a.salida or AQUI / "salida" / ("Denobo Studio base" if a.base else "Denobo Studio")).resolve()
    icono = AQUI / "ventana" / "denobo.ico"
    dibujar_icono(icono)
    webview = buscar_webview()
    if a.solo_ventana:
        compilar_ventana(salida, webview)
        return
    if salida.exists():
        if any(salida.iterdir()) and not (salida / "Denobo.exe").exists():
            sys.exit(f"{salida} tiene otras cosas: elige otra carpeta.")
        shutil.rmtree(salida)
    salida.mkdir(parents=True)
    motor = salida / "motor"
    enlazar, copiar = Copiador(not a.copiar), Copiador(False)

    compilar_ventana(salida, webview)
    if a.datos:
        (salida / "datos.txt").write_text(str(a.datos.resolve()), encoding="utf-8")

    # Python tal cual, con la firma de la Python Software Foundation
    base = Path(sys.base_prefix)
    python = motor / "python"
    for nombre in ("python.exe", "python3.dll", "python311.dll", "LICENSE.txt"):
        copiar.archivo(base / nombre, python / nombre)
    for nombre in VISUAL_C:
        copiar.archivo(Path(os.environ["WINDIR"]) / "System32" / nombre, python / nombre)
    copiar.carpeta(base / "DLLs", python / "DLLs", lambda r: r.name in SIN_DLLS or r.suffix == ".ico")
    copiar.carpeta(base / "Lib", python / "Lib", lambda r: r.name in SIN_LIB)
    # Con este archivo Python solo mira estas carpetas, aunque el PC tenga otro Python instalado
    (python / "python311._pth").write_text("Lib\nDLLs\nLib\\site-packages\n..\\servidor\n", encoding="ascii")

    def sobra(r: Path) -> bool:
        if len(r.parts) == 1 and (r.name in SIN_PAQUETES or r.suffix == ".whl" or r.name.lower().startswith(SIN_PAQUETES_INFO)):
            return True
        if a.base and (r.name == "__pycache__" or r.parts[0] in DE_TORCH or r.parts[0].startswith(DE_TORCH_INFO) or r.name in SOLO_NVIDIA):
            return True
        return de_mas(r)

    def de_mas(r: Path) -> bool:
        # Las pruebas de cada librería: miles de archivos que nadie usa al ejecutarla
        if "tests" in r.parts[1:]:
            return True
        # De torch, lo que solo sirve para compilar contra él
        return r.parts[0] == "torch" and (r.suffix == ".lib" or r.parts[1:2] == ("include",) or r.name.endswith(".alt.dll"))

    enlazar.carpeta(Path(sys.prefix) / "Lib" / "site-packages", python / "Lib" / "site-packages", sobra)

    # El estudio
    copiar.carpeta(RAIZ / "servidor" / "estudio", motor / "servidor" / "estudio", lambda r: r.name == "__pycache__")
    copiar.carpeta(RAIZ / "servidor" / "tono", motor / "servidor" / "tono")
    copiar.carpeta(RAIZ / "app" / "dist", motor / "app" / "dist")
    copiar.carpeta(RAIZ / "app" / "node_modules" / "essentia.js", motor / "app" / "node_modules" / "essentia.js")

    # Herramientas y modelos
    ffmpeg = Path(config.FFMPEG or sys.exit("No encuentro ffmpeg."))
    for origen in (ffmpeg, Path(config.NODE or sys.exit("No encuentro Node."))):
        enlazar.archivo(origen, motor / "herramientas" / origen.name)
    if not a.base:
        enlazar.carpeta(config.MODELOS, motor / "modelos")
        final0 = Path.home() / ".cache" / "torch" / "hub" / "checkpoints" / "beat_this-final0.ckpt"
        enlazar.archivo(final0, motor / "modelos" / "torch" / "hub" / "checkpoints" / final0.name)

    poner_licencias(salida, a.base)

    # Python guarda una versión ya leída de cada archivo, y así abre antes. En la base no van: serían la mitad de los
    # archivos y el instalador tardaría el doble, así que las hace Denobo la primera vez (servidor/estudio/repaso.py)
    if not a.base:
        subprocess.run([str(python / "python.exe"), "-m", "compileall", "-q", "-j", "4", str(python / "Lib"), str(motor / "servidor")],
                       capture_output=True, check=False)

    peso = sum(f.stat().st_size for f in salida.rglob("*") if f.is_file())
    print(f"Lista: {salida}  ({peso / 1e9:.1f} GB)")


if __name__ == "__main__":
    main()
