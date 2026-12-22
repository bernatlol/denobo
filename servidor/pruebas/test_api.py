"""Pruebas de la API del servidor (sin GPU: no se procesa ninguna canción)."""

from __future__ import annotations

import io
import json
import subprocess
import wave
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from estudio import config, main


@pytest.fixture(scope="module")
def cliente():
    with TestClient(main.app, base_url="http://127.0.0.1:5170") as c:
        yield c


def test_estado(cliente):
    r = cliente.get("/api/estado")
    assert r.status_code == 200
    d = r.json()
    assert d["ffmpeg"] is True
    assert "disco_libre_gb" in d
    assert r.headers["cross-origin-opener-policy"] == "same-origin"
    assert r.headers["cross-origin-embedder-policy"] == "require-corp"


def test_vivo(cliente):
    d = cliente.get("/api/vivo").json()
    assert d["app"] == "denobo-studio"
    assert Path(d["datos"]) == config.DATOS.resolve()


def test_solo_atiende_a_la_pantalla_del_estudio(cliente):
    assert cliente.get("/api/ajustes", headers={"origin": "https://otra-web.com"}).status_code == 403
    assert cliente.get("/api/ajustes", headers={"origin": "null"}).status_code == 403
    assert cliente.get("/api/ajustes", headers={"host": "otra-web.com"}).status_code == 403
    assert cliente.get("/api/ajustes", headers={"origin": "http://localhost:5171"}).status_code == 200


def test_biblioteca_vacia(cliente):
    assert cliente.get("/api/canciones").json() == []


def test_rechaza_lo_que_no_es_audio(cliente):
    r = cliente.post("/api/canciones", files={"archivos": ("notas.txt", b"hola", "text/plain")})
    assert r.status_code == 400


def test_cancion_que_no_existe(cliente):
    assert cliente.get("/api/canciones/no-existe-1234/analisis").status_code == 404
    assert cliente.get("/api/canciones/a..b/analisis").status_code == 404
    assert cliente.get("/api/canciones/MAL_ID/piezas/voz").status_code == 404


def test_proyecto_crear_guardar_y_versiones(cliente):
    p = {"version": 1, "nombre": "La Marea × Luciérnagas", "tempo": 96, "pistas": []}
    id_ = cliente.post("/api/proyectos", json=p).json()["id"]
    assert id_ == "la-marea-luciernagas"
    p["tempo"] = 97
    assert cliente.put(f"/api/proyectos/{id_}", content=json.dumps(p)).json()["ok"]
    assert cliente.get(f"/api/proyectos/{id_}").json()["tempo"] == 97
    assert len(cliente.get(f"/api/proyectos/{id_}/versiones").json()) == 1
    lista = cliente.get("/api/proyectos").json()
    assert lista[0]["nombre"] == "La Marea × Luciérnagas"
    # el mismo nombre otra vez no pisa el anterior
    assert cliente.post("/api/proyectos", json=p).json()["id"] == "la-marea-luciernagas-2"
    assert cliente.put(f"/api/proyectos/{id_}", content=b"no es json").status_code >= 400


def test_quitar_proyecto_va_a_la_papelera(cliente):
    id_ = cliente.post("/api/proyectos", json={"nombre": "Para quitar"}).json()["id"]
    assert cliente.delete(f"/api/proyectos/{id_}").status_code == 200
    assert not (config.PROYECTOS / id_).exists()
    assert any(d.name.startswith(id_) for d in (config.PROYECTOS / "_papelera").iterdir())


def test_ajustes(cliente):
    assert cliente.get("/api/ajustes").json() == {}
    cliente.put("/api/ajustes", json={"entra": "compas", "tema": "grafito"})
    assert cliente.get("/api/ajustes").json()["entra"] == "compas"


def _wav(segundos: float = 1.0) -> bytes:
    sr = 44100
    t = np.arange(int(sr * segundos)) / sr
    x = (np.sin(2 * np.pi * 440 * t) * 0.3 * 32767).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(x.tobytes())
    return buf.getvalue()


@pytest.mark.parametrize("formato", ["mp3", "wav"])
def test_exportar(cliente, formato):
    r = cliente.post(f"/api/exportar?nombre=Mi mashup&formato={formato}", content=_wav())
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["archivo"] == f"Mi mashup.{formato}"
    assert (config.EXPORTADOS / d["archivo"]).stat().st_size > 1000


