"""La cola y la carpeta de entrada cuando algo va mal: nada se pierde y nada se queda esperando para siempre."""

from __future__ import annotations

import threading

import numpy as np
import pytest
import soundfile as sf

from estudio import audio, config, db, disco, separar, trabajos


@pytest.fixture
def biblioteca(monkeypatch, tmp_path):
    estados: dict[str, dict] = {}
    monkeypatch.setattr(config, "BIBLIOTECA", tmp_path / "biblioteca")
    (tmp_path / "biblioteca").mkdir()
    monkeypatch.setattr(db, "obtener", lambda i: estados.setdefault(i, {"id": i, "archivo": "original.wav"}))
    monkeypatch.setattr(db, "actualizar", lambda i, **c: estados.setdefault(i, {}).update(c) or estados[i])
    monkeypatch.setattr(trabajos, "cola", trabajos.queue.Queue())
    return tmp_path, estados


def test_si_el_motor_no_arranca_la_cola_sigue(biblioteca, monkeypatch):
    _, estados = biblioteca

    def roto():
        raise separar.MotorRoto("No arranca")

    def liberar():
        raise OSError(126, "falta una pieza")

    monkeypatch.setattr(separar, "dispositivo", roto)
    monkeypatch.setattr(separar, "liberar_gpu", liberar)
    monkeypatch.setattr(trabajos, "_afinar_viejas", lambda: None)
    monkeypatch.setattr(trabajos, "_seguir_ritmos_viejos", lambda: None)
    monkeypatch.setattr(trabajos.partes, "listo", threading.Event())
    trabajos.partes.listo.set()
    for i in ("una-cancion", "otra-cancion"):
        trabajos.cola.put(i)
    threading.Thread(target=trabajos._trabajador, daemon=True).start()
    trabajos.cola.join()
    assert [estados[i]["estado"] for i in ("una-cancion", "otra-cancion")] == ["error", "error"]


def test_un_archivo_abierto_en_otro_programa_espera(biblioteca):
    base, _ = biblioteca
    f = base / "cancion.wav"
    f.write_bytes(b"x" * 100)
    with f.open("rb"):
        assert not disco.suelto(f)
        with pytest.raises(OSError):
            trabajos.importar(f, mover=True)
    assert f.exists() and list((base / "biblioteca").iterdir()) == []
    assert disco.suelto(f) and f.exists()


def test_si_falla_al_apuntarla_la_cancion_vuelve_a_su_sitio(biblioteca, monkeypatch):
    base, _ = biblioteca

    def falla(*_):
        raise RuntimeError("base de datos ocupada")

    monkeypatch.setattr(db, "crear_cancion", falla)
    f = base / "cancion.wav"
    f.write_bytes(b"la unica copia")
    with pytest.raises(RuntimeError):
        trabajos.importar(f, mover=True)
    assert f.read_bytes() == b"la unica copia" and list((base / "biblioteca").iterdir()) == []


def test_unas_piezas_a_medio_escribir_se_separan_otra_vez(tmp_path):
    n = audio.SR * 3
    for p in config.PIEZAS:
        sf.write(str(tmp_path / f"{p}.flac"), np.zeros((n, 2), dtype=np.float32), audio.SR)
    assert separar.enteras(tmp_path, n)
    assert not separar.enteras(tmp_path, n * 2)
    cortada = tmp_path / f"{config.PIEZAS[-1]}.flac"
    cortada.write_bytes(cortada.read_bytes()[:30])
    assert not separar.enteras(tmp_path, n)
    cortada.unlink()
    assert not separar.enteras(tmp_path, n)
