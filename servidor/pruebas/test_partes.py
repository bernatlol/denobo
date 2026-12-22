"""Pruebas de las descargas: con un servidor de mentira en este mismo PC, sin salir a internet."""

from __future__ import annotations

import hashlib
import io
import threading
import time
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from estudio import config, partes
from estudio.partes import Archivo, Descarga, Parte


def _rueda(tipo: str) -> bytes:
    f = io.BytesIO()
    with zipfile.ZipFile(f, "w") as z:
        z.writestr("torch/version.py", "cuda: Optional[str] = " + ("'12.8'" if tipo == "nvidia" else "None"))
        z.writestr("torch/lib/torch.lib", b"sobra")
        z.writestr("torch/include/c10/algo.h", b"sobra")
        z.writestr("torch/" + "carpeta_larga/" * 20 + "x.py", b"ruta de mas de 260 letras")
        z.writestr("torch/relleno.bin", bytes(300_000))
    return f.getvalue()


COSAS = {"procesador.whl": _rueda("procesador"), "nvidia.whl": _rueda("nvidia"), "modelo.th": bytes(range(256)) * 4000}


class Web(BaseHTTPRequestHandler):
    cortar = 0  # cuántas veces corta la conexión a la mitad
    lenta = False
    pedidos: list[tuple[str, str | None]] = []

    def do_GET(self):  # noqa: N802
        datos = COSAS[self.path.strip("/")]
        rango = self.headers.get("Range")
        Web.pedidos.append((self.path, rango))
        desde = int(rango.split("=")[1].rstrip("-")) if rango else 0
        self.send_response(206 if rango else 200)
        self.send_header("Content-Length", str(len(datos) - desde))
        self.end_headers()
        trozo = datos[desde:]
        if Web.cortar:
            Web.cortar -= 1
            self.wfile.write(trozo[: len(trozo) // 2])
            self.wfile.flush()
            self.connection.close()
            return
        for i in range(0, len(trozo), 50_000):
            try:
                self.wfile.write(trozo[i : i + 50_000])
            except OSError:
                return
            if Web.lenta:
                time.sleep(0.15)

    def log_message(self, *_):
        pass


@pytest.fixture
def web(monkeypatch, tmp_path):
    s = ThreadingHTTPServer(("127.0.0.1", 0), Web)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    Web.cortar, Web.lenta, Web.pedidos = 0, False, []

    def parte(id_, archivo, destino=""):
        d = COSAS[archivo]
        a = Archivo(f"http://127.0.0.1:{s.server_port}/{archivo}", hashlib.sha256(d).hexdigest(), len(d), destino)
        return Parte(id_, "1", len(d), (a,))

    monkeypatch.setattr(config, "PARTES", tmp_path / "partes")
    monkeypatch.setattr(config, "MODELOS", tmp_path / "partes" / "modelos-1")
    monkeypatch.setattr(partes, "PARTES", {
        "procesador": parte("procesador", "procesador.whl"),
        "nvidia": parte("nvidia", "nvidia.whl"),
        "modelos": parte("modelos", "modelo.th", "torch/modelo.th"),
    })
    monkeypatch.setattr(partes, "gestionable", True)
    monkeypatch.setattr(partes, "_en_marcha", None)
    monkeypatch.setattr(partes, "listo", threading.Event())
    monkeypatch.setattr(partes, "descarga", Descarga())
    monkeypatch.setattr(partes, "tarjeta", lambda: {"nombre": "Una", "sirve": True, "por_que": None})
    monkeypatch.setattr(partes.sys, "path", list(partes.sys.path))
    yield tmp_path / "partes"
    partes.descarga.parar()
    s.shutdown()


def _esperar():
    partes.descarga._hilo.join(timeout=20)


def test_las_partes_de_verdad_estan_bien_puestas():
    assert partes.PARTES["modelos"].carpeta.name == "modelos-1"  # lo dan por hecho config.py y Denobo.cs
    for p in partes.PARTES.values():
        for a in p.archivos:
            assert a.url.startswith("https://") and len(a.huella) == 64 and a.pesa > 0


def test_descargar_usar_y_cambiar_de_motor(web):
    Web.cortar = 1
    partes.arrancar()
    assert not partes.listo.is_set() and partes.resumen()["motor"] is None
    partes.elegir("procesador")
    _esperar()
    r = partes.resumen()
    assert (r["motor"], r["en_marcha"], r["lista"], r["reiniciar"], r["descarga"]) == ("procesador", "procesador", True, False, None)
    assert any(rango for _, rango in Web.pedidos), "tras el corte tenía que seguir por donde iba"
    puesta = web / "procesador-1"
    assert str(puesta) in partes.sys.path
    assert (web / "modelos-1" / "torch" / "modelo.th").read_bytes() == COSAS["modelo.th"]
    assert (web / "modelos-1" / "htdemucs_ft.yaml").exists()
    assert not (puesta / "torch" / "lib").exists() and not (puesta / "torch" / "include").exists()
    assert not list((web / "_descargas").iterdir())

    # A la de NVIDIA: los modelos ya están; la otra sigue en uso hasta volver a encender
    Web.pedidos = []
    partes.elegir("nvidia")
    _esperar()
    assert [p for p, _ in Web.pedidos] == ["/nvidia.whl"]
    assert partes.resumen()["reiniciar"] and puesta.exists()
    partes._en_marcha = None
    partes.arrancar()
    assert partes.resumen()["en_marcha"] == "nvidia" and not partes.resumen()["reiniciar"]
    assert not puesta.exists()


def test_parar_y_seguir(web):
    Web.lenta = True
    partes.elegir("procesador")
    time.sleep(0.7)
    partes.descarga.parar()
    guardado = partes.resumen()["a_medias"]
    assert guardado > 0 and partes.resumen()["descarga"] is None
    Web.lenta, Web.pedidos = False, []
    partes.elegir("procesador")
    _esperar()
    assert partes.listo.is_set()
    assert Web.pedidos[0][1] is not None
    partes.tirar_descargas()
    assert partes.resumen()["a_medias"] == 0


def test_un_archivo_cambiado_no_se_usa(web, monkeypatch):
    monkeypatch.setitem(COSAS, "modelo.th", b"x" * len(COSAS["modelo.th"]))
    partes.elegir("procesador")
    _esperar()
    d = partes.resumen()["descarga"]
    assert d["paso"] == "error" and "mal" in d["error"]
    assert not partes.listo.is_set() and partes.resumen()["motor"] is None


def test_si_no_cabe_lo_dice(web, monkeypatch):
    class Lleno:
        free = 10_000_000
        total = 1_000_000_000

    monkeypatch.setattr(partes.shutil, "disk_usage", lambda _: Lleno)
    partes.elegir("procesador")
    _esperar()
    assert partes.resumen()["descarga"]["error"].startswith("No cabe")
    assert Web.pedidos == []


def test_quita_lo_de_versiones_viejas(web):
    (web / "nvidia-0").mkdir(parents=True)
    (web / "_descargas").mkdir()
    partes.arrancar()
    assert not (web / "nvidia-0").exists() and (web / "_descargas").exists()


def test_cuanto_ocupa_una_carpeta(tmp_path):
    (tmp_path / "a" / "b").mkdir(parents=True)
    (tmp_path / "fuera").mkdir()
    (tmp_path / "uno").write_bytes(bytes(10))
    (tmp_path / "a" / "b" / "dos").write_bytes(bytes(5))
    (tmp_path / "fuera" / "tres").write_bytes(bytes(100))
    assert partes._peso(tmp_path, lambda d: d.name == "fuera") == 15
    assert partes._peso(tmp_path / "no-existe") == 0


def test_un_motor_al_que_le_falta_algo_se_vuelve_a_pedir(web):
    partes.elegir("procesador")
    _esperar()
    partes._en_marcha = None
    partes.listo.clear()
    partes.arrancar()
    assert partes.listo.is_set()
    (web / "procesador-1" / "torch" / "relleno.bin").unlink()
    partes._en_marcha = None
    partes.listo.clear()
    partes.arrancar()
    assert not partes.listo.is_set() and not partes.resumen()["partes"]["procesador"]["puesta"]


def test_volver_a_descargar_con_el_motor_en_marcha(web):
    partes.elegir("procesador")
    _esperar()
    Web.pedidos = []
    with (web / "procesador-1" / "torch" / "relleno.bin").open("rb"):  # en uso: Windows no deja quitarlo
        partes.repetir()
        _esperar()
        assert {p for p, _ in Web.pedidos} == {"/procesador.whl", "/modelo.th"}
        assert partes.resumen()["reiniciar"] and partes.resumen()["descarga"] is None
        assert (web / "procesador-1" / "torch" / "relleno.bin").exists()
    partes._en_marcha = None
    partes.arrancar()
    r = partes.resumen()
    assert r["en_marcha"] == "procesador" and not r["reiniciar"]
    assert sorted(d.name for d in web.iterdir() if d.is_dir()) == ["_descargas", "modelos-1", "procesador-1"]


def test_si_el_antivirus_lo_tiene_cogido_se_insiste(web, monkeypatch):
    de_verdad, veces = partes.disco.os.replace, []

    def ocupado(de, a):
        if str(de).endswith(".montando") and len(veces) < 3:
            veces.append(de)
            raise PermissionError(5, "Acceso denegado")
        de_verdad(de, a)

    monkeypatch.setattr(partes.disco.os, "replace", ocupado)
    partes.elegir("procesador")
    _esperar()
    assert len(veces) == 3 and partes.listo.is_set()


def test_parar_mientras_se_coloca_no_deja_nada(web, monkeypatch):
    def parado(*_):
        raise partes.Parado

    monkeypatch.setattr(partes.Descarga, "_descomprimir", parado)
    partes.elegir("procesador")
    _esperar()
    assert partes.resumen()["descarga"] is None and not list(web.glob("*.montando"))
    assert partes.resumen()["partes"]["modelos"]["puesta"]


@pytest.mark.parametrize(("fallo", "dice"), [
    (OSError(28, "No space left on device"), "disco se ha llenado"),
    (partes.urllib.error.URLError(partes.ssl.SSLCertVerificationError("malo")), "en medio de la conexión"),
    (partes.urllib.error.HTTPError("u", 407, "Proxy", {}, None), "Tu red pide"),
])
def test_dice_por_que_no_baja(web, monkeypatch, fallo, dice):
    def falla(*_):
        raise fallo

    monkeypatch.setattr(partes.Descarga, "_tirar", falla)
    partes.elegir("procesador")
    _esperar()
    d = partes.resumen()["descarga"]
    assert dice in d["error"] and d["partes"]


def test_si_falla_el_ultimo_paso_la_pantalla_lo_entiende(web, monkeypatch):
    apuntar = partes._apuntar

    def falla(**_):
        raise PermissionError(5, "Acceso denegado")

    monkeypatch.setattr(partes, "_apuntar", falla)
    partes.elegir("procesador")
    _esperar()
    d = partes.resumen()["descarga"]
    assert d["paso"] == "error" and d["partes"] and d["total"]
    monkeypatch.setattr(partes, "_apuntar", apuntar)
    partes.elegir("procesador")
    assert partes.resumen()["descarga"] is None and partes.listo.is_set()