def test_exportar_calidad(cliente):
    cuerpo = _wav(3.0)
    alta = cliente.post("/api/exportar?nombre=Alta&formato=mp3", content=cuerpo).json()
    ligera = cliente.post("/api/exportar?nombre=Ligera&formato=mp3&kbps=192", content=cuerpo).json()
    peso = [(config.EXPORTADOS / d["archivo"]).stat().st_size for d in (alta, ligera)]
    assert 0.5 < peso[1] / peso[0] < 0.7
    assert cliente.post("/api/exportar?nombre=Rara&formato=mp3&kbps=7", content=cuerpo).status_code == 400


def _imagen(codigo: str, segundos: float) -> bytes:
    """Imagen de prueba ya codificada, como la que manda el navegador (H.264 en crudo o VP9 en IVF)."""
    formato = ["-c:v", "libx264", "-bf", "0", "-pix_fmt", "yuv420p", "-f", "h264"] if codigo == "h264" else ["-c:v", "libvpx-vp9", "-f", "ivf"]
    r = subprocess.run(
        [config.FFMPEG, "-v", "error", "-f", "lavfi", "-i", f"testsrc=size=320x180:rate=30:duration={segundos}", *formato, "-"],
        capture_output=True,
        check=True,
    )
    return r.stdout


def _duraciones(mp4: Path) -> dict[str, float]:
    ffprobe = str(Path(config.FFMPEG).with_name("ffprobe.exe"))
    r = subprocess.run(
        [ffprobe, "-v", "error", "-show_entries", "stream=codec_type,codec_name,duration", "-of", "json", str(mp4)],
        capture_output=True,
        check=True,
    )
    return {f"{s['codec_type']}:{s['codec_name']}": float(s["duration"]) for s in json.loads(r.stdout)["streams"]}


@pytest.mark.parametrize("codigo", ["h264", "vp9"])
def test_exportar_video(cliente, codigo):
    sonido = _wav(2.0)
    cuerpo = sonido + _imagen(codigo, 2.0)
    r = cliente.post(f"/api/exportar-video?nombre=Mi vídeo&audio_bytes={len(sonido)}&fps=30&codigo={codigo}", content=cuerpo)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["archivo"].startswith("Mi vídeo") and d["archivo"].endswith(".mp4")
    duraciones = _duraciones(config.EXPORTADOS / d["archivo"])
    assert abs(duraciones["video:h264"] - 2.0) < 0.05
    assert abs(duraciones["audio:aac"] - 2.0) < 0.05
    assert not list(config.EXPORTADOS.glob(".video-*")), "quedan archivos temporales"


def test_exportar_video_rechaza_incompleto(cliente):
    sonido = _wav(0.5)
    r = cliente.post(f"/api/exportar-video?nombre=Roto&audio_bytes={len(sonido) + 10}&fps=30", content=sonido)
    assert r.status_code == 400
    assert not list(config.EXPORTADOS.glob(".video-*"))


def test_exportar_no_pisa(cliente):
    a = cliente.post("/api/exportar?nombre=Repetido&formato=wav", content=_wav(0.2)).json()
    b = cliente.post("/api/exportar?nombre=Repetido&formato=wav", content=_wav(0.2)).json()
    assert a["archivo"] != b["archivo"]


def test_exportados(cliente, monkeypatch, tmp_path):
    monkeypatch.setattr(config, "EXPORTADOS", tmp_path / "exportados")
    assert cliente.get("/api/exportados").json() == []
    config.EXPORTADOS.mkdir(parents=True, exist_ok=True)
    (config.EXPORTADOS / "Uno × Dos.mp3").write_bytes(b"0123456789")
    (config.EXPORTADOS / "notas.txt").write_text("no sale", encoding="utf-8")
    lista = cliente.get("/api/exportados").json()
    assert [(x["archivo"], x["video"]) for x in lista] == [("Uno × Dos.mp3", False)]
    r = cliente.get("/api/exportados/archivo", params={"nombre": "Uno × Dos.mp3"}, headers={"range": "bytes=2-4"})
    assert (r.status_code, r.content) == (206, b"234")
    for malo in ("notas.txt", "../ajustes.json", "no-existe.mp3", ""):
        assert cliente.get("/api/exportados/archivo", params={"nombre": malo}).status_code == 404
        assert cliente.post("/api/exportados/quitar", json={"archivo": malo}).status_code == 404
    quitados = []
    monkeypatch.setattr(main.papelera, "a_la_papelera", lambda f: quitados.append(f.name))
    assert cliente.post("/api/exportados/quitar", json={"archivo": "Uno × Dos.mp3"}).json() == {"donde": "windows"}
    assert quitados == ["Uno × Dos.mp3"]


def test_partes_y_espacio(cliente):
    r = cliente.get("/api/partes").json()
    # Con el Python del proyecto, el motor ya viene puesto: aquí solo se mira
    assert (r["gestionable"], r["lista"], r["descarga"]) == (False, True, None)
    assert cliente.post("/api/partes/elegir", json={"motor": "nvidia"}).status_code == 409
    assert cliente.post("/api/partes/elegir", json={"motor": "otro"}).status_code == 422
    assert cliente.post("/api/reiniciar").status_code == 409
    e = cliente.get("/api/espacio").json()
    assert e["libre"] <= e["disco"] and e["motor"] > 0


def test_etiquetas(tmp_path):
    f = tmp_path / "x.mp3"
    subprocess.run([config.FFMPEG, "-v", "error", "-f", "lavfi", "-i", "sine=d=1", "-metadata", "title=Uno = dos; tres",
                    "-metadata", "artist=Ñandú", str(f)], check=True)
    assert main.audio.etiquetas(f)["title"] == "Uno = dos; tres"
    assert main.audio.nombre_bonito(f) == "Ñandú – Uno = dos; tres"


def test_un_mp3_no_pisa_el_wav_del_mismo_nombre(cliente, monkeypatch, tmp_path):
    monkeypatch.setattr(config, "EXPORTADOS", tmp_path)
    monkeypatch.setattr(main.audio, "a_mp3", lambda wav, mp3, kbps: mp3.write_bytes(b"mp3 de " + wav.read_bytes()))
    cliente.post("/api/exportar", params={"nombre": "Uno", "formato": "wav"}, content=b"el primero")
    cliente.post("/api/exportar", params={"nombre": "Uno", "formato": "mp3"}, content=b"el segundo")
    assert {f.name: f.read_bytes() for f in tmp_path.iterdir()} == {"Uno.wav": b"el primero", "Uno.mp3": b"mp3 de el segundo"}


def test_si_falla_al_exportar_no_queda_nada_a_medias(cliente, monkeypatch, tmp_path):
    def falla(wav, mp3, kbps):
        mp3.write_bytes(b"a medias")
        raise RuntimeError("no")

    monkeypatch.setattr(config, "EXPORTADOS", tmp_path)
    monkeypatch.setattr(main.audio, "a_mp3", falla)
    with pytest.raises(RuntimeError):
        cliente.post("/api/exportar", params={"nombre": "Uno", "formato": "mp3"}, content=b"x")
    assert list(tmp_path.iterdir()) == []


def test_sin_papelera_no_se_borra_del_todo(cliente, monkeypatch, tmp_path):
    monkeypatch.setattr(config, "EXPORTADOS", tmp_path)
    monkeypatch.setattr(main.papelera, "admite", lambda f: False)
    for _ in range(2):
        (tmp_path / "Uno.mp3").write_bytes(b"x")
        assert cliente.post("/api/exportados/quitar", json={"archivo": "Uno.mp3"}).json() == {"donde": "carpeta"}
    assert sorted(f.name for f in (tmp_path / "_papelera").iterdir()) == ["Uno (2).mp3", "Uno.mp3"]


def test_la_papelera_de_este_disco():
    assert main.papelera.admite(Path(__file__)) in (True, False)
    assert main.papelera.admite(Path(r"\\no-existe\red\x.mp3")) is False


def test_ninguna_ruta_sale_a_la_red(cliente, monkeypatch):
    def mal(*_):
        raise AssertionError("no tenía que tocar el disco")

    monkeypatch.setattr(main.config.APP_DIST.__class__, "is_file", mal)
    for ruta in ("/%5C%5Cmalo.com%5Cs%5Ca", "/C:/Windows/win.ini"):
        assert cliente.get(ruta).status_code == 404


def test_no_atiende_a_imagenes_de_otras_webs(cliente):
    fuera = {"sec-fetch-site": "cross-site"}
    assert cliente.get("/api/vivo", headers={**fuera, "sec-fetch-mode": "no-cors"}).status_code == 403
    assert cliente.get("/api/vivo", headers={**fuera, "sec-fetch-mode": "navigate"}).status_code == 200
